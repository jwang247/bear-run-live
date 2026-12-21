// These labels are also the *only* chat commands accepted in each activity.
// Everything is driven by the shared room clock, including the reveal interval.
export const games=Object.freeze({
  balloon:{title:'气球吊布布',seconds:20,choices:{rescue:'救布布',higher:'再飞高点'}},
  hide:{title:'沙发捉迷藏',seconds:30,choices:{curtain:'窗帘',sofa:'沙发',box:'纸箱'}},
  pillow:{title:'枕头大战',seconds:30,choices:{yi:'一二',bu:'布布'}},
});
const commands=new Map(Object.entries(games).flatMap(([kind,game])=>
  Object.entries(game.choices).map(([key,word])=>[word,{kind,key}])));
export const playCommand=text=>commands.get(text);
const kinds=Object.keys(games);
const hold=3.6;
const ignored=reason=>({ok:true,ignored:reason});

export class RoomActivities {
  constructor(random=Math.random){
    this.random=random;
    this.bag=[];
    this.serial=0;
    this.last=null;
  }
  choose(keys){return keys[Math.floor(this.random()*keys.length)];}
  start(r,at=r.time,force){
    if(!this.bag.length)this.bag=kinds.slice();
    const kind=force??this.choose(this.bag.filter(key=>key!==this.last));
    this.bag=this.bag.filter(key=>key!==kind);
    this.last=kind;
    const a=r.activity={kind,serial:++this.serial,start:at,end:at+games[kind].seconds,
      done:false,finish:null,feedback:null};
    if(kind==='balloon')Object.assign(a,{balloons:5,change:null});
    if(kind==='hide')Object.assign(a,{spot:this.choose(Object.keys(games.hide.choices)),probe:null,winner:null});
    if(kind==='pillow')Object.assign(a,{score:{yi:0,bu:0},shots:[]});
    r.hop=null;
  }
  finish(a,at){
    a.done=true;
    a.finish=at;
  }
  update(r,cycle=true){
    let a=r.activity;
    // After a sleeping tab wakes, advance to the current game without
    // replaying any old action, timer or sound.
    while(true){
      if(!a.done && r.time>=a.end)this.finish(a,a.end);
      if(!cycle||!a.done||r.time<a.finish+hold)break;
      this.start(r,a.finish+hold);
      a=r.activity;
    }
    if(a.shots)a.shots=a.shots.filter(shot=>r.time-shot.at<1.6);
    if(a.feedback && r.time-a.feedback.at>=2.2)a.feedback=null;
    if(a.change && r.time-a.change.at>=1.6)a.change=null;
    if(a.probe && !a.done && r.time-a.probe.at>=1.9)a.probe=null;
  }
  play(r,cmd,name){
    const a=r.activity,at=r.time;
    if(!cmd || a.kind!==cmd.kind)return ignored('different_activity');
    if(a.done || at>=a.end)return ignored('activity_finished');
    const {kind,key}=cmd;
    if(kind==='balloon'){
      if(key==='higher' && a.balloons>=7)return ignored('balloon_limit');
      const from=a.balloons,to=from+(key==='rescue'?-1:1);
      a.change={at,from,to};
      a.balloons=to;
      if(!to)this.finish(a,at);
    }else if(kind==='hide'){
      a.probe={at,spot:key,name};
      if(key===a.spot){
        a.winner=name;
        this.finish(a,at);
      }
    }else{
      // One flight per side. Simultaneous opposite throws are allowed.
      // Additional messages during a throw are consumed, never queued.
      if(a.shots.some(shot=>shot.side===key && at-shot.at<.48-1e-8))return ignored('throw_busy');
      a.shots.push({at,side:key});
      a.score[key]++;
    }
    a.feedback={at,key,name};
    return {ok:true,intent:'roomPlay',kind,key};
  }
}
