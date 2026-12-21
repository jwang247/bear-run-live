import { ROUND, STEP_SECONDS } from './game.mjs';
import { exchanges, bridges } from './dialogue-lines.mjs';
import { captionParts } from './dialogue-caption.mjs';

const byScene=new Map();
for(const item of exchanges){
  if(!byScene.has(item.scene)) byScene.set(item.scene,[]);
  byScene.get(item.scene).push(item.lines);
}
const gap=.26;
const giftScenes=new Set(['heart','beer','candy','rose','wand','popper','love']);
const duration=lines=>lines.reduce((t,l)=>t+l.duration+gap,-gap);
// The next start is tied to the previous audible end, never to the caption timer.
// Leave headroom for 100 ms snapshots, Web Audio scheduling and WAV padding.
const breathe=()=>1.32+Math.random()*.64;
const lead=.055, edge=.14;

// The stage supplies only the approved reply and its optional decoded clip.
// Dynamic speech shares the existing voice bus, music ducking and audio clock.
export class Dialogue {
  constructor(audio,buffer){
    this.audio=audio;
    this.ctx=audio.ctx;
    this.buffer=buffer;
    this.volume=this.ctx.createGain();
    this.volume.connect(audio.channels.voice);
    this.level=88;
    this.playCount=0;
    this.volume.gain.value=this.level/100;
    this.lastScene=new Map();
    this.lastSoundEnd=this.ctx.currentTime;
    this.bridgeTimes=new Map();
    this.playedAt=new Map();
    this.reset();
  }
  setVolume(value){
    this.level=Math.max(0,Math.min(100,Number(value)||0));
    this.volume.gain.setTargetAtTime(this.level/100,this.ctx.currentTime,.015);
    if(!this.level) this.reset();
  }
  reset(){
    this.cut();
    this.overlay=null;
    this.liveWindow=null;
    this.roomSerial=undefined;
    this.pending=null;
    const now=this.ctx.currentTime;
    // Preserve the silence already spent on the far side of a scene change.
    this.lastSoundEnd=Math.min(now,this.lastSoundEnd);
    this.readyAt=Math.min(now+.85,this.lastSoundEnd+1.9);
    this.lap=undefined;
    this.finishing=false;
    this.photoPlayed=false;
  }
  noteVoice(end){
    this.lastSoundEnd=end;
    this.readyAt=end+breathe();
  }
  cut(before=Infinity){
    const active=this.active;
    if(!active) return;
    const now=this.ctx.currentTime;
    if(active.gain && now<active.end+.18){
      active.gain.gain.setTargetAtTime(0,now,.006);
      for(const source of active.sources) source.stop(Math.min(now+.028,before));
      if(active.end>now){
        // A gift or a new scene can preempt even the first scheduled syllable.
        this.noteVoice(now<=active.at+.06 ? active.before : Math.min(active.end,now+.028,before));
      }
      const music=this.audio.bed.gain;
      music.cancelScheduledValues(now);
      music.setTargetAtTime(1,now,.12);
    }
    this.active=null;
  }
  yieldToCue(at){
    if(this.active?.gain && this.active.end>at-.04) this.cut(at);
  }
  get liveBusy(){
    return Boolean(this.active?.kind && this.ctx.currentTime<this.active.end);
  }
  get voiceGap(){
    const now=this.ctx.currentTime,w=this.liveWindow;
    if(!w || now-w.at>1.2 || now<this.audio.voiceUntil+.12)return 0;
    return Math.max(0,Math.min(w.voiceEnd,w.roundEnd)-now-.2);
  }
  cancelLive(){
    this.overlay=null;
    if(this.active?.kind) this.cut();
  }
  duck(at,end){
    const bed=this.audio.bed.gain;
    bed.cancelScheduledValues(at-.04);
    bed.setTargetAtTime(.32,at-.04,.025);
    bed.setTargetAtTime(1,end+.08,.20);
  }
  offerLive({speaker,text,buffer,kind,seconds,fact,thanks,welcome,room=false}={}){
    const now=this.ctx.currentTime, window=this.liveWindow;
    if(this.liveBusy || !this.level || this.audio.voiceMuted || this.audio.mode!==(room?'lobby':'run') || (room && kind!=='local' && !window?.singleChat) ||
       !window || now-window.at>1.2 || (this.ctx.state && this.ctx.state!=='running') ||
       !['一二','布布'].includes(speaker) || !['ai','local'].includes(kind) ||
       typeof text!=='string' || !text.trim() || text.length>48) return false;
    text=text.trim();
    const at=now+.05;
    // Never defer a reply until after a count or replay it in the next round.
    // A caption alone leaves the cue and its music automation untouched.
    const voiced=Number.isFinite(buffer?.duration) && buffer.duration>0 &&
      at>=this.audio.voiceUntil+.12 && at+buffer.duration<=window.voiceEnd;
    const reading=Number.isFinite(seconds) && seconds>0 ? seconds : Math.max(2.4,text.length/4.8);
    const end=at+(voiced ? buffer.duration : Math.min(16,reading));
    if(end>window.roundEnd) return false;
    const lines=[];
    let offset=0;
    for(const part of captionParts(text)){
      const from=at+(end-at)*offset/text.length;
      offset+=part.length;
      lines.push({speaker,text:part,at:from,until:offset===text.length ? end : at+(end-at)*offset/text.length});
    }
    let gain=null;
    const sources=[];
    if(voiced){
      const source=this.ctx.createBufferSource();
      try { source.buffer=buffer; } catch { return false; }
      gain=this.ctx.createGain();
      source.connect(gain);
      gain.connect(this.volume);
      source.start(at);
      sources.push(source);
    }
    const reply={kind,at,end,gain,sources,lines,photo:false,room,welcome:kind==='local' && welcome===true,
      thanks:kind==='local' && thanks===true, fact:kind==='local' && !buffer ? fact : undefined};
    if(!voiced){
      // Keep an unvoiced answer on screen without silencing the bears.
      this.overlay=reply;
      return true;
    }
    this.overlay=null;
    if(this.active?.end>now) this.cut();
    this.duck(at,end);
    this.active={...reply,before:this.lastSoundEnd};
    this.noteVoice(end);
    this.pending=null;
    return true;
  }
  caption(){
    if(!this.level) return null;
    const now=this.ctx.currentTime;
    const active=this.overlay && now>=this.overlay.at && now<this.overlay.end ? this.overlay : this.active;
    if(!active)return null;
    for(const line of active.lines){
      if(now>=line.at && now<line.until){
        const {kind,at,end,photo}=active;
        let text=line.text;
        // Use the same snapshot as the HUD, including when a gift arrives
        // while the count is on screen. Never freeze a countdown in a caption.
        if(active.fact==='time' && this.liveWindow)
          text='距合影还有'+this.liveWindow.seconds+'秒';
        if(active.fact==='count' && this.liveWindow)
          text='本场观众入队'+this.liveWindow.count+'人';
        if(active.fact==='lapCount' && this.liveWindow)
          text='现在跑到第'+this.liveWindow.lap+'圈啦！';
        if(active.fact==='jumpCount' && this.liveWindow)
          text='本场小熊跳了'+this.liveWindow.jumps+'次';
        const caption={speaker:line.speaker,text,photo};
        if(active.room)caption.room=true;
        if(line.gesture)Object.assign(caption,{gesture:line.gesture,ambient:true});
        // Fade only at the start/end of the full reply, never between phrases.
        if(kind) return {...caption,kind,...(active.thanks?{thanks:true}:active.welcome?{welcome:true}:{}),progress:(now-at)/(end-at)};
        return {...caption,progress:(now-line.at)/(line.until-line.at)};
      }
    }
    return null;
  }
  pick(scene,space,now){
    // Use every eligible exchange before recycling the oldest. Requiring a
    // fixed ten-minute cooldown would starve a long, quiet race.
    const options=byScene.get(scene)?.filter(pair=>duration(pair)<=space);
    if(!options?.length)return null;
    const age=pair=>Math.max(...pair.map(l=>this.playedAt.get(l.offset)??-Infinity));
    let available=options.filter(pair=>now-age(pair)>=600);
    if(!available.length){
      const oldest=Math.min(...options.map(age));
      if(now-oldest<38)return null;
      available=options.filter(pair=>age(pair)===oldest);
    }
    return available[Math.floor(Math.random()*available.length)];
  }
  shortLine(space){
    const options=bridges.filter(l=>l.duration<=space);
    if(!options.length)return null;
    const used=l=>this.bridgeTimes.get(l.offset)??-Infinity;
    const oldest=Math.min(...options.map(used));
    const same=options.filter(l=>used(l)===oldest);
    const other=same.filter(l=>l.speaker!==this.lastSpeaker);
    const pool=other.length?other:same;
    return pool[Math.floor(Math.random()*pool.length)];
  }
  offer(scene,priority,now,after,lifetime){
    if(!byScene.has(scene))return;
    if(this.pending && this.pending.priority>priority && this.pending.expires>now)return;
    if(now-(this.lastScene.get(scene)??-Infinity)<(byScene.get(scene).length===1?38:9))return;
    this.pending={scene,priority,after:now+after,expires:now+lifetime};
  }
  play(scene,pair,at,room,photo){
    if(scene==='bridge')this.bridgeTimes.set(pair[0].offset,at);
    else {this.playCount++;this.lastScene.set(scene,at);}
    const gain=this.ctx.createGain(),sources=[],lines=[];
    gain.connect(this.volume);
    let pos=at;
    for(const line of pair){
      this.playedAt.set(line.offset,at);
      const node=this.ctx.createBufferSource();
      node.buffer=this.buffer;
      node.connect(gain);
      node.start(pos,line.offset,line.duration);
      sources.push(node);
      lines.push({...line,at:pos-.045,until:pos+line.duration+.14});
      pos+=line.duration+gap;
    }
    const end=pos-gap;
    this.duck(at,end);
    this.active={scene,gain,lines,sources,at,end,photo,room,before:this.lastSoundEnd};
    this.lastSpeaker=pair.at(-1).speaker;
    this.noteVoice(end);
  }
  schedule(at,space,scene,{room=false,photo=false,urgent=false,waiting=false}={}){
    const now=this.ctx.currentTime;
    if(this.audio.hosted || !this.buffer || this.active?.end>now || at<this.audio.voiceUntil+.12)return;
    const quiet=at-this.lastSoundEnd;
    const start=at+lead;
    const budget=space-lead-edge;
    if(budget<=0)return;
    const due=at>=this.readyAt || (urgent && quiet>=.7);
    // A short remark fits before the count, the shutter, or the next game
    // when a whole exchange would be cut in half. Start early near the edge.
    if(!due && !(budget<1.65 && quiet>=.78))return;
    if(waiting && quiet<1.96 && budget>=1.65)return;
    const pair=due&&scene ? this.pick(scene,budget,now) : null;
    if(pair){
      this.play(scene,pair,start,room,photo);
      return true;
    }
    const line=this.shortLine(budget);
    if(line)this.play('bridge',[line],start,room,photo);
    return false;
  }
  roomTalk(s,at){
    const r=s.lobby,a=r?.activity;
    this.liveWindow=r && s.source?.connected && !s.paused ?
      {at,voiceEnd:at+30,roundEnd:at+30}:null;
    if(!this.liveWindow){this.reset();return;}
    const fresh=this.roomSerial!==a?.serial;
    if(this.active?.room && !this.active.kind && this.active.scene!=='bridge' &&
       (fresh || !a || a.done)){
      // The final caption can outlive its sound by 140 ms. Drop it when the
      // scene changes, without issuing a second stop on completed audio.
      if(this.active.end<=this.ctx.currentTime)this.active=null;
      else this.cut();
    }
    this.roomSerial=a?.serial;
    if(this.liveBusy)return;
    const time=r.time??0;
    const left=180-time;
    const waiting=Boolean(s.commentary?.room||r.hello||r.receipt||a?.feedback||r.voteReceipt||r.hop);
    // Reveal screens can take 3.6 seconds. General lines are not tied to a
    // winner or choice and may finish across the next activity boundary.
    const scene=a&&!a.done?'lobby-'+a.kind:null;
    const available=scene?Math.min(left,a.end-time):left;
    this.schedule(at,available<1.1?left:available,available<1.1?null:scene,{room:true,waiting});
  }
  update(s,at,{fresh,change,recent=[]}={}){
    const hosted=this.audio.hosted || s.hosted;
    if(!this.level || this.audio.voiceMuted || s.paused || s.source?.connected===false ||
        (hosted && (!s.source?.connected || s.host?.mic))){
      this.reset();
      return;
    }
    const now=this.ctx.currentTime;
    if(this.active && now>=this.active.end+.14)this.active=null;
    if(this.overlay && now>=this.overlay.end)this.overlay=null;
    if(this.audio.voiceUntil>this.lastSoundEnd)this.noteVoice(this.audio.voiceUntil);
    // Hosted shows only play viewer-triggered lines. A timer, new lap,
    // pose, room activity or approaching finish never opens the mic.
    if(hosted){
      const lobby=this.audio.mode==='lobby';
      if(!lobby && this.audio.mode!=='run'){this.reset();return;}
      const end=at+(lobby ? 30 : ROUND-s.elapsed-.16);
      this.liveWindow={at,voiceEnd:end,roundEnd:end,singleChat:!!s.trackOnly,
        seconds:Math.max(0,Math.ceil(ROUND-s.elapsed)),count:s.players.length,
        lap:Math.floor(s.distance)+1,jumps:s.jumpsThisRound??0};
      return;
    }
    if(this.audio.mode==='lobby'){this.roomTalk(s,at);return;}
    const mode=this.audio.mode,lap=Math.floor(s.distance);
    const sleeping=s.effects.find(e=>e.kind==='sleep' && e.id!==s.leader);
    const callAt=this.audio.origin+this.audio.call*STEP_SECONDS;
    const n=Math.max(0,Math.ceil((s.elapsed-20)/25));
    const showIn=s.auto && s.players.length && n%3!==2 ? 20+n*25-s.elapsed : Infinity;
    this.liveWindow=mode==='run' && s.source?.connected===true ? {
      at,roundEnd:at+ROUND-s.elapsed-.16,
      seconds:Math.max(0,Math.ceil(ROUND-s.elapsed)),count:s.players.length,lap:lap+1,jumps:s.jumpsThisRound??0,
      voiceEnd:sleeping && s.now<sleeping.at+5 ? at : Math.min(callAt-.38,at+showIn-.2),
    } : null;
    if(this.liveBusy){
      if(!this.liveWindow)this.cancelLive();
      else {this.lap=lap;return;}
    }
    if(mode==='photo'){
      if(this.schedule(at,s.photoUntil-s.now,this.photoPlayed?null:'photo',{photo:true}))this.photoPlayed=true;
      return;
    }
    if(mode==='halt'){
      this.schedule(at,s.frozenUntil-s.now-.9,null);
      return;
    }
    if(mode!=='run')return;
    if(this.lap===undefined && s.elapsed<5)this.offer('start',2,at,0,6);
    if(this.pending && at>this.pending.expires)this.pending=null;
    if(lap>this.lap)this.offer('lap',1,at,.2,5);
    this.lap=lap;
    if(s.elapsed>=ROUND-12 && !this.finishing){
      this.finishing=true;
      this.offer('finish',3,at,0,9);
    }
    if(sleeping && this.audio.last<sleeping.at+5 && s.now>=sleeping.at+5)this.offer('wake',3,at,.15,4);
    for(const event of [...recent].reverse()){
      if(event.sound==='weather')this.offer(s.weather,2,at,.35,8);
      if(!s.liveReplies && giftScenes.has(event.sound)){
        const scene=event.sound==='love' && event.message.endsWith('牵手跑！')?'pair':event.sound;
        this.offer(scene,5,at,.3,5);
      }
    }
    if(sleeping && s.now<sleeping.at+5)return;
    const job=this.pending && at>=this.pending.after ? this.pending : null;
    const space=Math.min(callAt-at-.24,ROUND-s.elapsed,showIn);
    if(this.schedule(at,space,job?.scene??'chat',{urgent:job?.priority>=5}) && job)this.pending=null;
  }
}
