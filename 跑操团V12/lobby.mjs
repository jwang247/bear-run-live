import {LobbyRiders} from './lobby-riders.mjs';
import {HostSession} from './host.mjs';
import {lobbyLine,publicName} from './gift-lines.mjs';
import {Game,ROUND,PHOTO,JUMP_SECONDS} from './gameplay/game.mjs';
import {venueFor,resolveVenue,emptyVotes} from './gameplay/venues.mjs';
import {RoomActivities,playCommand} from './gameplay/activities.mjs';

export const LIKE_GOAL=2000;
const ROOM_SECONDS=180;
const ignored=reason=>({ok:true,ignored:reason});

// The house clock is independent from running time. The current roster,
// queued photo arrivals and timed gifts wait together until the start.
export class LobbyGame extends Game {
  constructor(options={}){
    super(options);
    this.preview=options.preview===true;
    this.hosted=options.hosted===true;
    if(this.hosted)this.host=new HostSession(this);
    this.random=options.random??Math.random;
    this.trackShape=null;
    this.auto=false;
    this.venueVoters=new Map();
    this.activities=new RoomActivities(options.activityRandom);
    this.enterRoom();
  }
  enterRoom(){
    this.riders=new LobbyRiders();
    this.venueVoters.clear();
    this.venueResult=null;
    this.trackShape=null;
    this.lastTotal=this.preview?0:null;
    this.lastGoodAt=null;
    this.lobby={time:0,likes:0,goal:LIKE_GOAL,likeSource:this.preview?'preview':'waiting',hop:null,receipt:null,hello:null,
      venueVotes:emptyVotes(),voteReceipt:null,riderTimes:Object.fromEntries(this.players.map(p=>[p.id,0]))};
    this.activities.start(this.lobby);
    this.feed=[];
    if(this.players.length)this.lobby.receipt={at:0,name:this.players.length+' 位队员已集合',action:'出发时生效'};
  }
  get phase(){return this.lobby?'lobby':this.photo?'photo':'race';}
  feedback(text,options){this.host?.say(text,options);}
  roomInfo(){
    const r=this.lobby;
    return {phase:this.phase,round:this.round,likes:r?.likes??0,goal:LIKE_GOAL,likeSource:r?.likeSource??null,
      activity:r?{kind:r.activity.kind,serial:r.activity.serial,done:r.activity.done}:null,
      venue:r?null:this.venue,trackShape:this.trackShape,venueVotes:r?{...r.venueVotes}:null,venueResult:this.venueResult};
  }
  voteVenue(uid,venue){
    const r=this.lobby;
    if(!r||this.paused||!uid||!Object.hasOwn(r.venueVotes,venue))return ignored('vote_unavailable');
    const previous=this.venueVoters.get(uid);
    if(previous===venue)return ignored('already_voted');
    if(previous)r.venueVotes[previous]--;
    this.venueVoters.set(uid,venue);
    r.venueVotes[venue]++;
    r.voteReceipt={venue,at:r.time,changed:!!previous};
    return {ok:true,intent:'venueVote',venue,changed:!!previous};
  }
  updateSky(){
    if(this.weatherMode!=='auto')return super.updateSky();
    this.weather=venueFor(this.venue).sky;
  }
  event(value){
    if(value!=='photo')return {ok:false,reason:'disabled'};
    const result=super.event(value);
    if(result.ok)Object.assign(this.album,{venue:this.venue,trackShape:this.trackShape});
    return result;
  }
  // Accept cumulative readings only, never individual "liked" chat lines.
  // The first reading after each photo establishes a fresh lower bound.
  observeTotal(total,round,source='studio'){
    const r=this.lobby;
    if(!r||round!==this.round||this.paused)return {ok:false,reason:'stale'};
    if(!Number.isSafeInteger(total)||total<0)return {ok:false,reason:'invalid_total'};
    if(this.lastTotal!==null && total<this.lastTotal)return {ok:false,reason:'decreased'};
    const delta=total-(this.lastTotal??total);
    this.lastTotal=total;
    this.lastGoodAt=r.time;
    r.likeSource=source;
    r.likes=Math.min(r.goal,r.likes+delta);
    if(!this.hosted && r.likes>=r.goal)return this.depart('likes');
    return {ok:true,likes:r.likes};
  }
  depart(reason){
    if(!this.lobby||this.paused)return {ok:false,reason:'stale'};
    if(this.hosted && (reason!=='host'||!this.host.ready||!this.players.length))return {ok:false,reason:'host_required'};
    this.venueResult=resolveVenue(this.lobby.venueVotes,this.venue,this.random);
    this.venue=this.venueResult.venue;
    // One independent draw per race on the server. Reconnecting clients
    // receive the very same course, including during the group photo.
    this.trackShape=this.random()<.5?'oval':'square';
    this.host?.resetDisplay();
    this.venueVoters.clear();
    this.weatherMode='auto';
    this.updateSky();
    this.lobby=null;
    this.riders=null;
    this.lastTotal=null;
    this.feed=[];
    this.note((reason==='likes'?'集满 2000 赞，':'出发啦，')+'去'+venueFor(this.venue).name+'！','whistle',2.6);
    return {ok:true,started:true};
  }
  dispatch(cmd){
    if(cmd?.type==='auto')return {ok:false,reason:'disabled'};
    if(this.lobby && cmd?.type==='event')return {ok:false,reason:'lobby'};
    const signup=this.hosted && this.lobby && cmd?.type==='chat' && cmd.text==='加入';
    if(!signup && this.lobby && cmd?.type==='chat' && cmd.text!=='小熊跳一下'){
      const move=playCommand(cmd.text);
      if(!move)return ignored('race_only');
      if(this.paused)return ignored('activity_paused');
      return this.activities.play(this.lobby,move,publicName(cmd.name).display);
    }
    const giftInRoom=this.lobby && cmd?.type==='gift';
    const returning=giftInRoom && this.ids.has(cmd.uid||'local:'+cmd.name);
    const result=super.dispatch(cmd);
    if((signup||giftInRoom) && result.ok && !result.ignored){
      for(const p of this.players)this.lobby.riderTimes[p.id]??=this.lobby.time;
      if(signup)return result;
      const line=lobbyLine({...cmd,returning},this.sequence);
      if(line)this.lobby.receipt={at:this.lobby.time,text:line.text};
    }
    return result;
  }
  jumpOnce(){
    if(!this.lobby)return super.jumpOnce();
    if(this.paused)return ignored("jump_unavailable");
    const r=this.lobby;
    if(r.hop && r.time<r.hop.at+JUMP_SECONDS)return ignored('jump_busy');
    r.hop={at:r.time,white:r.activity.kind!=='pillow'||Math.random()<.5};
    return {ok:true,message:'客厅小熊跳一下'};
  }
  newRound(){
    this.host?.next();
    super.newRound();
    this.enterRoom();
  }
  tick(seconds){
    if(this.paused||!Number.isFinite(seconds)||seconds<=0)return;
    this.host?.tick(seconds);
    const r=this.lobby;
    if(!r){
      const toRoom=this.photo?this.photoUntil-this.now:ROUND-this.elapsed+PHOTO;
      const wasPhoto=this.photo;
      super.tick(Math.min(seconds,toRoom));
      if(!wasPhoto && this.photo)this.host?.resetDisplay();
      return;
    }
    r.time+=seconds;
    if(r.hop && r.time>=r.hop.at+JUMP_SECONDS)r.hop=null;
    if(r.receipt && r.time>=r.receipt.at+4.5)r.receipt=null;
    if(r.hello && r.time>=r.hello.at+3)r.hello=null;
    if(r.voteReceipt && r.time>=r.voteReceipt.at+2.5)r.voteReceipt=null;
    if(r.likeSource==='studio' && this.lastGoodAt!==null && r.time-this.lastGoodAt>12)r.likeSource='waiting';
    if(!this.hosted && r.time+1e-8>=ROOM_SECONDS)this.depart('time');
    else this.activities.update(r,!this.hosted);
  }
  snapshot(){
    return {...super.snapshot(),...(this.hosted?{hosted:true,host:this.host.snapshot()}:{}),venue:this.lobby?null:this.venue,venueResult:this.venueResult,trackShape:this.trackShape,
      lobby:this.lobby?{...this.lobby,riders:this.riders.list(this.players,this.ids,this.lobby.riderTimes),
        activity:structuredClone(this.lobby.activity),riderTimes:{...this.lobby.riderTimes},
        venueVotes:{...this.lobby.venueVotes}}:null,phase:this.phase};
  }
}
