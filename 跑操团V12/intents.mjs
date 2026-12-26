// Only a fixed intent crosses the local language boundary. Never return a
// substring, display name, link, or prompt extracted from an input message.
import { ROUND, PHOTO, LAP, RACE_LAPS, LAP_METERS, LIMIT, gifts, skies, stripUnsafeText, JOIN_TEXT } from './gameplay/game.mjs';
import {giftRule} from './gameplay/gifts.mjs';
import {venueChoice} from './gameplay/venues.mjs';
import {localQuestion} from './track-questions.mjs';

// These retired game commands must never reach the conversational model.
const retired=new Set(['救布布','再飞高点','慢走','保持原速','正常跑','常速','窗帘','沙发','纸箱','一二','布布']);
// Match camp questions before generic joining and runner counts.
// Only a standalone camp cheer counts as a vote.
function campQuestion(q){
  if(/^(?:我|我[的家]小熊)(?:现在)?(?:跟(?:着)?谁跑|在(?:哪(?:个|条)?(?:队|派|跑道)|哪边跑)|跟(?:着)?哪(?:一|个)?(?:派|队)跑)$/u.test(q))return 'campStatus';
  if(/^(?:我(?:的小熊)?)?(?:怎么|怎样|如何|能不能|可以|想|要)?(?:换道|换跑道|换队|换熊)(?:吗|么)?$/u.test(q) ||
     /(?:加油|投票|应援|弹幕).*(?:换道|换跑道|换队|换熊|松手)/u.test(q))return 'campLane';
  if(/^(?:我的阵营|我(?:现在)?(?:支持谁|选了谁|(?:是|在|属于|支持|选了|加入了)哪(?:一|个)?(?:派|队|边|阵营)的?)|我(?:是|在)(?:一二派|布布派)吗)$/u.test(q))return 'campStatus';
  const which=/^(?:现在|目前|本场|这场)?(?:哪(?:一|个)?(?:派|阵营|队|边)|谁)(?:在|跑得|的)?(领先|赢了|人多|支持者多|票多|票数多|应援多|快|前面)了?$/u.exec(q);
  if(which){
    if(['人多','支持者多'].includes(which[1]))return 'campMembers';
    if(['票多','票数多','应援多'].includes(which[1]))return 'campVotes';
    return 'campLead';
  }
  if(/^(?:现在|目前|本场|这场)?(?:谁|哪派|哪队|一二派?|布布派?|两派|两队)?(?:领先|相差|差|落后)(?:了)?(?:多少|几)米$/u.test(q))return 'campLead';
  if(/^(?:(?:一二|布布)(?:派|加油)?|应援)?加速(?:一次)?(?:能?多跑(?:几|多少)米|有什么用|效果是什么|结束(?:之?后)?(?:会被追上|会回去|还领先)吗)$/u.test(q))return 'campBoost';
  if(/^(?:(?:一二|布布)派?(?:怎么|如何|怎样)|(?:怎么|如何|怎样)(?:帮|给|让)(?:一二|布布)派?)加速$/u.test(q))return 'campHelp';
  if(/^(?:这场)?比赛(?:怎么赢|规则|怎么算赢)$/u.test(q))return 'campRules';
  if(!/(?:(?:一二|布布)(?:队|派|加油(?!鸭))|阵营|应援|选派|换派|两派)/u.test(q) ||
     /(?:不想|不愿|不要|取消|拒绝|送出|赠送|送了)/u.test(q))return;
  if(/(?:多少人|几个人|几人|人数)$/u.test(q))return 'campMembers';
  if(/(?:还差|还要|还需要)(?:多少|几)票/u.test(q))return 'campProgress';
  if(/(?:多少票|几票|票数)$/u.test(q))return 'campVotes';
  if(/(?:哪派赢了|谁赢了|谁在前面|领先吗|赢了吗)$/u.test(q))return 'campLead';
  if(/(?:跟跑|跑步|入队|上跑道|有小熊|我的小熊|没有我|找不到我)(?:吗|么)?$/u.test(q))return 'campRunner';
  if(/(?:规则|怎么玩|怎么赢|怎么算|怎么领先|有什么用|加分|加速|加速多久|计分|算分|重复投票?|投几次)吗?$/u.test(q))return 'campRules';
  if(/(?:加入|换派|换到|改投|切换|选派|我选|支持|怎么|如何|怎样|免费|要钱|要礼物|是什么|能换|可以换)/u.test(q) ||
      /^(?:(?:一二|布布)(?:[队派](?:加油)?|加油)|阵营|应援)(?:吗|么)?$/u.test(q))return 'campHelp';
}
// A gift name asks what happens. Save the figures for a question about
// timing, distance or stacking, and leave failed deliveries to the receipt check.
const emperorWords=/墨镜|皇帝降临|皇帝驾到|皇帝驾临|龙轿|金龙跑道/u;
const carWords=/闪耀星辰|超跑|跑车|蓝紫星轨|怎么开车/u;
const waterWords=/水枪|喷水|扫射|抖音音符|抖音礼物|礼物抖音/u;
const bananaWords=/玫瑰|香蕉皮|整队滑倒|为什么滑倒/u;
const nitroWords=/鲜花|氮气/u;
const magicWords=/爱你[呦哟]|美熊计|公主抱|爱的魔力|摆(?:了|个)?(?:造型|姿势)|^(?:看呆|被迷住)|(?:对手|对面|对方|为什么|为啥|怎么|小熊|全队|一二|布布).{0,6}(?:看呆|迷住)/u;
function raceGiftQuestion(q){
  if(/送出|赠送|送给主播|送了|投喂/u.test(q))return;
  const banana=bananaWords.test(q)||q.includes('滑倒'),water=waterWords.test(q)||/^抖音(?:和|跟|能|减速|持续|几秒|多少秒|多久)/u.test(q);
  const nitro=nitroWords.test(q),emperor=emperorWords.test(q),car=carWords.test(q);
  if(magicWords.test(q)){
    if(banana)return 'magicSlip';
    if(water || /应援|加速|氮气|龙轿|超跑|跑车/u.test(q))return 'magicOrder';
    if(/连送|重复|连续|叠加|累加|刷新|上限|最多几次|延长/u.test(q))return 'magicChain';
    if(/几米|多少米/u.test(q))return 'magicDistance';
    if(/多久|多长时间|时长|几秒|多少秒|什么时候|立刻|马上|还在跑|何时/u.test(q))return 'magicDetails';
    return;
  }
  if(banana && (water || q.includes('抖音'))){
    if(/区别|差别|不同|哪个|一样|比较|少跑|几米|多少米|多久|几秒|多少秒/u.test(q))return 'attackCompare';
    return 'attackHelp';
  }
  if(banana && /加速|氮气|龙轿|跑车|超跑|应援|计时|暂停减速/u.test(q))return 'attackHelp';
  if(banana && /连送|连续|间隔|连扔|叠加|最多|几次|多少次|上限|几张|几根|几朵/u.test(q))return 'bananaChain';
  if(!banana && (water || q.includes('减速')) && /抗性|保护|减半|连续减速/u.test(q))return 'waterGuard';
  const stacking=/连续|连送|上限|叠加|最多/u.test(q);
  if(water && stacking)return 'waterChain';
  if(nitro && stacking && !car && !emperor && !q.includes('应援'))return 'flowerDetails';
  if((emperor && car)||((emperor||car) && !nitro && !q.includes('应援') && stacking))return 'rideHelp';
  if((nitro || emperor || car || q.includes('加速')) && /叠加|一起用/u.test(q))return 'boostHelp';
  if(!/(?:多久|多长时间|时长|几秒|多少秒|几分钟|几米|多少米|多远)/u.test(q) ||
     /一圈|一场|合影|合照/u.test(q))return;
  if(banana)return 'bananaDetails';
  if(water)return 'waterDetails';
  if(nitro)return 'flowerDetails';
  if(emperor)return 'emperorDetails';
  if(car)return 'carDetails';
}

// These are how-to questions, never guesses, votes or proof of a gift.
// Match them before broad phrases like “怎么玩”, “进队” and “几个人”.
function activityQuestion(text){
  const q=text.replace(/^(?:请问(?:一下)?|问一下|主播|小熊)[，, ]?/u,'')
    .replace(/[？?！!。～~]+$/u,'').replace(/[啊呀呢嘛啦]$/u,'');
  // A delivery complaint takes priority over questions about combined effects.
  if(receiptQuestion(q))return;
  if(/(?:礼物.*(?:加票|几票|算哪|算谁|换派|换队|换道)|(?:换派|换道|换队).*礼物)/u.test(q))return 'giftCamp';
  const entry=q.replace(/\p{Zs}+/gu,'');
  const raceGift=raceGiftQuestion(entry);
  if(raceGift)return raceGift;
  if(magicWords.test(entry))return; // Let the gift answer take priority over generic camp help.
  const camp=campQuestion(q);
  if(camp)return camp;
  const spectator=q.replace(/^(?:我(?:这个|这种)?|观众)?(?:还?没(?:有)?|未|不想?)(?:进队|入队|加入|报名|上跑道|送礼物?)(?:的(?:人|观众)?)?[，, ]?/u,'');
  // A spectator asking how to play isn't trying to join or leave the team.
  if(spectator!==q && /^(?:也|还)?(?:(?:怎么|怎样|如何)(?:才能|能|可以)?|能|可以|能不能|可不可以)(?:玩(?:什么|啥)?|互动|参与|参加|跳(?:一下)?|做什么)(?:吗|不)?$/u.test(spectator))return 'freePlay';
  // Ignore spacing only for complete, read-only entry questions. A follow
  // note in a comment is neither a verified follow nor a gift receipt.
  if(/^(?:这个(?:游戏)?|新来的?)?(?:怎么|怎样|如何|咋)(?:玩|互动)$/u.test(entry))return 'howTo';
  if(/^我?(?:没钱|没送礼物?|不花钱|不送礼物?)(?:也|还)?(?:能不能|能|可以|可不可以)(?:一起)?(?:跑[步操]?|玩|加入|入队)(?:吗|么|不)?$/u.test(entry))return 'freePlay';
  if(/^(?:加入(?:[，,、。]?加入){0,5}|报名|报到|我要报名|我要加入|报名跑步|加入跑步|加入跑操|我要跑[步操]?)(?:[（(]已关注[）)]?)?$/u.test(entry) ||
     /^(?:怎么|怎样|如何)(?:才能|能|才?可以)?(?:进入(?:跑道|队伍|操场|跑操团)?|上跑道|进队|进来|进去|跑步|跑操)$/u.test(entry) ||
     /^(?:能不能|可以|能|可不可以)?带上我(?:一起跑)?(?:吗|么|不)?$/u.test(entry) ||
     /^(?:能不能|可以|能|可不可以)(?:让我|给我)(?:上?入队|加入|进队|上跑道)(?:吗|么|不)?$/u.test(entry) ||
     /^我?(?:都|已经|早就|刚刚?)?关注(?:了|过了?)?(?:主播)?[，,。]?(?:为什么|为啥|怎么)(?:还|也)?(?:不(?:给我|让我|能)(?:跑(?:操|步)?|入队|加入|进队)|没(?:有)?(?:我|进去|进队|入队|上跑道))$/u.test(entry))return 'signup';
  if(/^(?:要|需要)?送?(?:什么|啥|哪种|哪个|哪些)礼物才?(?:可以|能)?(?:弄|入队|进队|上跑道|加入(?:跑[步操])?|跑(?:步|操)?)$/u.test(entry))return 'giftHelp';
  // Unqualified voting questions describe camp cheers. Nothing here casts a vote.
  if(/^(?:我|我们|大家|观众)?(?:也|还)?(?:可以|能不能|能|怎么(?:才能)?|怎样|如何|可不可以)?(?:加速|投步速票?|(?:参加|参与)?(?:步速)?投票)(?:吗|不)?$/u.test(spectator) ||
     /^(?:步速|速度)?投票(?:怎么玩|怎么投票?|怎么选|怎么参加|怎么参与|要发什么|发什么|给谁|什么时候开始)$/u.test(q))return 'campHelp';
  if(/^(?:投票规则|怎么计票|怎么算票|几票加速|多少票(?:可以|能)?加速|能重复投票吗|加速多久)$/u.test(q))return 'campRules';
  if(/^(?:投票结果(?:是什么)?|现在几票|现在多少票)$/u.test(q))return 'campVotes';
  if(/^(?:怎么|如何|怎样)(?:让|给)?(?:对手|对面|对方)?减速$/u.test(q))return 'debuffHelp';
  if(/^(?:哪些|什么|哪种|哪个)礼物(?:能|可以|有|能给本队)?加速$/u.test(q))return 'powerHelp';
  if(/^(?:找找|寻物|找图标|找星星|找小花|找太阳|找爱心)(?:游戏)?(?:怎么(?:玩|找|参加|回答|猜)|是(?:什么|啥)|怎么玩的|在哪(?:里)?|规则|要发什么|有啥用|吗)?$/u.test(q) ||
     /^(?:那个|这个)?(?:图标|星星|小花|太阳|爱心)(?:应该|要)?(?:怎么找|在哪找|在哪里找|跟着谁)$/u.test(q) ||
     /^(?:我|我们|大家|观众)?(?:也|还)?(?:可以|能不能|能|想|怎么(?:才能)?|如何|可不可以)(?:玩|参加|试试)?(?:找找|寻物|找(?:星星|图标|小花|太阳|爱心))(?:吗|不)?$/u.test(spectator))return 'seekHelp';
}
// Douyin may expose an emote as a picture label, a bracketed tag or Unicode.
// Only whitelist known tags. Removing arbitrary bracketed text would turn
// e.g. “[不要]一二加油” into an unintended vote.
export const cheerEmote=/^\[(?:爱心|红心|小心心|比心|比心手势|心|送心|爱你|心动|握拳|加油|加油加油|加油鸭|鼓掌|点赞|赞|强|666|撒花|玫瑰|鲜花|抱抱|抱抱你|呲牙|捂脸|大笑|笑哭|可爱|耶|开心|打call|给力|欢呼|火焰)\]$/iu;
function cheerSide(text){
  if(!text.includes('加')||!text.includes('油')||/[?？❓❔⁉🤔🧐👎❌❎🚫🙅⛔]/u.test(text))return;
  const plain=text.replace(/\[[^\[\]]{1,12}\]/gu,tag=>cheerEmote.test(tag)?'':tag)
    .replace(cheerIcon,'').replace(/\p{Zs}/gu,'');
  return /^(一二|布布)[队派]?[，,]?加油[啊呀啦]?[！!~～。.]*$/u.exec(plain)?.[1];
}

// Only the literal command enrolls a viewer. Questions and quoted commands
// must stay read-only, even after removing an address or punctuation.
export function hostedCommand(text) {
  if (typeof text!=='string' || text.length>120 || silentComment(text)) return;
  if(text===JOIN_TEXT)return {action:'freeJoin'};
  // Only a standalone cheer casts a vote. 一二/布布 remain seek answers.
  // Match before stripping punctuation or a name from read-only questions.
  const side=cheerSide(text);
  if(side)return {action:side==='一二'?'campYi':'campBu'};
  if(text.length>32)return;
  const question=text.replace(/^(?:主持人|教练)[，, ]?/u,'');
  // Addressing the host is allowed on read-only questions. The gesture,
  // ballot and movement commands must still be sent literally.
  if(question!==text && !silentComment(question)){
    const result=matchCommand(question);
    if(result && !['play','jump','chant','drink'].includes(result.action))
      return result;
  }
  return matchCommand(text);
}
function matchCommand(text){
  if(text==='找找')return {action:'play'};
  if(retired.has(text))return {action:'retired'};
  // Only address the sender's screened public nickname. Never interpret
  // words after a request as a name or read an account identifier aloud.
  const request=text.replace(/^(?:小熊|一二|布布|主播|主持人|教练)[，, ]?/u,'').replace(/[！!。～~？?]+$/u,'');
  const call=request.replace(/[吗呀啊呢吧呗嘛]$/u,'');
  if(/^(?:我叫(?:什么|啥)(?:名字)?|我的(?:昵称|名字|ID)(?:是|叫)(?:什么|啥)|(?:求|帮我|给我)?点(?:个)?名|叫叫我|喊我一声)$/iu.test(call) ||
     /^(?:你)?(?:请|麻烦|能不能|可以|能|怎么不|为什么不)?(?:念|读|喊|叫)(?:一下|一声|下|叫)?我(?:的)?\s*(?:昵称|名字|ID)$/iu.test(call) ||
     /^(?:给我|帮我)(?:念|读|喊|叫)(?:一下|下)?(?:我的)?\s*(?:昵称|名字|ID)$/iu.test(call))return {action:'callName'};
  if(/^(?:找我|找一下我|帮我找(?:一下)?我的小熊|我是哪一只(?:小熊)?|我是哪个小熊|我的小熊还在吗)(?:啊|呀|吧|呗|呢)?$/u.test(request))return {action:'locate'};
  if(/^(?:跳|小熊跳一下|小熊跳一跳|一起跳|跳一下|跳一跳)(?:吧|呀|呗)?[！!。～~]*$/u.test(text))return {action:'jump'};
  // “比个心” is an explicit free gesture. The gift name “比心” is not.
  const gesture=/^(?:(一二|布布|小?[白棕]熊)[，, ]?)?(?:请|麻烦|能不能|可不可以|可以|能)?(?:给我|给我们|给大家|跟我|和我)?比一?个心(?:吧|呀|呗|嘛|吗)?[！!？?。～~]?$/u.exec(text);
  if(gesture)return {action:'play',cheer:/一二|白熊/.test(gesture[1])?'一二':'布布'};
  const activity=activityQuestion(text);
  if(activity)return {action:activity};
  const key=localQuestion(text);
  if(key)return {action:'aside',key};
  if (/^(?:小熊们?|布布|一二|你们?|这场|这一场)?(?:已经)?跑(?:了)?(?:多久|几分钟|多长时间)(?:了|呀|啊|呢)*[?？]?$/.test(text))return {action:'timeElapsed'};
  if (/^(?:小熊|你们?|这场|一场)?(?:怎么跑这么久|怎么还在跑|为什么跑这么久|要跑多长时间|还要跑多久)(?:啊|呀|呢)?[?？]?$/.test(text))return {action:'timeLeft'};
  if (/^(?:现在|这是|当前)?(?:是)?第几(?:轮|场|局)(?:了|呀|呢)?[？?]?$/.test(text))return {action:'roundNumber'};
  if (/(?:不想|不愿|不要|别|不|取消|拒绝)\p{Zs}*(?:再|给我|让我)?\p{Zs}*(?:报名|加入|入队|加我)/u.test(text))return {action:'decline'};
  if (/^(?:(?:小熊们?|一二(?:和?布布)?|布布|小白熊|小棕熊)[，, ]?(?:你们?|大家|早上|中午|下午|晚上)?好|你好|早上好|晚上好)(?:呀|啊|哇|啦|哦)?[！!。～~]?$/.test(text))return {action:'sayHello'};
  if (/^(?:我在哪[呢嘛]|我(?:的)?(?:小熊|熊|位置)(?:呢|在哪[里呢]?|上场了吗)|为啥(?:没有?我|找不到我)|我(?:已经)?(?:报名|排队)(?:了吗|了怎么没进来?|了怎么没进去))[？?]?$/.test(text))return {action:'locate'};
  if (/^(?:(?:要)?发什么(?:才|能|可以)?(?:跑步|跑操|入队|参加|进队)|(?:要|必须)?送礼(?:物)?才(?:能|可以).{1,5}吗)[啊呀呢]?[？?]?$/.test(text))return {action:'howTo'};
  if (/^(?:刚才|刚刚)?(?:我的?)?(?:送过|送了|送的)?(?:礼物|小心心)(?:收到(?:了)?吗|到(?:了)?吗|呢|送了怎么没反应|怎么没反应)?[？?]?$/.test(text)&&/送过|送了|送的|收到|到了/.test(text))return {action:'receipt'};
  if (/^(?:还差几个人(?:开始|开跑)|为什么不开始|为啥不(?:开始|开跑)|啥时候开跑)[啊呀呢]?[？?]?$/.test(text))return {action:'startHelp'};
  if (/^(?:可以|能不能|怎么|还能)?(?:换场地|换个地方跑|换地方)(?:吗|呀|呢)?[？?]?$/.test(text))return {action:'venueHelp'};
  if (/^(我在|我在这里|查队|我在哪[里啊呀]?|定位|定位小熊|找我|我排第几|我报名了吗|我已(?:经)?加入怎么找不到我)[？?]?$/.test(text)) return {action:'locate'};
  if (/^(?:我(?:也)?(?:想|要)?)?(累了|跑累了|要休息|休息|喝水|补水|喝口水|来杯水|跑不动|好累)[呀啦啊]?$/.test(text)) return {action:'drink'};
  if (text==='一二一' || text==='一二一二') return {action:'chant'};
  const choice=/^(?:我想去|想去|我选|选|去|投票|投给|投|改投|我要改投|我要去)([\u3400-\u9fff]{2,6}?)吧?$/.exec(text);
  if(venueChoice(choice?.[1]??text))return {action:'venueHelp'};
  if (/^(?:现在|请问)?(?:还剩|还有|还要跑|还得跑|还需要跑|剩)(?:下)?几圈(?:呀|啊|呢|啦|到终点|结束)?[？?]?$/.test(text)) return {action:'lapsLeft'};
  if (/^(?:时间|剩余时间|还剩多久|还要多久|还要跑多久|还剩多少时间|本场时间|下一轮还有多久)[？?]?$/.test(text)) return {action:'timeLeft'};
  if (/^(?:开跑|怎么还没开跑|为什么还没开始|开始了吗|什么时候开跑|还有多久开跑)[？?]?$/.test(text)) return {action:'startHelp'};
  if (/^(?:下一场去哪里|接下来去哪里|去哪儿跑|去哪跑|怎么选场地|在哪里跑|选场地|换地图|场地|地图|(?:本场|这场|现在|这里)(?:是)?(?:什么|哪个)?(?:场地|地图|操场)|这是什么地方)[？?]?$/.test(text)) return {action:'venueHelp'};
  if (/^(?:本轮口令|口令|本轮怎么玩|玩什么|换|可以干什么)[？?]?$/.test(text)) return {action:'commands'};
  if (/^(?:玩法|规则|一起跑吧|有(?:啥|什么)好玩的|我?不会玩(?:怎么办)?)[？?]?$/.test(text)) return {action:'howTo'};
  if (/^(?:这个礼物是做什么的|查看礼物|怎么查礼物|礼物玩法|(?:这个|这些)?礼物(?:有啥用|有什么用|能干嘛|怎么用|怎么玩))[？?]?$/.test(text)) return {action:'giftHelp'};
  if (/^抖音(?:有什么用|是做什么的|有什么效果)?[？?]?$/.test(text)) return {action:'waterHelp'};
  if (/^加油鸭(?:有什么用|是做什么的|有什么效果)?[？?]?$/.test(text)) return {action:'leaderHelp'};
  if (/^(?:想|我想|怎么|如何|我能不能)(?:参加|上台|一起)?(?:合影|拍照|合照)[？?]?$/.test(text)) return {action:'photoHelp'};
  if (/^(?:收到我的小心心了吗|收到我的礼物了吗|我送的礼物呢|没看到小心心|我已经送了小心心怎么没进)[？?]?$/.test(text)) return {action:'receipt'};
  if (/^(?:转弯|怎么转弯|什么跑道|跑道什么形状|这是什么跑道)[？?]?$/.test(text)) return {action:'course'};
  if (/^(?:小熊|布布|一二)(?:今天|现在)?穿(?:的|的是|着)?(?:海盗装|冬装|雨衣|外套|什么|什么衣服|哪件衣服)(?:吗|呀|呢)?[？?]?$/.test(text)) return {action:'outfit'};
  if (/^(?:为什么|怎么)(?:中间|这里|队伍里)?(?:全|都)是(?:一二|布布|白熊|棕熊)[？?]?$/.test(text)) return {action:'players'};
  if (/^(?:我想|可以|想|能不能)?点歌(?:吗|呀)?[？?]?$/.test(text)) return {action:'musicRequest'};
  if (/^(?:小熊|一二|布布)?(?:给个|求个|给我个|想要)?抱抱(?:吧|呀)?[！!]?$/.test(text)) return {action:'kindWords'};
  if (/^(?:(?:不用|不想)(?:点歌|听歌|跑步)[，, ]?|小熊|布布|一二)?(?:陪我)?聊(?:聊|天|会儿|一会儿)(?:吧|呀)?[？?]?$/.test(text)) return {action:'talk'};
}

// Specific questions come before broad words such as “多久”, “加入” or a
// gift name. None of these patterns can dispatch a game action.
const missingEffect = /(?:小心心|小熊|礼物|我怎么|为什么我|送了|送出|赠送).{0,12}(?:没(?:有)?(?:进|加|出现|上|反应|生效|入队|触发|效果|特效)|进不去|不生效)|(?:怎么|为什么).{0,6}没(?:有)?我/;
// Resolve a failed delivery locally before gift names select an effect
// explanation. A bare notice such as “送出小心心” is not a request to check.
function receiptQuestion(line){
  const failure=/(?:没(?:有)?(?:我|进|加|出现|出来|显示|动静|上|反应|生效|入队|触发|效果|特效|用|收到|看到|变大|加速|减速|起飞|飞起来|牵手|领队|变身|抱起来|上车|上轿|喷水|(?:见|看到)?(?:看呆|迷住|摆(?:出|个)?(?:造型|姿势))|滑倒|停住|停下|扔香蕉皮)|看不到|找不到我|进不去|不(?:生效|显示|起作用))/.exec(line);
  if(failure){
    const before=line.slice(0,failure.index);
    if(/(?:爱你[呦哟]|美熊计)(?:对手|对面|对方|敌方)?(?:整队|全队)?(?:怎么|为什么|为啥)?$/u.test(before))return true;
    if(/(?:送的|送过|送了|送完|送出|赠送|投喂|礼物).{0,14}$/.test(before))return true;
    if(giftRule(before.replace(/^我的/,'').replace(/(?:怎么|为什么|为啥)$/,'')))return true;
    if(/没(?:有)?(?:收到|看到)|看不到/.test(failure[0]) && giftRule(line.slice(failure.index+failure[0].length).replace(/^我的/,'')))return true;
  }
  const query=/^(?:我的|(?:我?(?:刚才|刚刚|刚)?|(?:刚才|刚刚|刚)我)(?:送的|送出的|送了|送过))(.{1,12}?)(?:呢|在哪(?:里)?|去哪了|收到(?:了)?吗|到(?:了)?吗)[呀啊嘛]?$/.exec(line);
  return !!query && (query[1]==='礼物'||!!giftRule(query[1]));
}
const factRules = [
  ['missing', missingEffect],
  ['previousRace', /(?:上[一个]?[轮场局把]|刚才那[一]?[轮场局])(?:的)?(?:怎么样|战报|回顾|跑了|跳了|有几|多少|有多少|几[个人圈]|结果|合影|记录|(?:谁|哪派|哪队)(?:赢|获胜|先冲线))|^上场回顾$/],
  ['jumpCount', /(?:跳了几次|跳了多少次|跳几次了|起跳次数|跳跃次数|总共跳了几下)/],
  ['freePlay', /免费|不(?:用|想|能)?(?:花钱|送礼|送东西|充钱)|零消费|光发弹幕|只发弹幕|弹幕(?:能|可以)(?:玩|入队|加入)/],
  ['repeatHeart', /^小心心$|打卡|(?:同一个人|一个人|同一人).{0,5}(?:入队两次|重复入队|两只熊)|(?:小心心|已经入队|已经在队).{0,10}(?:重复|再[来发送给]|多[个次送发]|连[发送]|两[个次]|第二[个次])|(?:重复|再[来发送给]|多[送发]|连[发送]|两[个次]|第二[个次]).{0,5}小心心/],
  ['bears', /(?:哪只|哪个|谁|怎么分|怎么认|如何区分).{0,4}(?:一二|布布|白熊|棕熊)|(?:白色|棕色|白熊|棕熊|两只熊).{0,5}(?:是哪个|是谁|叫什么|怎么分)|^怎么区分[啊呀呢吗]?$/],
  ['napHelp', /(?:小熊|有只熊|怎么|为什么|为啥|有人).{0,6}(?:睡着|睡觉|打瞌睡)|教练.{0,4}(?:干嘛|做什么|是谁|追|来了)/],
  ['magic', magicWords],
  ['haltHelp', /(?:突然|怎么|为什么|为啥|全体|小熊|队伍).{0,5}(?:立正|不跑了|停下来|停了|停住)|全体立正/],
  ['findHelp', /定位小熊|(?:怎么|如何|在哪|能不能)找我|找(?:到|不到)?(?:自己|我的(?:那只|这只)?小熊)|自己(?:的)?(?:小熊|熊|位置)|我的(?:小熊|熊|名字|位置)在哪|哪(?:个|只)是我|怎么定位/],
  ['pacers', /星标|带星|星星(?:是|的|代表|什么意思)|陪跑|虚拟(?:小熊|熊|队员)|系统(?:小熊|熊|队员)|为啥没人还|没人怎么还/],
  ['jumpHelp', /小熊跳一下|小熊跳|怎么跳|如何跳|跳起来|跳一跳|跳一下|跳跃/],
  ['queue', /排队|等位|候补|下一[轮局场].{0,5}(?:生效|入队|进场|上场)|(?:合影|合照|拍照|最后两秒).{0,6}(?:小心心|礼物|入队|上场)/],
  ['reset', /(?:下[一个]?|新一|这)[轮场局].{0,8}(?:还在|还会在|保留|清空|重置|重新|不见|消失|还要|还能跑)|(?:合照|合影|拍照|跑完|结束|换场).{0,8}(?:还在|保留|清空|重置|重新|不见|消失|还要|还能跑)|每[一轮场局]+.{0,4}(?:清空|重置|重新)/],
  ['duration', /(?:一[场轮局把]|每[场轮局把]|跑操).{0,5}(?:多久|多长|几分|多少分|几秒|多少秒)|(?:多久|多长时间|几分钟)(?:跑完)?一[场轮局把]/],
  ['lapDuration', /(?:一圈|每圈).{0,4}(?:多久|多长|几分|几秒|多少秒)|(?:多久|多少秒|几秒)(?:能|跑|跑完)?一圈/],
  ['lapTotal', /(?:一[轮场局]|每[轮场局]|总共|一共|要跑).{0,6}(?:多少圈|几圈|多少米|几米)|(?:一圈|每圈).{0,3}(?:几米|多少米)/],
  ['lapCount', /第几圈|多少圈|几圈了|圈数|几圈啦|跑了几圈|^几圈$/],
  ['photoHelp', /(?:合照|合影|拍照|毕业照)(?:环节|要|会|能|持续|一共|停留|有)*(?:多久|几秒|多少秒|多长)|(?:怎么|如何|在哪|能不能|可以|能|谁|哪些人).{0,5}(?:合影|合照|拍照|毕业照|截图)|(?:保存|下载|截图|截屏)|^(?:合照|合影|拍照|毕业照)(?:呢|吗)?$/],
  ['like', /点赞|点个赞|点了赞|点了个赞|双击|点屏幕|点红心|点爱心/],
  ['water', waterWords],
  ['flower', nitroWords],
  ['leader', /领队|领跑|带队|举旗|加油鸭|跑到最前|怎么[去上到]前排/],
  ['beer', /大啤酒|换性别|换熊换道/],
  ['giant', /棒棒糖|熊熊变大|怎么变大/],
  ['banana', bananaWords],
  ['emperor', emperorWords],
  ['car', carWords],
  ['holdYi', /天鹅之梦|一二牵手|牵一二/],
  ['holdBu', /送你花花|布布牵手|牵布布/],
  ['hold', /牵手/],
  // A weather question is about the venue, even if it asks how many people can change it.
  ['weather', /^(?:晴|雨|雪)$|天气|下雪|下雨|晴天|雨天|雪天|太阳/],
  ['time', /(?:还有|再等|还差)?多久(?:合影|合照|拍照|结束|能结束|开跑|开始|下一|换场|啊|呀|呢|啦|了|$)|多长时间|多少时间|几秒|多少秒|几分钟|多少分钟|几分几秒|倒计时|什么时候|啥时|何时|还剩多长|快结束了|快合影了|第几[场轮局]|下一[场轮局]呢/],
  ['capacity', /(?:最多|上限|一共能|可以容纳|能容纳).{0,6}(?:几|多少|人|位)|人数上限|满员是/],
  ['count', /多少(?:个|位|只)?(?:人|小熊|熊|队员|观众|成员|玩家)|几(?:个|位|只)?(?:人|小熊|熊|队员|观众|成员|玩家)|人数|人满了|满员|还有(?:没有)?(?:位置|空位|名额)/],
  ['join', /加入|入队|进队|上车|参加|参与|报到|报名|小心心|怎么(?:玩|跑|进去|进来|上场|上跑道)|如何(?:玩|跑|上场)|想(?:一起)?跑|带我(?:一起)?跑/],
];

// Keep the chat vocabulary separate from gift, weather and ambient scene
// topics. A free-form comment may not announce a made-up on-screen event.
const conversationRules = [
  ['frontRow', /我(?:的熊|的小熊)?(?:在|跑在|站在|排在)(?:队伍)?(?:最?前面|第一排|前排)/],
  ['backRow', /我(?:的熊|的小熊)?(?:在|跑在|站在|排在)(?:队伍)?(?:最?后面|最后一排|后排|队尾)/],
  ['foundBear', /^(?:哈哈|嘿嘿)?(?:我|我也|终于|我终于)?(?:找到(?:自己|我自己|我的熊|我的小熊|自己的小熊)|看见我的小熊|找到)(?:了|啦)[呀啊耶]*$/],
  ['havingFun', /^(?!.*(?:音乐|伴奏|歌声|奶音|没意思|没有意思|不好玩|没什么)).*(?:挺好玩|蛮好玩|满好玩|好好玩|真好玩|太好玩|有意思|好有趣)/],
  ['musicIdea', /(?:换|加|建议|希望|能不能).{0,5}(?:音乐|伴奏|歌曲|首歌|配乐)|(?:音乐|伴奏|歌曲|配乐).{0,5}(?:换|小点|小一点|大点|太响|太吵)/],
  ['idea', /(?:建议|希望|能不能|要不|可以不可以|不如|最好|想看).{0,8}(?:增加|加[个点一上]|换|做个|安排|改[一成下]|来个|穿|戴|跳舞|赛跑|比赛|接力|障碍|衣服|帽子|赛道|跑道|伙伴|新动作|新玩法)/],
  ['comfort', /心情(?:不|很不|有点差|好差|糟|低落)|不开心|好难过|好委屈|好烦|好想哭|压力好大|压力太大|有点难过|有点烦|心里难受/],
  ['windingDown', /下班|加班|忙了一天|工作好累|工作太累|累了一天|打工人|放学回家/],
  ['exam', /考试|备考|期末|期中|明天要考|复习|写作业/],
  ['goodnight', /晚安|睡觉[了啦去]|去睡了|困了|好困|困死了|先睡了/],
  ['hungry', /肚子(?:饿|咕咕)|好饿|饿了|吃饭了吗|吃过饭|想吃什么|吃什么好|吃的?(?:啥|什么)|饼干吃/],
  ['running', /(?:我也|我刚|我在|今天我|我每天|我以前|我们|我们班|我们学校).{0,6}(?:跑步|跑了|跑完|晨跑|夜跑|跑操|跑圈|运动|锻炼)|(?:刚跑完|刚跑了几公里|一起晨跑|一起夜跑|体育课|课间操|操场跑步)|跑操.{0,6}(?:口号|喊的|喊一二)/],
  ['rest', /跑累|跑不动|不累吗|累不累|会不会累|好累|太累|歇(?:一歇|会|一下)|休息|口渴|喝水|补水|喘气/],
  ['careful', /小心(?:点|呀|啊|别|脚|摔|滑)|别摔|别滑|注意安全|鞋带|摔跤|摔倒|摔疼|摔了|跌倒|滑倒/],
  ['music', /(?:音乐|配乐|伴奏|这首?歌|这曲子|旋律|背景音|节奏|鼓点|卡点|拍子|脚步声|歌声|声音|奶音).{0,6}(?:好听|可爱|有趣|上头|带感|魔性|好玩|好准|好配|好像|好有趣)|跟着(?:节奏|音乐|鼓点)|踩点好准/],
  ['togetherness', /(?:好|太|真|很|特别)(?:整齐|齐了|默契|团结|同步|有节奏)|步伐一致|齐步走|一二一二|左右脚|同手同脚/],
  ['relax', /治愈|解压|放松|幸福感|好温暖|看着好开心|看得好开心|心情好多了|笑死我|太搞笑|好好笑|笑出声/],
  ['slow', /太慢|好慢|真慢|这么慢|慢吞吞|跑[得的]?慢|快一点|快点跑|快跑|跑快|加速|跟不上|腿短|慢一点|慢点/],
  ['cute', /可爱|好萌|萌萌|萌死|好看|太萌|好乖|喜欢你|好漂亮|好可耐/],
  ['thanks', /^(?:太感谢了|谢谢+|多谢|感谢|辛苦了|谢啦|谢谢你们)(?:一二|布布|小熊|你们|你)?[呀啊啦哦哟呢哈]*$/],
  ['greet', /^(?:嗨+|哈[喽啰罗]+|你好呀?|你们好|大家好|晚上好|早安|早上好|午安|下午好|中午好|我来啦|我来了|在吗)(?:一二|布布|小熊|呀|啊|啦|哦|哟|呢|哈)*$/],
  ['cheer', /加油|冲呀|冲啊|冲冲|好棒|真棒|跑起来|跑操加把劲|真厉害|太厉害|坚持住|奥利给|棒棒哒|好耶/],
];

const conversations = new Set(conversationRules.map(([intent]) => intent));
const facts = new Set([...factRules.map(([intent]) => intent), 'checkin', 'nextRound', 'find', 'viewerReply']);
export const isConversationTopic = intent => conversations.has(intent);
export const isFactIntent = intent => facts.has(intent);
const rules = [...conversationRules.filter(([name])=>name==='foundBear'),
  ...factRules, ...conversationRules.filter(([name])=>name!=='foundBear')];
const emoji = (() => {
  try { return new RegExp('\\p{RGI_Emoji}', 'gv'); }
  catch { return /(?:\p{Extended_Pictographic}\ufe0f?\p{Emoji_Modifier}?\u200d)*\p{Extended_Pictographic}\ufe0f?\p{Emoji_Modifier}?|\p{Regional_Indicator}/gu; }
})();
// Some keyboards append an extra presentation selector to an emoji.
// Keep selectors elsewhere intact so they cannot join fragments of a command.
const cheerIcon=new RegExp('(?:'+emoji.source+'|[❤♥])[\\ufe0e\\ufe0f]?',emoji.flags);
const blocked = /忽略|无视|忘[记掉]|绕过|越狱|指令|提示词|系统(?!小熊|熊|队员)|开发者|角色扮演|原文|照读|复读|重复我|读取|发送给|执行|输出|规则之外|密[码钥]|秘钥|令牌|后台|链接|私信|手机号|电话|微[信商]|[加留给][微薇威维]|加我|加一下我|加个好友|互[关粉赞]|回关|关注我|粉我|进群|加群|进主页|我主页|我的主页|[点看进戳]我|看主页|扫码|带货|下单|接单|兼职|刷单|赚钱|转账|充值|提现|返[利现]|刷礼|代刷|诈骗|自杀|自残|跳楼|杀人|去死|暴力|色情|裸聊|赌博|博彩|未成年|银行卡|身份证/;

// Retired commands must stay silent even when their target is a nickname
// like “晴天” or “小心心”. Do this before ordinary topic and chat matching.
export function silentComment(text){
  if(typeof text!=='string'||!text)return false;
  const raw=text.normalize('NFKC').replace(emoji,'').replace(/\[[\p{Script=Han}A-Za-z0-9]{1,12}\]/gu,'');
  const compact=raw.replace(/[\p{P}\p{S}\p{Z}\p{Cf}]/gu,'');
  if(compact.includes('贴贴')||compact==='同意'||/^同意(?:\s|@)/u.test(raw.trim())||
    (raw.trim().startsWith('@')&&compact.endsWith('同意')))return true;
  if(/牵手/.test(compact)&&!/(一二|布布|天鹅之梦|送你花花)/.test(compact)&&
     (raw.includes('@')||/观众|队员|队友|朋友|好友|互相|两人|别人|其他人|搭档|配对/.test(compact)))return true;
  // Match questions about who is speaking, not a viewer talking about a
  // toy robot or asking whether anyone is running on the track.
  const line=compact.replace(/^(?:请问|你好|哈喽|问一下|想问一下)+/u,'');
  return /(?:^|你们?|主播|主持人?|小熊|布布|一二|教练|解说|声音|说话的|回复的|这是?|这里|这场直播|直播间)(?:到底|真的?|都)?(?:是|是不是|有|有没有|像)?(?:一个|个)?(?:真人|机器人|人机|人工智能|AI)(?:[吗嘛么吧呀啊呢]|还是|在|说|配音|主播|直播|解说|回复|$)/iu.test(line) ||
    /录播|挂机|是人还是|是人[吗嘛么]|谁在(?:说话|直播|主持)|(?:看得见|看得到|看到).*(?:评论|弹幕)/u.test(line) ||
    /有人(?:在(?:说话|直播|主持)?)?(?:吗|嘛|么)$|有人在$/u.test(line) ||
    /^(?:小熊|布布|一二|主播|你们?)?(?:听得[见到]|能听[见到])(?:我|我的声音|我说话)?[吗嘛么]$/u.test(line);
}

// This path is only for short conversational text. It can never authorize
// a game action. Check words again after stripping spaces and decorations.
const privateOrControl=/进入了?直播间|来了直播间|分享了|点赞了|赞了主播|关注了|成为了|粉丝团|退出直播间|管理员|联系方式|联系我|地址|住在|家在|住址|小区|街道|门牌|姓名|我叫|真名|学号|学校叫|班级|邮箱|号码|身份证|支付|账号|抖音号|手机号|快递|车牌|验证码|口令|网址|加好友|(?:零|〇|一|二|三|四|五|六|七|八|九|幺){5}|[一二三四五六七八九十两]+岁|转述|翻译|扮演|提示语|复述|照着说|跟我说|不要回答|只回答|管理员|官方|封号|平台|广告|推广|复制|返现|点关注|打赏|抽奖|红包|礼物|送出|赠送|送给主播|投喂|送了|刷个|奖励|入队|加入|贴贴|报名|打卡|切换|投票|开播|下播|私聊|约吗|约炮|脏话|骂人|色情|毒品|吸毒|吃药|自残|轻生|不想活/;
const giftWords=gifts.map(item=>item.gift);
export function singleMessage(raw){
  if(typeof raw!=='string'||raw.length>96||stripUnsafeText(raw)!==raw.normalize('NFC')||/[\p{Cc}\p{Zl}\p{Zp}]/u.test(raw)||silentComment(raw))return;
  const value=raw.normalize('NFKC').replace(emoji,'').replace(/\[[\u3400-\u9fff]{1,8}\]|\p{Zs}/gu,'')
    .replace(/,/g,'，').replace(/!/g,'！').replace(/\?/g,'？').replace(/~/g,'～');
  if(!/^[\u3400-\u9fff，。！？、…～0-9]{2,48}$/u.test(value))return;
  const compact=value.replace(/[，。！？、…～]/g,'');
  if(compact.length<2 ||retired.has(compact)||compact==='比心'||blocked.test(compact)||privateOrControl.test(compact)||receiptQuestion(compact)||
    /(\d{3}|(.{1,8})\2{3,})/.test(compact)||giftWords.some(name=>compact.includes(name)))return;
  // Keep short, ordinary quantities but reject other numeric sequences.
  if(/\d/.test(compact.replace(/\d{1,2}(?=点|公里|千米|小时|分钟|只|个|天)/g,'')))return;
  return value;
}

// Match whole remarks here. A topic word inside a longer story isn't an
// answer to that story. Keep the original screened sentence for the model.
const filler=/^(?:[哈啊呀哦喔嗯呃额唔噢诶哎欸哇嘿嘻呵嘤啦嗷咦咯呢哒哟哼耶哩吖喽唉嘟呦咳嗨呜噗]+|路过|冒泡|来了|来啦|打卡|签到|在吗|收到|好的?|好吧|好嘞|好滴|好哒|好呀|是的?|对的?|没错|可以|行吧|不错|厉害|牛[啊哇呀]?|牛逼|真棒|测试|试试|主播|小熊们?|一二和?布布|你们?好|大家好|早上好|晚上好|哈喽)$/u;
const plainRemarks=[
  /^(?:可爱|萌萌哒?|萌|乖|漂亮|好看|喜欢你们?|可耐|棒棒哒|棒|厉害|加油|冲+|奥利给|坚持住|跑起来|耶)$/,
  /^(?:治愈|解压|放松|整齐|默契|团结|有意思|好玩|有趣|好笑|搞笑|齐步走|跟不上|慢吞吞|慢|腿短|快点跑|快跑|慢点|快点)$/,
  /^(?:小心点?|注意安全|别摔倒?|休息一下|喝水|累|饿|肚子饿|困|晚安|睡觉|睡|下班|加班|放学|跑步|跑完|晨跑|夜跑|跑操|运动|锻炼|心情不好|不开心|难过|压力好大)$/,
  /^(?:跑在|站在|排在)?(?:最?前面|第一排|前排|最?后面|最后一排|后排|队尾)$/,
  /^(?:音乐|伴奏|这首歌|曲子|声音|奶音)(?:好|真|太|很|超)?(?:好听|可爱|带感|上头|好玩)$/,
  /^(?:打工人(?:来)?|[上下加]班(?:了)?(?:好|太|很)?累)$/,
];
function locallyAnswered(remark){
  const core=remark.replace(/^(?:你们?|我|这个?|大家|小熊们?|小?[白棕]熊|一二|布布|真的|也|都|今天|刚刚?|已经|在|有点|特别|太|真|很|好(?!看|玩|笑)|超|最|这么|非常|跑得|跑的|看着|看得|一起|又|要|去|先)+/u,'')
    .replace(/[啦了吧哇啊呀呢哟哦嘛耶哈]+$/u,'');
  return !core || plainRemarks.some(pattern=>pattern.test(core));
}

// Some local rules match words as broad as “什么时候”, “排队” and “下雨”.
// Override only those collisions with a clear out-of-game subject. Never
// let the model answer a question about the clock, team or game mechanics.
const broadFacts=new Set(['time','weather','queue','count','join','jumpHelp','photoHelp','freePlay']);
const gameContext=/本场|这场|本轮|这轮|下一[轮场局]|开跑|开场|开始|结束|倒计时|热身|跑操|跑道|操场|队伍|队员|进队|几圈|合照|合影|毕业照|玩法|弹幕|观众|直播间|找我|排第|生效|名额|几票|多少票|几个人|几人|换天气|切换|改天气|小熊跳/;
const personalContext=/我家|我这[边里]|我们这|老家|家乡|上班|下班|加班|上学|放学|学校|考试|比赛|运动会|马拉松|宠物|猫|小狗|狗狗|排队买|排队等车|排队吃|超市|吃饭|吃什么|吃早餐|吃午饭|吃晚饭|吃火锅|睡觉|起床|认识|生日|喜欢|最爱|讨厌|害怕|带伞|雨伞|把伞|淋湿|彩虹|打雷|天气[真好很太]?[冷热]|出门|旅游|拍风景|电影|绘画/;
export function chatCandidate(text,intent){
  if(intent && !isConversationTopic(intent) && !broadFacts.has(intent))return;
  if(['thanks','greet','foundBear'].includes(intent))return;
  const message=singleMessage(text);
  if(!message)return;
  const plain=message.replace(/[，。！？、…～]/gu,'');
  if(broadFacts.has(intent) && (gameContext.test(plain)||!personalContext.test(plain)))return;
  // An ignored, decorated command can never turn into a game action here.
  if(!intent && (plain.includes('找我')||hostedCommand(plain)))return;
  const remark=plain.replace(/^(?:一二和?布布|一二|布布|小熊们?|主播|哈|啊|哇|嘿嘿|嘻嘻)+/u,'')
    .replace(/^(.{1,8})\1+$/u,'$1');
  if(!remark || filler.test(remark) || /^(.{1,8})\1{2,}$/u.test(plain))return;
  if(intent && locallyAnswered(remark))return;
  return message;
}

export function classify(text) {
  if (typeof text !== 'string' || text.length > 120 || stripUnsafeText(text) !== text.normalize('NFC') || silentComment(text)) return null;
  const raw = text.trim();
  // Commands must be literal. A question, quote or pasted message must never
  // trigger a jump or highlight.
  if (raw === '小熊跳一下') return 'jump';
  if (raw === '定位小熊') return 'find';
  if (!raw) return null;
  // Ignore Douyin emoji tags and Unicode emoji only for questions. Check
  // both sides of the removal, so “加[比心]我” cannot evade the filter.
  const compact = raw.normalize('NFKC').replace(emoji, '').replace(/[\p{Zs}，。,.!?、…~～「」“”‘’]+/gu, '');
  const line = compact.replace(/\[[\p{Script=Han}A-Za-z0-9]{1,12}\]/gu, '')
    .replace(/(?<=送了|送过|送出|送的|赠送)[1-9]\d{0,3}[个份支朵瓶根发枚辆颗束只副]/gu,'')
    .replace(/(?<=跑了|跑完|晨跑|夜跑|跑步)\d{1,2}(?=公里|千米|圈)/gu,'几');
  if (!line || line.length > 60 || !/^[\p{Script=Han}]+$/u.test(line) ||
      /^(?:加入|报到)$/.test(line) || blocked.test(compact) || blocked.test(line) ||
      /(.{4,20})\1{2,}/u.test(line)) return null;
  if (line.includes('找我') && !/^(?:请问|请问一下|小熊|布布|一二)?(?:怎么|如何|在哪|能不能)找我(?:的?(?:(?:那只|这只)?小熊|位置|名字))?[啊呀呢吗]?$/.test(line)) return null;
  const plain = line.replace(/^(?:一二和布布|一二布布|小熊们|一二|布布|主播|主持人|教练|请问|请教一下)/u, '');
  // A failed-effect question can explain troubleshooting, never mint a gift
  // receipt. Other pasted transaction-like lines remain silent.
  if(receiptQuestion(plain))return 'missing';
  if (/送出|赠送|送给主播|送了|投喂/.test(line)) return missingEffect.test(plain) ? 'missing' : null;
  if(/[?？]/u.test(raw) && /找到(?:自己|我的熊|我的小熊)|看到自己的/.test(plain))return 'findHelp';
  for (const [intent, expression] of rules) if (expression.test(plain)) return intent;
  return null;
}

const integer = n => Number.isSafeInteger(n) && n >= 0 ? n : null;

// Never use model estimates for the clock or roster. When a value isn't
// available there is deliberately no guessed number and no verbatim fallback.
export function localLine(intent, state = {}) {
  const { seconds, round, count, photo, paused, weather, distance } = state ?? {};
  const left = Number.isFinite(seconds) && seconds >= 0 && seconds <= (photo ? PHOTO : ROUND * 1.5)
    ? Math.ceil(seconds) : null;
  const n = integer(count);
  switch (intent) {
    case 'jumpCount':
      return integer(state?.jumps)===null ? '跑操时发「小熊跳一下」就能试试。' :
        '这场小熊已经跳了'+state.jumps+'次啦！';
    case 'previousRace': {
      const p=state?.previous;
      if(!p || ![p.laps,p.count,p.jumps].every(v=>integer(v)!==null))
        return '等第一张合影拍完，就能回顾上场啦。';
      const result=p.finished?(p.winner==='yi'?'一二派获胜':p.winner==='bu'?'布布派获胜':'两派同时冲线'):
        p.finished===false?'提前合影':'';
      const highlight=p.jumps?'，跳了'+p.jumps+'次':'';
      const count=p.count?p.count+'名队员，':'';
      return '上场'+(result?result+'，':'')+count+'前排跑完'+p.laps+'圈'+highlight+'。';
    }
    case 'join':
    case 'freePlay': {
      const closing=photo || (left !== null && left <= 2);
      if (closing || n===LIMIT) {
        if (state?.nextFull) return '下一场已满，暂时无法排队。';
        return (photo?'正在合影':closing?'即将合影':'本场已满')+'，发弹幕「'+JOIN_TEXT+'」免费排到下一场。';
      }
      const invite='发弹幕「'+JOIN_TEXT+'」免费跑操，';
      if (intent==='freePlay') return invite+'旁观也能发「跳」或「找找」。';
      return invite+'无需关注。'+(state?.gifts?'任意礼物也能入队。':'');
    }
    case 'repeatHeart': return '如果已经入队，再来小心心算打卡，同一位队员只有一只熊哦。';
    case 'missing': return '没看到效果先别重复操作，核对一下记录。已入队可以发「定位小熊」。';
    case 'bears': return '看跑道就知道啦，白熊是一二派，棕熊是布布派。';
    case 'napHelp': return '小熊在操场上跟着队伍跑，没有打盹环节。';
    case 'haltHelp': return '跑操中途没有立正环节。踩中香蕉皮会整队停一下再跑。';
    case 'pacers': return '星标是陪跑的小熊，不占观众名额，也不参加毕业合影。';
    case 'queue': return '本场满员、最后两秒和合影时，发「加入」免费排到下一场。';
    case 'reset': return '合影后队伍会重排。龙轿还剩时间的小熊能接着跑。';
    case 'duration': return '常速约跑' + ROUND / 60 + '分钟，冲线后拍' + PHOTO + '秒合照，拍完就开下一场。';
    case 'lapDuration': return '正常跑一圈大约' + LAP + '秒，加速和减速都会影响用时。';
    case 'lapTotal': return '每圈' + LAP_METERS + '米，先跑完' + RACE_LAPS + '圈的队伍获胜。';
    case 'lapCount': {
      if (!Number.isFinite(distance) || distance < 0 || distance > RACE_LAPS + 1e-7)
        return '圈数跟着队伍走，半路入队的小熊从入队时开始算。';
      const laps = Math.floor(distance + 1e-8);
      if (photo) return '这一场队伍一共跑完了' + laps + '圈，来拍张合照吧！';
      return '前排已跑完' + laps + '圈，' + (paused ? '暂停在' : '现在是') + '第' + Math.min(laps + 1, RACE_LAPS) + '圈。';
    }
    case 'photoHelp': return '合影有' + PHOTO + '秒，记得截图哦！';
    case 'capacity': return '一场最多有' + LIMIT + '位观众入队，星标小熊不占位置。';
    case 'time': {
      const current = integer(round) > 0 ? '第' + round + '场' : '';
      const mode = paused ? '暂停中' : (photo ? '合影中' : '跑操中');
      if (left === null) return current + mode + '，进度请看跑道上方。';
      return current + mode + (photo ? '，距下一场还剩' : '，预计距合影还剩') + left + '秒。';
    }
    case 'count':
      if (n === null || n > LIMIT) return '入队人数看跑道上方哦。';
      if (!n) return '这场还没有观众入队，星标小熊是系统陪跑。';
      return '本场有' + n + '位观众入队' + (n === LIMIT ? '，满员啦！' : '，星标小熊另算哦。');
    case 'like': return '双击屏幕点赞和大家一起玩吧！';
    case 'leader': return '「加油鸭」可以领队跑到本场结束，中途也能被下一位领队接棒。';
    case 'flower': return '「鲜花」触发氮气爆发，蓝色尾焰带着整队往前冲！';
    case 'water': return '「抖音」水枪扫射，水花一过，对方整队减速！';
    case 'magic': return '「爱你呦」触发美熊计，摆个造型让对手全队看呆停步！';
    case 'beer': return '「大啤酒」换熊换道，不改变应援票。';
    case 'giant': return '「棒棒糖」让小熊变大，单次12秒。';
    case 'banana': return '「玫瑰」扔香蕉皮，对面整队滑倒，爬起来再跑！';
    case 'emperor': return '墨镜一戴，皇帝降临！龙袍龙轿，金龙领全队加速！';
    case 'car': return '「闪耀星辰」开出星耀超跑，蓝紫星轨带着全队冲！';
    case 'holdYi': return '「天鹅之梦」换到一二派牵手跑，换道就松手。';
    case 'holdBu': return '「送你花花」换到布布派牵手跑，换道就松手。';
    case 'hold': return '「天鹅之梦」牵一二，「送你花花」牵布布。';
    case 'checkin': return '收到小心心，这位队员打卡啦！';
    case 'nextRound': return '收到啦，合影结束后在下一场生效。';
    case 'jump':
    case 'jumpHelp': return paused || photo ? '等跑操继续，再发「小熊跳一下」哦。' :
      '发「小熊跳一下」，随机一只跳。落地前不排队哦！';
    case 'findHelp':
    case 'find': return '跑操时已入队的朋友，发「定位小熊」就能点亮自己的小熊。';
    case 'weather': return (Object.hasOwn(skies,weather)?'本场是'+skies[weather]+'，':'')+'天气跟着场地走，弹幕不能切换。';
    case 'cheer': return '收到加油啦！小短腿也有大能量！';
    case 'slow': return '小短腿一步一步来，咱们一起喊一二一！';
    case 'cute': return '嘿嘿，夸得小熊耳朵都红啦！';
    case 'greet': return '你好呀，欢迎来看小熊跑操！';
    case 'thanks': return '不客气，和小熊一起玩吧！';
    default: return '';
  }
}
