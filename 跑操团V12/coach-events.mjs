// View-only gestures. Keep no viewer identity, message, gift count or wall
// clock here. The director's host activity timer is deliberately independent.
import {coachTiming} from './gameplay/coach-cues.mjs';
const priority={drink:0,pointer:1,chat:2,reply:3,heart:4,gift:4,cheer:5};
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
    this.pointer=null;
    this.idle=0;
  }
  get ready(){
    const g=this.game;
    return g.host.ready && !g.paused && !g.photo;
  }
  start(kind,age=0){
    this.current={kind,seq:++this.seq,age};
  }
  point(x,y){
    if(!this.ready || !Number.isFinite(x) || !Number.isFinite(y) ||
       x<0 || x>1 || y<0 || y>1 || (x===this.pointer?.x && y===this.pointer?.y))return false;
    const kind=this.current?.kind;
    if(kind && priority[kind]>priority.pointer)return false;
    this.pointer={x,y};
    this.idle=0;
    // Moving across the desk updates the target, not the animation clock.
    if(kind!=='pointer')this.start('pointer');
    return true;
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
  speaking(){
    this.idle=0;
    if(this.current?.kind==='drink')this.current=null;
  }
  tick(dt){
    if(!this.ready)return;
    if(this.game.host.mic)this.speaking();
    else this.idle+=dt;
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
    return this.current.kind==='pointer'?{...this.current,pointer:{...this.pointer}}:{...this.current};
  }
}
