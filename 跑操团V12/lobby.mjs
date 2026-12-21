import {HostSession,POLL_AT,POLL_FOR} from './host.mjs';
import {TrackActivity} from './track-activity.mjs';
import {CoachEvents} from './coach-events.mjs';
import {Game,WARMUP,ROUND,PHOTO,JUMP_SECONDS,JUMP_TEXT} from './gameplay/game.mjs';
import {nextVenue,venueFor} from './gameplay/venues.mjs';

export {WARMUP};
const ignored=reason=>({ok:true,ignored:reason});

// "lobby" is the pre-start phase in the desk and renderer protocol.
// It uses the racecourse and a separate warm-up clock. Gift durations and
// the race clock stay frozen until warm-up ends.
export class LobbyGame extends Game {
  constructor({preview=false,random=Math.random,runningOrder}={}){
    super({runningOrder});
    this.preview=preview===true;
    this.hosted=true;
    this.trackOnly=true;
    this.host=new HostSession(this);
    this.coach=new CoachEvents(this);
    this.activities=new TrackActivity();
    this.random=random;
    // Send the same shuffle to the desk and every renderer, even after reconnects.
    this.companionSeed=Math.floor(Math.random()*0x100000000);
    this.prepareTrack();
  }
  prepareTrack(){
    this.coachDrinkUntil=0;
    this.activities.reset();
    this.venue=nextVenue(this.venue,this.random);
    this.trackShape=this.random()<.5?'oval':'square';
    this.weatherMode='auto';
    this.updateSky();
    this.lobby={time:0,hop:null,remaining:WARMUP};
    this.feed=[];
  }
  get phase(){return this.lobby?'lobby':this.photo?'photo':'race';}
  feedback(text,options){this.host.say(text,options);}
  roomInfo(){
    return {phase:this.phase,round:this.round,trackOnly:true,venue:this.venue,trackShape:this.trackShape};
  }
  updateSky(){
    if(this.weatherMode!=='auto')return super.updateSky();
    this.weather=venueFor(this.venue).sky;
  }
  event(value){
    if(value!=='photo')return {ok:false,reason:'disabled'};
    const result=super.event(value);
    if(result.ok){
      Object.assign(this.album,{venue:this.venue,trackShape:this.trackShape});
      this.host.resetDisplay();
    }
    return result;
  }
  #start(){
    this.host.resetDisplay();
    this.weatherMode='auto';
    this.updateSky();
    this.lobby=null;
    this.feed=[];
    this.note('出发啦，去'+venueFor(this.venue).name+'！','whistle',2.6);
  }
  dispatch(cmd){
    if(cmd?.type==='auto')return {ok:false,reason:'disabled'};
    if(this.lobby && cmd?.type==='event')return {ok:false,reason:'lobby'};
    if(this.lobby && cmd?.type==='chat' && cmd.text!==JUMP_TEXT)return ignored('race_only');
    return super.dispatch(cmd);
  }
  jumpOnce(){
    if(!this.lobby)return super.jumpOnce();
    if(this.paused)return ignored('jump_unavailable');
    const r=this.lobby;
    if(r.hop && r.time<r.hop.at+JUMP_SECONDS)return ignored('jump_busy');
    r.hop={at:r.time,white:true};
    return {ok:true,message:'起跑线热身跳'};
  }
  newRound(){
    this.host.next();
    super.newRound();
    this.prepareTrack();
  }
  tick(seconds){
    if(this.paused||!this.host.ready||!Number.isFinite(seconds)||seconds<=0)return;
    const r=this.lobby;
    // Never spend a late frame on newly unlocked effects or a fresh warm-up.
    const limit=r?r.remaining:this.photo?this.photoUntil-this.now:ROUND-this.elapsed+PHOTO;
    const dt=Math.min(seconds,limit);
    if(!r){
      // Split at the vote boundaries so a late frame applies the winning speed
      // only to the distance actually covered after the vote.
      let remaining=dt;
      const step=part=>{
        this.host.tick(part);
        this.coach.tick(part);
        super.tick(part);
        remaining-=part;
      };
      for(const mark of [POLL_AT,POLL_AT+POLL_FOR]){
        const until=mark-this.elapsed;
        if(this.photo||until<=1e-8||until>remaining+1e-8)continue;
        step(Math.min(until,remaining));
        if(mark===POLL_AT)this.host.startVote();
        else this.host.finishVote();
      }
      if(remaining>0)step(remaining);
      return;
    }
    this.host.tick(dt);
    this.coach.tick(dt);
    r.time+=dt;
    r.remaining=Math.max(0,WARMUP-r.time);
    if(r.remaining<=1e-8){this.#start();return;}
    if(r.hop && r.time>=r.hop.at+JUMP_SECONDS)r.hop=null;
  }
  snapshot(){
    return {...super.snapshot(),...this.roomInfo(),hosted:true,host:this.host.snapshot(),coach:this.coach.snapshot(),
      activity:this.activities.view(this),coachDrinkUntil:this.coachDrinkUntil,companionSeed:this.companionSeed,
      lobby:this.lobby?{...this.lobby}:null};
  }
}
