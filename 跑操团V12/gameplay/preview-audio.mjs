import {RunAudio} from './sound.mjs';
import {Dialogue} from '../dialogue.mjs';

// The preview has an opt-in local destination, no recorder and no second clock.
// Only fetch a spoken line while its exact scene and sequence are still visible.
const scene=s=>s.round+':'+(s.lobby?(s.trackOnly?'start':'lobby:'+s.lobby.activity?.serial):
  s.photoUntil>s.now?'photo':s.phase??'race');
export function previewAudio(button,onListening=()=>{}) {
  let latest=null,session=null;
  function label(text,pressed=false,title=''){
    button.textContent=text;
    button.setAttribute('aria-pressed',String(pressed));
    button.title=title;
  }
  function silence(){
    const old=session;
    session=null;
    label('开启试听');
    if(!old)return;
    old.line?.request?.abort();
    old.abort.abort();
    old.master?.disconnect();
    old.audio?.dispose();
    if(old.ctx.state!=='closed')void old.ctx.close().catch(()=>{});
    if(old.ready)onListening(false);
  }
  function stop(){
    latest=null;
    silence();
  }
  function current(trial,entry){
    return session===trial && trial.line===entry && trial.ready && !button.hidden &&
      latest?.source?.preview && latest.source.connected && !latest.paused && !latest.host?.mic &&
      latest.commentary?.seq===entry.seq && latest.commentary.hasAudio && scene(latest)===entry.scene;
  }
  function offer(trial,entry){
    if(!entry.buffer||entry.offered||!current(trial,entry))return;
    const audio=trial.audio,dialogue=audio.dialogue;
    // A prerecorded count can end between snapshots. Keep the decoded clip
    // until the count ends, but never carry it into a later sentence or scene.
    if(dialogue.liveBusy||trial.ctx.currentTime<audio.voiceUntil+.08)return;
    entry.offered=dialogue.offerLive({...latest.commentary,buffer:entry.buffer});
  }
  async function receive(trial,entry){
    const request=entry.request=new AbortController();
    const timer=setTimeout(()=>request.abort(),650);
    entry.tries++;
    try{
      const response=await fetch('/commentary.wav?seq='+entry.seq,
        {signal:request.signal,mode:'same-origin',redirect:'error',cache:'no-store'});
      if(!response.ok||!current(trial,entry))return;
      const bytes=await response.arrayBuffer();
      if(!current(trial,entry))return;
      const buffer=await trial.ctx.decodeAudioData(bytes);
      if(!current(trial,entry))return;
      entry.buffer=buffer;
      offer(trial,entry);
    }catch{
      // A still-current line can be retried by the next stage snapshot.
    }finally{
      clearTimeout(timer);
      entry.request=null;
      entry.retryAt=performance.now()+80;
    }
  }
  function speech(trial,s){
    const line=s.commentary;
    if(trial.line&&!current(trial,trial.line)){
      trial.line.request?.abort();
      if(trial.line.offered)trial.audio.dialogue.cancelLive();
      trial.line=null;
    }
    if(!line?.hasAudio||!Number.isSafeInteger(line.seq)||!s.source.connected||s.paused||s.host?.mic)return;
    if(!trial.line){
      if(line.seq<=trial.lastSeq)return;
      trial.lastSeq=line.seq;
      trial.line={seq:line.seq,scene:scene(s),tries:0,retryAt:0};
    }
    const entry=trial.line;
    if(entry.buffer)offer(trial,entry);
    else if(!entry.request&&entry.tries<3&&performance.now()>=entry.retryAt)void receive(trial,entry);
  }
  function update(s){
    if(!s?.source?.preview){stop();return}
    latest=s;
    const a=session?.audio;
    if(!a||!session.ready)return;
    if(session.venue!==s.venue||session.round!==s.round){
      a.stop();
      a.jump(false);
      session.venue=s.venue;
      session.round=s.round;
    }
    a.update(s);
    speech(session,s);
  }
  async function toggle(){
    if(session){silence();return}
    if(!latest?.source?.preview||button.hidden)return;
    let trial;
    try{
      const ctx=new AudioContext();
      trial=session={ctx,abort:new AbortController(),ready:false,lastSeq:-1};
      label('取消加载',false,'正在加载本机试听音频');
      const master=trial.master=ctx.createGain();
      master.gain.value=.22;
      master.connect(ctx.destination);
      await ctx.resume();
      if(session!==trial)return;
      const audio=trial.audio=new RunAudio(ctx,master);
      // A Blob-backed player avoids retaining 13 minutes of stereo PCM while
      // auditioning. Use the recorder's decoder if media elements are absent.
      const recording=typeof Audio!=='function'||typeof ctx.createMediaElementSource!=='function';
      async function clip(url){
        const response=await fetch(url,{signal:trial.abort.signal,mode:'same-origin',redirect:'error'});
        if(!response.ok)throw new Error('missing clip');
        return ctx.decodeAudioData(await response.arrayBuffer());
      }
      const hosted=!!latest?.hosted;
      const [lines,missing]=await Promise.all([
        hosted?null:clip('/dialogue.wav'),
        audio.load({recording,signal:trial.abort.signal,hosted}),
      ]);
      if(session!==trial)return;
      if(!latest?.source?.preview||button.hidden){stop();return}
      if(missing.some(key=>key!=='music'))throw new Error('missing voice');
      audio.dialogue=new Dialogue(audio,lines);
      const musicError=()=>{if(session===trial)label('关闭试听',true,'原曲未能播放，跑操暂用合成伴奏')};
      audio.onMusicError=musicError;
      trial.ready=true;
      trial.venue=latest.venue;
      trial.round=latest.round;
      update(latest);
      label('关闭试听',true,'仅本机播放，操场伴奏和跑操原曲自动切换，音量 22%');
      if(!audio.bg)musicError();
      onListening(true);
    }catch{
      if(trial&&session!==trial)return;
      silence();
      label('重新试听',false,'无法加载试听音频，请检查浏览器声音权限和本机资源');
    }
  }
  label('开启试听');
  button.addEventListener('click',toggle);
  // The host only forwards preview snapshots. Silence any clip still playing
  // if it switches modes without issuing a final preview snapshot.
  if(globalThis.MutationObserver){
    new MutationObserver(()=>{if(button.hidden)stop()})
      .observe(button,{attributes:true,attributeFilter:['hidden']});
  }
  globalThis.addEventListener?.('pagehide',stop);
  return {update,stop,caption:()=>session?.audio?.dialogue?.caption()??null};
}
