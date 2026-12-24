import {raceRemaining} from './gameplay/game.mjs';
import {lifeDuets} from './duet-life.mjs';
import {placeDuets} from './duet-places.mjs';
import {trackDuets,trackEvent} from './duet-live.mjs';
import {presenterTalks,preferSpeakers} from './presenter-talk.mjs';

// This is game state, not a source of audience events. Never infer attendance
// from the roster or manufacture a receipt, a vote or a gift.
const bears={'一二':-1,'布布':-2};
const names=id=>id===-1?'一二':'布布';
const marks={star:'星星',heart:'爱心',sun:'太阳',flower:'小花'};
const choose=(items,random)=>items[Math.floor(random()*items.length)];
const left=g=>g.lobby?.remaining??raceRemaining(g);
const available=g=>g.host.ready&&!g.paused&&!g.photo&&!g.host.notices.unclear;
const clues=Object.entries(marks).flatMap(([mark,label])=>
  ['谁旁边有'+label+'？',label+'跟着谁？','找找看，谁带着'+label+'？','谁把'+label+'带上场啦？']
    .map(title=>({mark,title})));
const bearTopics=(g,kind)=>kind==='track'?trackDuets(g):
  [...lifeDuets,...(placeDuets[g.venue]??[])].map(script=>({script}));
function turn(topic,index){
  const {script}=topic;
  const speaker=topic.speakers?.[index-1] ?? (index%2 ? script[0] : (script[0]==='一二'?'布布':'一二'));
  return {topic,script,index,speaker,text:script[index],offered:false,published:false};
}
const key=script=>script[1].replace(/[0-9]+/gu,'#');

export class TrackActivity {
  constructor(random=Math.random){
    this.random=random;
    this.enabled=true;
    this.history=new Set();
    this.mix=[];
    this.remainingClues=[];
    this.reset();
  }
  reset(){
    this.active=null;
    this.highlight=null;
    this.raceQuietUntil=0;
    this.resetDuet();
  }
  // Keep only the latest confirmed moment, without a name or any chat text.
  record(g,kind){
    if(this.enabled&&available(g)){
      this.highlight=trackEvent(g,kind);
      if(this.highlight)this.highlight.kind=kind;
    }
  }
  isCurrent(g,part){
    const {topic}=part;
    return part===this.duet && this.enabled && available(g) &&
      g.round===topic.round && g.phase===topic.phase && (!topic.valid||topic.valid(g,part.index>1));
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
    if(!this.enabled||!available(g))return;
    if(!this.mix.length)this.mix=['life','track','event','track','event','life','track','event','track','track'];
    const moment=this.highlight;
    this.highlight=null;
    const possible=moment?.valid(g)?moment.scripts:[];
    // Prefer a fresh event while it is still timely. Any unused event
    // slot becomes a track conversation, never a made-up audience action.
    const next=possible.length&&this.lastKind!=='event'?this.mix.indexOf('event'):-1;
    let index=next>=0?next:Math.floor(this.random()*this.mix.length);
    if(this.lastKind==='event'&&this.mix[index]==='event'&&this.mix.includes('track'))index=this.mix.indexOf('track');
    let [kind]=this.mix.splice(index,1);
    const recent=[...this.history].slice(-4);
    const events=possible.filter(script=>!recent.includes(key(script)));
    if(kind==='event'&&!events.length)kind='track';
    const share=this.presenterShare?.();
    // Pick the cast for the whole conversation. The balance must not
    // reassign a line halfway through a joke or change its addressee.
    let pool;
    if(Number.isFinite(share) && share<=.525){
      pool=presenterTalks(g,kind,moment?.kind);
      if(kind==='event')pool=pool.filter(({script})=>!recent.includes(key(script)))
        .map(item=>({...item,valid:moment.valid}));
    }
    if(!pool?.length)pool=kind==='event'?events.map(script=>({script,valid:moment.valid})):bearTopics(g,kind);
    // Let the bears chat about something else straight after a live call.
    if(g.now<this.raceQuietUntil)pool=pool.filter(item=>!item.milestone);
    const unused=({script})=>!this.history.has(key(script));
    let fresh=pool.filter(unused);
    // Long races can exhaust the course anecdotes. Keep the same
    // cast and use unseen stories before falling back to a repeat.
    if(!fresh.length&&kind!=='event'&&!pool[0]?.speakers){
      const alternate=kind==='track'?'life':'track';
      fresh=bearTopics(g,alternate).filter(unused);
      if(fresh.length)kind=alternate;
    }
    // Milestones share the idle track slot. Never interrupt a viewer or
    // queue an announcement for a stretch already left behind.
    const timely=fresh.filter(item=>item.milestone);
    if(timely.length)fresh=timely;
    if(pool[0]?.speakers){
      // Once a deck has cycled, reconsider older topics so a long session
      // can still balance the cast instead of looping the first play order.
      if(!fresh.length){
        const cooldown=new Set([...this.history].slice(-Math.ceil(pool.length*.6)));
        fresh=pool.filter(({script})=>!cooldown.has(key(script)));
      }
      if(fresh.length)fresh=preferSpeakers(fresh,share,this.roleShares?.());
    }
    let item;
    if(fresh.length)item=choose(fresh,this.random);
    else for(const k of this.history){
      item=pool.find(({script})=>key(script)===k);
      if(item)break;
    }
    const id=key(item.script);
    this.history.delete(id);
    this.history.add(id);
    this.lastKind=kind;
    this.duet=turn({...item,kind,round:g.round,phase:g.phase},1);
  }
  advance(g,dt,quiet){
    if(!available(g)){
      if(this.active||this.duet||this.since||this.highlight)this.reset();
      return;
    }
    if(this.highlight&&!this.highlight.valid(g))this.highlight=null;
    if(this.duet&&!this.isCurrent(g,this.duet))this.resetDuet();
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
        this.duet=turn(prior.topic,prior.index+1);
      }else{
        this.duet=null;
        this.since=0;
        this.delay=6+this.random()*4;
      }
      return;
    }
    this.since+=dt;
    // Once the direct response has finished, a fresh action is a more
    // natural cue than another full idle interval.
    const delay=this.highlight&&this.lastKind!=='event'&&(!this.mix.length||this.mix.includes('event'))?1.5:this.delay;
    if(this.since>=delay && left(g)>=17)this.beginDuet(g);
  }
  // Return only prewritten text; a viewer never supplies a speech prompt.
  respond(g,text){
    const a=this.active;
    const cheer=/^(一二|布布)加油[！!]?$/u.exec(text);
    const seek=text==='找找';
    const answer=a?.kind==='seek'&&Object.hasOwn(bears,text);
    if(!seek&&!answer&&!cheer)return;
    this.heard();
    if(!available(g)||left(g)<3)return '稍后再来玩吧！';
    if(cheer){
      const name=cheer[1],title=name+'收到加油啦！';
      this.record(g,name==='一二'?'cheerYi':'cheerBu');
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
    if(found&&!a.reveal)this.record(g,'found');
    const title=marks[a.mark]+'在'+names(a.target)+'身边！';
    if(!a.reveal)this.active={...a,reveal:true,age:0,duration:4,title,hint:'下一题再见！'};
    return (found?'找到了！':'看另一只，')+title;
  }
  view(g){
    if(!available(g)||!this.active)return null;
    const {kind,title,hint,mark,target,age}=this.active;
    return {kind,title,hint,mark:mark??null,target:target??0,age};
  }
}
