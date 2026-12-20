import {RUN_RATE,STEP_SECONDS} from './game.mjs';

// First drum after the clip begins. Stay on this grid when resuming after a freeze.
const firstDrum=37.35, beat=STEP_SECONDS*RUN_RATE;
export const clipStart=37.14;

// The live encoder already owns a running Web Audio clock. Use that clock
// for the music too, so a hidden window need not start an HTML media player.
export function recordedTrack(ctx,output,buffer) {
  let current=null, offset=0, started=0;
  return {
    duration:buffer.duration, playbackRate:RUN_RATE,
    get paused(){return current===null;},
    get currentTime(){
      return (offset+(current?(ctx.currentTime-started)*RUN_RATE:0))%buffer.duration;
    },
    set currentTime(value){
      this.pause();
      offset=Math.max(0,value)%buffer.duration;
    },
    async play(){
      if(current)return;
      const node=ctx.createBufferSource();
      node.buffer=buffer;
      node.loop=true;
      node.playbackRate.value=RUN_RATE;
      node.connect(output);
      started=ctx.currentTime;
      node.start(started,offset);
      current=node;
    },
    pause(){
      if(!current)return;
      offset=this.currentTime;
      current.stop();
      current.disconnect();
      current=null;
    }
  };
}

export class Background {
  async load(ctx,output,recording=false,signal) {
    const options={signal,mode:'same-origin',redirect:'error'};
    if(recording) {
      try {
        const response=await fetch('/audio/running.mp3',options);
        if(!response.ok) throw new Error('找不到跑步曲');
        const buffer=await ctx.decodeAudioData(await response.arrayBuffer());
        if(ctx.state==='closed'||signal?.aborted) throw new Error('已停止');
        this.track=recordedTrack(ctx,output,buffer);
        return;
      } catch(error) {
        if(ctx.state==='closed'||signal?.aborted)throw error;
        // Browsers without a Web Audio MP3 decoder can still use the player.
      }
    }
    // Decode only the current portion of the 13-minute song. A local Blob also
    // makes seeking work in browsers which require HTTP byte-range requests.
    const reply=await fetch('/audio/running.mp3',options);
    if (!reply.ok) throw new Error('找不到跑步曲');
    const blob=await reply.blob();
    if (ctx.state==='closed'||signal?.aborted) throw new Error('已停止');
    const track=this.track=new Audio();
    this.url=URL.createObjectURL(blob);
    track.preload='auto';
    track.loop=true;
    track.preservesPitch=false;
    track.webkitPreservesPitch=false;
    track.defaultPlaybackRate=RUN_RATE;
    await new Promise((resolve,reject)=>{
      const abort=()=>done(false);
      const timer=setTimeout(()=>done(false),7000);
      function done(ok) {
        clearTimeout(timer);
        signal?.removeEventListener('abort',abort);
        track.oncanplay=track.onerror=null;
        if (ok) resolve(); else reject(new Error('跑步曲无法加载'));
      }
      track.oncanplay=()=>done(true);
      track.onerror=()=>done(false);
      signal?.addEventListener('abort',abort,{once:true});
      track.src=this.url;
    });
    if (ctx.state==='closed'||signal?.aborted) throw new Error('已停止');
    this.node=ctx.createMediaElementSource(track);
    this.node.connect(output);
    track.playbackRate=RUN_RATE;
  }
  play(untilStep,start) {
    const song=this.track;
    const from=start ?? song.currentTime;
    if (from===0) song.currentTime=0;
    else {
      const anchor=firstDrum-untilStep*RUN_RATE;
      const aligned=anchor+Math.round((from-anchor)/beat)*beat;
      song.currentTime=aligned>=song.duration ? 0 : Math.max(0,aligned);
    }
    return song.play();
  }
  pause() { this.track?.pause(); }
  dispose() {
    this.pause();
    this.node?.disconnect();
    if (this.url) {
      this.track?.removeAttribute?.('src');
      this.track?.load?.();
      URL.revokeObjectURL(this.url);
    }
    this.url=null;
  }
}
