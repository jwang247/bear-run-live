import {HostSession} from './host.mjs';
import {CoachEvents} from './coach-events.mjs';
import {Game,ROUND,PHOTO,JUMP_SECONDS,JUMP_TEXT} from './gameplay/game.mjs';
import {nextVenue,venueFor} from './gameplay/venues.mjs';

const ignored=reason=>({ok:true,ignored:reason});

// "lobby" is the pre-start phase in the desk and renderer protocol.
// It uses the racecourse and a separate warm-up clock. Gift durations and
// the race clock stay frozen until the host gives the start signal.
export class LobbyGame extends Game {
  constructor({preview=false,random=Math.random,runningOrder}={}){
    super({runningOrder});
    this.preview=preview===true;
    this.hosted=true;
    this.trackOnly=true;
    this.host=new HostSession(this);
    this.coach=new CoachEvents(this);
    this.random=random;
    this.prepareTrack();
  }
  prepareTrack(){
    this.venue=nextVenue(this.venue,this.random);
    this.trackShape=this.random()<.5?'oval':'square';
    this.weatherMode='auto';
    this.updateSky();
    this.lobby={time:0,hop:null};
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
  depart(reason){
    if(!this.lobby||this.paused)return {ok:false,reason:'stale'};
    if(reason!=='host'||!this.host.ready)return {ok:false,reason:'host_required'};
    this.host.resetDisplay();
    this.weatherMode='auto';
    this.updateSky();
    this.lobby=null;
    this.feed=[];
    this.note('出发啦，去'+venueFor(this.venue).name+'！','whistle',2.6);
    return {ok:true,started:true};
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
    if(this.paused||!Number.isFinite(seconds)||seconds<=0)return;
    this.host.tick(seconds);
    this.coach.tick(seconds);
    const r=this.lobby;
    if(!r){
      // A long tick must stop at the next start line, even after sleep.
      const untilStart=this.photo?this.photoUntil-this.now:ROUND-this.elapsed+PHOTO;
      super.tick(Math.min(seconds,untilStart));
      return;
    }
    r.time+=seconds;
    if(r.hop && r.time>=r.hop.at+JUMP_SECONDS)r.hop=null;
  }
  snapshot(){
    return {...super.snapshot(),...this.roomInfo(),hosted:true,host:this.host.snapshot(),coach:this.coach.snapshot(),
      lobby:this.lobby?{...this.lobby}:null};
  }
}
