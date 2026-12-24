import {stageMedia} from './game.mjs';
import {RunAudio} from './sound.mjs';
import {Dialogue} from '../dialogue.mjs';

// The preview has an opt-in local destination, no recorder and no second clock.
// Only fetch a spoken line while its exact scene and sequence are still visible.
const scene=s=>s.round+':'+(s.lobby?'start':
  s.photoUntil>s.now?'photo':s.phase??'race');
export function previewAudio(button,onListening=()=>{},meter=null,onProgress) {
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
    if(meter){meter.value=0;meter.hidden=true;}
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
  // A transport gap mutes immediately but does not revoke a user gesture.
  // Retain the context, loaded song and sequence watermark, never a stale line.
  function interrupt(){
    if(latest&&!latest.paused)latest={...latest,paused:true};
    if(!session||session.interrupted)return;
    session.interrupted=true;
    session.line?.request?.abort();
    session.line=null;
    session.audio?.stop();
    if(meter)meter.value=0;
    label('关闭试听',true,'等待试玩恢复，已暂停声音');
  }
  function started(trial){
    trial.interrupted=false;
    label('关闭试听',true,trial.audio.bg?'仅本机播放，音量 22%':'原曲未能播放，跑操暂用合成伴奏');
    // The server releases its local voice when the last viewer disconnects.
    onListening(true);
  }
  function current(trial,entry){
    return session===trial && !trial.interrupted && trial.line===entry && trial.ready && !button.hidden &&
      latest?.source?.preview && stageMedia(latest) && !latest.paused &&
      latest.commentary?.seq===entry.seq && latest.commentary.hasAudio && scene(latest)===entry.scene;
  }
  function offer(trial,entry){
    if(!entry.buffer||entry.offered||!current(trial,entry))return;
    // Keep a decoded reply only while its original scene and sequence are current.
    const dialogue=trial.audio.dialogue;
    if(dialogue.liveBusy)return;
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
      // Changing sequence never interrupts audio already playing in this scene.
      if(trial.line.offered && trial.line.scene!==scene(s))trial.audio.dialogue.cancelLive();
      trial.line=null;
    }
    if(!line?.hasAudio||!Number.isSafeInteger(line.seq)||!stageMedia(s)||s.paused)return;
    if(!trial.line){
      if(line.seq<=trial.lastSeq)return;
      trial.lastSeq=line.seq;
      if(trial.audio.dialogue.liveBusy)return;
      trial.line={seq:line.seq,scene:scene(s),tries:0,retryAt:0};
    }
    const entry=trial.line;
    if(entry.buffer)offer(trial,entry);
    else if(!entry.request&&entry.tries<3&&performance.now()>=entry.retryAt)void receive(trial,entry);
  }
  function update(s){
    if(!s?.source?.preview){stop();return}
    latest=s;
    if(!stageMedia(s)||s.paused||!s.host?.ready){interrupt();return}
    const a=session?.audio;
    if(!a||!session.ready)return;
    if(session.interrupted)started(session);
    if(session.venue!==s.venue||session.round!==s.round){
      a.stop();
      a.jump(false);
      session.venue=s.venue;
      session.round=s.round;
    }
    a.update(s);
    speech(session,s);
    if(session.analyser){
      session.analyser.getFloatTimeDomainData(session.samples);
      let peak=0;
      for(const n of session.samples)peak=Math.max(peak,Math.abs(n));
      meter.value=Math.min(1,peak*8);
    }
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
      if(meter&&ctx.createAnalyser){
        const node=trial.analyser=ctx.createAnalyser();
        node.fftSize=1024;
        trial.samples=new Float32Array(node.fftSize);
        master.connect(node);
        meter.hidden=false;
      }
      await ctx.resume();
      if(session!==trial)return;
      const audio=trial.audio=new RunAudio(ctx,master);
      // A Blob-backed player avoids retaining 13 minutes of stereo PCM while
      // auditioning. Use the recorder's decoder if media elements are absent.
      const recording=typeof Audio!=='function'||typeof ctx.createMediaElementSource!=='function';
      await audio.load({recording,signal:trial.abort.signal});
      if(session!==trial)return;
      if(!latest?.source?.preview||button.hidden){stop();return}
      audio.dialogue=new Dialogue(audio,onProgress);
      audio.onMusicError=()=>{if(session===trial&&!trial.interrupted)label('关闭试听',true,'原曲未能播放，跑操暂用合成伴奏')};
      trial.ready=true;
      trial.venue=latest.venue;
      trial.round=latest.round;
      // The feed might already have recovered while the song was loading.
      trial.interrupted=false;
      update(latest);
      if(!trial.interrupted)started(trial);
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
  return {update,interrupt,stop,caption:()=>session?.audio?.dialogue?.caption()??null};
}
