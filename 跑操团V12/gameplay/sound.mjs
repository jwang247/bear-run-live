import {stageMedia,STEP_SECONDS as STEP,RACE_LAPS} from './game.mjs';
import {Background,clipStart} from './background.mjs';
import {instruments,march,pitch,sprintPulse} from './score.mjs';

export const defaults={music:67,steps:22,voice:82,effects:47};
const warmup=[60,0,64,67,69,0,67,64,62,0,65,69,67,64,62,0];
const chimes={
  heart:[72,76,79],join:[72,79],beer:[67,76,72],love:[72,76,79,84],
  candy:[65,69,72,77],wand:[67,72,76,79,84],
  rose:[76,72,67],weather:[79,81,76],photo:[72,76,79,84,88]
};
// All cues use the same game clock as the canvas. Queue one snapshot ahead so even
// a background tab can play between updates, without relying on requestAnimationFrame.
export class RunAudio {
  constructor(ctx,destination=ctx.destination) {
    this.ctx=ctx;
    this.bank=instruments(ctx);
    this.active=new Map();
    this.channels={};
    const limiter=ctx.createDynamicsCompressor();
    limiter.threshold.value=-8;
    limiter.knee.value=6;
    limiter.ratio.value=8;
    limiter.attack.value=.003;
    limiter.release.value=.16;
    limiter.connect(destination);
    for (const [key,value] of Object.entries(defaults)) {
      const bus=this.channels[key]=ctx.createGain();
      bus.gain.value=value/100;
      bus.connect(limiter);
    }
    this.bed=ctx.createGain();
    this.bed.connect(this.channels.music);
    this.startCue=this.cue=clipStart;
    this.stop();
  }
  async load({recording=false,signal}={}) {
    const missing=[];
    const bg=new Background();
    const song=bg.load(this.ctx,this.bed,recording,signal).then(()=>{
      if(signal?.aborted)bg.dispose();else this.bg=bg;
    }).catch(()=>{bg.dispose();missing.push('music');});
    await song;
    return missing;
  }
  dispose() {
    this.stop();
    this.bg?.dispose();
  }
  jump(fromStart) {
    this.startCue=this.cue=fromStart ? 0 : clipStart;
    if (this.mode==='run') {
      this.fade();
      this.mode=undefined;
    }
  }
  startMusic(s) {
    const position=this.cue;
    const stepsAway=this.next*STEP-s.now;
    this.cue=undefined;
    const bg=this.bg;
    if (bg) bg.play(stepsAway,position).catch(error=>{
      if (error.name==='AbortError' || this.bg!==bg) return;
      bg.dispose();
      this.bg=null;
      this.onMusicError?.();
    });
  }
  mix(values) {
    if (Number.isFinite(values.voice)) {
      this.voiceMuted=values.voice<=0;
      if (this.voiceMuted) this.dialogue?.reset();
    }
    for (const [key,bus] of Object.entries(this.channels)) {
      const value=values[key];
      if (Number.isFinite(value)) bus.gain.setTargetAtTime(Math.min(100,Math.max(0,value))/100,this.ctx.currentTime,.015);
    }
  }
  play(channel,sample,at,level=1,rate=1) {
    if (!this.bank[sample]) return;
    const source=this.ctx.createBufferSource(), amp=this.ctx.createGain();
    source.buffer=this.bank[sample];
    source.playbackRate.value=rate;
    amp.gain.value=level;
    source.connect(amp).connect(channel==='music' ? this.bed : this.channels[channel]);
    this.active.set(source,{amp,channel});
    source.onended=()=>this.active.delete(source);
    source.start(at);
  }
  stopSamples() {
    const t=this.ctx.currentTime;
    for (const [source,{amp,channel}] of this.active) {
      if(channel==='music')source.stop(t);
      else {
        amp.gain.setTargetAtTime(0,t,.004);
        source.stop(t+.021);
      }
      this.active.delete(source);
    }
  }
  fade() {
    this.dialogue?.reset();
    this.bg?.pause();
    this.stopSamples();
    const t=this.ctx.currentTime;
    this.bed.gain.cancelScheduledValues(t);
    this.bed.gain.setValueAtTime(1,t);
  }
  stop() {
    this.fade();
    this.last=this.mode=this.seq=undefined;
    this.lastTrip=this.lastChime=-Infinity;
  }
  chime(kind,at) {
    if (kind==='popper') {
      this.play('effects','nitro',at,.32);
      return;
    }
    const notes=chimes[kind] || [76,79];
    if (kind==='photo') this.play('effects','shutter',at,.65);
    notes.forEach((note,i)=>this.play('effects','mallet',at+i*.086+(kind==='photo' ? .21 : 0),.32,pitch(note)));
  }
  // Only fire on crossings. Repeated snapshots, late joins and pauses don't replay old actions.
  effects(s,at) {
    const crossed=t=>this.last<t && s.now>=t;
    for (const e of s.effects) {
      if (e.kind==='trip' && crossed(e.at) && e.at-this.lastTrip>.20) {
        this.lastTrip=e.at;
        this.play('effects','skid',at,.39,1+(e.id%5)*.08);
        this.play('effects','bonk',at+.29,.42,.95+(e.id%3)*.12);
      }
    }
  }
  running(s,at) {
    const lap=Math.floor(s.distance+1e-8)+1;
    const sprint=lap>RACE_LAPS-5 && lap<=RACE_LAPS;
    while (this.next*STEP<=s.now+.27) {
      const k=this.next++, due=Math.max(at,this.origin+k*STEP);
      const side=k%2 ? 'right' : 'left';
      this.play('steps',side,due,k%2 ? .38 : .45,1+(k%3)*.036);
      // All courses share the original recording. The old synthesized march
      // only covers an unavailable audio file or an unsupported MP3 decoder.
      if(!this.bg || sprint){
        const note=(key,level,rate=1,delay=0)=>this.play('music',key,due+delay,level,rate);
        if(!this.bg)march(k,note);
        if(sprint)sprintPulse(k,lap===RACE_LAPS,note);
      }
    }
  }
  update(s) {
    if(!s.host?.ready || !stageMedia(s) || s.paused){
      if(this.mode || this.dialogue?.liveBusy)this.stop();
      return;
    }
    if(s.lobby){
      if(this.mode!=='lobby'||this.roomRound!==s.round){
        this.stop();this.mode='lobby';this.cue=this.startCue;this.roomRound=s.round;
        this.roomBeat=-1;this.roomEvent=-1;
      }
      const room=s.lobby,at=this.ctx.currentTime+.02,beat=Math.floor(room.time/.49);
      if(beat!==this.roomBeat){
        const note=warmup[beat%warmup.length];
        if(note)this.play('music','keys',at,.16,pitch(note));
        if(beat%4===0)this.play('music','keys',at,.11,pitch([48,55,53,55][(beat/4)%4]));
        this.roomBeat=beat;
      }
      const cue=room.hop?.at??-1;
      if(cue>this.roomEvent){this.roomEvent=cue;this.play('effects','mallet',at,.23,pitch(79));}
      this.dialogue?.update(s,at);
      return;
    }
    const at=this.ctx.currentTime+.009;
    const mode=s.photoUntil>s.now ? 'photo' : 'run';
    const seq=s.feed[0]?.seq || 0;
    const drift=at-s.now-this.origin;
    if (this.last!==undefined && (s.now<this.last || s.now-this.last>.75 || Math.abs(drift)>.55)) this.stop();
    const fresh=this.last===undefined;
    const change=this.mode!==mode;
    const startNitro=this.mode==='lobby' && mode==='run' && s.elapsed<1 &&
      (s.camps?.yi?.nitro>0 || s.camps?.bu?.nitro>0);
    const starting=change && mode==='run' && this.cue===clipStart;
    if (change) {
      this.fade();
      this.origin=at-s.now;
      this.next=Math.ceil(s.now/STEP);
      this.mode=mode;
      if (mode==='run') this.startMusic(s);
      // A warm-up gift starts on the whistle, after the feed has been reset.
      if (startNitro) {
        this.chime('popper',at);
        this.lastChime=s.now;
      }
    } else {
      this.origin+=drift*.14;
    }
    const recent=fresh ? [] : s.feed.filter(e=>e.seq>this.seq && e.until>s.now);
    if (!fresh) {
      if (mode==='photo' && change) this.chime('photo',at);
      if (mode!=='photo') {
        if (!starting && recent.some(e=>e.sound==='whistle')) {
          this.play('effects','whistle',at,.22);
        }
        const event=recent.find(e=>!['whistle','photo'].includes(e.sound));
        if (event && s.now-this.lastChime>.20) {
          this.chime(event.sound,at);
          this.lastChime=s.now;
        }
        this.effects(s,at);
      }
    }
    if (mode==='run') this.running(s,at);
    this.dialogue?.update(s,at);
    this.seq=seq;
    this.last=s.now;
  }
}
