import { ROUND, STEP_SECONDS } from './game.mjs';
import { exchanges } from './dialogue-lines.mjs';
import { captionParts } from './dialogue-caption.mjs';

const byScene=new Map();
for(const item of exchanges){
  if(!byScene.has(item.scene)) byScene.set(item.scene,[]);
  byScene.get(item.scene).push(item.lines);
}
const gap=.26;
const giftScenes=new Set(['heart','beer','candy','rose','wand','popper','love']);
const duration=lines=>lines[0].duration+gap+lines[1].duration;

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
    this.bags=new Map();
    this.lastScene=new Map();
    this.previous=new Map();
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
    this.liveWindow=null;
    this.roomSerial=undefined;
    this.nextRoomAt=Infinity;
    this.roomTurns=0;
    this.pending=null;
    this.readyAt=undefined;
    this.lastStart=-Infinity;
    this.lastEnd=-Infinity;
    this.lap=undefined;
    this.finishing=false;
  }
  cut(before=Infinity){
    const active=this.active;
    if(!active) return;
    const now=this.ctx.currentTime;
    if(active.gain && now<active.end+.18){
      active.gain.gain.setTargetAtTime(0,now,.006);
      for(const source of active.sources) source.stop(Math.min(now+.028,before));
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
    if(!this.active?.kind) return;
    this.cut();
    this.lastEnd=Math.min(this.lastEnd,this.ctx.currentTime);
    this.readyAt=Math.min(this.readyAt,this.lastEnd+2.4);
  }
  duck(at,end){
    const bed=this.audio.bed.gain;
    bed.cancelScheduledValues(at-.04);
    bed.setTargetAtTime(.32,at-.04,.025);
    bed.setTargetAtTime(1,end+.08,.20);
  }
  offerLive({speaker,text,buffer,kind,seconds,fact,thanks,welcome,room=false}={}){
    const now=this.ctx.currentTime, window=this.liveWindow;
    if(this.liveBusy || !this.level || this.audio.voiceMuted || this.audio.mode!==(room?'lobby':'run') || (room && kind!=='local') ||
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
    if(this.active?.end>now) this.cut();
    if(gain) this.duck(at,end);
    this.active={kind,at,end,gain,sources,lines,photo:false,room,welcome:kind==='local' && welcome===true,thanks:kind==='local' && thanks===true,
      fact:kind==='local' && !buffer ? fact : undefined};
    this.lastStart=at;
    this.lastEnd=end;
    this.readyAt=end+6;
    this.pending=null;
    return true;
  }
  caption(){
    if(!this.active || !this.level) return null;
    const now=this.ctx.currentTime;
    for(const line of this.active.lines){
      if(now>=line.at && now<line.until){
        const {kind,at,end,photo}=this.active;
        let text=line.text;
        // Use the same snapshot as the HUD, including when a gift arrives
        // while the count is on screen. Never freeze a countdown in a caption.
        if(this.active.fact==='time' && this.liveWindow)
          text='距合影还有'+this.liveWindow.seconds+'秒';
        if(this.active.fact==='count' && this.liveWindow)
          text='本场观众入队'+this.liveWindow.count+'人';
        if(this.active.fact==='lapCount' && this.liveWindow)
          text='现在跑到第'+this.liveWindow.lap+'圈啦！';
        if(this.active.fact==='jumpCount' && this.liveWindow)
          text='本场小熊跳了'+this.liveWindow.jumps+'次';
        const caption={speaker:line.speaker,text,photo};
        if(this.active.room)caption.room=true;
        if(line.gesture)Object.assign(caption,{gesture:line.gesture,ambient:true});
        // Fade only at the start/end of the full reply, never between phrases.
        if(kind) return {...caption,kind,...(this.active.thanks?{thanks:true}:this.active.welcome?{welcome:true}:{}),progress:(now-at)/(end-at)};
        return {...caption,progress:(now-line.at)/(line.until-line.at)};
      }
    }
    return null;
  }
  peek(scene){
    let bag=this.bags.get(scene);
    if(!bag?.length){
      bag=[...byScene.get(scene)];
      for(let i=bag.length-1;i>0;i--){
        const j=Math.floor(Math.random()*(i+1));
        [bag[i],bag[j]]=[bag[j],bag[i]];
      }
      const last=bag.length-1;
      if(last>0 && bag[last]===this.previous.get(scene)) [bag[0],bag[last]]=[bag[last],bag[0]];
      this.bags.set(scene,bag);
    }
    // A shared recording may be tagged with two scenes. Respect the same
    // ten-minute gap across scenes, reconnects, and race boundaries.
    const now=this.ctx.currentTime;
    const eligible=pair=>pair.every(line=>now-(this.playedAt.get(line.offset)??-Infinity)>=600);
    let i=bag.findLastIndex(eligible);
    if(i<0){
      const available=byScene.get(scene).filter(eligible);
      if(!available.length)return null;
      bag.push(available[Math.floor(Math.random()*available.length)]);
      i=bag.length-1;
    }
    const last=bag.length-1;
    [bag[i],bag[last]]=[bag[last],bag[i]];
    return bag[last];
  }
  offer(scene,priority,now,after,lifetime){
    if(!byScene.has(scene)) return;
    if(this.pending && this.pending.priority>priority && this.pending.expires>now) return;
    if(now-(this.lastScene.get(scene)??-Infinity)<(byScene.get(scene).length===1?38:9)) return;
    this.pending={scene,priority,after:now+after,expires:now+lifetime};
  }
  play(scene,at,photo){
    this.playCount++;
    const pair=this.bags.get(scene).pop();
    this.previous.set(scene,pair);
    this.lastScene.set(scene,at);
    const gain=this.ctx.createGain(), sources=[], lines=[];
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
    this.active={scene,gain,lines,sources,end,photo,room:scene.startsWith('lobby-')};
    this.lastStart=at;
    this.lastEnd=end;
    this.readyAt=end+9+Math.random()*5;
    this.pending=null;
  }
  roomTalk(s,at){
    const r=s.lobby,a=r?.activity;
    this.liveWindow=r && s.source?.connected && !s.paused ?
      {at,voiceEnd:at+30,roundEnd:at+30}:null;
    if(!this.liveWindow){this.reset();return;}
    const now=this.ctx.currentTime;
    if(this.active && now>=this.active.end+.14)this.active=null;
    // Spontaneous dialogue belongs to this one mini-game. Only the
    // independent live thank-you channel may finish across a room activity.
    const fresh=this.roomSerial!==a?.serial;
    const priority=s.commentary?.room || r.hello || r.receipt;
    if(this.active?.room && !this.active.kind && (fresh || !a || a.done || priority)){
      this.cut();
      this.lastEnd=now;
    }
    if(fresh){
      this.roomSerial=a?.serial;
      this.nextRoomAt=at+1.15+Math.random()*1.05;
      this.roomTurns=0;
    }
    if(!a || !this.buffer || a.done || this.roomTurns>=2 || this.active ||
      at<this.nextRoomAt || at<this.lastEnd+1.6 || at<this.audio.voiceUntil+.2 ||
      priority || a.feedback || r.voteReceipt || r.hop)return;
    const scene='lobby-'+a.kind;
    if(!byScene.has(scene))return;
    const pair=this.peek(scene);
    // No queued lines at reveal, a forced departure, or the room timeout.
    if(!pair || Math.min(a.end,180)-r.time<duration(pair)+.45){
      this.nextRoomAt=Infinity;
      return;
    }
    this.play(scene,at+.08,false);
    this.roomTurns++;
    this.nextRoomAt=at+14+Math.random()*4.5;
  }
  update(s,at,{fresh,change,recent}){
    if(!this.level || this.audio.voiceMuted || s.source?.connected===false){
      if(this.readyAt!==undefined || this.liveWindow) this.reset();
      return;
    }
    if(this.audio.mode==='lobby'){
      this.roomTalk(s,at);
      return;
    }
    const mode=this.audio.mode, lap=Math.floor(s.distance);
    const sleeping=s.effects.find(e=>e.kind==='sleep' && e.id!==s.leader);
    const callAt=this.audio.origin+this.audio.call*STEP_SECONDS;
    const n=Math.max(0,Math.ceil((s.elapsed-20)/25));
    const showIn=s.auto && s.players.length && n%3!==2 ? 20+n*25-s.elapsed : Infinity;
    this.liveWindow=mode==='run' && s.source?.connected===true && !s.paused ? {
      at,roundEnd:at+ROUND-s.elapsed-.16,
      seconds:Math.max(0,Math.ceil(ROUND-s.elapsed)),count:s.players.length,lap:lap+1,jumps:s.jumpsThisRound??0,
      voiceEnd:sleeping && s.now<sleeping.at+5 ? at : Math.min(callAt-.38,at+showIn-.2),
    } : null;
    if(this.liveBusy){
      if(!this.liveWindow) this.cancelLive();
      else { this.lap=lap; return; }
    }else if(this.active?.kind) this.active=null;
    if(!this.buffer) return;
    if(mode==='halt') return;
    if(this.readyAt===undefined){
      this.readyAt=at+2.4;
      this.lap=lap;
      if(mode==='photo'){
        if(!fresh && change) this.offer('photo',6,at,.72,2);
      }else if(s.elapsed<6) this.offer('start',2,at,1.7,14);
    }
    if(this.pending && at>this.pending.expires) this.pending=null;
    if(mode==='run'){
      if(lap>this.lap) this.offer('lap',1,at,.25,5);
      this.lap=lap;
      if(s.elapsed>=ROUND-12 && !this.finishing){
        this.finishing=true;
        this.offer('finish',3,at,0,6);
      }
      if(sleeping && this.audio.last<sleeping.at+5 && s.now>=sleeping.at+5)
        this.offer('wake',3,at,.15,4);
      for(const event of [...recent].reverse()){
        if(event.sound==='weather') this.offer(s.weather,2,at,.47,8);
        if(!s.liveReplies && giftScenes.has(event.sound)){
          const scene=event.sound==='love' && event.message.endsWith('牵手跑！')?'pair':event.sound;
          this.offer(scene,5,at,.36,scene==='popper'?3:5);
        }
      }
      // Leave room around snores, wake-up, the whistle and the full count.
      if(sleeping && s.now<sleeping.at+5) return;
      if(!this.pending && at>=this.readyAt && s.elapsed<ROUND-12)
        this.offer('chat',0,at,0,6);
    }
    const job=this.pending;
    if(!job || at<job.after || at<this.audio.voiceUntil+.24) return;
    if(at<this.lastEnd+(job.priority>=5?1.6:4) || at<this.lastStart+(job.priority>=5?6.4:10)) return;
    const pair=this.peek(job.scene);
    if(!pair){
      this.pending=null;
      this.readyAt=Math.max(this.readyAt||0,at+2);
      return;
    }
    const length=duration(pair);
    if(mode==='photo'){
      if(job.scene!=='photo' || s.photoUntil-s.now<length+.4) return;
    }else{
      if(callAt-at<length+.48 || ROUND-s.elapsed<length+.4) return;
      // The built-in auto show can stop the song or send a runner to sleep.
      if(showIn<length+.2) return;
    }
    this.play(job.scene,at+.08,mode==='photo');
  }
}
