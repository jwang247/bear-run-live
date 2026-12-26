import {giftRule,receivedGift,positions} from './gifts.mjs';

import {ROUND,RACE_LAPS,LAP_METERS,LAP,BANANA_FLIGHT,advanceCourse,raceRemaining,startCourse,teamGift,teamRules,isCharmed,isShowingOff} from './race-course.mjs';
export {ROUND,RACE_LAPS,LAP_METERS,LAP,advanceCourse,raceRemaining,teamRules};
export {RACE_METERS,standings,CAMP_GOAL,CAMP_SECONDS,CAMP_EXTRA_METERS} from './race-course.mjs';
// Only an explicit input-only outage keeps the stage running. Stale
// frames and manual/output pauses must never resume animation or speech.
export const stageMedia=s=>!!s?.source?.connected ||
  (s?.source?.reconnecting===true && s.host?.ready===true && !s.paused);
export const WARMUP=30, PHOTO=8, LIMIT=51;
export const JUMP_TEXT='小熊跳一下', JUMP_SECONDS=.95;
export const JOIN_TEXT='加入';
// A phone keyboard may append a full stop. Keep questions, quotes and
// other sentences out of the roster, even when they end in the command.
export const isJoinText=value=>typeof value==='string' && value.length<=120 &&
  value.replace(/^\p{Zs}+|\p{Zs}+$/gu,'').replace(/\p{Zs}*[。.．｡]$/u,'')===JOIN_TEXT;
export const PACER_ROW = 1.46;
export const campLane=camp=>camp==='yi' ? .25 : 1.75;
export const runnerAppearance=camp=>({camp,white:camp==='yi'});
export const RUN_RATE = .949; // Recording speed relative to the full music track.
export const STEP_SECONDS = 187.10755 / (536 * RUN_RATE); // 536 drum beats in a repeat.
export {gifts,canonicalGift} from './gifts.mjs';
export const effectSeconds=Object.freeze({water:teamRules.water.seconds,emperor:teamRules.emperor.seconds,tycoon:teamRules.tycoon.seconds});
const specials = new Set(Object.keys(effectSeconds));
const GIANT_SECONDS=12;
const MAX_SINGLE_SECONDS=Math.max(...Object.values(effectSeconds),GIANT_SECONDS);
const MAX_PENDING=500;
const extendedTime=(old,duration,n)=>Math.min(duration*3,Math.max(0,old)+duration*n);
export const skies = Object.freeze({sun:'晴天',rain:'雨天',snow:'雪天'});
const ok = message => ({ok:true,message});
const fail = message => ({ok:false,message});
const clean = (str,n) => typeof str === 'string'
  ? Array.from(str.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu,'').trim()).slice(0,n).join('') : '';
export const MAX_NICKNAME_LENGTH = 28;
const graphemes = new Intl.Segmenter(undefined, {granularity:'grapheme'});
const unsafeFormat = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/u;
const unsafeFormats = new RegExp(unsafeFormat.source,'gu');
const emojiFormat = /^[\u200d\ufe0e\ufe0f\u{e0020}-\u{e007f}]$/u;
const emojiWithFormat = (()=>{
  try { return new RegExp('^\\p{RGI_Emoji}$','v'); }
  catch { return /^(?:\p{Extended_Pictographic}\ufe0f?\p{Emoji_Modifier}?\u200d)*\p{Extended_Pictographic}\ufe0f?\p{Emoji_Modifier}?$/u; }
})();

export function stripUnsafeText(value) {
  if (typeof value!=='string') return '';
  const normalized=value.normalize('NFC');
  if (!unsafeFormat.test(normalized)) return normalized;
  const possibleEmoji=normalized.replace(unsafeFormats,char=>emojiFormat.test(char)?char:'');
  let result='';
  for (const {segment} of graphemes.segment(possibleEmoji)) {
    result+=emojiWithFormat.test(segment)?segment:segment.replace(unsafeFormats,'');
  }
  return result.normalize('NFC');
}

function fitsText(value,maxLength,maxUnits) {
  if (value.length>maxUnits) return false;
  let length=0;
  for (const ignored of graphemes.segment(value)) {
    if (++length>maxLength) return false;
  }
  return true;
}

export function cleanNickname(value) {
  const name=stripUnsafeText(value).trim();
  return fitsText(name,MAX_NICKNAME_LENGTH,512)?name:'';
}

export function cleanChatText(value) {
  const text=stripUnsafeText(value).trim();
  return fitsText(text,60,544)?text:'';
}
const wrapped = x => x - Math.floor(x);
const stats = () => ({laps:0, falls:0, leads:0});

export function leaderboard(players, key) {
  return players.filter(p=>p.stats[key]>0).sort((a,b)=>b.stats[key]-a.stats[key] || a.id-b.id).slice(0,10);
}

// Logical fallback for clients without a renderer. Keep each camp in its
// own lane even when the opposite side is empty.
function arrange(players, leader) {
  for(const camp of ['yi','bu']){
    const file=players.filter(p=>p.camp===camp).sort((a,b)=>(b.id===leader)-(a.id===leader));
    const spacing=20/Math.max(16,file.length+1);
    file.forEach((p,i)=>{
      p.lane=campLane(camp);
      p.row=i*spacing;
    });
  }
}

// Slips and charm both pause forward boosts and spray timers.
// Projected frames share arrays with the last snapshot, so copy on write.
export function holdLaneEffects(state,camp,seconds,project=false){
  if(!(seconds>0))return;
  const entry=state.entrances?.[0];
  if(entry?.camp===camp)state.entrances=[{...entry,until:entry.until+seconds}];
  const onLane=p=>p.camp===camp && p.nitroUntil>0 && p.nitroUntil>state.now-seconds;
  const affected=e=>(e.kind==='water' && e.targetCamp===camp) ||
    ((e.kind==='emperor'||e.kind==='tycoon') && state.players.some(p=>p.id===e.id && p.camp===camp));
  const hold=e=>{
    // Preserve sweep timing as well as its deadline while the target is down.
    if(e.kind==='water')e.at+=seconds;
    e.until+=seconds;
    return e;
  };
  if(project){
    state.players=state.players.map(p=>onLane(p)?{...p,nitroUntil:p.nitroUntil+seconds}:p);
    state.effects=state.effects.map(e=>affected(e)?hold({...e}):e);
  }else{
    for(const p of state.players)if(onLane(p))p.nitroUntil+=seconds;
    for(const e of state.effects)if(affected(e))hold(e);
  }
}

export class Game {
  constructor({runningOrder}={}) {
    this.runningOrder=runningOrder;
    this.players = [];
    this.ids = new Map();
    this.course=startCourse();
    this.now = this.elapsed = this.distance = this.sequence = this.playerId = 0;
    this.round = 1;
    this.jumpsThisRound = 0;
    this.previousRace = null;
    this.paused = false;
    this.weather = 'sun';
    this.feed = [];
    this.entrances = [];
    this.effects = [];
    this.leader = this.leadUntil = this.yiMate = this.buMate = 0;
    this.album = null;
    this.photoUntil = 0;
    this.pending = [];
    this.jump = null;
  }

  get remaining() { return raceRemaining(this); }
  get front() { return wrapped(PACER_ROW/20 + this.distance); }
  get photo() { return this.photoUntil>this.now; }

  // Estimate the effect the renderer can actually finish, including a
  // second gift extending an existing action and the three-duration cap.
  actionSeconds(uid,gift,count=1){
    const kind=giftRule(gift)?.icon,p=this.ids.get(uid);
    // Only a personal size change must fit in full before the photo.
    return kind==='candy'?extendedTime((p?.giant??0)-this.now,GIANT_SECONDS,count):0;
  }
  queueForNext(uid,gift,count=1) {
    if(this.photo)return true;
    if(this.lobby)return false;
    const remaining=this.remaining;
    return remaining<=2+1e-8 || this.actionSeconds(uid,gift,count)>remaining+1e-8;
  }

  // The portrait replaces the track for PHOTO seconds. Freeze the remaining
  // riding time at the instant the portrait began, even on a split tick.
  remainingRides() {
    const rides=new Map();
    const finish=this.photoUntil ? this.photoUntil-PHOTO : this.now+this.remaining;
    for (const e of this.effects) {
      if (e.kind==='emperor' && e.until-finish>1e-8) rides.set(e.id,e.until-finish);
    }
    return rides;
  }

  // A queued viewer may already have a seat from an unfinished ride.
  waitingList(){
    return new Set(this.pending.map(cmd=>cmd.uid));
  }

  reservedIds() {
    const rides=this.remainingRides();
    const seats=this.waitingList();
    for (const [key,p] of this.ids) {
      if (rides.has(p.id)) seats.add(key);
    }
    return seats;
  }

  nextInfo(){
    const nextSeats=this.reservedIds().size;
    const nextFull=nextSeats>=LIMIT || this.pending.length>=MAX_PENDING;
    const remaining=this.remaining;
    const giftWindow=this.photo||remaining<=2+1e-8?'next':remaining+1e-8<MAX_SINGLE_SECONDS?'mixed':'now';
    return {nextSeats,nextFull,giftWindow};
  }

  add(uid,name,camp) {
    const id = ++this.playerId;
    const appearance=runnerAppearance(camp??(id%2?'yi':'bu'));
    const p = {id,name,...appearance,highlight:this.now+5,
      joined:this.now, freeJoinAt:null, stats:stats(), since:this.course[appearance.camp].meters/LAP_METERS,
      giant:0,nitroUntil:0,fall:0};
    this.players.push(p);
    this.ids.set(uid,p);
    arrange(this.players,this.leader);
    return p;
  }

  // Only comments award votes. Changing the runner must leave the support
  // choice, score and unrelated actions (including a leader or ride) intact.
  setRunnerCamp(p,camp) {
    if(p.camp===camp)return;
    // Keep personal distance when a viewer switches to the other lane.
    p.since+=(this.course[camp].meters-this.course[p.camp].meters)/LAP_METERS;
    Object.assign(p,runnerAppearance(camp),{nitroUntil:0,fall:0});
    // A lane power stays on its original side. A runner switching sides
    // leaves the old attack choreography without taking it along.
    this.effects=this.effects.filter(e=>{
      if(e.id===p.id && ['water','trip'].includes(e.kind))return false;
      if(e.targets?.includes(p.id))e.targets=e.targets.filter(id=>id!==p.id);
      return true;
    });
    if(this.yiMate===p.id && camp!=='yi')this.yiMate=0;
    if(this.buMate===p.id && camp!=='bu')this.buMate=0;
    arrange(this.players,this.leader);
  }

  remove(p) {
    this.exitAction(p);
    this.players.splice(this.players.indexOf(p),1);
    for (const [key,member] of this.ids) if (member === p) this.ids.delete(key);
    this.effects = this.effects.filter(e=>e.id!==p.id);
  }

  note(message, sound='pop', duration=3.5) {
    this.feed.unshift({seq:++this.sequence, message, sound, time:this.now, until:this.now+duration});
    this.feed.length = Math.min(this.feed.length,20);
    return ok(message);
  }

  dispatch(input) {
    if (!input || typeof input!=='object') return fail('指令格式不正确');
    const {type,value} = input;
    if (type==='pause' && typeof value==='boolean') {
      this.paused=value;
      return ok(value?'已暂停':'继续跑操');
    }
    if (type==='event') {
      if (this.photo) return fail('正在拍合照，稍等几秒');
      return this.event(value);
    }
    const free=type==='chat' && isJoinText(input.text);
    if (type==='chat' && !free)return cleanChatText(input.text)===JUMP_TEXT ? this.jumpOnce() : fail('未识别的互动口令');
    if (type!=='gift' && !free)return fail('未识别的互动口令');
    const name=cleanNickname(input.name);
    if (!name) return fail('请输入有效的观众昵称（最多 '+MAX_NICKNAME_LENGTH+' 个字符）');
    const localUid='local:'+name;
    const uid=input.uid===localUid?localUid:clean(input.uid,128)||localUid;
    const member=this.ids.get(uid);
    // A free registration shares the roster and next-round capacity, never
    // the gift effects, receipts or counters. Repeats cannot renew a seat.
    if(free){
      if(this.paused)return fail('互动已暂停');
      const next=this.queueForNext(uid);
      if(!next && member)return {...ok('已在本场队伍中'),returning:true};
      if(this.reservedIds().has(uid))return {...ok('下一场保留席位，无需重复加入'),queued:true,returning:true};
      if(next || this.players.length>=LIMIT){
        if(this.nextInfo().nextFull)return {...fail('下一场已满，暂时无法排队'),queued:true};
        this.pending.push({type:'chat',text:JOIN_TEXT,uid,name});
        return {...ok('已免费排入下一场'),queued:true};
      }
      const p=this.add(uid,name);
      // The race clock is frozen until the whistle. Count backwards during warm-up.
      p.freeJoinAt=this.now-(this.lobby?.remaining??0);
      return ok('已免费加入跑操！');
    }
    const rule=receivedGift(input.gift);
    if (!rule) return fail('未识别礼物名称');
    const {gift}=rule;
    const count=Math.max(1,Math.min(9999,Math.trunc(Number(input.count)) || 1));
    // Decide once, before mutation. The receipt, counters and narration
    // use this same decision even when the next round has no seats left.
    if (this.queueForNext(uid,gift,count)) {
      const seats=this.reservedIds();
      const returning=seats.has(uid);
      if(this.pending.length>=MAX_PENDING || (!returning && seats.size>=LIMIT)){
        const message=this.pending.length>=MAX_PENDING?'下场队列已满，暂时无法排队':'下一场已满，暂时无法排队';
        return {...fail(message),queued:true,returning};
      }
      this.pending.push({type:'gift',uid,name,gift,count});
      return {...ok('拍照结束后生效'),queued:true,returning};
    }
    if (!member && this.players.length>=LIMIT)return fail('本场已满');
    const p=member??this.add(uid,name);
    p.name=name;
    p.highlight=this.now+5;
    return {...this.gift(p,rule,count,!member),queued:false,returning:!!member};
  }

  jumpOnce() {
    // One slot on the shared simulation clock. Never enqueue or renew a busy jump.
    if(this.jump && this.jump.until>this.now) return {ok:true,ignored:'jump_busy'};
    if(this.photo || this.paused) return {ok:true,ignored:'jump_unavailable'};
    const order=this.runningOrder?.({...this.snapshot(),source:{connected:true}});
    const runners=order?.team ?? [...this.players,{id:-1,camp:'yi',mate:this.yiMate},{id:-2,camp:'bu',mate:this.buMate}];
    // arrangeEffects skips both ends of a handhold and any active effect owner,
    // including the banana thrower. Exclude them before counting the jump.
    const available=p=>this.lobby || (!isCharmed(this.course[p.camp]) &&
      !isShowingOff(this.course.yi,p.id) && !isShowingOff(this.course.bu,p.id));
    const pool=runners.filter(p=>available(p) && !p.mate && this.idle(p) && (p.id<0 || this.now-p.joined>=1) &&
      !this.effects.some(e=>e.id===p.id && e.at<=this.now && this.now<e.until));
    if(!pool.length) return {ok:true,ignored:'jump_unavailable'};
    const picked=pool[Math.floor(Math.random()*pool.length)];
    this.jump={id:picked.id,at:this.now,until:this.now+JUMP_SECONDS};
    this.jumpsThisRound++;
    return ok('随机一只小熊跳一下');
  }

  special(id) {
    return this.leader===id || this.yiMate===id || this.buMate===id ||
      this.effects.some(e=>specials.has(e.kind) && (e.id===id || e.targets?.includes(id)));
  }

  idle(p) {
    return !this.special(p.id) && !(p.giant>this.now || p.fall>this.now)
      && !this.effects.some(e=>e.id===p.id && e.kind==='trip');
  }

  // A target stepping out of a water spray must not cancel other targets.
  exitAction(p) {
    for (const key of positions) if (this[key]===p.id) this[key]=0;
    if (!this.leader) this.leadUntil=0;
    p.giant=p.nitroUntil=p.fall=0;
    this.effects=this.effects.filter(e=>{
      if (e.id===p.id && (specials.has(e.kind) || e.kind==='trip')) return false;
      if (e.targets?.includes(p.id)) e.targets=e.targets.filter(id=>id!==p.id);
      return true;
    });
  }

  opponents(p){
    const team=this.runningOrder?.({...this.snapshot(),source:{preview:true}}).team??this.players;
    // Use the other lane even through bends or after one side has lapped
    // the other. Companions can react when there are no audience runners.
    const sender=team.find(q=>q.id===p.id)??p;
    const gap=q=>Math.abs(wrapped((q.row-sender.row)/20+.5)-.5);
    return team.filter(q=>q.camp && q.camp!==p.camp && !q.pacer && this.idle(q))
      .sort((a,b)=>Number(!!a.companion)-Number(!!b.companion)||gap(a)-gap(b));
  }

  gift(p,rule,n,isNew) {
    const t=this.now;
    const extend=(end,duration)=>t+extendedTime(end-t,duration,n);
    const kind=rule.icon;
    // Race time is frozen during warm-up. A negative offset from the
    // whistle lets a late arrival finish its leap without restarting it.
    if(isNew && this.lobby && kind==='heart')p.warmHeartAt=t-this.lobby.remaining;
    const throws=teamGift(this.course,p.camp,kind,n,p.id);
    // Mirror the lane's post-stack timer. Only the latest speedup has a
    // close-up, even if the previous gift lasts longer on the track.
    if(teamRules[kind]?.rate>0){
      const lane=this.course[p.camp];
      const until=t+(kind==='popper'?lane.nitro:lane.ride);
      this.entrances=[{id:p.id,name:p.name,camp:p.camp,kind,at:t,until}];
    }
    const position=rule.position;
    if(position==='yiMate' || position==='buMate')
      this.setRunnerCamp(p,position==='yiMate'?'yi':'bu');
    const old=this.effects.find(e=>e.id===p.id && e.kind===kind);
    if (position || specials.has(kind) || (kind==='popper' && !(p.nitroUntil>t)) || (kind==='candy' && this.special(p.id))) {
      this.exitAction(p);
      if (position) {
        this[position]=p.id;
        if (position==='leader') {
          this.leadUntil=t+this.remaining+PHOTO;
          p.stats.leads+=n;
        }
      }
      arrange(this.players,this.leader);
      if (specials.has(kind)) {
        const duration=effectSeconds[kind];
        const effect={kind,id:p.id,at:t,until:extend(old?.until??0,duration)};
        if (kind==='water') {
          effect.targetCamp=p.camp==='yi'?'bu':'yi';
          effect.targets=this.opponents(p).slice(0,5).map(q=>q.id);
          // A runner changing actions mid-sweep must not retime other impacts.
          effect.sweep=effect.targets.slice();
        }
        this.effects.push(effect);
      }
    }
    switch (rule.icon) {
      case 'beer':
        if(n%2)this.setRunnerCamp(p,p.camp==='yi'?'bu':'yi');
        break;
      case 'candy': p.giant=extend(p.giant,GIANT_SECONDS); break;
      case 'rose': this.banana(p,throws); break;
      case 'popper': p.nitroUntil=extend(p.nitroUntil,teamRules.popper.seconds);break;
      default: break;
    }
    if(kind==='rose' && throws.length<n){
      const detail=throws.length?'新增'+throws.length+'次扔香蕉皮':'香蕉皮已满，未追加';
      return {...this.note(p.name+' · '+detail,kind),roseThrows:throws.length};
    }
    const action=!isNew && kind==='join'?'跑操打卡':kind==='heart' && !isNew?'爱心打卡':rule.action;
    return this.note(p.name+' · '+action+(n>1?' ×'+n:''),rule.icon);
  }

  banana(p,throws) {
    const targetCamp=p.camp==='yi'?'bu':'yi';
    for(const delay of throws){
      const at=this.now+delay;
      const peel={kind:'peel',id:p.id,at,until:at+BANANA_FLIGHT+teamRules.rose.seconds,targetCamp};
      this.effects.push(peel);
      if(!delay)this.launchPeel(peel);
    }
  }

  // Pick runners only on release. A queued throw neither reserves a runner
  // nor follows the sender across lanes after a beer.
  launchPeel(peel){
    const {id,targetCamp,until}=peel;
    const camp=targetCamp==='yi'?'bu':'yi';
    const sender=this.players.find(p=>p.id===id && p.camp===camp)??{id:camp==='yi'?-1:-2,camp,row:0};
    const targets=this.opponents(sender).slice(0,5);
    peel.launched=true;
    peel.target=targets[0]?.id;
    for(const q of targets){
      this.effects.push({kind:'trip',id:q.id,at:peel.at+BANANA_FLIGHT,until,targetCamp});
    }
  }

  event(value) {
    if (value==='photo') {
      this.jump=null;
      this.entrances=[];
      this.photoUntil=this.now+PHOTO;
      this.album={round:this.round, weather:this.weather, at:this.now,
        jumps:this.jumpsThisRound,laps:Math.floor(this.distance+1e-8),
        players:this.players.map(({name,id,white,camp,stats})=>({name,id,white,camp,stats:{...stats}}))};
      return this.note('毕业合照 · 茄子！','photo');
    }
    return fail('未知的趣味活动');
  }

  updateSky() {
    const sky=['sun','rain','sun','snow','sun'][Math.min(4,Math.floor(5*this.elapsed/ROUND))];
    if (this.weather!==sky) {
      this.weather=sky;
      this.note({sun:'太阳出来啦！',rain:'下雨啦，撑开小伞！',snow:'下雪啦，穿好棉袄！'}[sky],'weather');
    }
  }

  newRound() {
    const rides=this.remainingRides();
    const a=this.album;
    this.previousRace=a?.round===this.round?{
      count:a.players.length,laps:a.laps,jumps:a.jumps,
      finished:a.camps?.finished??false,winner:a.camps?.winner??null,
    }:null;
    this.jumpsThisRound=0;
    this.jump=null;
    this.round++;
    this.course=startCourse();
    this.elapsed=this.distance=this.photoUntil=this.leader=this.leadUntil=this.yiMate=this.buMate=0;
    this.entrances=[];
    this.effects=[];
    this.album=null;
    this.feed=[];
    for (const p of [...this.players]) {
      if (!rides.has(p.id)) {
        this.remove(p);
        continue;
      }
      // Restore before replaying queued gifts so the sender's newer action
      // wins. A second pair of sunglasses extends the previous ride once.
      Object.assign(p,{since:0,stats:stats(),giant:0,fall:0,nitroUntil:0,highlight:0});
      this.effects.push({kind:'emperor',id:p.id,at:this.now,until:this.now+rides.get(p.id)});
    }
    arrange(this.players,0);
    this.updateSky();
    this.note('第 '+this.round+' 场 · 跑步走！','whistle');
    for (const cmd of this.pending.splice(0)) {
      const result=this.dispatch(cmd);
      if (!result.ok) this.note(cmd.name+' · '+result.message);
    }
  }

  tick(seconds) {
    if (this.paused || !Number.isFinite(seconds) || seconds<=0) return;
    // Split long steps at the exact phase boundary, including after a sleeping laptop wakes.
    let left=Math.min(seconds,this.photo?this.photoUntil-this.now:this.remaining+PHOTO);
    while (left>1e-8) {
      const photographing=this.photo;
      let dt=Math.min(left,photographing?this.photoUntil-this.now:this.remaining);
      if(!photographing)for(const e of this.effects){
        if(e.kind==='peel' && !e.launched && e.at>this.now)dt=Math.min(dt,e.at-this.now);
      }
      left-=dt;
      this.now+=dt;
      if (this.jump && this.jump.until<=this.now) this.jump=null;
      if (photographing) {
        if (this.now>=this.photoUntil-1e-8) this.newRound();
        continue;
      }
      this.elapsed+=dt;
      const previous=this.course;
      this.course=advanceCourse(previous,dt);
      holdLaneEffects(this,'yi',this.course.yi.stopped-previous.yi.stopped);
      holdLaneEffects(this,'bu',this.course.bu.stopped-previous.bu.stopped);
      this.distance=Math.max(this.course.yi.meters,this.course.bu.meters)/LAP_METERS;
      if(this.leader)this.leadUntil=this.now+this.remaining+PHOTO;
      for (const e of this.effects) if (e.kind==='trip' && !e.hit && this.now>=e.at) {
        e.hit=true;
        const p=this.players.find(q=>q.id===e.id);
        if (p) {p.stats.falls++; p.fall=e.until;}
      }
      this.effects=this.effects.filter(e=>e.until>this.now);
      for(const e of this.effects)if(e.kind==='peel' && !e.launched && e.at<=this.now+1e-9)this.launchPeel(e);
      if(this.entrances[0]?.until<=this.now)this.entrances=[];
      for (const p of this.players) {
        p.stats.laps=Math.max(0,Math.floor(this.course[p.camp].meters/LAP_METERS-p.since+1e-8));
      }
      this.updateSky();
      if (this.distance>=RACE_LAPS) this.event('photo');
    }
  }

  snapshot() {
    const {now,elapsed,round,paused,weather,players,leader,leadUntil,yiMate,buMate,
      effects,feed,photoUntil,album,front,distance,jump,jumpsThisRound,previousRace}=this;
    return {...this.nextInfo(),remaining:this.remaining,lapSeconds:LAP,jump,jumpsThisRound,previousRace,
      now,elapsed,round,paused,auto:false,demo:false,weather,players,leader,leadUntil,yiMate,buMate,
      effects,feed,photoUntil,album,front,distance,entrances:this.entrances};
  }
}
