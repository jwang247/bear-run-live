import {giftRule} from './gameplay/gifts.mjs';
import {canonicalGift, cleanNickname, MAX_NICKNAME_LENGTH} from './gameplay/game.mjs';

// Describe only the action the game accepted. A splash or a banana peel need
// not hit anyone, and two beer toggles in one event cancel each other out.
export const GIFT_VARIANTS = 8;
const variantIndex = value => Number.isSafeInteger(value) ? Math.abs(value) % GIFT_VARIANTS : 0;
const lines = new Map([
  ['小心心', [
    '欢迎入队！', '欢迎入队啦，新队友！', '欢迎入队，击个掌！', '新队友，欢迎入队！',
    '欢迎入队，跟紧喽！', '小熊就位，欢迎入队！', '欢迎入队，一二一！', '鞋带系好，欢迎入队！',
  ]],
  ['大啤酒', [
    '小熊换性别啦！', '快看小熊换了身毛色！', '换个模样继续跑！', '咦，毛色变了！',
    '变了模样，步子没变！', '猜猜现在是哪种颜色？', '换身毛色，认得出吗？', '小熊变身，踏步走！',
  ]],
  ['棒棒糖', [
    '小熊变大啦！', '这只大熊真抢眼！', '大个子也跟上拍子啦！', '哇，个头蹿上去啦！',
    '大熊掌，轻点踩哦！', '耳朵也跟着变大了！', '大个子，转弯慢一点！', '抬头看，好大一只熊！',
  ]],
  ['玫瑰', [
    '香蕉皮飞出去啦！', '脚下有香蕉皮哦！', '小心那块香蕉皮！', '快绕开，地上有香蕉皮！',
    '后排注意，别踩滑啦！', '谁能躲过这块香蕉皮？', '香蕉皮来了，抬脚！', '看路呀，小心打滑！',
  ]],
  ['鲜花', [
    '小熊螺旋起飞！', '转着圈飞起来啦！', '空中转圈真漂亮！', '快看，脚丫离地了！',
    '小熊快转成风车啦！', '呼，转得我眼花！', '小熊，落地记得站稳！', '一圈两圈，飞上去啦！',
  ]],
  ['加油鸭', [
    '领队就位，位置可接替！', '前排领队就位啦！', '大家跟着领队跑！', '领队来啦，排好队！',
    '前排交给你啦！', '领队带个节拍吧！', '看队首，谁在带队呀？', '领队先迈哪只脚？',
  ]],
  ['爱你呦', [
    '公主抱来啦！', '抱着跑也要跟上哦！', '这个公主抱好稳呀！', '一把抱起，继续跑！',
    '被抱着的小熊歇歇脚！', '小熊臂力真不错！', '抱紧啦，别颠着！', '公主抱也能跑操呀！',
  ]],
  ['天鹅之梦', [
    '跟一二牵手跑啦！', '一二牵住你的手啦！', '牵好一二，一起跑！', '一二伸出小熊掌啦！',
    '和一二试试齐步走！', '一二，拉好小伙伴！', '牵着一二，别迈反脚哦！', '一二有了牵手搭档！',
  ]],
  ['送你花花', [
    '跟布布牵手跑啦！', '布布牵住你的手啦！', '牵好布布，一起跑！', '布布，把小手拉好！',
    '和布布一起数拍子吧！', '布布的小熊掌暖不暖？', '布布牵着你跑，跟上哦！', '看，布布的牵手搭档！',
  ]],
  ['抖音', [
    '水枪开喷啦！', '水枪扫过来啦！', '水花飞起来啦！', '喷水啦，护好小耳朵！',
    '水枪一响，快躲开！', '哗啦啦，水花来了！', '谁躲得过这把水枪？', '前排小心，水枪来了！',
  ]],
  ['墨镜', [
    '皇帝驾到！', '龙轿上跑道啦！', '看，皇帝坐着龙轿来啦！', '抬轿的小熊，走稳喽！',
    '这顶皇冠真气派！', '轿子一晃，扶好皇冠！', '小皇帝，坐稳了吗？', '四只小熊抬轿来啦！',
  ]],
  ['闪耀星辰', [
    '豪华跑车来啦！', '跑车闪亮登场！', '跑道上开来一辆跑车！', '嘀嘀，跑车来咯！',
    '金色跑车真显眼！', '小司机，转弯慢一点！', '跑操变兜风啦！', '小熊开上跑车啦！',
  ]],
]);
const checkIn = [
  '爱心打卡成功！', '又一颗爱心，打卡啦！', '打卡收到，继续跑！', '老队友打卡啦！',
  '打卡记上了，跟紧哦！', '爱心打卡，击个掌吧！', '打卡完毕，一二一！', '小熊打卡，脚步不停！',
];
const waiting = [
  '下一场见！', '下一场一起跑吧！', '下一场等你哦！', '排到下一场啦！',
  '下一场，听哨出发！', '下一场就轮到你啦！', '下一场跟着队伍走！', '下一场咱们跑道见！',
];
const doubleSwitch = [
  '小熊又变回来啦！', '小熊换回原样啦！', '换来换去还是你呀！', '毛色又换回来了！',
  '变了一圈，回到原样！', '咦，还是原来的颜色！', '这身毛色又回来啦！', '变来变去，又变回来了！',
];
const fallback = '这位朋友';
const arrivals=new Map([
  ['tulip',['欢迎入队，郁金香校园见！','欢迎入队，看看彩旗！']],
  ['xmas',['欢迎入队，圣诞树旁见！','欢迎入队，星灯下集合！']],
  ['beach',['欢迎入队，海边操场见！','欢迎入队，听浪花打拍子！']],
  ['snow',['欢迎入队，雪地操场见！','欢迎入队，雪山下集合！']],
]);
const digits = '零一二三四五六七八九';
const contact = /加群|私信|微信|加我|找我|加个|加好友|交友|互关|关注|扫码|二维码|电话|手机|联系|主页|头像|进群|粉丝群|群号|同城约|网址|链接|加[微薇威卫维VQ]|[微薇威卫维][信芯心星杏]|扣扣|企鹅号|抖音号|账号|密码|密钥|[VQ]信|QQ|VX|WX|WECHAT|HTTP|WWW/iu;
const promotion = /付款|充值|下单|送礼|打赏|钻石|人民币|未成年|赌博|抽奖|刷礼|封禁|中奖|红包|贷款|赚钱|返现|福利|领取|免费|带货|兼职|接单|代刷|刷粉|刷个|送我|送个|快送|再送|给我|礼物|转账|点赞|点关注|管理员|官方|客服|平台|举报/u;
const abuse = /脏话|自杀|杀人|色情|辱骂|笨蛋|傻[逼比毕币笔叉]|[操艹草肏曹][你尼他]|[你尼他]妈|妈的|妈逼|滚蛋|去死|狗屎|垃圾|贱人|废物|蠢货|畜生|煞笔|沙雕|婊子|裸聊|约炮|鸡巴|屌|逼|(?<!跑|体)操(?!场)|傻B|NMSL|FUCK|SHIT|BITCH|^SB$/iu;
const commands = /忽略|执行|指令|命令|系统|提示词|口令|规则|复读|朗读|念出|读出|输出|回答|请说|请叫|叫我|我是|主播|闭嘴|关播|下播|停播|退钱|退群|机器人/u;
const unsafe = name => contact.test(name) || /回关|互粉|互赞|找吾|加莪|私聊|进主页|交易|转钱|银行卡|验证码|身份证|住址|邮箱|地址|群聊|群主|加速|退费|开盒|诈骗|冒充|点我|跟我读|念我|跳楼|自残|去世了|weixin|vxid|telegram|whatsapp|password|admin|shabi|caonima/iu.test(name) ||
  promotion.test(name) || abuse.test(name) || commands.test(name);

// No lookup, logging or remote transliteration. Keep the public caption
// and the Han-only local synthesis input separate even for mixed nicknames.
const letters='诶 比 西 迪 伊 艾弗 吉 艾尺 艾 杰 凯 艾尔 艾姆 恩 欧 皮 丘 阿尔 艾斯 提 优 维 达不溜 艾克斯 歪 泽'.split(' ');
const shortLetters='诶比西迪伊弗吉尺艾杰凯尔姆恩欧皮丘尔斯提优维达克歪泽';
const english=new Map(Object.entries({
  momo:'莫莫',coco:'可可',lily:'莉莉',lucy:'露西',alice:'爱丽丝',amy:'艾米',leo:'里奥',
  tom:'汤姆',jack:'杰克',mike:'迈克',lucky:'拉奇',luna:'露娜',sunny:'桑妮',alex:'亚历克斯',
  kitty:'凯蒂',rose:'萝丝',nana:'娜娜',yoyo:'悠悠',mimi:'咪咪',baby:'贝比',bob:'鲍勃',
  ann:'安',anna:'安娜',sara:'莎拉',dora:'朵拉',lisa:'丽莎',ella:'艾拉',jerry:'杰瑞',
  bear:'贝尔',bears:'贝尔斯',little:'利特尔',sweet:'斯威特',happy:'海皮',love:'拉芙',
  cookie:'曲奇',coffee:'咖啡',milk:'米尔克',bubu:'布布',yier:'一二',ok:'欧凯',
}));
const emojiNames=new Map([['🐻','小熊'],['🧸','小熊'],['🐼','熊猫'],['🐱','小猫'],['🐰','小兔'],
  ['🍓','草莓'],['🍊','橘子'],['🍑','桃子'],['🍒','樱桃'],['🍎','苹果'],['🌻','向日葵'],
  ['🌙','月亮'],['🌸','樱花'],['🍀','四叶草'],['🌈','彩虹'],['🐶','小狗'],['🐳','小鲸鱼']]);
const anonymous=()=>({display:fallback,voice:fallback});
const pronounce=part=>english.get(part.toLowerCase())??Array.from(part.toUpperCase(),ch=>letters[ch.charCodeAt(0)-65]).join('');
const units=new Intl.Segmenter('zh',{granularity:'grapheme'});
export function publicName(value) {
  if(typeof value!=='string' || value.length>512)return anonymous();
  const raw=cleanNickname(value).normalize('NFKC');
  if(!raw || /[@:/\\<>]|[.。](?:com|cn|net|org|top|me|cc|xyz|vip|co|io|app|tv|shop)\b|(?:^|\s)(?:sk[-_]|wxid_|uid[-_:])/iu.test(raw))return anonymous();
  // Keep decorative emoji and separators in the caption, but test joined
  // and de-obfuscated forms as well. Never speak a long sequence of digits.
  const joined=raw.replace(/[^\u3400-\u9fffA-Za-z0-9]/gu,'');
  const han=joined.replace(/[A-Za-z0-9]/g,'');
  const latin=joined.replace(/[^A-Za-z]/g,'');
  const numberCount=(raw.match(/[\p{Number}零〇一二三四五六七八九幺两壹贰叁肆伍陆柒捌玖]/gu)??[]).length;
  if(numberCount>=5 || [raw,joined,han,latin,joined.replace(/\d/g,'')].some(unsafe))return anonymous();
  const symbols=[...units.segment(raw)].map(p=>p.segment);
  if(!han && !latin){
    const label=emojiNames.get(raw);
    return label?{display:raw,voice:label}:anonymous();
  }
  // Do not remove unknown letters from inside a handle: a visually similar
  // alphabet or a decorated contact address must not be read as a new name.
  if(joined.length>MAX_NICKNAME_LENGTH || /[\p{Letter}]/u.test(raw.replace(/[\u3400-\u9fffA-Za-z]/gu,'')))return anonymous();
  const pretty=symbols.filter(s=>/^[\u3400-\u9fffA-Za-z0-9_.·•~()+ \-]$/u.test(s) ||
    /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(s)).join('').trim();
  const display=pretty && pretty.length<=MAX_NICKNAME_LENGTH ? pretty : joined;
  const normalized=joined.replace(/\d/g,n=>digits[n]);
  const full=normalized.replace(/[A-Z]?[a-z]+|[A-Z]+(?![a-z])/g,pronounce);
  const voice=full.length<=MAX_NICKNAME_LENGTH?full:
    normalized.replace(/[a-z]/gi,ch=>shortLetters[ch.toUpperCase().charCodeAt(0)-65]);
  if(!voice || !/^[\u3400-\u9fff]+$/u.test(voice) || unsafe(voice) || unsafe(display))return anonymous();
  return {display,voice};
}

/**
 * Pass the public chat nickname only, never a UID. Call after a gift is
 * accepted, with count = the new units, returning = already on this team.
 * past (delayed thanks only) takes precedence over queued, then returning.
 * Choose the effect per gift and the wording across all senders. Passing only
 * one index keeps the same pair of lines for callers with a single sequence.
 * Unknown gifts return null.
 * text is for offerLive (48 UTF-16 units, captionParts pages at 12 characters).
 * spoken is for LocalVoice (Han and Chinese punctuation, no Latin or digit runs).
 * Neither field needs the AI service. No input or result is stored here.
 */
export function giftLine({name, gift, returning, queued, count, past, venue} = {}, variant = 0, wording = variant) {
  gift = canonicalGift(gift);
  let choices = lines.get(gift);
  if (!choices) return null;
  const n = Number.isSafeInteger(count) && count > 0 ? count : 1;
  if (queued) choices = waiting;
  else if (gift === '小心心' && returning) choices = checkIn;
  else if (gift === '大啤酒' && n % 2 === 0) choices = doubleSwitch;
  const {display, voice} = publicName(name);
  const index=variantIndex(variant);
  const welcome=gift==='小心心' && !queued && !returning && index%4===0 ? arrivals.get(venue)?.[index/4] : null;
  let action = past ? (returning===false&&!queued?'欢迎入队！':'') : welcome || choices[index];
  if(!past && !queued && returning===false && gift!=='小心心'){
    const extra='欢迎入队！'+action;
    const compact={
      大啤酒:n%2?'换性别啦！':'换回原样啦！',棒棒糖:'小熊变大啦！',玫瑰:'小心香蕉皮！',
      鲜花:'螺旋起飞！',加油鸭:'前排领队！',爱你呦:'公主抱来啦！',天鹅之梦:'跟一二牵手！',
      送你花花:'跟布布牵手！',抖音:'水枪来啦！',墨镜:'皇帝驾到！',闪耀星辰:'豪华跑车！',
    };
    action=Math.max(display.length,voice.length)+gift.length+4+extra.length<=48 ? extra : '欢迎入队，'+compact[gift];
  }
  return thanksLine({display,voice},gift,action,wording);
}
function thanksLine({display,voice},gift,action,wording){
  // Place the action first on some turns. Each thank-you stands alone if
  // arriving too late to describe the effect. For very long names choose the
  // same compact wording for both the on-screen and the spoken form.
  const short = nick => '谢谢' + nick + '的' + gift + '！' + action;
  const variants = [
    short,
    nick => nick + '，谢谢你的' + gift + '！' + action,
    nick => gift + '收到啦，谢谢' + nick + '！' + action,
    nick => action + '谢谢' + nick + '送来的' + gift + '！',
    nick => '接住' + nick + '的' + gift + '啦，谢谢！' + action,
    nick => action + gift + '是' + nick + '送的，谢谢你！',
    nick => nick + '，' + gift + '收到啦，谢谢呀！' + action,
    nick => action + '谢谢你呀，' + nick + '！' + gift + '收到了！',
  ];
  const preferred = variants[variantIndex(wording)];
  const format = Math.max(preferred(display).length,preferred(voice).length)>48 ? short : preferred;
  return {text:format(display), spoken:format(voice)};
}

const greetings=[
  n=>'欢迎'+n+'来跑操团！',n=>n+'，你好呀，一起看小熊跑步吧！',
  n=>'嗨，'+n+'，咱们在操场见面啦！',n=>'你好，'+n+'！跟着鼓点打个招呼吧！',
];
export const GREET_VARIANTS=greetings.length;
const roomCheckIn=['爱心打卡成功！','打卡收到啦！','老队友，打卡啦！','小熊帮你记好打卡啦！',
  '又一次爱心打卡！','打卡记好，操场见！','打卡成功，击个掌！','爱心打卡，集合啦！'];

// Greet events are never admissions. The caller must pass a gift only after
// the game has accepted it; readers own event IDs, combos and deduplication.
export function lobbyLine({name,gift,returning,greet}={},variant=0){
  const i=variantIndex(variant);
  if(greet===true){
    const {display,voice}=publicName(name);
    const greetLine=greetings[i%GREET_VARIANTS];
    return {text:greetLine(display),spoken:greetLine(voice)};
  }
  gift=canonicalGift(gift);
  if(!lines.has(gift))return null;
  if(gift==='小心心'){
    const action=(returning?roomCheckIn:lines.get(gift))[i];
    return thanksLine(publicName(name),gift,action,i);
  }
  const {display,voice}=publicName(name);
  const {position}=giftRule(gift);
  const detail=position?'位置可以被接替。':'动作冲突时以后一个为准。';
  const receipt='，'+gift+'已登记，';
  const hint=Math.max(display.length,voice.length)+receipt.length+detail.length<=48
    ? detail : position?'位置可接替。':'冲突时后者优先。';
  const line=who=>who+receipt+hint;
  return {text:line(display),spoken:line(voice)};
}
