import {cleanNickname,LIMIT,CAMP_GOAL} from './gameplay/game.mjs';
import {randomUUID} from 'node:crypto';
import {createPublicThanks,thanksLine} from './public-thanks.mjs';

const fail=reason=>({ok:false,reason});
const ok={ok:true};
const lostIdentity=new Set(['app_changed','broadcast_ended','login','permission']);
// Keep the real source and output checks independent of audience activity.
export function createDirector({interactions, preview, localPanel, readerFactory, output, windowGrace=()=>false, clear, clock=Date.now, thanksAdapter}){
  const {game:g,summary}=interactions, h=g.host;
  let input=preview?'preview':localPanel?'idle':'external', endReader;
  let rejectedWhilePaused=0, unopenedGifts=0, disconnects=0, breaks=0;
  let recovery=null, reconnects=0;
  let testOffline=false;
  const linked=()=>input!=='idle'&&!testOffline&&summary().source.connected;
  const available=()=>!recovery && linked();
  const thanks=createPublicThanks({clock,invoke:thanksAdapter,allowed:()=>!!(localPanel&&!preview&&
    input==='panel'&&h.ready&&h.gifts&&!h.notices.unclear&&!h.notices.check&&available()&&output())});
  const pause=reason=>{
    thanks.stop('interrupted');
    recovery=null;
    if(h.ready){
      breaks++;
    }
    clear();
    return h.pause(reason);
  };
  // A lost input can span several races. It owns neither the scene clock
  // nor the voice channel. Save the operator's choices only on the first miss.
  function interruptInput(){
    if(!h.ready)return;
    if(!recovery){
      recovery={gifts:h.gifts,baseline:false};
      disconnects++;
      thanks.suspend();
      h.gifts=false;
    }
    recovery.baseline=false;
  }
  function resetRoom(){
    if(recovery)recovery.gifts=false;
    h.gifts=false;
    thanks.stop('changed');
  }
  function guard(){
    if(h.ready){
      if(!preview&&!output()){
        if(windowGrace())interruptInput();
        else pause('output');
      }else if(!linked()){
        if(preview&&!testOffline)interactions.heartbeatUpdate({connected:true});
        else interruptInput();
      }
    }
    thanks.guard();
  }
  function heartbeatUpdate(value){
    guard();
    const result=interactions.heartbeatUpdate(value);
    if(!result.body.ok)return result;
    if(!value.connected){
      interruptInput();
      if(lostIdentity.has(value.reason))resetRoom();
    }else if(recovery && linked() && (preview || output())){
      // Never accept the first page after a reconnect as fresh input.
      if(!recovery.baseline)recovery.baseline=true;
      else{
        h.gifts=recovery.gifts && !h.notices.unclear;
        recovery=null;
        reconnects++;
        if(h.gifts && !h.notices.check)void thanks.resume();
        else thanks.stop('interrupted');
      }
    }
    return result;
  }
  function event(item){
    guard();
    if(!h.ready||!available()){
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
  const receiver={heartbeatUpdate,resetRoom,setReaderHealth:interactions.setReaderHealth,bindPanel:thanks.bindPanel,
    event(item){
      if(item?.type==='chat' && thanks.echo(item.text))return {status:200,body:{ok:true,ignored:'self'}};
      const result=event(item);
      if(result.body?.ok && result.body.action?.type==='gift')void thanks.receipt(item,result.body.action);
      return result;
    },
    reviewGifts(count){
      if(input==='panel' && h.ready && (h.gifts||recovery?.gifts))h.attention('unclear',count);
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
    if(action==='gifts' && value===false && h.ready){
      if(recovery)recovery.gifts=false;
      thanks.stop();
      return h.control(action,false);
    }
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
    if(!h.ready)return fail('paused');
    if(!preview&&!output())return fail('output');
    if(recovery && !['guide','dismiss'].includes(action))return fail('offline');
    if(action==='probeThanks')return thanks.probe(g.round,g.phase);
    if(action==='thanks')return thanks.confirm(value,g.round,g.phase);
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
    if(preview&&!testOffline)heartbeatUpdate({connected:true});
  }
  function status(){
    return {input,available:available(),output:preview||output(),reason:h.reason,ready:h.ready,notices:{...h.notices},
      gifts:h.gifts,giftPending:!!recovery?.gifts,thanks:thanks.status(),seq:h.seq,receipts:h.receipts,overflow:h.skipped,grouped:h.grouped,
      rejectedWhilePaused,unopenedGifts,disconnects,breaks,reconnecting:!!recovery,reconnects};
  }
  return {event,heartbeatUpdate,refresh,guard,command,status,close,
    reconnecting:()=>!!recovery,pollLikes:()=>input==='panel'&&h.ready&&available(),previewOnline:()=>!testOffline};
}
