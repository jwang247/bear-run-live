import {giftRule,giftForQuestion} from './gameplay/gifts.mjs';
import {BANANA_FLIGHT,BANANA_INTERVAL,isCharmed} from './gameplay/race-course.mjs';
// Hosted replies are local, made from game state and the controlled vocabulary.
// Neither the display nickname nor the original comment becomes a model prompt.
import {LIMIT, ROUND, PHOTO, WARMUP, CAMP_GOAL, CAMP_SECONDS, CAMP_EXTRA_METERS, RACE_LAPS, LAP_METERS, raceRemaining, teamRules} from './gameplay/game.mjs';
import {venueFor} from './gameplay/venues.mjs';
import {speechText} from './companion.mjs';
import {localLine} from './intents.mjs';

const nameParts=new Intl.Segmenter('zh',{granularity:'grapheme'});
export function feedback(game,cmd,text,kind='chat'){
  if(!game.hosted)return;
  const parts=Array.from(nameParts.segment(cmd.name),p=>p.segment).slice(0,7);
  // The desk clips at 36 code points. Keep the receipt intact, including
  // the last warning, without splitting an emoji in the sender's name.
  if(kind==='gift'){
    const budget=36-3-Array.from(text).length;
    while(parts.length && Array.from(parts.join('')).length>budget)parts.pop();
  }
  game.feedback((parts.length?parts.join('')+' · ':'')+text,{kind,uid:cmd.uid});
}

function reservation(g,uid){
  if(g.waitingList().has(uid))return '下一场保留席位';
  if(g.photo && g.remainingRides().has(g.ids.get(uid)?.id))return '下一场保留席位';
  return '';
}

function locate(g,uid){
  const player=g.ids.get(uid);
  const next=reservation(g,uid);
  if(next && (g.photo||!player))return next;
  if(g.photo)return g.nextInfo().nextFull?'下一场已满，未查到你的席位':'合影中，未查到你的下一场席位';
  if(!player)return '未查到你的队员或排队记录，发「跳」也能玩';
  player.highlight=g.now+5;
  if(g.lobby){
    g.lobby.locateId=player.id;
    g.lobby.locateUntil=g.lobby.time+4;
    return '已入队，正在原地热身';
  }
  return next?'已点亮小熊，'+next:'已点亮你的小熊！';
}

export function giftResult(g,cmd,returning,roseThrows){
  const rule=giftRule(cmd.gift);
  if(!rule)return returning?'跑操打卡，已在队中':'加入跑操';
  const {icon,action,position}=rule;
  if(icon==='rose' && roseThrows!=null){
    const result=roseThrows?'香蕉皮新增'+roseThrows+'次投掷':'香蕉皮已满，未追加';
    return '收到玫瑰 ×'+cmd.count+'，'+result;
  }
  const team=teamRules[icon];
  const notice=position?'，位置可被接替'
    :icon==='magic'?'，对手看呆，重复只刷新'
    :icon==='rose'?'，命中后对方整队滑倒'
    :team?(team.rate<0?'，对方减速':'，本队加速')
    :['heart','beer'].includes(icon)?'':'，冲突时后者优先';
  const label=icon==='heart'&&returning?'爱心打卡':action;
  if(icon==='beer'&&cmd.count%2===0)return '切换偶数次，原样返回啦！';
  if(g.lobby && icon!=='heart')return '已入队，'+label+'已登记'+notice;
  // Counts describe receipts, not repetitions, duration or control of a slot.
  const quantity=cmd.count>1?'收到'+cmd.gift+' ×'+cmd.count+'，':'';
  return quantity+label+notice;
}

const waitHint={
  jump_busy:'小熊还在空中，落地再跳',
  jump_unavailable:'这会儿不能跳，稍后再试',
};
export function actionReceipt(game,cmd,result) {
  const hint=result.ignored==='already_queued'?'下一场已保留席位，无需重复操作':waitHint[result.ignored];
  feedback(game,cmd,hint||'等下一轮再试哦','warn');
}

// Only speak text authored by the rules, never the clipped desk receipt
// (which already contains a name) or the viewer's raw message.
export function viewerReply(g,cmd,text,notify,{kind='chat',fact='viewerReply',short=false,spoken=text}={}){
  feedback(g,cmd,text,kind);
  if(!g.photo && speechText(spoken))notify({fact,roomAnswer:spoken,short},undefined,cmd.name,cmd.uid);
}

// Use a snapshot for spoken counts. A live countdown can advance by several
// seconds while synthesizing the name and the rest of the sentence.
const starting=room=>'提问时还在热身，'+Math.ceil(room.remaining)+'秒后开跑。';

function commands(g){
  if(g.photo)return g.nextInfo().nextFull?'下一场已满，暂时无法排队。':'正在合影，发「我在」查下一场席位。';
  return g.players.length?'发「我在」查队，发「累了」补水。':'发「跳」让熊起跳，发「找找」找图标。';
}

function giftUnavailable(g){
  if(g.host.notices.unclear)return '礼物记录不清，暂勿送礼。';
  if(!g.host.ready || !g.host.gifts)return '礼物互动未开启，弹幕不能入队。';
  const {nextFull,giftWindow}=g.nextInfo();
  if(nextFull)return '下一场已满，暂勿送礼。';
  if(g.players.length>=LIMIT && giftWindow!=='next')return '本场已满，暂勿送礼。';
}

const giftHelp='任意礼物都可以加入跑操哦！';
const detailGifts={magicDetails:'magic',magicDistance:'magic',magicChain:'magic',magicOrder:'magic',magicSlip:'magic',bananaDetails:'banana',waterDetails:'water',flowerDetails:'flower',emperorDetails:'emperor',carDetails:'car'};
const fullMeters=rule=>Math.round(Math.abs(rule.rate)*rule.seconds);
// A decimal point is outside the spoken-text vocabulary.
const spokenSeconds=value=>String(value).replace(/\d/g,d=>'零一二三四五六七八九'[d]).replace('.','点')+'秒';
const factionName={yi:'一二派',bu:'布布派'};
const campHelp='发「一二加油」或「布布加油」免费应援，每满'+CAMP_GOAL+'票加速'+CAMP_SECONDS+'秒。';
const votesLeft=votes=>CAMP_GOAL-votes%CAMP_GOAL;

function campVote(g,cmd,action,notify){
  const result=g.camps.pick(cmd.uid,action==='campYi'?'yi':'bu');
  if(!result.ok){
    const text=result.reason==='photo'?'正在合影，下一场再应援吧。':
      result.reason==='full'?'本场应援人数已满。':'暂时不能应援，稍后再试。';
    viewerReply(g,cmd,text,notify,{kind:'help'});
    return {intent:action};
  }

  // The vote is independent of the optional heart animation, which may
  // yield to the seek clue. Never send two answers for one cheer.
  const {camp,status,triggered,votes}=result;
  g.activities.respond(g,camp==='yi'?'一二加油':'布布加油');
  const name=factionName[camp],runner=g.ids.get(cmd.uid);
  const otherLane=runner && runner.camp!==camp;
  const lane=g.course[camp];
  const boostCue=isCharmed(lane)||lane.banana>0?'恢复跑步后加速！':g.lobby?'开跑时加速！':'加速冲呀！';
  const text=triggered?name+'凑够'+CAMP_GOAL+'票啦，'+boostCue:
    otherLane&&status!=='same'?'这票投给'+name+'，小熊仍跟着'+factionName[runner.camp]+'跑。':
    status==='joined'?'你为'+name+'投了一票，谢谢应援！':
    status==='switched'?'这票投给'+name+'，之前的票保留。':
    name+'再加一票，还差'+votesLeft(votes)+'票加速。';
  // Keep all votes, but leave the mic free between the welcome and milestones.
  const spoken=!g.host.notices.unclear&&(status==='joined'||triggered)?text:'';
  viewerReply(g,cmd,text,notify,{short:true,spoken});
  return {intent:action};
}

function campLine(g,uid,action){
  if(action==='campLead'){
    const {lead,gap,finished,winner}=g.camps.snapshot();
    if(g.lobby)return '还在热身，两派会一起出发。';
    if(g.photo&&!finished)return '这场提前合影，没有决出胜负。';
    if(!lead)return finished?'两派同时冲线，打平啦！':'提问时两派并跑，距离一样。';
    const meters=gap<1?'不到1米':'约'+Math.round(gap)+'米';
    return finished?factionName[winner]+'先冲线，领先'+meters+'！':
      '提问时'+factionName[lead]+'领先'+meters+'。';
  }
  if(action==='campVotes'||action==='campMembers'||action==='campProgress'){
    const {yi,bu}=g.camps.snapshot();
    if(action==='campProgress')return g.photo?'应援已结束，下场重新计票。':
      '提问时一二派还差'+votesLeft(yi.votes)+'票，布布派还差'+votesLeft(bu.votes)+'票加速。';
    if(!yi.votes && !bu.votes)return g.photo?'本场无人应援。':'两派还没有人应援。';
    const when=g.photo?'本场':'提问时';
    if(action==='campMembers')return when+'应援人数，一二派'+yi.members+'人，布布派'+bu.members+'人。';
    return when+'一二派'+yi.votes+'票，布布派'+bu.votes+'票。';
  }
  if(action==='campStatus'){
    const choice=g.camps.choice(uid),runner=g.ids.get(uid);
    const support=choice?'你'+(g.photo?'最后':'现在')+'支持的是'+factionName[choice]:
      g.photo?'你这场没有选派':'你还没选派应援';
    if(runner)return support+'，小熊跟着'+factionName[runner.camp]+'跑。';
    if(choice)return support+'，本场没有跟跑小熊。';
    return g.photo?'你这场没有选派，下场可以重新选。':'你还没选派，发「一二加油」或「布布加油」试试。';
  }
  if(action==='campRules')return '可重复投，每满'+CAMP_GOAL+'票加速'+CAMP_SECONDS+'秒，先跑完'+RACE_LAPS+'圈就赢。';
  if(action==='campBoost')return '加速满'+CAMP_SECONDS+'秒多跑'+CAMP_EXTRA_METERS+'米，保留优势，对手也能加速追。';
  if(action==='campRunner')return '选派是免费应援，不会生成跟跑小熊，也不会换跑道。';
  if(action==='campLane')return giftUnavailable(g)?'加油只投票，已跟跑的小熊不会换道。':
    '跟跑后加油只投票。大啤酒换熊换道，牵手跟队长换道。';
  return g.photo?'合影结束就能重新选派啦。':campHelp;
}
const photoEntry='本场已入队的小熊，跑完一起合影。';
function giftAdvice(g,uid,intent){
  const notice=giftUnavailable(g);
  if(notice)return notice;
  const {giftWindow}=g.nextInfo();
  if(giftWindow==='next')return '礼物动作排到下一场，无需重复送。';
  if(intent==='giftHelp')return giftWindow==='mixed'?'小熊变大的时间不够会排到下一场。':giftHelp;
  const rule=giftForQuestion(intent);
  const team=teamRules[rule.icon];
  if(team && !g.lobby && team.seconds+(rule.icon==='rose'?BANANA_FLIGHT:team.windup??0)>raceRemaining(g))
    return '「'+rule.gift+'」本场'+rule.action+'，效果最晚到冲线。';
  if(g.queueForNext(uid,rule.gift))return '剩余时间不足，这项动作排到下一场。';
}

function help(g,intent,uid) {
  const room=g.lobby,photo=g.photo;
  const next=reservation(g,uid);
  const seconds=Math.max(0,Math.ceil((photo?g.photoUntil-g.now:raceRemaining(g))-1e-8));
  const count=g.players.length,laps=Math.floor(g.distance+1e-8);
  const state={count,round:g.round,seconds,photo,distance:g.distance,weather:g.weather,
    jumps:g.jumpsThisRound,previous:g.previousRace};
  if(giftForQuestion(intent)){
    const notice=giftAdvice(g,uid,intent);
    if(notice)return notice;
  }
  switch(intent){
    case 'join':
      if(next)return next;
      if(!photo && g.ids.has(uid))return '你已在本场，发「我在」定位小熊。';
      return giftUnavailable(g) || (g.nextInfo().giftWindow==='next'
        ?'弹幕不能排队，实收的任意礼物排到下一场。'
        :'应援免费。关注和弹幕不能入队跟跑，任意礼物都可以。');
    case 'freePlay':return photo?commands(g):'弹幕不能入队，免费发「一二加油」「布布加油」「跳」或「找找」。';
    case 'findHelp':return '发「我在」查队，已入队可定位小熊。';
    case 'missing':
      if(next)return next+'，先别重复送，请核实赠送记录。';
      return (!g.host.gifts?'礼物互动未开启。':g.ids.has(uid)?'已在本场。':'未查到队员。')+'先别重复送，请核实赠送记录。';
    case 'queue':return next || (g.nextInfo().nextFull?'下一场已满，暂时无法排队。':'合影结束自动开始下一场。');
    case 'duration':return '热身'+WARMUP+'秒，常速跑约'+ROUND/60+'分钟，合影'+PHOTO+'秒。';
    case 'time':return room?starting(room):photo?'正在合影，稍后回起跑线。':'提问时预计还剩'+seconds+'秒。';
    case 'count':return '提问时有'+count+'位观众入队，最多'+LIMIT+'人。';
    case 'lapCount':return room?starting(room):photo?'本场跑完'+laps+'圈。':'提问时前排跑到第'+Math.min(RACE_LAPS,laps+1)+'圈。';
    case 'lapTotal':return '每圈'+LAP_METERS+'米，先跑完'+RACE_LAPS+'圈的队伍获胜。';
    case 'jumpCount':return room?'起跑后统计跳跃次数。':'提问时已跳'+g.jumpsThisRound+'次。';
    case 'jumpHelp':return photo?commands(g):'发「小熊跳一下」试试吧！';
    case 'like':return '点赞是给小熊加油，不会入队。';
    case 'leader':return g.leader?'戴领队标记的小熊在本派排头。':'默认由一二和布布带队。';
    case 'pacers':return '带星标的是系统陪跑，不占入队名额。';
    case 'repeatHeart':return '已入队再收小心心只打卡，不重复入队。';
    case 'holdYi':return '「天鹅之梦」牵一二，下一位可接棒。';
    case 'holdBu':return '「送你花花」牵布布，下一位可接棒。';
    case 'reset':return '合影后重新组队，发「我在」查队。';
    default:return localLine(intent,state);
  }
}

// Only a common rule can be spoken once for several viewers. Re-evaluate
// the rule before publishing, in case a seat or the gift window changed.
export function sharedAnswer(g,fact,uid,body){
  if(g.photo||!uid||!body)return false;
  switch(fact){
    case 'join':
      if(g.ids.has(uid)||reservation(g,uid)||giftUnavailable(g)||g.nextInfo().giftWindow==='next')return false;
      break;
    case 'freePlay':
      // The generic gift menu uses the freePlay speech channel too.
      if(body===campHelp)return true;
      if(body===giftHelp)return giftAdvice(g,uid,'giftHelp')===body;
      break;
    case 'photoHelp':
      if(body===photoEntry)return true;
      break;
    case 'lapDuration':case 'duration':case 'jumpHelp':case 'like':case 'lapTotal':
    case 'pacers':case 'findHelp':break;
    default:return false;
  }
  return help(g,fact,uid)===body;
}

// The caller has already verified the event and consumed its ID. Return only
// a symbolic intent to the API, never an echo of the incoming message.
export function answer(g,cmd,action,intent,notify){
  const {uid}=cmd,room=g.lobby;
  const reply=(text,kind='help',fact)=>{
    // Keep personal gift status at the desk. A request for a check is
    // neither a gift confirmation nor a reason to repeat the transaction.
    const spoken=fact==='missing'?'先别重复操作，请核对赠送记录。':text.replace('暂勿送礼','先别再送啦');
    viewerReply(g,cmd,text,notify,{kind,fact,spoken});
    return {intent:action||intent};
  };
  // A timing question must respect the same end-of-race and availability
  // checks as a question phrased with just the name of the gift.
  if(Object.hasOwn(detailGifts,action)){
    const hint=giftAdvice(g,uid,detailGifts[action]);
    if(hint)return reply(hint);
  }
  switch(action){
    case 'campYi':case 'campBu':return campVote(g,cmd,action,notify);
    case 'campVotes':case 'campBoost':case 'campMembers':case 'campProgress':case 'campStatus':case 'campLead':case 'campRules':case 'campRunner':case 'campLane':
      return reply(campLine(g,uid,action));
    case 'roundNumber':return reply('现在是第'+g.round+'场，'+(room?'正在集合。':g.photo?'正在合影。':'跑操中。'));
    case 'campHelp':return reply(campLine(g,uid,action),'help','freePlay');
    case 'giftCamp':return reply('礼物不加应援票，团队效果按送出时小熊的跑道算，换派也不转移。');
    case 'powerHelp':return reply('鲜花喷氮气，墨镜坐龙轿，闪耀星辰开超跑，本队加速。');
    case 'debuffHelp':return reply('水枪减速，香蕉皮让对手滑倒，美熊计让对手看呆停步。');
    case 'attackHelp':return reply('整队滑倒时，水枪和加速都暂停计时，起身再继续。');
    case 'attackCompare':return reply('水枪减速'+teamRules.water.seconds+'秒，滑倒停步一点八秒，常速各少'+fullMeters(teamRules.water)+'米。');
    case 'bananaChain':return reply('同一跑道最多攒3次香蕉皮，连扔时每次间隔'+BANANA_INTERVAL+'秒。');
    case 'waterGuard':return reply('水枪连续减速6秒后，接下来4秒减速幅度减半。');
    case 'magicDetails':{
      const {windup,showSeconds,seconds}=teamRules.magic;
      return reply('小熊特写'+spokenSeconds(showSeconds)+'，亮相'+spokenSeconds(windup)+'后对手看呆停步'+spokenSeconds(seconds)+'。');
    }
    case 'magicDistance':return reply('对手看呆停步'+spokenSeconds(teamRules.magic.seconds)+'，常速下少跑约'+fullMeters(teamRules.magic)+'米。');
    case 'magicChain':return reply('美熊计连用只刷新到'+spokenSeconds(teamRules.magic.seconds)+'，看呆时间不叠加。');
    case 'magicOrder':return reply('命中前照跑，看呆时加速和水枪都暂停计时。');
    case 'magicSlip':return reply('滑倒优先，起身后继续算看呆时间，特写照常结束。');
    case 'bananaDetails':return reply('命中后整队滑倒，停步一点八秒，常速下少跑'+fullMeters(teamRules.rose)+'米。');
    case 'waterDetails':return reply('水枪减速'+teamRules.water.seconds+'秒，通常每秒少跑'+(-teamRules.water.rate)+'米，合计'+fullMeters(teamRules.water)+'米。');
    case 'waterChain':return reply('水枪最多攒15秒，连续减速6秒后有4秒保护。');
    case 'flowerDetails':return reply('氮气加速'+teamRules.popper.seconds+'秒，跑满多跑'+fullMeters(teamRules.popper)+'米，最多攒18秒。');
    case 'emperorDetails':case 'carDetails':{
      const rule=giftForQuestion(detailGifts[action]),power=teamRules[rule.icon];
      return reply(rule.action+'加速'+power.seconds+'秒，跑满多跑'+fullMeters(power)+'米，冲线结束。');
    }
    case 'rideHelp':return reply('龙轿和跑车共用全队加速，最多累计120秒，跑道显示最新特效。');
    case 'boostHelp':return reply('应援、氮气和坐骑加速可以叠加，礼物不加应援票。');
    case 'decline':return reply('本条未更改队伍，暂不支持中途退队。','help');
    case 'locate':return reply(locate(g,uid),'chat');
    case 'callName':return reply('点到你啦，给你挥挥小熊掌！','chat');
    case 'drink': {
      if(g.photo)return reply('合影结束再一起喝水吧！');
      if(room)room.drinkUntil=room.time+4;
      else{
        const p=g.ids.get(uid)??g.players[Math.floor(Math.random()*g.players.length)];
        if(!p){
          g.coachDrinkUntil=g.now+4;
          return reply('给布布递杯水，歇一歇吧！','chat');
        }
        p.drinkUntil=g.now+4;
        p.highlight=g.now+4;
      }
      return reply(room?'给小熊递杯水，歇一歇吧！':g.ids.has(uid)?'接住！给你的小熊送杯水。':'给跑道上的小熊送杯水！','chat');
    }
    case 'lapsLeft':{
      const lap=Math.min(RACE_LAPS,Math.floor(g.distance+1e-8)+1);
      return reply(room?starting(room):g.photo?'本场已结束，正在合影。':
        '提问时前排第'+lap+'圈，算上这圈还剩'+(RACE_LAPS-lap+1)+'圈。','help','lapCount');
    }
    case 'startHelp':return reply(room?starting(room):g.photo?commands(g):'已经开跑啦，发「我在」查队。','help','time');
    case 'venueHelp':return reply('本场是'+venueFor(g.venue).name+'。','help','weather');
    case 'timeElapsed':return reply(room?starting(room):g.photo?'这场跑了约'+Math.round(g.elapsed)+'秒，正在合影。':
      '提问时已跑'+Math.floor(g.elapsed)+'秒，预计还剩'+Math.ceil(raceRemaining(g)-1e-8)+'秒。');
    case 'timeLeft':intent='time';break;
    case 'commands':return reply(commands(g));
    case 'seekHelp':return reply(g.photo?commands(g):'发「找找」，看图标跟着谁，答一二或布布。','help','freePlay');
    case 'course':return reply('这场是'+(g.trackShape==='oval'?'椭圆':'方形')+'跑道。');
    case 'outfit':return reply(g.photo?'小熊在跑道下雪时会换上冬装。':g.weather==='snow'?'下雪啦，一二穿粉衣，布布穿蓝衣。':
      g.weather==='rain'?'下雨啦，小熊会撑伞跑。':'晴天跑操，小熊穿日常装。');
    case 'players':return reply('白熊是一二，棕熊是布布，认队员看名牌。','help','bears');
    case 'musicRequest':return reply('跑操配乐自动播放，暂时不能点歌。');
    case 'kindWords':return reply('隔空抱抱，今天也辛苦啦！','chat');
    case 'talk':return reply('你喜欢晴天跑步，还是听小雨声？','chat');
    case 'photoHelp':return reply(g.photo?commands(g):photoEntry,'help','photoHelp');
    case 'howTo':return reply(help(g,'freePlay',uid),'help','freePlay');
    case 'signup':intent='join';break;
    case 'freePlay':intent='freePlay';break;
    case 'giftHelp':return reply(giftAdvice(g,uid,action),'help','freePlay');
    case 'waterHelp':intent='water';break;
    case 'leaderHelp':return reply(giftAdvice(g,uid,action)||'「加油鸭」对应前排领队，可以接棒。','help','leader');
    case 'receipt':intent='missing';break;
  }
  if(intent==='missing')g.host.attention('check');
  const text=help(g,intent,uid);
  if(!text)return {ignored:'unsupported_command'};
  return reply(text,'help',intent);
}
