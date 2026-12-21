import {cleanNickname,LIMIT} from './gameplay/game.mjs';
import {randomUUID} from 'node:crypto';

const fail=reason=>({ok:false,reason});
const ok={ok:true};
// Product safeguards, not platform thresholds. Neither a reader heartbeat
// nor a viewer's comment or gift can extend the host's period of activity.
export const unattendedMs=180_000, alertBeforeMs=45_000;

// Transport, event and speaker health are deliberately separate. Keep
// host controls out of the mock gift path, including in manual entry.
export function createDirector({interactions, preview, localPanel, readerFactory, output, clear,clock=Date.now}){
  const {game:g,summary}=interactions, h=g.host;
  let input=preview?'preview':localPanel?'manual':'external', endReader;
  let rejectedWhilePaused=0, unopenedGifts=0, disconnects=0, breaks=0;
  let testOffline=false;
  let lastControl=null,manualActions=0,unattendedPauses=0;
  const idleMs=()=>lastControl===null?null:Math.max(0,clock()-lastControl);
  function acted(){
    lastControl=clock();
    h.caution=false;
    manualActions++;
  }
  h.manual=input==='manual';
  const available=()=>input==='manual'||(!testOffline && summary().source.connected);
  const pause=reason=>{
    if(h.ready){
      breaks++;
      if(reason==='offline')disconnects++;
      if(reason==='unattended')unattendedPauses++;
    }
    clear();
    return h.pause(reason);
  };
  function guard(){
    if(!h.ready)return;
    if(!preview && !output())pause('output');
    else if(!available())pause('offline');
    else if(!preview && lastControl!==null){
      const idle=idleMs();
      if(idle>=unattendedMs)pause('unattended');
      else h.caution=idle>=unattendedMs-alertBeforeMs;
    }
  }
  function heartbeatUpdate(value){
    guard();
    const result=interactions.heartbeatUpdate(value);
    if(value?.connected===false&&h.ready&&!h.manual)pause('offline');
    return result;
  }
  function event(item){
    guard();
    if(!h.ready||h.manual){
      rejectedWhilePaused++;
      return {status:409,body:fail('not_live')};
    }
    if(item?.type==='gift'&&!h.gifts){
      unopenedGifts++;
      return {status:409,body:fail('gifts_off')};
    }
    return interactions.event(item);
  }
  const receiver={event,heartbeatUpdate,setReaderHealth:interactions.setReaderHealth,
    reviewGifts(count){
      if(input==='panel' && h.ready && h.gifts)h.attention('unclear',count);
    }};
  function close(){
    if(endReader){const end=endReader;endReader=undefined;end();}
  }
  function setInput(value){
    if(!localPanel||h.ready||!['manual','panel'].includes(value))return fail('pause_first');
    if(input===value)return ok;
    if(g.players.length||g.pending.length)return fail('roster');
    if(value==='panel'&&!readerFactory)return fail('no_reader');
    close();
    interactions.heartbeatUpdate({connected:false});
    input=value;
    h.manual=value==='manual';
    if(!h.manual){
      try {endReader=readerFactory(receiver);}
      catch {input='manual';h.manual=true;return fail('no_reader');}
    }
    return ok;
  }
  function command(cmd){
    guard();
    if(!cmd||typeof cmd.action!=='string')return fail('invalid');
    const {action,value}=cmd;
    if(action==='log')return {ok:true,items:h.recent};
    if(action==='pause'||action==='close'){
      const result=pause(action==='close'?'closed':'paused');
      if(action==='close')close();
      return result;
    }
    if(h.reason==='closed')return fail('closed');
    if(cmd.round!==g.round||cmd.phase!==g.phase)return fail('stale');
    if(action==='input')return setInput(value);
    if(preview && action==='testSignal' && typeof value==='boolean'){
      testOffline=!value;
      heartbeatUpdate({connected:value});
      return ok;
    }
    if(action==='open'){
      if(!preview&&!output())return fail('output');
      if(!available())return fail('offline');
      if(h.ready)return ok;
      if(h.manual)interactions.heartbeatUpdate({connected:true});
      if(preview)h.gifts=true;
      const result=h.open();
      if(result.ok)acted();
      return result;
    }
    if(!h.ready)return fail('paused');
    if(!preview&&!output())return fail('output');
    if(action==='gifts'&&value===true){
      if(h.caution)return fail('inactive');
      if(h.notices.unclear)return fail('review');
      const {nextFull,giftWindow}=g.nextInfo();
      // Gate the switch only. An already-enabled source still needs to
      // acknowledge members, rejected arrivals and next-round reservations.
      if(g.players.length>=LIMIT||nextFull||giftWindow==='next')return fail('capacity');
    }
    if(action==='mic')clear();
    if(action==='record'){
      if(!preview&&!h.manual)return fail('panel_active');
      if(typeof cmd.name!=='string')return fail('input');
      const name=cleanNickname(cmd.name);
      if(!name || name!==cmd.name.trim() || typeof value!=='string' || !value.trim() || value.length>48)
        return fail('input');
      if(h.manual)interactions.heartbeatUpdate({connected:true});
      const result=interactions.event({type:'chat',name,text:value.trim(),id:randomUUID()});
      if(!result.body.ok)return fail(result.body.error||'unsupported');
      if(!result.body.ignored)acted();
      return result.body;
    }
    const previousPace=h.pace,closingPoll=!!h.poll;
    const result=h.control(action,value);
    if(result.ok && !result.ignored && (['depart','poll','seek'].includes(action) ||
        (action==='pace'&&(previousPace!==h.pace||closingPoll))))acted();
    return result;
  }
  function refresh(){
    guard();
    if(preview&&!testOffline || h.manual&&h.ready)interactions.heartbeatUpdate({connected:true});
  }
  function status(){
    return {input,available:available(),output:preview||output(),reason:h.reason,ready:h.ready,notices:{...h.notices},
      manualActions,unattendedPauses,idleMs:idleMs(),untilPauseMs:!preview&&h.ready&&lastControl!==null?Math.max(0,unattendedMs-idleMs()):null,
      mic:h.mic,gifts:h.gifts,pace:h.pace,seq:h.seq,receipts:h.receipts,overflow:h.skipped,grouped:h.grouped,
      rejectedWhilePaused,unopenedGifts,disconnects,breaks};
  }
  return {event,heartbeatUpdate,refresh,guard,command,status,close,
    pollLikes:()=>input==='panel'&&h.ready,previewOnline:()=>!testOffline};
}
