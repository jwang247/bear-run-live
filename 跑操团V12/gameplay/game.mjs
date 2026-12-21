// One shared clock for the control desk, the capture window and the photo.
export const ROUND = 300, PHOTO = 8, LAP = 29, LIMIT = 51;
export const JUMP_TEXT='小熊跳一下', JUMP_SECONDS=.95;
export const PACER_ROW = 1.46;
export const RUN_RATE = .949; // Recording speed relative to the full music track.
export const STEP_SECONDS = 187.10755 / (536 * RUN_RATE); // 536 drum beats in a repeat.
export const gifts = [
  ['heart', '小心心', '加入跑操'], ['beer', '大啤酒', '更换性别'],
  ['candy', '棒棒糖', '熊熊变大'], ['rose', '玫瑰', '扔香蕉皮'],
  ['popper', '鲜花', '螺旋起飞'], ['love', '加油鸭', '前排领队'],
  ['hug', '爱你呦', '公主抱'],
  ['swan', '天鹅之梦', '和一二牵手跑'], ['flowers', '送你花花', '和布布牵手跑'],
  ['water', '抖音', '水枪扫射'], ['emperor', '墨镜', '皇帝驾到'],
  ['tycoon', '闪耀星辰', '豪华跑车'],
].map(([icon, gift, action]) => ({icon, gift, action}));
export const canonicalGift = name => name === '爱你哟' ? '爱你呦'
  : name === '抖音音符' ? '抖音'
  : typeof name === 'string' && /^thug\s*life$/i.test(name) ? '墨镜' : name;
// Preview-only actions do not add aliases or entries to the gift catalogue.
const trials = new Map([['hug','公主抱'],['wand','全员变装']]);
const positions = new Map([['love','leader'], ['swan','yiMate'], ['flowers','buMate']]);
export const FLIGHT_SECONDS=6;
export const effectSeconds=Object.freeze({water:5,emperor:60,tycoon:60,hug:20});
const specials = new Set(Object.keys(effectSeconds));
const giftIcons=new Map(gifts.map(g=>[g.gift,g.icon]));
const GIANT_SECONDS=12;
const MAX_SINGLE_SECONDS=Math.max(...Object.values(effectSeconds),GIANT_SECONDS,FLIGHT_SECONDS);
const MAX_PENDING=500;
const extendedTime=(old,duration,n)=>Math.min(duration*3,Math.max(0,old)+duration*n);
const rotations=(old,n)=>Math.min(n,Math.max(0,3-Math.ceil(Math.max(0,old)/FLIGHT_SECONDS)));
export const skies = {auto:'自动', sun:'晴天', rain:'下雨', snow:'下雪'};
const demoNames = '奶糖 阿布 小满 团团 桃子 晚风 小米 豆豆 芝麻 泡芙 橘子 晚晚 布丁 奶盖 芋圆 奶茶 糯米 年糕 糖糖 皮皮 果果 雪糕 香菜 星星 可可 汤圆 仔仔 点点 豆包 优优 小鱼 橙子 安安 大栗 花卷 白白 朵朵 圆圆 糖豆 小熊 小梨 米粒'.split(' ');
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

// The first runner is at the front of three lanes. A pair always shares a row.
function arrange(players, leader) {
  const rows = [];
  const taken = new Set();
  const byId = new Map(players.map(p=>[p.id,p]));
  const queue = [...players].sort((a,b)=>(b.id===leader)-(a.id===leader) || b.id-a.id);
  for (const p of queue) {
    if (taken.has(p.id)) continue;
    const mate = byId.get(p.mate);
    let row = rows.find(r=>r.length <= (mate ? 1 : 2));
    if (!row) rows.push(row=[]);
    row.push(p);
    taken.add(p.id);
    if (mate) { row.push(mate); taken.add(mate.id); }
  }
  rows.forEach((row,i)=>row.forEach((p,j)=>{
    p.lane = row.length===1 ? 1 : j;
    p.row = i * 20 / Math.max(16,rows.length+1);
  }));
}

export class Game {
  constructor({demo=true,allowChatJoin=true,carryPlayers=true,runningOrder}={}) {
    this.runningOrder=runningOrder;
    this.allowChatJoin=allowChatJoin;
    this.carryPlayers=carryPlayers;
    this.players = [];
    this.ids = new Map();
    this.now = this.elapsed = this.distance = this.sequence = this.playerId = 0;
    this.round = 1;
    this.jumpsThisRound = 0;
    this.weatherPicks = 0;
    this.previousRace = null;
    this.paused = false;
    this.demo = demo;
    this.auto = true;
    this.weatherMode = 'auto';
    this.weather = 'sun';
    this.feed = [];
    this.effects = [];
    this.invites = [];
    this.leader = this.leadUntil = this.yiMate = this.buMate = this.costumeUntil = this.frozenUntil = 0;
    this.nextShow = 20;
    this.showIndex = 0;
    this.album = null;
    this.photoUntil = 0;
    this.pending = [];
    this.jump = null;
    this.fill();
  }

  fill() {
    if (!this.demo) return;
    for (let i=0; i<demoNames.length && this.players.length<LIMIT; i++) {
      if (!this.ids.has('demo:'+i)) this.add('demo:'+i,demoNames[i],true);
    }
  }

  get front() { return wrapped(PACER_ROW/20 + this.distance); }
  get photo() { return this.photoUntil>this.now; }

  // Estimate the effect the renderer can actually finish, including a
  // second gift extending an existing action and the three-duration cap.
  actionSeconds(uid,gift,count=1){
    const kind=giftIcons.get(gift),p=this.ids.get(uid);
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
  queueForNext(uid,type,gift,text,count=1) {
    if(this.hosted && !this.carryPlayers){
      if(this.photo)return true;
      if(this.lobby)return false;
      const remaining=ROUND-this.elapsed;
      if(type==='gift')return remaining<=2 ||
        this.actionSeconds(uid,gift,count)>remaining+1e-8;
      return remaining<=2 && type==='chat' && text==='加入' && !this.ids.has(uid);
    }
    // Preserve the old non-hosted rule for final-second heart arrivals.
    return this.photo || (!this.carryPlayers && this.elapsed>=ROUND-2 &&
      !this.ids.has(uid) && type==='gift' &&
        (gift==='小心心' || this.pending.some(cmd=>cmd.uid===uid)));
  }

  // The portrait replaces the track for PHOTO seconds. Freeze the remaining
  // riding time at the instant the portrait began, even on a split tick.
  remainingRides() {
    const rides=new Map();
    if (this.carryPlayers) return rides;
    const finish=this.photoUntil ? this.photoUntil-PHOTO : this.now+(ROUND-this.elapsed);
    for (const e of this.effects) {
      if (e.kind==='emperor' && e.until-finish>1e-8) rides.set(e.id,e.until-finish);
    }
    return rides;
  }

  reservedIds() {
    const rides=this.remainingRides();
    const seats=new Set(this.pending.map(cmd=>cmd.uid));
    for (const [key,p] of this.ids) {
      if (!p.demo && (this.carryPlayers ? p.lastRound>=this.round : rides.has(p.id))) seats.add(key);
    }
    return seats;
  }

  hasNextSeat(uid) {
    const seats=this.reservedIds();
    return seats.has(uid) || seats.size<LIMIT;
  }

  nextInfo(){
    const nextSeats=this.reservedIds().size;
    const nextFull=nextSeats>=LIMIT || this.pending.length>=MAX_PENDING;
    const remaining=ROUND-this.elapsed;
    const giftWindow=this.photo||remaining<=2?'next':remaining+1e-8<MAX_SINGLE_SECONDS?'mixed':'now';
    return {nextSeats,nextFull,giftWindow};
  }

  add(uid,name,demo=false) {
    const id = ++this.playerId;
    const p = {id,name,demo,white: (id*7 % 13)<6, highlight:demo ? 0 : this.now+5,
      joined:demo ? -10 : this.now, stats:stats(), since:this.distance,
      giant:0,flightUntil:0,flightStart:0,fall:0,mate:0,pairUntil:0};
    this.players.push(p);
    this.ids.set(uid,p);
    arrange(this.players,this.leader);
    return p;
  }

  separate(p) {
    const mate = this.players.find(q=>q.id===p.mate);
    if (mate) mate.mate = mate.pairUntil = 0;
    p.mate = p.pairUntil = 0;
  }

  remove(p) {
    this.exitAction(p);
    this.players.splice(this.players.indexOf(p),1);
    for (const [key,member] of this.ids) if (member === p) this.ids.delete(key);
    this.invites = this.invites.filter(v=>v.from!==p.id && v.to!==p.id);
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
    if (type==='auto' && typeof value==='boolean') {
      this.auto=value;
      this.nextShow=this.elapsed+20;
      return ok(value?'自动趣味活动已开启':'已关闭自动活动');
    }
    if (type==='weather' && typeof value==='string' && Object.hasOwn(skies,value)) {
      this.weatherMode=value;
      this.updateSky();
      return ok('天气 · '+skies[value]);
    }
    if (type==='demo' && typeof value==='boolean') {
      this.demo=value;
      if (value) this.fill();
      else for (const p of [...this.players]) if (p.demo) this.remove(p);
      arrange(this.players,this.leader);
      return ok(value?'演示队员已入场':'演示队员已退场');
    }
    if (type==='event') {
      if (this.photo) return fail('正在拍合照，稍等几秒');
      return this.event(value);
    }
    const preview=type==='preview' && trials.has(input.action);
    if (type!=='chat' && type!=='gift' && !preview) return fail('未知指令');
    const name=cleanNickname(input.name);
    if (!name) return fail('请输入有效的观众昵称（最多 '+MAX_NICKNAME_LENGTH+' 个字符）');
    const localUid='local:'+name;
    const uid=input.uid===localUid?localUid:clean(input.uid,128)||localUid;
    const gift=canonicalGift(clean(input.gift,32));
    const text=type==='chat'?cleanChatText(input.text):'';
    if (type==='gift' && !gift) return fail('缺少礼物名称');
    if (type==='gift' && !gifts.some(rule=>rule.gift===gift)) return fail('未绑定此礼物');
    // A room-wide command, never an admission or a future round reservation.
    if (type==='chat' && text===JUMP_TEXT) return this.jumpOnce();
    // Check before photo queuing and again on replay, including invitations.
    if (type==='chat' && !this.allowChatJoin) {
      const member = this.photo && !this.carryPlayers
        ? this.pending.some(cmd=>cmd.type==='gift' && cmd.uid===uid)
        : this.ids.has(uid);
      if (!member || text==='加入' || text==='报到') return fail('仅限在队成员互动');
    }
    if (type==='chat' && !/^(加入|报到|找我|取消贴贴|贴贴.*|同意.*)$/.test(text)) return fail('可以发送「加入」「找我」「贴贴 @昵称」「同意」或「取消贴贴」');
    let target='';
    if (/^(贴贴|同意)/.test(text)) {
      const rawTarget=text.slice(2).trim().replace(/^[@＠]/,'').trim();
      target=cleanNickname(rawTarget);
      if (rawTarget && !target) return fail('请输入有效的目标昵称（最多 '+MAX_NICKNAME_LENGTH+' 个字符）');
    }
    if (this.hosted && type==='chat' && text!=='加入' && (this.photo || !this.ids.has(uid)))
      return fail(this.photo?'请在跑道上互动':'请先发「报名」入队');
    const count=Math.max(1,Math.min(9999,Math.trunc(Number(input.count)) || 1));
    if (this.queueForNext(uid,type,gift,text,count)) {
      if (this.hosted && type==='chat' &&
          (this.pending.some(cmd=>cmd.uid===uid) || this.remainingRides().has(this.ids.get(uid)?.id)))
        return {ok:true,ignored:'already_queued'};
      if (this.pending.length>=MAX_PENDING) return fail(this.hosted?'下场队列已满，暂时无法排队':'合照期间等待人数过多');
      if (!this.hasNextSeat(uid)) return fail('下一场已满，暂时无法排队');
      this.pending.push({...input,uid,name});
      if(!this.photo)this.note(name+' · 下一场出发！','pop',2);
      return ok('拍照结束后生效');
    }
    // Final-second heart reservations can predate a new ride. Never promise
    // a 52nd seat and silently discard one of the accepted gifts at reset.
    if (!this.hosted && !this.carryPlayers && gift==='墨镜' && this.pending.length && !this.hasNextSeat(uid)) {
      return fail('下一场已满，暂时无法排队');
    }
    let p=this.ids.get(uid);
    const isNew = !p;
    if (!p) {
      if (type==='chat' && !['加入','报到'].includes(text) && !text.startsWith('贴贴')) return fail('请先发「加入」');
      let reserved;
      if (type==='chat' && text.startsWith('贴贴')) {
        const matches=this.players.filter(q=>q.name===target);
        if (matches.length!==1 || matches[0].mate || target===name) return fail('请选择在场且未牵手的其他小熊');
        reserved=matches[0];
      }
      if (this.players.length>=LIMIT) {
        const extra=this.players.find(q=>q.demo && !q.mate && q!==reserved) || this.players.find(q=>q.demo && q!==reserved);
        if (!extra) return fail('本场已满，下一轮再来报到');
        this.remove(extra);
      }
      p=this.add(uid,name);
    }
    p.name=name;
    p.highlight=this.now+5;
    p.lastRound=this.round;
    if (type==='chat') return this.chat(p,text,isNew,target);
    const rule = preview ? {icon:input.action,action:trials.get(input.action)}
      : gifts.find(g=>g.gift===gift);
    return this.gift(p,rule,count,isNew);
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

  chat(p,text,isNew,target) {
    if (text==='取消贴贴') {
      this.separate(p);
      this.invites=this.invites.filter(v=>v.from!==p.id && v.to!==p.id);
      arrange(this.players,this.leader);
      return this.note(p.name+' 回到队伍啦');
    }
    if (!/^(贴贴|同意)/.test(text)) return this.note(p.name+(isNew?' 加入跑操啦！':' 在这里！'),'join');
    const matches=this.players.filter(q=>q.name===target && q.id!==p.id);
    const incoming=this.invites.filter(v=>v.to===p.id && (!target || matches.some(q=>q.id===v.from)));
    const accept=text.startsWith('同意') || incoming.length>0;
    if (accept && !incoming.length) return fail('没有待确认的邀请');
    if (incoming.length>1) return fail('有多份邀请，请发「同意 @昵称」');
    if (!accept && matches.length!==1) return fail(matches.length>1?'昵称重复，暂时无法邀请':'请输入另一位在场观众的完整昵称');
    const q=accept ? this.players.find(m=>m.id===incoming[0].from) : matches[0];
    if (!q || p.mate || q.mate) return fail('已有搭档，先发「取消贴贴」');
    if (this.special(p.id) || this.special(q.id)) return fail('正在进行专属动作，请稍后再贴贴');
    this.invites=this.invites.filter(v=>v.from!==p.id);
    if (!accept && !q.demo) {
      this.invites.push({from:p.id,to:q.id,until:this.now+30});
      return this.note(p.name+' 邀请 '+q.name+' 贴贴，发「同意」', 'pop', 6);
    }
    this.invites=this.invites.filter(v=>![p.id,q.id].includes(v.from) && ![p.id,q.id].includes(v.to));
    p.mate=q.id; q.mate=p.id;
    p.pairUntil=q.pairUntil=this.now+30;
    p.highlight=q.highlight=this.now+5;
    arrange(this.players,this.leader);
    return this.note(p.name+' 和 '+q.name+' 牵手跑！','love');
  }

  special(id) {
    return this.players.some(q=>q.id===id && q.flightUntil>this.now) || this.leader===id || this.yiMate===id || this.buMate===id ||
      this.effects.some(e=>specials.has(e.kind) && (e.id===id || e.partner===id || e.targets?.includes(id)));
  }

  idle(p) {
    return !this.special(p.id) && !p.mate && !(p.flightUntil>this.now || p.giant>this.now || p.fall>this.now)
      && !this.effects.some(e=>e.id===p.id && (e.kind==='sleep' || e.kind==='trip'));
  }

  // Tear down both sides of a carry/pair before changing the sender's pose.
  // A target stepping out of a water spray must not cancel other targets.
  exitAction(p) {
    for (const key of positions.values()) if (this[key]===p.id) this[key]=0;
    if (!this.leader) this.leadUntil=0;
    this.separate(p);
    this.invites=this.invites.filter(v=>v.from!==p.id && v.to!==p.id);
    p.giant=p.flightStart=p.flightUntil=p.fall=0;
    this.effects=this.effects.filter(e=>{
      if (e.partner===p.id || (e.id===p.id && (specials.has(e.kind) || e.kind==='sleep' || e.kind==='trip'))) return false;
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
    const position=positions.get(kind);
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
      case 'wand': this.costumeUntil=extend(this.costumeUntil,15); break;
      case 'rose': this.banana(p, n); break;
      case 'popper':
        // Queue complete rotations. A second flower never snaps a flying runner back to the track.
        if (!(p.flightUntil>t)) p.flightStart=p.flightUntil=t;
        p.flightUntil+=FLIGHT_SECONDS*rotations(p.flightUntil-t,n);
        break;
      default: break;
    }
    const action=rule.icon==='heart' && !isNew?'爱心打卡':rule.action;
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
        players:this.players.map(({name,id,white,stats,mate})=>({name,id,white,stats:{...stats},mate}))};
      return this.note('毕业合照 · 茄子！','photo');
    }
    if (value==='freeze') {
      if (!this.players.length) return fail('先让小熊加入跑操');
      this.effects=this.effects.filter(e=>e.kind!=='sleep' && !e.freeze);
      this.frozenUntil=this.now+4.2;
      for (const [i,p] of this.players.entries()) {
        if ((i+this.round)%6===0 && !this.special(p.id)) this.effects.push({kind:'trip',freeze:true,id:p.id,at:this.now+.5,until:this.now+1.9});
      }
      return this.note('全体立正！谁动谁是小懒熊','whistle',4);
    }
    if (value==='sleep') {
      if (!this.players.length) return fail('先让小熊加入跑操');
      const pool=this.players.filter(p=>this.idle(p));
      if (!pool.length) return fail('暂时没有空闲队员');
      const p=pool.reduce((a,b)=>Math.abs(wrapped(this.front-b.row/20)-.45)<Math.abs(wrapped(this.front-a.row/20)-.45)?b:a);
      this.effects=this.effects.filter(e=>e.kind!=='sleep');
      this.effects.push({kind:'sleep',id:p.id,at:this.now,until:this.now+7,front:this.front,row:p.row,lane:p.lane});
      return this.note(p.name+' 睡着了，教练出动！','sleep',5);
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
    this.elapsed=this.distance=this.photoUntil=this.leader=this.leadUntil=this.yiMate=this.buMate=this.costumeUntil=this.frozenUntil=0;
    this.effects=[]; this.invites=[];
    this.nextShow=20; this.showIndex=0;
    if (!this.carryPlayers) {
      this.album=null;
      this.feed=[];
    }
    for (const p of [...this.players]) {
      if (!p.demo && !rides.has(p.id) && (!this.carryPlayers || p.lastRound < this.round-1)) this.remove(p);
      else Object.assign(p,{since:0,stats:stats(),giant:0,fall:0,flightUntil:0,flightStart:0,mate:0,pairUntil:0,highlight:0});
      // Restore before replaying portrait gifts so the sender's newer action
      // wins, and a second pair of sunglasses extends the existing ride once.
      if (!p.demo && rides.has(p.id)) {
        p.lastRound=this.round;
        this.effects.push({kind:'emperor',id:p.id,at:this.now,until:this.now+rides.get(p.id)});
      }
    }
    this.fill();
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
      this.distance+=Math.max(0,this.now-Math.max(before,this.frozenUntil))/LAP*(this.paceFactor??1);
      for (const e of this.effects) if (e.kind==='trip' && !e.hit && this.now>=e.at) {
        e.hit=true;
        const p=this.players.find(q=>q.id===e.id);
        if (p) {p.stats.falls++; p.fall=e.until;}
      }
      this.effects=this.effects.filter(e=>e.until>this.now);
      this.invites=this.invites.filter(e=>e.until>this.now);
      for (const p of this.players) {
        p.stats.laps=Math.floor(this.distance-p.since+1e-8);
        if (p.mate && this.now>=p.pairUntil) { this.separate(p); arrange(this.players,this.leader); }
      }
      this.updateSky();
      if (this.elapsed>=ROUND-1e-8) this.event('photo');
      else if (this.auto && this.players.length && this.elapsed>=this.nextShow) {
        // Retain both event times and leave the third interval free.
        const show=['sleep','freeze',null][this.showIndex++%3];
        if(show)this.event(show);
        this.nextShow=this.elapsed+25;
      }
    }
  }

  snapshot() {
    const {now,elapsed,round,paused,auto,demo,weatherMode,weather,players,leader,leadUntil,yiMate,buMate,costumeUntil,
      frozenUntil,effects,invites,feed,photoUntil,album,front,distance}=this;
    return {...(this.hosted?this.nextInfo():{}),jump:this.jump,jumpsThisRound:this.jumpsThisRound,previousRace:this.previousRace,
      now,elapsed,round,paused,auto,demo,weatherMode,weather,players,leader,leadUntil,yiMate,buMate,costumeUntil,
      frozenUntil,effects,invites,feed,photoUntil,album,front,distance};
  }
}
