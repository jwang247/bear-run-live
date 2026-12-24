import {cleanNickname,LIMIT,CAMP_GOAL} from './gameplay/game.mjs';
import {heartbeatMs} from './events.mjs';
import {randomUUID} from 'node:crypto';
import {createPublicThanks,thanksLine} from './public-thanks.mjs';

const fail=reason=>({ok:false,reason});
const ok={ok:true};
const transient=new Set(['read_error','slow','timeout','exited','window','panel','layout']);
const reconnectMs=6000;
// Keep the real source and output checks independent of audience activity.
export function createDirector({interactions, preview, localPanel, readerFactory, output, clear, clock=Date.now, onResume, thanksAdapter}){
  const {game:g,summary}=interactions, h=g.host;
  let input=preview?'preview':localPanel?'idle':'external', endReader;
  let rejectedWhilePaused=0, unopenedGifts=0, disconnects=0, breaks=0;
  let recovery=null, reconnects=0;
  let testOffline=false;
  const available=()=>input!=='idle'&&!testOffline&&summary().source.connected;
  const thanks=createPublicThanks({clock,invoke:thanksAdapter,allowed:()=>!!(localPanel&&!preview&&
    input==='panel'&&h.ready&&h.gifts&&!h.notices.unclear&&!h.notices.check&&available()&&output())});
  const pause=reason=>{
    thanks.stop('interrupted');
    recovery=null;
    if(h.ready){
      breaks++;
      if(reason==='offline')disconnects++;
    }
    clear();
    return h.pause(reason);
  };
  function guard(){
    thanks.guard();
    if(recovery && (clock()>=recovery.until || h.reason!=='offline' ||
       recovery.round!==g.round || !output()))recovery=null;
    if(!h.ready)return;
    if(!preview && !output())pause('output');
    else if(!available()){
      // A Mac waking from sleep may run guard before the simulated heartbeat.
      if(preview && !testOffline)interactions.heartbeatUpdate({connected:true});
      else pause('offline');
    }
  }
  function heartbeatUpdate(value){
    guard();
    const dropped=value?.connected===false;
    const age=dropped && h.ready ? summary().source.ageMs : null;
    const result=interactions.heartbeatUpdate(value);
    if(dropped){
      const retry=input==='panel' && result.body.ok && transient.has(value.reason);
      if(h.ready){
        const gifts=h.gifts;
        pause('offline');
        // Never extend the deadline on a stream of errors or a flapping reader.
        if(retry && Number.isFinite(age) && age>=0 && age<heartbeatMs)
          recovery={gifts,round:g.round,baseline:false,until:clock()+Math.min(reconnectMs,heartbeatMs-age)};
      }else if(!retry)recovery=null;
      else if(recovery)recovery.baseline=false;
    }else if(recovery){
      // The first read rebuilds history while dispatch is still suspended.
      // A second consecutive read can deliver new messages immediately.
      if(!result.body.ok || !available())recovery=null;
      else if(!recovery.baseline)recovery.baseline=true;
      else {
        const {gifts}=recovery;
        recovery=null;
        if(h.open().ok){
          h.gifts=gifts && !h.notices.unclear;
          reconnects++;
          onResume?.();
        }
      }
    }
    return result;
  }
  function event(item){
    guard();
    if(!h.ready){
      rejectedWhilePaused++;
      return {status:409,body:fail('not_live')};
    }
    if(item?.type==='gift'&&!h.gifts){
      unopenedGifts++;
      return {status:409,body:fail('gifts_off')};
    }
    return interactions.event(item);
  }
  // Only this private callback receives real events from the native panel.
  // Test inputs, external HTTP events and ordinary comments cannot send.
  const receiver={heartbeatUpdate,setReaderHealth:interactions.setReaderHealth,bindPanel:thanks.bindPanel,
    event(item){
      if(item?.type==='chat' && thanks.echo(item.text))return {status:200,body:{ok:true,ignored:'self'}};
      const result=event(item);
      if(result.body?.ok && result.body.action?.type==='gift')void thanks.receipt(item,result.body.action);
      return result;
    },
    reviewGifts(count){
      if(input==='panel' && h.ready && h.gifts)h.attention('unclear',count);
      thanks.guard();
    }};
  function close(){
    thanks.stop();
    recovery=null;
    if(endReader){const end=endReader;endReader=undefined;end();}
  }
  function connectPanel(){
    if(!localPanel||preview||!readerFactory)return fail('no_reader');
    if(input==='panel')return ok;
    if(h.ready)return fail('pause_first');
    try {
      endReader=readerFactory(receiver);
      input='panel';
      return ok;
    }catch{return fail('no_reader');}
  }
  function command(cmd){
    guard();
    if(!cmd||typeof cmd.action!=='string')return fail('invalid');
    const {action,value}=cmd;
    if(action==='thanks' && value===false){thanks.stop();return ok;}
    if(action==='log')return {ok:true,items:h.recent};
    if(action==='pause'||action==='close'){
      const result=pause(action==='close'?'closed':'paused');
      if(action==='close')close();
      return result;
    }
    if(h.reason==='closed')return fail('closed');
    if(cmd.round!==g.round||cmd.phase!==g.phase)return fail('stale');
    if(action==='input')return value==='panel'?connectPanel():fail('unknown');
    if(preview && action==='testSignal' && typeof value==='boolean'){
      testOffline=!value;
      heartbeatUpdate({connected:value});
      return ok;
    }
    if(action==='open'){
      if(!preview&&!output())return fail('output');
      if(!available())return fail('offline');
      if(h.ready)return ok;
      recovery=null;
      if(preview)h.gifts=true;
      return h.open();
    }
    // A disable click may arrive just after the last visible live frame.
    if(recovery && action==='gifts' && value===false){
      recovery.gifts=false;
      return ok;
    }
    if(!h.ready)return fail('paused');
    if(!preview&&!output())return fail('output');
    if(action==='probeThanks')return thanks.probe(g.round,g.phase);
    if(action==='thanks')return thanks.confirm(value,g.round,g.phase);
    if(action==='gifts'&&value===false)thanks.stop();
    if(action==='gifts'&&value===true){
      if(h.notices.unclear)return fail('review');
      const {nextFull,giftWindow}=g.nextInfo();
      // Gate the switch only. An already-enabled source still needs to
      // acknowledge members, rejected arrivals and next-round reservations.
      if(g.players.length>=LIMIT||nextFull||giftWindow==='next')return fail('capacity');
    }
    if(action==='record'||action==='trialHeart'||action==='trialBeer'||action==='trialCheer'){
      if(!preview)return fail('preview_only');
      if(typeof cmd.name!=='string')return fail('input');
      const name=cleanNickname(cmd.name);
      if(!name || name!==cmd.name.trim())return fail('input');
      if(action==='trialHeart'||action==='trialBeer'){
        const result=event({type:'gift',name,gift:action==='trialBeer'?'大啤酒':'小心心',id:randomUUID()}).body;
        if(result.ok && result.action && !result.action.queued)
          return {...result,thanksPreview:thanksLine(name,result.action.action)};
        return result;
      }
      if(action==='trialCheer'){
        if(g.photo || !['一二加油','布布加油'].includes(value))return fail('input');
        // Same sender, distinct messages. Exercise the normal chat path,
        // including deduplication and busy speech, without editing scores.
        for(let i=0;i<CAMP_GOAL;i++){
          const result=event({type:'chat',name,text:value,id:randomUUID()}).body;
          if(!result.ok || result.ignored)return result;
        }
        return ok;
      }
      if(typeof value!=='string' || !value.trim() || value.length>48)return fail('input');
      const result=interactions.event({type:'chat',name,text:value.trim(),id:randomUUID()});
      if(!result.body.ok)return fail(result.body.error||'unsupported');
      return result.body;
    }
    return h.control(action,value);
  }
  function refresh(){
    guard();
    if(preview&&!testOffline)interactions.heartbeatUpdate({connected:true});
  }
  function status(){
    return {input,available:available(),output:preview||output(),reason:h.reason,ready:h.ready,notices:{...h.notices},
      gifts:h.gifts,thanks:thanks.status(),seq:h.seq,receipts:h.receipts,overflow:h.skipped,grouped:h.grouped,
      rejectedWhilePaused,unopenedGifts,disconnects,breaks,reconnecting:!!recovery,reconnects};
  }
  return {event,heartbeatUpdate,refresh,guard,command,status,close,
    pollLikes:()=>input==='panel'&&h.ready,previewOnline:()=>!testOffline};
}
