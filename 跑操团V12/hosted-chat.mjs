// Hosted replies are local, made from game state and the controlled vocabulary.
// Neither the display nickname nor the original comment becomes a model prompt.
import {LIMIT, ROUND, PHOTO, gifts} from './gameplay/game.mjs';
import {games} from './gameplay/activities.mjs';
import {venueFor} from './gameplay/venues.mjs';
import {topics,speechText} from './companion.mjs';
import {isConversationTopic,localLine} from './intents.mjs';

const nameParts=new Intl.Segmenter('zh',{granularity:'grapheme'});
const short=name=>Array.from(nameParts.segment(name),p=>p.segment).slice(0,7).join('');
export function feedback(game,cmd,text,kind='chat'){
  if(game.hosted)game.feedback(short(cmd.name)+' · '+text,{kind,uid:cmd.uid});
}

export function waitingList(game){
  return new Set(game.pending.filter(c=>c.type==='gift'||(game.hosted&&c.text==='加入')).map(c=>c.uid));
}

function reservation(g,uid){
  const index=[...waitingList(g)].indexOf(uid);
  if(index>=0)return '下一场排队第'+(index+1)+'位';
  if(g.photo && g.remainingRides().has(g.ids.get(uid)?.id))return '下一场保留席位';
  return '';
}

function locate(g,uid){
  const player=g.ids.get(uid);
  const next=reservation(g,uid);
  if(next && (g.photo||!player))return next;
  if(g.photo || (!player && !g.lobby && g.elapsed>=ROUND-2)){
    if(g.nextInfo().nextFull)return '下一场已满，暂时无法排队';
    return g.photo?'合影中，发「报名」跑下一场':'发「报名」排到下一场';
  }
  if(!player)return g.players.length>=LIMIT?'本场已满，下场再报名':'看到你啦，发「报名」免费入队';
  player.highlight=g.now+5;
  if(g.lobby){
    g.lobby.locateId=player.id;
    g.lobby.locateUntil=g.lobby.time+4;
    return '已报名，等教练发令';
  }
  return next?'已点亮小熊，'+next:'已点亮你的小熊！';
}

export function signupResult(g,cmd,queued,returning){
  if(queued)return reservation(g,cmd.uid);
  if(returning && !g.lobby && g.elapsed>=ROUND-2)
    return reservation(g,cmd.uid)||(g.nextInfo().nextFull?'已在本场，下一场已满':'已在本场，合影时再报下一场');
  if(returning)return locate(g,cmd.uid);
  return g.lobby?'报名成功，等教练发令':'加入成功，小熊亮起来啦！';
}

export function giftResult(g,cmd,queued,returning){
  if(queued)return cmd.gift+'已登记，'+reservation(g,cmd.uid)+'，无需重复送';
  const label=cmd.gift==='小心心'&&returning?'爱心打卡':gifts.find(rule=>rule.gift===cmd.gift).action;
  if(cmd.gift==='大啤酒'&&cmd.count%2===0)return '切换偶数次，原样返回啦！';
  if(g.lobby && cmd.gift!=='小心心')return '已登记，起跑时'+label;
  // The number is a received gift quantity, not a promise to play N times.
  return cmd.count>1?cmd.gift+' ×'+cmd.count+'，'+label:label;
}

const waitHint={
  activity_finished:'本轮结束，等待教练开下一项',
  balloon_limit:'气球满啦，发「救布布」',
  throw_busy:'上一只枕头还在飞，稍等一下',
  jump_busy:'小熊还在空中，落地再跳',
  jump_unavailable:'这会儿不能跳，稍后再试',
};
export function actionReceipt(game,cmd,result) {
  if(result.ignored){
    const hint=result.ignored==='already_queued'?'下一场已保留席位，无需重复报名':
      result.ignored==='different_activity'?commands(game):waitHint[result.ignored];
    feedback(game,cmd,hint||'等下一轮再试哦','warn');
  }else if(result.intent==='roomPlay'){
    const a=game.lobby.activity;
    const text=a.kind==='pillow'?'枕头比分 '+a.score.yi+' 比 '+a.score.bu:
      a.kind==='balloon'?(a.balloons?'还剩'+a.balloons+'个气球':'救下布布啦！'):
      a.done?'找到布布啦！':'猜过'+games.hide.choices[result.key]+'，再找找';
    feedback(game,cmd,text);
  }
}

const giftInfo={flower:'鲜花',water:'抖音',hug:'爱你呦',beer:'大啤酒',giant:'棒棒糖',banana:'玫瑰',
  emperor:'墨镜',car:'闪耀星辰',holdYi:'天鹅之梦',holdBu:'送你花花',hold:'天鹅之梦',repeatHeart:'小心心',leaderHelp:'加油鸭'};
const liveNumbers=new Set(['time','count','lapCount','jumpCount']);
const signup='发「报名」就能免费入队。';
const after='合影中，发「报名」跑下一场。';
const starting='客厅集合中，等教练发令开跑。';
const vote='发海边、雪地、圣诞或郁金香，可改票。';

function commands(g){
  if(g.photo)return g.nextInfo().nextFull?'下一场已满，暂时无法排队。':after;
  if(g.host.poll)return '发「慢走」「常速」或「加速」，可改票。';
  if(!g.lobby)return '发「我在」定位，发「累了」补水。';
  const {kind,done}=g.lobby.activity;
  if(done)return '等教练开新游戏，也能发地名选场。';
  const choices=Object.values(games[kind].choices);
  return games[kind].title+'，发「'+choices.join('」或「')+'」。';
}

function giftAdvice(g,uid,intent){
  if(g.host.caution)return '即将暂停，暂勿送礼。';
  const {nextFull,giftWindow}=g.nextInfo();
  if(nextFull)return '下一场已满，暂勿送礼。';
  if(!g.photo && g.players.length>=LIMIT)return '本场已满，暂勿送礼。';
  if(!g.host.gifts || g.host.manual)return '礼物互动未开启，发「报名」免费入队。';
  if(giftWindow==='next')return '礼物动作排到下一场，无需重复送。';
  if(intent==='giftHelp')return giftWindow==='mixed'?'时长不足的动作排到下一场。':'可以问礼物名称，报名免费。';
  if(g.queueForNext(uid,'gift',giftInfo[intent]))return '剩余时间不足，这项动作排到下一场。';
}

function help(g,intent,uid) {
  const room=g.lobby,photo=g.photo;
  const next=reservation(g,uid);
  const seconds=Math.max(0,Math.ceil(photo?g.photoUntil-g.now:ROUND-g.elapsed));
  const count=g.players.length,laps=Math.floor(g.distance+1e-8);
  const state={count,round:g.round,seconds,photo,distance:g.distance,weather:g.weather,
    jumps:g.jumpsThisRound,previous:g.previousRace};
  const mutedGift=!g.host.gifts || g.host.manual;
  if(Object.hasOwn(giftInfo,intent)){
    const notice=giftAdvice(g,uid,intent);
    if(notice)return notice;
  }
  switch(intent){
    case 'join':case 'freePlay':
      if(next)return next;
      if(g.host.caution)return '即将暂停，暂勿送礼。';
      if(photo || (!room&&seconds<=2)){
        if(g.nextInfo().nextFull)return '下一场已满，暂时无法排队。';
        return !photo&&g.ids.has(uid)?'已在本场，合影时再报下一场。':'发「报名」免费排到下一场。';
      }
      if(count>=LIMIT)return '本场已满，还能发「小熊跳一下」。';
      return signup;
    case 'findHelp':return '发「我在」查队，已报名可定位小熊。';
    case 'missing':
      if(mutedGift)return '礼物互动未开启，先别重复送，找主持核实。';
      if(next)return next+'，请先别重复送。';
      return (g.ids.has(uid)?'已在本场。':'未查到队员。')+'请先别重复送，找主持核实。';
    case 'queue':return next || (g.nextInfo().nextFull?'下一场已满，暂时无法排队。':'下一场已有'+waitingList(g).size+'位排队。');
    case 'duration':return '跑操'+ROUND/60+'分钟，合影'+PHOTO+'秒。';
    case 'time':return room?starting:photo?'正在合影，稍后回客厅。':'提问时距合影还剩'+seconds+'秒。';
    case 'count':return '本场'+count+'位观众，最多'+LIMIT+'人。';
    case 'lapCount':return room?starting:photo?'本场跑完'+laps+'圈。':'提问时跑到第'+(laps+1)+'圈。';
    case 'lapDuration':return '教练可以调节步速，每圈用时会变。';
    case 'lapTotal':return '按时间结束，跑操'+ROUND/60+'分钟。';
    case 'jumpCount':return room?'起跑后统计跳跃次数。':'本场已跳'+g.jumpsThisRound+'次。';
    case 'weather':case 'sun':case 'snow':case 'rain':
      return room?'跑道上三人同选就能换天气。':photo?'合影后可选下一场场地。':'发「晴天」「下雨」或「下雪」，三人同选切换。';
    case 'jumpHelp':return photo?commands(g):'发「小熊跳一下」试试吧！';
    case 'like':return room?'开跑由教练发令，无需集赞。':'不用点赞，大家都能参与。';
    case 'leader':return g.leader?'戴领队标记的小熊在排头。':'默认由一二和布布带队。';
    case 'napHelp':case 'haltHelp':return '教练控制跑步节奏，留意教练口令。';
    case 'pacers':return '带星标的是系统陪跑，不占入队名额。';
    case 'repeatHeart':return '已入队再收小心心只打卡，不重复入队。';
    case 'holdYi':return '「天鹅之梦」牵一二，下一位可接棒。';
    case 'holdBu':return '「送你花花」牵布布，下一位可接棒。';
    case 'previousRace':return g.previousRace?'上场有'+g.previousRace.count+'名队员，跑完'+g.previousRace.laps+'圈。':'首场合影后才能回顾哦。';
    case 'reset':return '合影后重新组队，可再发「报名」。';
    default:return localLine(intent,state);
  }
}

// The caller has already verified the event and consumed its ID. Return only
// a symbolic intent to the API, never an echo of the incoming message.
export function answer(g,cmd,action,intent,notify){
  const {uid}=cmd,room=g.lobby;
  const reply=(text,kind='help',fact)=>{
    feedback(g,cmd,text,kind);
    if(fact && !g.photo && speechText(text))notify({fact,roomAnswer:text});
    return {intent:action||intent};
  };
  switch(action){
    case 'roundNumber':return reply('现在是第'+g.round+'场，'+(room?'正在集合。':g.photo?'正在合影。':'跑操中。'));
    case 'paceSlow':case 'paceNormal':case 'paceFast':
      return reply(g.host.vote(uid,action.slice(4).toLowerCase()),g.host.poll?'vote':'help');
    case 'decline':return reply('本条未更改队伍，退队请联系主持人。','help');
    case 'hostQuestion':
      g.host.attention('host');
      return reply('小熊是动画，AI 辅助解说，请主持人现场回答。','help');
    case 'locate':return reply(locate(g,uid),'chat');
    case 'drink': {
      if(g.photo)return reply('合影结束再一起喝水吧！');
      if(room)room.drinkUntil=room.time+4;
      else{
        const p=g.ids.get(uid)??g.players[Math.floor(Math.random()*g.players.length)];
        if(!p)return reply('还没有队员，先发「报名」吧！');
        p.drinkUntil=g.now+4;
        p.highlight=g.now+4;
      }
      return reply(room?'给小熊递杯水，歇一歇吧！':g.ids.has(uid)?'接住！给你的小熊送杯水。':'给跑道上的小熊送杯水！','chat');
    }
    case 'lapsLeft':return reply(room?starting:g.photo?'本场已结束，正在合影。':
      '按时间跑，提问时第'+(Math.floor(g.distance+1e-8)+1)+'圈，剩'+Math.ceil(ROUND-g.elapsed)+'秒。','help',room?'lapCount':null);
    case 'startHelp':return reply(room?starting:g.photo?commands(g):'已经开跑啦，发「我在」查队。','help','time');
    case 'venueHelp':return reply(room?vote:'本场是'+venueFor(g.venue).name+'，回客厅再选场。','help','weather');
    case 'timeLeft':intent='time';break;
    case 'commands':return reply(commands(g));
    case 'course':return reply(room?'开跑时随机选椭圆或方形跑道。':
      '这场是'+(g.trackShape==='oval'?'椭圆':'方形')+'跑道，小熊沿弯道转向。');
    case 'outfit':return reply(room||g.photo?'小熊在跑道下雪时会换上冬装。':g.weather==='snow'?'下雪啦，一二穿粉衣，布布穿蓝衣。':
      g.weather==='rain'?'下雨啦，小熊会撑伞跑。':'晴天跑操，小熊穿日常装。');
    case 'players':return reply('白熊是一二，棕熊是布布，认队员看名牌。','help','bears');
    case 'musicRequest':return reply('这里暂时不能点歌，可以告诉教练。');
    case 'kindWords':return reply('隔空抱抱，今天也辛苦啦！','chat');
    case 'talk':return reply(room?'来聊聊，你最想去哪个场地跑步？':'你喜欢晴天跑步，还是听小雨声？','chat');
    case 'photoHelp':return reply(g.photo?commands(g):'本场已入队的小熊，跑完一起合影。','help','photoHelp');
    case 'howTo':
      if(g.host.caution||g.photo||g.players.length>=LIMIT||g.elapsed>=ROUND-2)return reply(help(g,'join',uid));
      return reply('发「报名」免费入队，发「我在」查队。','help','join');
    case 'giftHelp':return reply(giftAdvice(g,uid,action),'help','freePlay');
    case 'waterHelp':intent='water';break;
    case 'leaderHelp':return reply(giftAdvice(g,uid,action)||'「加油鸭」对应前排领队，可以接棒。','help','leader');
    case 'receipt':intent='missing';break;
  }
  if(isConversationTopic(intent)){
    // In the room the local library supplies a safe response. On the track
    // the normal narrator can take over on a vetted topic alone.
    if(!room && !g.photo)notify({topic:intent});
    return reply(topics[intent][1],'chat');
  }
  if(intent==='missing')g.host.attention('check');
  const text=help(g,intent,uid);
  if(!text)return {ignored:'unsupported_command'};
  if(liveNumbers.has(intent) && !room && !g.photo)notify({fact:intent});
  // Counts, timestamps and personal status may be stale when speech starts.
  const stable=room && ['time','lapCount','jumpCount'].includes(intent);
  const personal=['queue','missing','leader'].includes(intent) || (['join','freePlay'].includes(intent) && (reservation(g,uid)||g.elapsed>=ROUND-2));
  const speak=stable || (!personal&&!liveNumbers.has(intent));
  const fact=['sun','rain','snow'].includes(intent)?'weather':intent;
  return reply(text,'help',speak?fact:null);
}
