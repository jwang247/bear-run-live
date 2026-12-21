import {cleanNickname,LIMIT} from './gameplay/game.mjs';
import {randomUUID} from 'node:crypto';

const fail=reason=>({ok:false,reason});
const ok={ok:true};
// Keep the real source and output checks independent of audience activity.
export function createDirector({interactions, preview, localPanel, readerFactory, output, clear}){
  const {game:g,summary}=interactions, h=g.host;
  let input=preview?'preview':localPanel?'idle':'external', endReader;
  let rejectedWhilePaused=0, unopenedGifts=0, disconnects=0, breaks=0;
  let testOffline=false;
  const available=()=>input!=='idle'&&!testOffline&&summary().source.connected;
  const pause=reason=>{
    if(h.ready){
      breaks++;
      if(reason==='offline')disconnects++;
    }
    clear();
    return h.pause(reason);
  };
  function guard(){
    if(!h.ready)return;
    if(!preview && !output())pause('output');
    else if(!available())pause('offline');
  }
  function heartbeatUpdate(value){
    guard();
    const result=interactions.heartbeatUpdate(value);
    if(value?.connected===false&&h.ready)pause('offline');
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
  const receiver={event,heartbeatUpdate,setReaderHealth:interactions.setReaderHealth,
    reviewGifts(count){
      if(input==='panel' && h.ready && h.gifts)h.attention('unclear',count);
    }};
  function close(){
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
      if(preview)h.gifts=true;
      return h.open();
    }
    if(!h.ready)return fail('paused');
    if(!preview&&!output())return fail('output');
    if(action==='gifts'&&value===true){
      if(h.notices.unclear)return fail('review');
      const {nextFull,giftWindow}=g.nextInfo();
      // Gate the switch only. An already-enabled source still needs to
      // acknowledge members, rejected arrivals and next-round reservations.
      if(g.players.length>=LIMIT||nextFull||giftWindow==='next')return fail('capacity');
    }
    if(action==='record'){
      if(!preview)return fail('preview_only');
      if(typeof cmd.name!=='string')return fail('input');
      const name=cleanNickname(cmd.name);
      if(!name || name!==cmd.name.trim() || typeof value!=='string' || !value.trim() || value.length>48)
        return fail('input');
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
      gifts:h.gifts,pace:h.pace,seq:h.seq,receipts:h.receipts,overflow:h.skipped,grouped:h.grouped,
      rejectedWhilePaused,unopenedGifts,disconnects,breaks};
  }
  return {event,heartbeatUpdate,refresh,guard,command,status,close,
    pollLikes:()=>input==='panel'&&h.ready,previewOnline:()=>!testOffline};
}
