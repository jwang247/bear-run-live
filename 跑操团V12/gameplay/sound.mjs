import {STEP_SECONDS as STEP} from './game.mjs';
import {Background,clipStart} from './background.mjs';
import {instruments,march,pitch} from './score.mjs';

export const defaults={music:67,steps:22,voice:82,effects:47};
const warmup=[60,0,64,67,69,0,67,64,62,0,65,69,67,64,62,0];
const roomTunes={
  balloon:[64,67,71,0,69,67,62,0,60,64,67,72,71,0,67,0],
  hide:[64,0,62,60,0,0,67,0,65,0,64,62,0,60,0,0],
  pillow:[67,64,0,67,72,0,69,67,65,69,0,72,71,0,67,0]
};
const voices=['yi','er','go','halt','wake','rest'];
const chimes={
  heart:[72,76,79],join:[72,79],beer:[67,76,72],love:[72,76,79,84],
  candy:[65,69,72,77],wand:[67,72,76,79,84],
  rose:[76,72,67],weather:[79,81,76],sleep:[72,67,60],photo:[72,76,79,84,88]
};
// A rising arpeggio accelerates into the launch, before the two voices enter.
const flowerLift=[[67,0],[72,.090],[76,.168],[79,.234],[84,.288],[88,.330]];
const count=['yi','er','yi',null,'yi','er','yi'];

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
    // Keep presenter ducking downstream of dialogue fades. Cancelling a
    // decoded line resets its own automation but must not amplify the music.
    this.hostMusic=ctx.createGain();
    this.bed.connect(this.hostMusic);
    this.hostMusic.connect(this.channels.music);
    this.hosted=false;
    this.hostTalking=false;
    this.startCue=this.cue=clipStart;
    this.stop();
  }
  async load({recording=false,signal,hosted=false}={}) {
    this.hosted=hosted;
    const missing=[];
    const bg=new Background();
    const song=bg.load(this.ctx,this.bed,recording,signal).then(()=>{
      if(signal?.aborted)bg.dispose();else this.bg=bg;
    }).catch(()=>{bg.dispose();missing.push('music');});
    if(!this.hosted)await Promise.all(voices.map(async name=>{
      try {
        const r=await fetch('/audio/'+name+'.wav',{signal,mode:'same-origin',redirect:'error'});
        if (!r.ok) throw new Error('HTTP '+r.status);
        this.bank[name]=await this.ctx.decodeAudioData(await r.arrayBuffer());
      } catch { missing.push(name); }
    }));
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
  startMusic(s,at) {
    const position=this.cue;
    const stepsAway=this.next*STEP-s.now;
    const intro=position===clipStart;
    this.cue=undefined;
    const bg=this.bg;
    if (bg) bg.play(stepsAway,position).catch(error=>{
      if (error.name==='AbortError' || this.bg!==bg) return;
      bg.dispose();
      this.bg=null;
      this.onMusicError?.();
    });
    // Keep the recording's cadence, using the game's own commands.
    if (intro && !s.effects.some(e=>e.kind==='sleep')) this.speak('go',at+.34);
    this.call=this.next+(intro ? 8 : position===0 ? 60 : 14)-this.next%2;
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
  fade() {
    this.dialogue?.reset();
    this.bg?.pause();
    const t=this.ctx.currentTime;
    for (const [source,{amp,channel}] of this.active) {
      // A queued room note must never leak into the original running track.
      if(channel==='music'){source.stop(t);continue;}
      amp.gain.setTargetAtTime(0,t,.004);
      source.stop(t+.021);
    }
    this.active.clear();
    this.voiceUntil=0;
    this.bed.gain.cancelScheduledValues(t);
    this.bed.gain.setValueAtTime(1,t);
  }
  stop() {
    this.fade();
    this.last=this.mode=this.seq=undefined;
    this.lastTrip=this.lastChime=-Infinity;
  }
  speak(sample,at,rate=1) {
    if (this.hosted || !this.bank[sample] || this.voiceMuted || this.channels.voice.gain.value<.001) return;
    if (at<this.voiceUntil && ['rest','yi','er'].includes(sample)) return;
    this.dialogue?.yieldToCue(at);
    this.voiceUntil=at+this.bank[sample].duration/rate;
    const duck=this.bed.gain;
    duck.cancelScheduledValues(at);
    duck.setTargetAtTime(.44,at,.017);
    duck.setTargetAtTime(1,at+this.bank[sample].duration/rate+.04,.15);
    this.play('voice',sample,at,sample==='rest' ? .68 : 1,rate);
  }
  chime(kind,at) {
    if (kind==='popper') {
      for (const [note,delay] of flowerLift) this.play('effects','mallet',at+delay,.22,pitch(note));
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
      if (e.kind==='sleep' && e.id!==s.leader) {
        if (crossed(e.at+.68)) this.speak('rest',at);
        if (crossed(e.at+2.15)) this.speak('rest',at,.92);
        if (crossed(e.at+3.86)) this.speak('wake',at);
      }
    }
    if (this.mode==='halt' && crossed(s.frozenUntil-.9)) this.speak('go',at);
  }
  running(s,at) {
    const resting=s.effects.some(e=>e.kind==='sleep' && e.at+5>s.now);
    while (this.next*STEP<=s.now+.27) {
      const k=this.next++, due=Math.max(at,this.origin+k*STEP);
      const side=k%2 ? 'right' : 'left';
      this.play('steps',side,due,k%2 ? .38 : .45,1+(k%3)*.036);
      // All courses share the original recording. The old synthesized march
      // only covers an unavailable audio file or an unsupported MP3 decoder.
      if(!this.bg)march(k,(key,level,rate=1,delay=0)=>this.play('music',key,due+delay,level,rate));
      if (resting) this.call=Math.max(this.call,k+9);
      const i=k-this.call;
      if (count[i]) this.speak(count[i],due,[1,.99,1.03,1,1.04,1.02,.96][i]);
      if (i===count.length-1) this.call+=64;
    }
  }
  roomEffects(room,at){
    const a=room.activity;
    if(!a)return;
    const fresh=this.activityId!==a.serial;
    const before=fresh?a.start-.01:this.roomTime;
    const crossed=when=>when!=null && when>before && when<=room.time && room.time-when<.36;
    this.roomTime=room.time;
    this.activityId=a.serial;
    if(fresh && room.time-a.start<.3){
      this.play('effects','mallet',at,.13,pitch(72));
      this.play('effects','mallet',at+.12,.15,pitch(79));
    }
    if(crossed(a.finish)){
      const phrase=(a.kind==='hide'&&!a.winner)?[67,64]:[72,76,79];
      phrase.forEach((m,i)=>this.play('effects','mallet',at+.09*i,.19,pitch(m)));
    }
    if(a.kind==='balloon' && crossed(a.change?.at)){
      if(a.change.to<a.change.from)this.play('effects','bonk',at,.29,1.58);
      else this.play('effects','pluck',at,.25,pitch(81));
    }
    if(a.kind==='hide' && !a.done && crossed(a.probe?.at)){
      this.play('effects','pluck',at,.21,pitch(67));
      this.play('effects','pluck',at+.1,.16,pitch(63));
    }
    if(a.kind==='pillow')for(const shot of a.shots){
      if(crossed(shot.at))this.play('effects','shaker',at,.14,.75);
      if(crossed(shot.at+.42))this.play('effects','bonk',at,.29,shot.side==='yi'?1.18:.98);
    }
  }
  update(s) {
    if(s.hosted && !this.hosted){
      this.stop();
      this.hosted=true;
    }
    if(s.hosted && (!s.host?.ready || !s.source?.connected || s.paused)){
      if(this.mode || this.dialogue?.liveBusy)this.stop();
      return;
    }
    const talking=this.hosted && !!s.host?.mic;
    if(talking!==this.hostTalking){
      this.hostTalking=talking;
      this.hostMusic.gain.setTargetAtTime(talking ? .22 : 1,this.ctx.currentTime,.045);
    }
    if(s.lobby){
      // The Mac desk can check its soundtrack before the message panel
      // connects. Keep receipts, dialogue and activity sounds gated.
      const connected=!!s.source?.connected;
      if((!connected&&!this.standbyMusic)||s.paused){if(this.mode)this.stop();return;}
      if(this.mode!=='lobby'||this.roomRound!==s.round){
        this.stop();this.mode='lobby';this.cue=this.startCue;this.roomRound=s.round;
        this.roomBeat=-1;this.roomEvent=-1;this.activityId=undefined;this.roomTime=-1;
      }
      const room=s.lobby,at=this.ctx.currentTime+.02,beat=Math.floor(room.time/.49);
      if(connected && !s.trackOnly)this.roomEffects(room,at);
      if(beat!==this.roomBeat){
        const note=(s.trackOnly?warmup:roomTunes[room.activity?.kind]||roomTunes.balloon)[beat%16];
        if(note)this.play('music',room.activity?.kind==='hide'?'pluck':'keys',at,.16,pitch(note));
        if(beat%4===0)this.play('music','keys',at,.11,pitch([48,55,53,55][(beat/4)%4]));
        this.roomBeat=beat;
      }
      const cue=Math.max(room.hop?.at??-1,room.hello?.at??-1,room.receipt?.at??-1,room.voteReceipt?.at??-1);
      if(connected&&cue>this.roomEvent){this.roomEvent=cue;this.play('effects','mallet',at,.23,pitch(79));}
      this.dialogue?.update(s,at,{fresh:false,change:false,recent:[]});
      return;
    }
    if (s.paused) {
      if (this.mode) this.stop();
      return;
    }
    const at=this.ctx.currentTime+.009;
    const mode=s.photoUntil>s.now ? 'photo' : s.frozenUntil>s.now ? 'halt' : 'run';
    const seq=s.feed[0]?.seq || 0;
    const drift=at-s.now-this.origin;
    if (this.last!==undefined && (s.now<this.last || s.now-this.last>.75 || Math.abs(drift)>.55)) this.stop();
    const fresh=this.last===undefined;
    const change=this.mode!==mode;
    const starting=change && mode==='run' && this.cue===clipStart;
    if (change) {
      this.fade();
      this.origin=at-s.now;
      this.next=Math.ceil(s.now/STEP);
      this.mode=mode;
      if (mode==='run') this.startMusic(s,at);
    } else {
      this.origin+=drift*.14;
    }
    const recent=fresh ? [] : s.feed.filter(e=>e.seq>this.seq && e.until>s.now);
    if (!fresh) {
      if (mode==='photo' && change) this.chime('photo',at);
      if (mode!=='photo') {
        if (!starting && recent.some(e=>e.sound==='whistle')) {
          this.play('effects','whistle',at,.22);
          this.speak(mode==='halt'?'halt':'go',at+.21);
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
    this.dialogue?.update(s,at,{fresh,change,recent});
    this.seq=seq;
    this.last=s.now;
  }
}
