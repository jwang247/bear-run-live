// Only event gestures need a snapshot. The cartoon mouse loop is local to
// the canvas and never produces game events or resets the drink timer.
import {coachTiming} from './gameplay/coach-cues.mjs';
const priority={drink:0,chat:1,reply:2,heart:3,gift:3,cheer:4};
const idleSeconds=20;

export class CoachEvents {
  constructor(game){
    this.game=game;
    this.seq=0;
    this.reset();
  }
  reset(){
    this.current=null;
    this.pending=null;
    this.idle=0;
  }
  get ready(){
    const g=this.game;
    return g.host.ready && !g.paused && !g.photo;
  }
  start(kind,age=0){
    this.current={kind,seq:++this.seq,age};
  }
  react(kind){
    if(!this.ready || !Object.hasOwn(priority,kind) || priority[kind]<priority.chat)return;
    this.idle=0;
    if(!this.current || priority[kind]>priority[this.current.kind]){
      this.start(kind);
    }else if(priority[kind]>=priority.reply && (!this.pending || priority[kind]>=priority[this.pending])){
      // One slot for overlapping gifts or a published reply. Background
      // gestures and ordinary comments never accumulate during a burst.
      this.pending=kind;
    }
  }
  tick(dt){
    if(!this.ready)return;
    this.idle+=dt;
    if(this.current){
      this.current.age+=dt;
      const over=this.current.age-coachTiming[this.current.kind].seconds;
      if(over>=-1e-8){
        this.current=null;
        if(this.pending && over<coachTiming[this.pending].seconds)this.start(this.pending,Math.max(0,over));
        this.pending=null;
      }
    }
    if(!this.current && this.idle>=idleSeconds-1e-8){
      const age=Math.max(0,this.idle-idleSeconds);
      this.idle=0;
      if(age<coachTiming.drink.seconds)this.start('drink',age);
    }
  }
  snapshot(){
    if(!this.ready || !this.current)return null;
    return {...this.current};
  }
}
