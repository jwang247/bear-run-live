import {giftRule,receivedGift,positions} from './gifts.mjs';

// One shared clock for the control desk, the capture window and the photo.
export const WARMUP = 30, ROUND = 180, PHOTO = 8, LAP = 29, LIMIT = 51;
export const JUMP_TEXT='小熊跳一下', JUMP_SECONDS=.95;
export const PACER_ROW = 1.46;
export const RUN_RATE = .949; // Recording speed relative to the full music track.
export const STEP_SECONDS = 187.10755 / (536 * RUN_RATE); // 536 drum beats in a repeat.
export {gifts,canonicalGift} from './gifts.mjs';
export const FLIGHT_SECONDS=6;
export const effectSeconds=Object.freeze({water:5,emperor:60,tycoon:60,hug:20});
const specials = new Set(Object.keys(effectSeconds));
const GIANT_SECONDS=12;
const MAX_SINGLE_SECONDS=Math.max(...Object.values(effectSeconds),GIANT_SECONDS,FLIGHT_SECONDS);
const MAX_PENDING=500;
const extendedTime=(old,duration,n)=>Math.min(duration*3,Math.max(0,old)+duration*n);
const rotations=(old,n)=>Math.min(n,Math.max(0,3-Math.ceil(Math.max(0,old)/FLIGHT_SECONDS)));
export const skies = {auto:'自动', sun:'晴天', rain:'下雨', snow:'下雪'};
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

// Keep the leader at the front and centre a runner alone in the final row.
function arrange(players, leader) {
  const queue = [...players].sort((a,b)=>(b.id===leader)-(a.id===leader) || b.id-a.id);
  const rows=Math.ceil(queue.length/3);
  queue.forEach((p,i)=>{
    p.lane = i%3===0 && i===queue.length-1 ? 1 : i%3;
    p.row = Math.floor(i/3) * 20 / Math.max(16,rows+1);
  });
}

export class Game {
  constructor({runningOrder}={}) {
    this.runningOrder=runningOrder;
    this.players = [];
    this.ids = new Map();
    this.now = this.elapsed = this.distance = this.sequence = this.playerId = 0;
    this.round = 1;
    this.jumpsThisRound = 0;
    this.weatherPicks = 0;
    this.previousRace = null;
    this.paused = false;
    this.weatherMode = 'auto';
    this.weather = 'sun';
    this.feed = [];
    this.effects = [];
    this.leader = this.leadUntil = this.yiMate = this.buMate = 0;
    this.album = null;
    this.photoUntil = 0;
    this.pending = [];
    this.jump = null;
  }

  get front() { return wrapped(PACER_ROW/20 + this.distance); }
  get photo() { return this.photoUntil>this.now; }

  // Estimate the effect the renderer can actually finish, including a
  // second gift extending an existing action and the three-duration cap.
  actionSeconds(uid,gift,count=1){
    const kind=giftRule(gift)?.icon,p=this.ids.get(uid);
    if(kind==='water')return effectSeconds.water;
    if(kind==='rose'){
      const targets=Math.min(12,3+2*count,this.players.filter(q=>q!==p&&!this.special(q.id)).length);
      return Math.max(4,.44+(targets-1)*.28+1.65);
    }
    if(kind==='popper'){
      const old=Math.max(0,(p?.flightUntil??0)-this.now);
      return old+rotations(old,count)*FLIGHT_SECONDS;
    }
    if(kind==='candy')return extendedTime((p?.giant??0)-this.now,GIANT_SECONDS,count);
    if(!specials.has(kind))return 0;
    const old=p&&this.effects.find(e=>e.id===p.id&&e.kind===kind);
    return extendedTime((old?.until??0)-this.now,effectSeconds[kind],count);
  }
  queueForNext(uid,gift,count=1) {
    if(this.photo)return true;
    if(this.lobby)return false;
    const remaining=ROUND-this.elapsed;
    return remaining<=2 || this.actionSeconds(uid,gift,count)>remaining+1e-8;
  }

  // The portrait replaces the track for PHOTO seconds. Freeze the remaining
  // riding time at the instant the portrait began, even on a split tick.
  remainingRides() {
    const rides=new Map();
    const finish=this.photoUntil ? this.photoUntil-PHOTO : this.now+(ROUND-this.elapsed);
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
    const remaining=ROUND-this.elapsed;
    const giftWindow=this.photo||remaining<=2?'next':remaining+1e-8<MAX_SINGLE_SECONDS?'mixed':'now';
    return {nextSeats,nextFull,giftWindow};
  }

  add(uid,name) {
    const id = ++this.playerId;
    const p = {id,name,white: (id*7 % 13)<6, highlight:this.now+5,
      joined:this.now, stats:stats(), since:this.distance,
      giant:0,flightUntil:0,flightStart:0,fall:0};
    this.players.push(p);
    this.ids.set(uid,p);
    arrange(this.players,this.leader);
    return p;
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
    if (type==='weather' && typeof value==='string' && Object.hasOwn(skies,value)) {
      this.weatherMode=value;
      this.updateSky();
      return ok('天气 · '+skies[value]);
    }
    if (type==='event') {
      if (this.photo) return fail('正在拍合照，稍等几秒');
      return this.event(value);
    }
    // Only the shared jump reaches the simulation from chat. All questions
    // (including signup and locating a runner) live in the rules layer.
    if (type==='chat')return cleanChatText(input.text)===JUMP_TEXT ? this.jumpOnce() : fail('未识别的互动口令');
    if (type!=='gift')return fail('仅允许实际收到的礼物入队');
    const name=cleanNickname(input.name);
    if (!name) return fail('请输入有效的观众昵称（最多 '+MAX_NICKNAME_LENGTH+' 个字符）');
    const localUid='local:'+name;
    const uid=input.uid===localUid?localUid:clean(input.uid,128)||localUid;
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
    const member=this.ids.get(uid);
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
    const runners=order?.team ?? [...this.players,{id:-1},{id:-2}];
    const pool=runners.filter(p=>this.idle(p) && (p.id<0 || this.now-p.joined>=1));
    if(!pool.length) return {ok:true,ignored:'jump_unavailable'};
    const picked=pool[Math.floor(Math.random()*pool.length)];
    this.jump={id:picked.id,at:this.now,until:this.now+JUMP_SECONDS};
    this.jumpsThisRound++;
    return ok('随机一只小熊跳一下');
  }

  special(id) {
    return this.players.some(q=>q.id===id && q.flightUntil>this.now) || this.leader===id || this.yiMate===id || this.buMate===id ||
      this.effects.some(e=>specials.has(e.kind) && (e.id===id || e.partner===id || e.targets?.includes(id)));
  }

  idle(p) {
    return !this.special(p.id) && !(p.flightUntil>this.now || p.giant>this.now || p.fall>this.now)
      && !this.effects.some(e=>e.id===p.id && e.kind==='trip');
  }

  // Release a carried runner before changing the sender's pose.
  // A target stepping out of a water spray must not cancel other targets.
  exitAction(p) {
    for (const key of positions) if (this[key]===p.id) this[key]=0;
    if (!this.leader) this.leadUntil=0;
    p.giant=p.flightStart=p.flightUntil=p.fall=0;
    this.effects=this.effects.filter(e=>{
      if (e.partner===p.id || (e.id===p.id && (specials.has(e.kind) || e.kind==='trip'))) return false;
      if (e.targets?.includes(p.id)) e.targets=e.targets.filter(id=>id!==p.id);
      return true;
    });
  }

  waterTargets(p) {
    // Rendering reserves rows for the mascots, companions and exclusive spots.
    // Use the displayed order, not insertion order or IDs, especially at bends.
    const team=this.runningOrder?.({...this.snapshot(),source:{preview:true}}).team ?? this.players;
    const sender=team.find(q=>q.id===p.id);
    if (!sender) return [];
    return team.filter(q=>q.id!==p.id && !q.pacer && q.row<sender.row && this.idle(q))
      .sort((a,b)=>b.row-a.row || Math.abs(a.lane-sender.lane)-Math.abs(b.lane-sender.lane))
      .slice(0,5).map(q=>q.id);
  }

  hugPartner(p) {
    const participants=this.players.filter(q=>q.id!==p.id && this.idle(q));
    if (participants.length) return participants[Math.floor(Math.random()*participants.length)].id;
    // A mascot cannot simultaneously hold hands and be carried.
    return [-1,-2].find(id=>{
      const owner=id===-1 ? this.yiMate : this.buMate;
      return (!owner || owner===p.id) && !this.effects.some(e=>e.partner===id && e.id!==p.id);
    }) ?? (-1000-p.id); // An effect-only partner, never a player or a spectator.
  }

  gift(p,rule,n,isNew) {
    const t=this.now;
    const extend=(end,duration)=>t+extendedTime(end-t,duration,n);
    const kind=rule.icon;
    // Race time is frozen during warm-up. A negative offset from the
    // whistle lets a late arrival finish its leap without restarting it.
    if(isNew && this.lobby && kind==='heart')p.warmHeartAt=t-this.lobby.remaining;
    const position=rule.position;
    const old=this.effects.find(e=>e.id===p.id && e.kind===kind);
    const partner=kind==='hug' ? (old?.partner ?? this.hugPartner(p)) : undefined;
    if (position || specials.has(kind) || (kind==='popper' && !(p.flightUntil>t)) || (kind==='candy' && this.special(p.id))) {
      this.exitAction(p);
      if (position) {
        const mascot=kind==='swan' ? -1 : kind==='flowers' ? -2 : 0;
        if (mascot) this.effects=this.effects.filter(e=>e.partner!==mascot);
        this[position]=p.id;
        if (position==='leader') {
          this.leadUntil=t+ROUND-this.elapsed+PHOTO;
          p.stats.leads+=n;
        }
      }
      arrange(this.players,this.leader);
      if (specials.has(kind)) {
        const duration=effectSeconds[kind];
        const effect={kind,id:p.id,at:t,until:kind==='water' ? t+duration : extend(old?.until??0,duration)};
        if (kind==='water') {
          effect.targets=this.waterTargets(p);
          // A runner changing actions mid-sweep must not retime other impacts.
          effect.sweep=effect.targets.slice();
        }
        if (kind==='hug') effect.partner=partner;
        this.effects.push(effect);
      }
    }
    switch (rule.icon) {
      case 'beer': if (n%2) p.white=!p.white; break;
      case 'candy': p.giant=extend(p.giant,GIANT_SECONDS); break;
      case 'rose': this.banana(p, n); break;
      case 'popper':
        // Queue complete rotations. A second flower never snaps a flying runner back to the track.
        if (!(p.flightUntil>t)) p.flightStart=p.flightUntil=t;
        p.flightUntil+=FLIGHT_SECONDS*rotations(p.flightUntil-t,n);
        break;
      default: break;
    }
    const action=!isNew && kind==='join'?'跑操打卡':kind==='heart' && !isNew?'爱心打卡':rule.action;
    return this.note(p.name+' · '+action+(n>1?' ×'+n:''),rule.icon);
  }

  banana(p,n) {
    const rows=Math.max(...this.players.map(q=>q.row))+1;
    const behind=q=>(q.row-p.row+rows)%rows || rows;
    const targets=this.players.filter(q=>q.id!==p.id && !this.special(q.id))
      .sort((a,b)=>behind(a)-behind(b) || Math.abs(a.lane-p.lane)-Math.abs(b.lane-p.lane))
      .slice(0,Math.min(12,3+2*n));
    this.effects=this.effects.filter(e=>e.kind!=='peel' || e.id!==p.id);
    this.effects.push({kind:'peel',id:p.id,at:this.now,until:this.now+4,front:this.front,row:p.row,lane:p.lane});
    targets.forEach((q,i)=>{
      this.effects=this.effects.filter(e=>e.kind!=='trip' || e.id!==q.id);
      const at=this.now+.44+i*.28;
      this.effects.push({kind:'trip',id:q.id,at,until:at+1.65});
    });
  }

  event(value) {
    if (value==='photo') {
      this.jump=null;
      this.photoUntil=this.now+PHOTO;
      this.album={round:this.round, weather:this.weather, at:this.now,
        jumps:this.jumpsThisRound,weatherPicks:this.weatherPicks,laps:Math.floor(this.distance+1e-8),
        players:this.players.map(({name,id,white,stats})=>({name,id,white,stats:{...stats}}))};
      return this.note('毕业合照 · 茄子！','photo');
    }
    return fail('未知的趣味活动');
  }

  updateSky() {
    const sky=this.weatherMode==='auto' ? ['sun','rain','sun','snow','sun'][Math.min(4,Math.floor(5*this.elapsed/ROUND))] : this.weatherMode;
    if (this.weather!==sky) {
      this.weather=sky;
      this.note({sun:'太阳出来啦！',rain:'下雨啦，撑开小伞！',snow:'下雪啦，穿好棉袄！'}[sky],'weather');
    }
  }

  newRound() {
    const rides=this.remainingRides();
    const a=this.album;
    this.previousRace=a?.round===this.round?{
      count:a.players.length,laps:a.laps,jumps:a.jumps,weatherPicks:a.weatherPicks,
    }:null;
    this.jumpsThisRound=this.weatherPicks=0;
    this.jump=null;
    this.round++;
    this.elapsed=this.distance=this.photoUntil=this.leader=this.leadUntil=this.yiMate=this.buMate=0;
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
      Object.assign(p,{since:0,stats:stats(),giant:0,fall:0,flightUntil:0,flightStart:0,highlight:0});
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
    let left=Math.min(seconds, ROUND+PHOTO);
    while (left>1e-8) {
      const photographing=this.photo;
      const dt=Math.min(left,photographing?this.photoUntil-this.now:ROUND-this.elapsed);
      left-=dt;
      const before=this.now;
      this.now+=dt;
      if (this.jump && this.jump.until<=this.now) this.jump=null;
      if (photographing) {
        if (this.now>=this.photoUntil-1e-8) this.newRound();
        continue;
      }
      this.elapsed+=dt;
      this.distance+=(this.now-before)/LAP*(this.paceFactor??1);
      for (const e of this.effects) if (e.kind==='trip' && !e.hit && this.now>=e.at) {
        e.hit=true;
        const p=this.players.find(q=>q.id===e.id);
        if (p) {p.stats.falls++; p.fall=e.until;}
      }
      this.effects=this.effects.filter(e=>e.until>this.now);
      for (const p of this.players) {
        p.stats.laps=Math.floor(this.distance-p.since+1e-8);
      }
      this.updateSky();
      if (this.elapsed>=ROUND-1e-8) this.event('photo');
    }
  }

  snapshot() {
    const {now,elapsed,round,paused,weatherMode,weather,players,leader,leadUntil,yiMate,buMate,
      effects,feed,photoUntil,album,front,distance,jump,jumpsThisRound,previousRace}=this;
    return {...this.nextInfo(),jump,jumpsThisRound,previousRace,
      now,elapsed,round,paused,auto:false,demo:false,weatherMode,weather,players,leader,leadUntil,yiMate,buMate,
      effects,feed,photoUntil,album,front,distance};
  }
}
