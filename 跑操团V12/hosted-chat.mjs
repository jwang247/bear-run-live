import {giftRule,giftForQuestion} from './gameplay/gifts.mjs';
// Hosted replies are local, made from game state and the controlled vocabulary.
// Neither the display nickname nor the original comment becomes a model prompt.
import {LIMIT, ROUND, PHOTO, WARMUP} from './gameplay/game.mjs';
import {venueFor} from './gameplay/venues.mjs';
import {speechText} from './companion.mjs';
import {localLine} from './intents.mjs';
import {POLL_AT,POLL_FOR} from './host.mjs';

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

export function giftResult(g,cmd,returning){
  const rule=giftRule(cmd.gift);
  if(!rule)return returning?'跑操打卡，已在队中':'加入跑操';
  const {icon,action,position}=rule;
  const notice=position?'，位置可被接替'
    :['heart','beer','rose'].includes(icon)?'':'，冲突时后者优先';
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
  if(g.host.poll)return '发「慢走」「常速」或「加速」，可改票。';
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
const photoEntry='本场已入队的小熊，跑完一起合影。';
const paceHelp='不用入队，投票时发「慢走」「常速」或「加速」。';
const paceRules='票数最多的步速生效，平票或无人投票维持原速。';
const paceDuration='每场开跑'+POLL_AT+'秒后开启步速投票，持续'+POLL_FOR+'秒。';
function giftAdvice(g,uid,intent){
  const notice=giftUnavailable(g);
  if(notice)return notice;
  const {giftWindow}=g.nextInfo();
  if(giftWindow==='next')return '礼物动作排到下一场，无需重复送。';
  if(intent==='giftHelp')return giftWindow==='mixed'?'时长不足的动作排到下一场。':giftHelp;
  if(g.queueForNext(uid,giftForQuestion(intent).gift))return '剩余时间不足，这项动作排到下一场。';
}

function help(g,intent,uid) {
  const room=g.lobby,photo=g.photo;
  const next=reservation(g,uid);
  const seconds=Math.max(0,Math.ceil(photo?g.photoUntil-g.now:ROUND-g.elapsed));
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
        :'关注和弹幕不能入队，任意礼物都可以。');
    case 'freePlay':return photo?commands(g):'弹幕不能入队，发「跳」或「找找」都能免费玩。';
    case 'findHelp':return '发「我在」查队，已入队可定位小熊。';
    case 'missing':
      if(next)return next+'，先别重复送，请核实赠送记录。';
      return (!g.host.gifts?'礼物互动未开启。':g.ids.has(uid)?'已在本场。':'未查到队员。')+'先别重复送，请核实赠送记录。';
    case 'queue':return next || (g.nextInfo().nextFull?'下一场已满，暂时无法排队。':'合影结束自动开始下一场。');
    case 'duration':return '热身'+WARMUP+'秒，跑操'+ROUND/60+'分钟，合影'+PHOTO+'秒。';
    case 'time':return room?starting(room):photo?'正在合影，稍后回起跑线。':'提问时距合影还剩'+seconds+'秒。';
    case 'count':return '提问时有'+count+'位观众入队，最多'+LIMIT+'人。';
    case 'lapCount':return room?starting(room):photo?'本场跑完'+laps+'圈。':'提问时跑到第'+(laps+1)+'圈。';
    case 'lapDuration':return '步速由弹幕票选，每圈用时会变。';
    case 'lapTotal':return '按时间结束，跑操'+ROUND/60+'分钟。';
    case 'jumpCount':return room?'起跑后统计跳跃次数。':'提问时已跳'+g.jumpsThisRound+'次。';
    case 'jumpHelp':return photo?commands(g):'发「小熊跳一下」试试吧！';
    case 'like':return '点赞是给小熊加油，不会入队。';
    case 'leader':return g.leader?'戴领队标记的小熊在排头。':'默认由一二和布布带队。';
    case 'napHelp':case 'haltHelp':return '开跑后自动前进，步速由弹幕票选。';
    case 'pacers':return '带星标的是系统陪跑，不占入队名额。';
    case 'repeatHeart':return '已入队再收小心心只打卡，不重复入队。';
    case 'holdYi':return '「天鹅之梦」牵一二，下一位可接棒。';
    case 'holdBu':return '「送你花花」牵布布，下一位可接棒。';
    case 'previousRace':{
      const p=g.previousRace;
      if(!p)return '首场合影后才能回顾哦。';
      const activity=p.jumps?'，跳了'+p.jumps+'次':'';
      return '上场有'+p.count+'名队员，跑完'+p.laps+'圈'+activity+'。';
    }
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
      if(body===giftHelp)return giftAdvice(g,uid,'giftHelp')===body;
      break;
    case 'lapDuration':
      if(body===paceHelp)return !g.host.pollClosed;
      if(body===paceRules||body===paceDuration)return true;
      break;
    case 'photoHelp':
      if(body===photoEntry)return true;
      break;
    case 'duration':case 'jumpHelp':case 'like':case 'lapTotal':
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
  switch(action){
    case 'roundNumber':return reply('现在是第'+g.round+'场，'+(room?'正在集合。':g.photo?'正在合影。':'跑操中。'));
    case 'paceSlow':case 'paceNormal':case 'paceFast':
      return reply(g.host.vote(uid,action.slice(4).toLowerCase()),g.host.poll?'vote':'help');
    case 'paceRules':return reply(paceRules,'help','lapDuration');
    case 'paceDuration':return reply(paceDuration,'help','lapDuration');
    case 'paceNow':case 'paceWhen':case 'paceResult':
      return reply(g.host.paceReply(action==='paceNow'),'help','lapDuration');
    case 'paceChange':return reply(g.host.pollClosed?g.host.paceReply():'步速投票时，重发「慢走」「常速」或「加速」可改票。','help','lapDuration');
    case 'paceHelp':return reply(g.host.pollClosed?g.host.paceReply():paceHelp,'help','lapDuration');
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
    case 'lapsLeft':return reply(room?starting(room):g.photo?'本场已结束，正在合影。':
      '按时间跑，提问时第'+(Math.floor(g.distance+1e-8)+1)+'圈，剩'+Math.ceil(ROUND-g.elapsed)+'秒。','help','lapCount');
    case 'startHelp':return reply(room?starting(room):g.photo?commands(g):'已经开跑啦，发「我在」查队。','help','time');
    case 'venueHelp':return reply('本场是'+venueFor(g.venue).name+'。','help','weather');
    case 'timeElapsed':return reply(room?starting(room):g.photo?'这场跑了'+ROUND+'秒，正在合影。':
      '提问时已跑'+Math.floor(g.elapsed)+'秒，还剩'+Math.ceil(ROUND-g.elapsed)+'秒。');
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
