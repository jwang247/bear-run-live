import {ROUND,skies} from './gameplay/game.mjs';
import {venueFor} from './gameplay/venues.mjs';

// This is game state, not a source of audience events. Never infer attendance
// from the roster or manufacture a receipt, a vote, a gift or host activity.
const bears={'一二':-1,'布布':-2};
const names=id=>id===-1?'一二':'布布';
const marks={star:'星星',heart:'爱心',sun:'太阳',flower:'小花'};
const choose=(items,random)=>items[Math.floor(random()*items.length)];
const left=g=>g.lobby?.remaining??(ROUND-g.elapsed);
const available=g=>g.host.ready&&!g.paused&&!g.photo&&!g.host.caution&&!g.host.mic&&
  !g.host.notices.unclear&&!g.host.poll;
const card=(kind,title,hint,voice,extra={})=>({kind,title,hint,voice,...extra});
function options(g){
  const list=[];
  for(const [mark,label] of Object.entries(marks)){
    for(const [i,title] of ['谁旁边有'+label+'？',label+'跟着谁？','找找看，谁带着'+label+'？','谁把'+label+'带上场啦？'].entries()){
      list.push(card('seek',title,'发「一二」或「布布」',title+['一二还是布布？','找到了就喊它的名字！','猜猜是哪只小熊？','看看两位领跑员！'][i],{mark}));
    }
  }
  for(const phrase of ['哪只小熊会跳起来？','来个原地小跳吧！','给小熊一个起跳信号','试试看小短腿的弹力','来一场跳高练习','小熊起跳，听你指挥']){
    const title=g.lobby?phrase.replace('哪只小熊','一二'):phrase;
    list.push(card('jump',title,'发「跳」就能玩','发个跳字，'+title.replace(/[！？，]$/u,'')+'！'));
  }
  const drink=g.lobby||!g.players.length?'给布布递水':'给队员递水';
  for(const title of ['小水杯准备好啦','谁来当补水员？','咕嘟咕嘟，喝口水','跑操补水时间','水杯送到哪里呢？']){
    list.push(card('drink',title,'发「累了」'+drink,title.replace(/？$/u,'')+'，发「累了」就能'+drink+'。'));
  }
  for(const name of Object.keys(bears)){
    for(const title of ['给'+name+'点亮爱心','给'+name+'送上应援','让'+name+'带着爱心跑','点亮'+name+'的小标记']){
      if(g.lobby&&title.includes('跑'))continue;
      list.push(card('cheer',title,'发「'+name+'加油」','发一句'+name+'加油，'+title+'！'));
    }
  }
  const place=venueFor(g.venue).name;
  const lap=1+Math.floor(g.distance+1e-8);
  if(g.lobby){
    for(const line of ['两只小爪举高高','左右摆一摆','原地抬抬腿','跟着节拍伸个懒腰','活动一下小肩膀']){
      list.push(card('scene',place+'热身',line,'这里是'+place+'，'+line+'！'));
    }
  }else{
    for(const weather of ['sun','rain','snow']){
      if(g.weather===weather)continue;
      const label=skies[weather];
      for(const hint of ['想换成'+label+'吗？','试试'+label+'的操场','天气由你们来选']){
        list.push(card('sky',hint,'发「'+label+'」三票切换',hint.replace(/？$/u,'')+'，三位选'+label+'就切换。'));
      }
    }
    for(const title of ['观察一下跑道','看看脚下的白线','跟着一二数节拍','下一次转弯在哪里？','找找黑白起跑线','哪一段最适合加油？']){
      list.push(card('scene',place+' · 第'+lap+'圈',title,'跑到第'+lap+'圈啦，'+title.replace(/？$/u,'')+'！',{lap}));
    }
  }
  return list;
}

export class TrackActivity {
  constructor(random=Math.random){
    this.random=random;
    this.enabled=true;
    this.history=[];
    this.lastKind='';
    this.reset();
  }
  reset(){
    this.active=null;
    this.since=0;
    this.delay=12+this.random()*5;
  }
  // A fresh audience message owns the stage. Keep an unanswered visual
  // clue briefly so a second viewer can still respond to an existing puzzle.
  heard(){
    this.since=0;
    if(this.active)this.active.voice=null;
    if(this.active && this.active.kind!=='seek')this.active=null;
  }
  pick(g,onlySeek=false){
    const list=options(g).filter(item=>!onlySeek||item.kind==='seek');
    const unseen=list.filter(item=>!this.history.includes(item.voice));
    const kinds=[...new Set((unseen.length?unseen:list).map(c=>c.kind))];
    const pool=kinds.length>1?kinds.filter(k=>k!==this.lastKind):kinds;
    const kind=choose(pool,this.random);
    const candidates=list.filter(item=>item.kind===kind);
    // Shuffle without replacement within each available deck. Retain the
    // order across rounds, so exhausted decks return the least recent line.
    const fresh=unseen.filter(item=>item.kind===kind);
    const item=fresh.length?choose(fresh,this.random):
      candidates.sort((a,b)=>this.history.indexOf(a.voice)-this.history.indexOf(b.voice))[0];
    this.history=this.history.filter(line=>line!==item.voice).slice(-119);
    this.history.push(item.voice);
    this.lastKind=kind;
    if(kind==='seek')item.target=this.random()<.5?-1:-2;
    this.active={...item,age:0,duration:kind==='seek'?12:7};
    this.since=0;
    this.delay=13+this.random()*7;
    return this.active;
  }
  advance(g,dt,quiet){
    if(!available(g)){this.active=null;this.since=0;return;}
    const a=this.active;
    if(a){
      a.age+=dt;
      if(a.lap && a.lap!==1+Math.floor(g.distance+1e-8)){this.active=null;return;}
      if(a.age>=a.duration){
        if(a.kind==='seek' && !a.reveal){
          const title=marks[a.mark]+'跟着'+names(a.target)+'！';
          this.active={...a,title,hint:'下一题再见！',reveal:true,age:0,duration:3,voice:null};
        }else this.active=null;
      }
      return;
    }
    if(!this.enabled||g.host.notices.check||left(g)<16||!quiet||g.host.current||g.host.batch||g.host.queue.length){
      this.since=0;
      return;
    }
    this.since+=dt;
    if(this.since>=this.delay)this.pick(g);
  }
  hostQuestion(g){
    if(!available(g)||left(g)<15||g.host.current||this.active?.kind==='seek')return false;
    this.pick(g,true);
    return true;
  }
  // Return only prewritten text; a viewer never supplies a speech prompt.
  respond(g,text){
    const a=this.active;
    const cheer=/^(一二|布布)加油[！!]?$/u.exec(text);
    const seek=text==='找找';
    const answer=a?.kind==='seek'&&Object.hasOwn(bears,text);
    if(!seek&&!answer&&!cheer)return;
    if(!available(g)||left(g)<3)return '稍后再来玩吧！';
    if(cheer){
      const name=cheer[1],title=name+'收到加油啦！';
      // A cheer is acknowledged, but cannot move another viewer's clue.
      if(a?.kind==='seek'&&!a.reveal)return title;
      this.active={kind:'cheer',title,hint:'爱心应援',mark:'heart',target:bears[name],duration:4,age:0};
      return title;
    }
    if(seek){
      if(left(g)<15)return '下一段再找吧！';
      const round=a?.kind==='seek'&&!a.reveal?a:this.pick(g,true);
      return round.title+round.hint;
    }
    const found=a.target===bears[text];
    const title=marks[a.mark]+'在'+names(a.target)+'身边！';
    if(!a.reveal)this.active={...a,reveal:true,age:0,duration:4,title,hint:'下一题再见！',voice:null};
    return (found?'找到了！':'看另一只，')+title;
  }
  view(g){
    if(!available(g)||!this.active)return null;
    const {kind,title,hint,mark,target,age}=this.active;
    return {kind,title,hint,mark:mark??null,target:target??0,age};
  }
}
