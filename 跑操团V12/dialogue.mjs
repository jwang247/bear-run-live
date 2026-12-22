import { ROUND } from './game.mjs';
import { captionParts } from './dialogue-caption.mjs';

// The stage supplies only the approved reply and its optional decoded clip.
// Dynamic speech shares the existing voice bus, music ducking and audio clock.
export class Dialogue {
  constructor(audio){
    this.audio=audio;
    this.ctx=audio.ctx;
    this.volume=this.ctx.createGain();
    this.volume.connect(audio.channels.voice);
    this.level=88;
    this.volume.gain.value=this.level/100;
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
  }
  cut(){
    const active=this.active;
    if(!active) return;
    const now=this.ctx.currentTime;
    if(active.gain && now<active.end+.18){
      active.gain.gain.setTargetAtTime(0,now,.006);
      active.source.stop(now+.028);
      const music=this.audio.bed.gain;
      music.cancelScheduledValues(now);
      music.setTargetAtTime(1,now,.12);
    }
    this.active=null;
  }
  get liveBusy(){
    return Boolean(this.active?.kind && this.ctx.currentTime<this.active.end);
  }
  get voiceGap(){
    const now=this.ctx.currentTime,w=this.liveWindow;
    if(!w || now-w.at>1.2)return 0;
    return Math.max(0,w.roundEnd-now-.2);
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
  offerLive({speaker,text,buffer,kind,seconds,fact,thanks,welcome,duet=false,room=false}={}){
    const now=this.ctx.currentTime, window=this.liveWindow;
    const presenter=speaker==='主持人' && kind==='local' && duet===true && !thanks && !welcome && !fact;
    if(this.liveBusy || !this.level || this.audio.voiceMuted || this.audio.mode!==(room?'lobby':'run') ||
       !window || now-window.at>1.2 || (this.ctx.state && this.ctx.state!=='running') ||
       (!presenter && !['一二','布布'].includes(speaker)) || !['ai','local'].includes(kind) ||
       typeof text!=='string' || !text.trim() || text.length>48) return false;
    text=text.trim();
    const at=now+.05;
    // Never defer a reply until after a count or replay it in the next round.
    // A caption alone leaves the cue and its music automation untouched.
    const voiced=Number.isFinite(buffer?.duration) && buffer.duration>0 &&
      at>=.12 && at+buffer.duration<=window.roundEnd;
    if(presenter && !voiced)return false;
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
    let gain=null,source=null;
    if(voiced){
      source=this.ctx.createBufferSource();
      try { source.buffer=buffer; } catch { return false; }
      gain=this.ctx.createGain();
      source.connect(gain);
      gain.connect(this.volume);
      source.start(at);
    }
    const reply={kind,at,end,gain,source,lines,photo:false,room,duet:kind==='local' && duet===true,welcome:kind==='local' && welcome===true,
      thanks:kind==='local' && thanks===true, fact:kind==='local' && !buffer ? fact : undefined};
    if(!voiced){
      // Keep an unvoiced answer on screen without silencing the bears.
      this.overlay=reply;
      return true;
    }
    this.overlay=null;
    if(this.active?.end>now) this.cut();
    this.duck(at,end);
    this.active=reply;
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
        if(active.duet)caption.duet=true;
        // Fade only at the start and end of the full reply.
        return {...caption,kind,...(active.thanks?{thanks:true}:active.welcome?{welcome:true}:{}),progress:(now-at)/(end-at)};
      }
    }
    return null;
  }
  update(s,at){
    const lobby=this.audio.mode==='lobby';
    if(!this.level || this.audio.voiceMuted || s.paused || !s.source?.connected ||
       !s.host?.ready || (!lobby && this.audio.mode!=='run')){
      this.reset();
      return;
    }
    const now=this.ctx.currentTime;
    if(this.active && now>=this.active.end+.14)this.active=null;
    if(this.overlay && now>=this.overlay.end)this.overlay=null;
    // Only a live reply can open the mic. The race and the photo may
    // interrupt a reply, but no audio survives a phase change.
    this.liveWindow={at,roundEnd:at+(lobby?(s.lobby?.remaining??30):ROUND-s.elapsed)-.16,
      seconds:Math.max(0,Math.ceil(ROUND-s.elapsed)),count:s.players.length,
      lap:Math.floor(s.distance)+1,jumps:s.jumpsThisRound??0};
  }
}
