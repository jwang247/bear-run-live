import {ROUND} from './gameplay/game.mjs';
import {lifeDuets} from './duet-life.mjs';
import {placeDuets} from './duet-places.mjs';

// This is game state, not a source of audience events. Never infer attendance
// from the roster or manufacture a receipt, a vote or a gift.
const bears={'一二':-1,'布布':-2};
const names=id=>id===-1?'一二':'布布';
const marks={star:'星星',heart:'爱心',sun:'太阳',flower:'小花'};
const choose=(items,random)=>items[Math.floor(random()*items.length)];
const left=g=>g.lobby?.remaining??(ROUND-g.elapsed);
const available=g=>g.host.ready&&!g.paused&&!g.photo&&!g.host.notices.unclear;
const manual=g=>available(g)&&!g.host.poll;
const clues=Object.entries(marks).flatMap(([mark,label])=>
  ['谁旁边有'+label+'？',label+'跟着谁？','找找看，谁带着'+label+'？','谁把'+label+'带上场啦？']
    .map(title=>({mark,title})));
function turn(script,index){
  const speaker=index%2 ? script[0] : (script[0]==='一二'?'布布':'一二');
  return {script,index,speaker,text:script[index],offered:false,published:false};
}

export class TrackActivity {
  constructor(random=Math.random){
    this.random=random;
    this.enabled=true;
    this.history=new Set();
    this.remainingClues=[];
    this.reset();
  }
  reset(){
    this.active=null;
    this.resetDuet();
  }
  // Only unspoken turns are cancelled. A manual puzzle has its own lifetime.
  resetDuet(){
    this.duet=null;
    this.since=0;
    this.delay=4+this.random()*2;
  }
  heard(){
    this.resetDuet();
    if(this.active?.kind!=='seek')this.active=null;
  }
  pick(){
    if(!this.remainingClues.length)this.remainingClues=clues.slice();
    const clue=choose(this.remainingClues,this.random);
    this.remainingClues.splice(this.remainingClues.indexOf(clue),1);
    this.active={...clue,kind:'seek',hint:'发「一二」或「布布」',target:this.random()<.5?-1:-2,age:0,duration:12};
    return this.active;
  }
  beginDuet(g){
    const pool=[...lifeDuets,...(placeDuets[g.venue]??[]),...placeDuets[g.lobby?'warm':'race']];
    const fresh=pool.filter(script=>!this.history.has(script));
    // Retain recency across changes of venue, warm-ups and races. Once every
    // eligible conversation has played, reuse the least recently heard one.
    const script=fresh.length?choose(fresh,this.random):[...this.history].find(item=>pool.includes(item));
    this.history.delete(script);
    this.history.add(script);
    this.duet=turn(script,1);
  }
  advance(g,dt,quiet){
    // Showing a vote alone need not silence the bears. A real vote
    // reserves the rest of the poll for audience interaction.
    if(!available(g)||g.host.poll?.byViewer.size){
      if(this.active||this.duet||this.since)this.reset();
      return;
    }
    const a=this.active;
    if(a){
      a.age+=dt;
      if(a.age>=a.duration){
        if(a.kind==='seek' && !a.reveal){
          const title=marks[a.mark]+'跟着'+names(a.target)+'！';
          this.active={...a,title,hint:'下一题再见！',reveal:true,age:0,duration:3};
        }else this.active=null;
      }
      return;
    }
    if(!this.enabled)return;
    if(!quiet){this.since=0;return;}
    const prior=this.duet;
    if(prior){
      if(!prior.offered)return;
      // Only the previous line actually making it on air allows the reply.
      if(prior.published && prior.index+1<prior.script.length){
        this.duet=turn(prior.script,prior.index+1);
      }else{
        this.duet=null;
        this.since=0;
        this.delay=6+this.random()*4;
      }
      return;
    }
    this.since+=dt;
    if(this.since>=this.delay && left(g)>=17)this.beginDuet(g);
  }
  // Return only prewritten text; a viewer never supplies a speech prompt.
  respond(g,text){
    const a=this.active;
    const cheer=/^(一二|布布)加油[！!]?$/u.exec(text);
    const seek=text==='找找';
    const answer=a?.kind==='seek'&&Object.hasOwn(bears,text);
    if(!seek&&!answer&&!cheer)return;
    this.heard();
    if(!manual(g)||left(g)<3)return '稍后再来玩吧！';
    if(cheer){
      const name=cheer[1],title=name+'收到加油啦！';
      // A cheer is acknowledged, but cannot move another viewer's clue.
      if(a?.kind==='seek'&&!a.reveal)return title;
      this.active={kind:'cheer',title,hint:'爱心应援',mark:'heart',target:bears[name],duration:4,age:0};
      return title;
    }
    if(seek){
      if(left(g)<15)return '下一段再找吧！';
      const round=a?.kind==='seek'&&!a.reveal?a:this.pick();
      return round.title+round.hint;
    }
    const found=a.target===bears[text];
    const title=marks[a.mark]+'在'+names(a.target)+'身边！';
    if(!a.reveal)this.active={...a,reveal:true,age:0,duration:4,title,hint:'下一题再见！'};
    return (found?'找到了！':'看另一只，')+title;
  }
  view(g){
    if(!manual(g)||!this.active)return null;
    const {kind,title,hint,mark,target,age}=this.active;
    return {kind,title,hint,mark:mark??null,target:target??0,age};
  }
}
