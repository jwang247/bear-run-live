// This process owns its own media encoder, never a second game or message
// reader. Only GETs to the original local stage are possible. Do not forward
// request headers, user-controlled URLs, commands or media sessions.
import {releaseId} from './release.mjs';
const origin='http://127.0.0.1:8799';
const counters=['count','total','waiting','hearts','glasses','room','reader','votes',
  'commentary','lastAction','allowChatJoin','carryPlayers'];
const validStage=s=>s?.app==='yierbubu-message-stage' && s.release===releaseId && typeof s.director?.ready==='boolean' && s.preview===false && !s.mirror &&
  s.ready===true && Number.isInteger(s.encoder) && s.encoder>0 &&
  Number.isFinite(s.ageMs) && s.ageMs>=0 && s.ageMs<1800;
const validFrame=f=>f && f.hosted===true && typeof f.host?.ready==='boolean' && f.demo===false && f.source && !f.source.preview &&
  typeof f.source.connected==='boolean' && Array.isArray(f.players) &&
  Number.isFinite(f.now) && Number.isSafeInteger(f.round) &&
  ['lobby','race','photo'].includes(f.phase) && (f.phase!=='lobby'||!!f.lobby?.activity) &&
  f.lobby?.likeSource!=='preview';

export function createMirror(request=fetch,now=()=>performance.now()){
  const lifetime=new AbortController();
  let latest,health,stream,checkTimer,checkedAt=-Infinity,arrivedAt=-Infinity;
  const read=(path,signal)=>request(origin+path,{method:'GET',redirect:'error',
    signal:AbortSignal.any([lifetime.signal,signal])});
  const fresh=()=>Boolean(health && latest && stream && now()-arrivedAt<1200 && now()-checkedAt<2500);
  function disconnect(){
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
          latest=snapshot;
          arrivedAt=now();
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
  function source(){
    return fresh()?latest.source:{connected:false,reason:'mirror_offline',ageMs:null};
  }
  function frame(){
    if(!latest)return null;
    return fresh()?latest:{...latest,source:source(),commentary:null,liveReplies:false};
  }
  function status(){
    const result={};
    if(health)for(const key of counters)if(Object.hasOwn(health,key))result[key]=health[key];
    return {...result,source:source(),upstreamReady:fresh(),
      mirroredAgeMs:Number.isFinite(arrivedAt)?Math.max(0,Math.round(now()-arrivedAt)):null};
  }
  async function audio(seq){
    const current=()=>fresh() && latest.source.connected && latest.commentary?.hasAudio &&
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
    health=latest=undefined;
  }
  return {start:check,frame,status,audio,close};
}
