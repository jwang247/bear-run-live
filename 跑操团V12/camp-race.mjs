import {standings,CAMP_GOAL,CAMP_SECONDS,ROUND,clearTimers} from './gameplay/race-course.mjs';

// Each new comment is a vote. Remember the latest side separately so switching
// lanes never removes points already earned. Only totals leave this module.
const maxSupporters=5000;
const newSide=()=>({members:0,votes:0});

export class CampRace {
  #game;
  #choices=new Map();
  #sides={yi:newSide(),bu:newSide()};
  #finished=false;

  constructor(game){this.#game=game;}
  choice(uid){return this.#choices.get(uid);}

  pick(uid,camp){
    if(this.#finished||this.#game.photo)return {ok:false,reason:'photo'};
    if(this.#game.paused||!this.#game.host.ready)return {ok:false,reason:'paused'};
    if(!uid || !['yi','bu'].includes(camp))return {ok:false,reason:'invalid'};
    const previous=this.choice(uid);
    const side=this.#sides[camp];
    if(previous!==camp){
      if(!previous && this.#choices.size>=maxSupporters)return {ok:false,reason:'full'};
      if(previous)this.#sides[previous].members--;
      side.members++;
      this.#choices.set(uid,camp);
    }
    // A handhold or beer may have moved the runner since the last vote.
    const runner=this.#game.ids.get(uid);
    if(runner)this.#game.setRunnerCamp(runner,camp);
    const votes=++side.votes,triggered=votes%CAMP_GOAL===0;
    if(triggered){
      const lane=this.#game.course[camp];
      lane.boost=Math.min(ROUND,lane.boost+CAMP_SECONDS);
    }
    return {ok:true,camp,status:previous===camp?'same':previous?'switched':'joined',votes,triggered};
  }

  laneFor(uid){
    const chosen=this.choice(uid);
    if(chosen)return chosen;
    let balance=0;
    for(const p of this.#game.players)balance+=p.camp==='yi'?1:-1;
    return balance<=0?'yi':'bu';
  }

  finish(){
    this.#finished=true;
    clearTimers(this.#game.course);
    return this.snapshot();
  }
  snapshot(){
    const {yi,bu}=this.#game.course;
    return standings({yi:{...this.#sides.yi,...yi},bu:{...this.#sides.bu,...bu}});
  }
}
