// This process owns its own media encoder, never a second game or message
// reader. Only GETs to the original local stage are possible. Do not forward
// request headers, user-controlled URLs, commands or media sessions.
import {releaseId} from './release.mjs';
import {outputTimeoutMs} from './smooth-clock.mjs';
const origin='http://127.0.0.1:8799';
const counters=['count','total','waiting','hearts','glasses','room','reader','votes',
  'commentary','lastAction','allowChatJoin','carryPlayers'];
const flags=(value,...keys)=>keys.every(key=>typeof value?.[key]==='boolean');
const validStage=s=>s?.app==='yierbubu-message-stage' && s.release===releaseId && s.preview===false && !s.mirror &&
  flags(s.director,'ready','available','output','mic','gifts') && flags(s.source,'connected') && !s.source.preview &&
  ['manual','external','panel'].includes(s.director.input) &&
  s.ready===true && Number.isInteger(s.encoder) && s.encoder>0 &&
  Number.isFinite(s.ageMs) && s.ageMs>=0 && s.ageMs<1800;
const activeStage=s=>s.director.ready && s.director.output && s.director.available && s.source.connected && s.ageMs<outputTimeoutMs;
const validFrame=f=>f && f.hosted===true && flags(f.host,'ready','manual','mic','gifts') && flags(f,'paused') &&
  f.demo===false && f.source && !f.source.preview &&
  typeof f.source.connected==='boolean' && Array.isArray(f.players) &&
  Number.isFinite(f.now) && Number.isSafeInteger(f.round) &&
  f.trackOnly===true && ['oval','square'].includes(f.trackShape) &&
  ['lobby','race','photo'].includes(f.phase) &&
  (f.phase==='lobby' ? Number.isFinite(f.lobby?.time) && Number.isFinite(f.lobby.remaining) &&
    f.lobby.remaining>=0 && !f.lobby.activity && f.lobby.likeSource!=='preview' : !f.lobby);
const phase={lobby:0,race:1,photo:2};
// The lobby has its own clock. Duplicate or delayed SSE frames must not
// renew the timeout, or reopen a paused room after a status check.
const advanced=(a,b)=>!b || (a.round!==b.round ? a.round>b.round :
  a.phase!==b.phase ? phase[a.phase]>phase[b.phase] :
  a.phase==='lobby' ? a.lobby.time>b.lobby.time : a.now>b.now);

export function createMirror(request=fetch,now=()=>performance.now()){
  const lifetime=new AbortController();
  let latest,health,stream,checkTimer,checkedAt=-Infinity,arrivedAt=-Infinity;
  // Require a live status check after an upstream pause, then a moving
  // snapshot on the same encoder. A health tick by itself cannot unpause.
  let encoder,position,confirmed=false,awaitHealth=true;
  const read=(path,signal)=>request(origin+path,{method:'GET',redirect:'error',
    signal:AbortSignal.any([lifetime.signal,signal])});
  const fresh=()=>Boolean(confirmed && health && stream && now()-arrivedAt<outputTimeoutMs && now()-checkedAt<2500);
  const muted=()=>latest.host.mic||health.director.mic;
  const lost=()=>({connected:false,reason:'mirror_offline',ageMs:null});
  function disconnect(){
    confirmed=false;
    stream?.abort();
    stream=undefined;
  }
  async function follow(controller){
    try {
      const response=await read('/events',controller.signal);
      if(!response.ok || !response.headers.get('content-type')?.startsWith('text/event-stream'))return;
      const utf8=new TextDecoder();
      let pending='';
      for await(const bytes of response.body){
        if(controller!==stream)return;
        pending+=utf8.decode(bytes,{stream:true});
        let end;
        while((end=pending.indexOf('\n\n'))>=0){
          const data=pending.slice(0,end);
          pending=pending.slice(end+2);
          if(!data.startsWith('data: '))continue;
          const snapshot=JSON.parse(data.slice(6));
          if(!validFrame(snapshot))return;
          const active=snapshot.host.ready && !snapshot.paused && snapshot.source.connected;
          if(advanced(snapshot,position))position=snapshot;
          else if(active)continue;
          latest=snapshot;
          arrivedAt=now();
          if(!active)awaitHealth=true;
          confirmed=active && !awaitHealth && now()-checkedAt<2500 &&
            snapshot.host.manual===(health.director.input==='manual');
        }
        if(pending.length>2_000_000)return;
      }
    }catch{
      // Keep the last picture with the disconnected warning, never substitute
      // a fresh empty team. The health loop reconnects to the same port only.
    }finally{
      if(controller===stream)disconnect();
    }
  }
  async function check(){
    try{
      const response=await read('/status',AbortSignal.timeout(1200));
      const data=response.ok?await response.json():null;
      if(lifetime.signal.aborted)return;
      if(!validStage(data))throw Error('inactive');
      if(stream && (health?.encoder!==data.encoder || now()-stream.openedAt>2400 && now()-arrivedAt>1800))
        disconnect();
      if(encoder!==data.encoder){encoder=data.encoder;position=undefined;}
      if(now()-checkedAt>=2500 || !activeStage(data) ||
        health?.director.input!==data.director.input)confirmed=false;
      awaitHealth=!activeStage(data);
      health=data;
      checkedAt=now();
      if(!stream){
        stream=new AbortController();
        stream.openedAt=now();
        arrivedAt=-Infinity;
        void follow(stream);
      }
    }catch{
      health=undefined;
      disconnect();
    }finally{
      if(!lifetime.signal.aborted)checkTimer=setTimeout(check,800);
    }
  }
  function frame(){
    if(!latest)return null;
    const h=latest.host;
    if(!fresh())return {...latest,paused:true,source:lost(),coach:null,commentary:null,liveReplies:false,
      host:{...h,ready:false,reason:!h.ready&&h.reason?h.reason:'offline',gifts:false,mic:false,
        feedback:null,poll:null,caution:false}};
    const gifts=h.gifts && !h.manual && health.director.gifts;
    if(!muted() && gifts===h.gifts)return latest;
    return {...latest,host:{...h,gifts,mic:muted()},...(muted()?{commentary:null,liveReplies:false}:{})};
  }
  function status(){
    const result={};
    if(health)for(const key of counters)if(Object.hasOwn(health,key))result[key]=health[key];
    const online=fresh();
    return {...result,source:online?latest.source:lost(),upstreamReady:online,
      mirroredAgeMs:Number.isFinite(arrivedAt)?Math.max(0,Math.round(now()-arrivedAt)):null};
  }
  async function audio(seq){
    const current=()=>fresh() && !muted() && latest.commentary?.hasAudio &&
      String(latest.commentary.seq)===seq;
    if(!/^[0-9]{1,16}$/.test(seq)||!current())return null;
    try{
      const response=await read('/commentary.wav?seq='+seq,AbortSignal.timeout(400));
      if(!response.ok || !response.headers.get('content-type')?.startsWith('audio/wav'))return null;
      const wav=Buffer.from(await response.arrayBuffer());
      return current() && wav.length>44 && wav.toString('ascii',0,4)==='RIFF' &&
        wav.toString('ascii',8,12)==='WAVE'?wav:null;
    }catch{return null;}
  }
  function close(){
    lifetime.abort();
    clearTimeout(checkTimer);
    disconnect();
    health=latest=position=undefined;
  }
  return {start:check,frame,status,audio,close};
}
