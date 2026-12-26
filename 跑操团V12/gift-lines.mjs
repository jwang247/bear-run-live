import {giftRule} from './gameplay/gifts.mjs';
import {canonicalGift, cleanNickname, MAX_NICKNAME_LENGTH, teamRules} from './gameplay/game.mjs';

// Describe accepted actions, never inferred wins or distances.
export const GIFT_VARIANTS = 8;
const variantIndex = value => Number.isSafeInteger(value) ? Math.abs(value) % GIFT_VARIANTS : 0;
const lines = new Map([
  ['小心心', [
    '欢迎入队！', '欢迎入队啦，新队友！', '欢迎入队，击个掌！', '新队友，欢迎入队！',
    '欢迎入队，跟紧喽！', '小熊就位，欢迎入队！', '欢迎入队，一二一！', '鞋带系好，欢迎入队！',
  ]],
  ['大啤酒', [
    '换熊换道啦！', '快看小熊换了条跑道！', '换个模样继续跑！', '咦，毛色变了！',
    '换了跑道，步子没变！', '猜猜现在是哪种颜色？', '换身毛色，认得出吗？', '小熊变身换道啦！',
  ]],
  ['棒棒糖', [
    '小熊变大啦！', '这只大熊真抢眼！', '大个子也跟上拍子啦！', '哇，个头蹿上去啦！',
    '大熊掌，轻点踩哦！', '耳朵也跟着变大了！', '大个子，转弯慢一点！', '抬头看，好大一只熊！',
  ]],
  ['玫瑰', [
    '扔香蕉皮，对面小心滑倒！', '对面小心香蕉皮！', '香蕉皮，专治小碎步！', '踩中就得坐地上啦！',
    '踩中香蕉皮可得停一停！', '香蕉皮瞄准对面啦！', '对面小心，别摔个屁墩！', '一脚踩中，整队打滑！',
  ]],
  ['鲜花', [
    '氮气爆发，全队冲！', '氮气一喷，全队提速！', '看，蓝色尾焰亮啦！', '氮气开足，往前冲！',
    '两道蓝光，整队提速！', '氮气点火，跟上啦！', '全队冲呀，氮气来啦！', '氮气一开，脚下生风！',
  ]],
  ['加油鸭', [
    '领队就位，位置可接替！', '前排领队就位啦！', '大家跟着领队跑！', '领队来啦，排好队！',
    '前排交给你啦！', '领队带个节拍吧！', '看队首，谁在带队呀？', '领队先迈哪只脚？',
  ]],
  ['爱你呦', [
    '美熊计，摆个造型！', '美熊计出招，迷住对面！', '小熊一亮相，谁舍得跑呀！', '摆个造型，让对面看呆！',
    '美熊计，亮出拿手姿势！', '小熊摆造型，吸引全场目光！', '美熊计，萌到对手忘了跑！', '摆好姿势，轮到你闪亮登场！',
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
    '水枪扫射，对面减速！', '水枪一响，对面慢啦！', '水花飞到隔壁啦！', '对面小心，水枪来啦！',
    '好大的水花，对面慢啦！', '水枪一喷，脚步放慢！', '水枪瞄准隔壁跑道！', '水花把对手拖慢啦！',
  ]],
  ['墨镜', [
    '皇帝降临，金龙开道！', '龙轿来了，全队加速！', '看，皇帝坐着龙轿来啦！', '金龙带着全队跑啦！',
    '龙袍一披，真气派！', '龙轿一来，全队提速！', '小皇帝，坐稳喽！', '快看，金龙跑道亮啦！',
  ]],
  ['闪耀星辰', [
    '星耀超跑，全队加速！', '超跑闪亮登场！', '蓝紫星轨亮起来啦！', '嘀嘀，超跑来咯！',
    '全队跟着星轨冲！', '看，车尾拖着小星星！', '超跑带动全队啦！', '小熊开上超跑啦！',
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
  ['🌙','月亮'],['🌸','樱花'],['🍀','四叶草'],['🌈','彩虹'],['🐶','小狗'],['🐳','小鲸鱼'],
  ['❤','爱心'],['💗','爱心'],['💕','爱心'],['🌹','玫瑰'],['⭐','星星'],['🌟','星星'],['✨','星光'],
  ['☀','太阳'],['🐷','小猪'],['🦊','小狐狸'],['🌷','郁金香'],['🍋','柠檬'],['🐟','小鱼']]);
const anonymous=()=>({display:fallback,voice:fallback});
const pronounce=part=>english.get(part.toLowerCase())??Array.from(part.toUpperCase(),ch=>letters[ch.charCodeAt(0)-65]).join('');
const units=new Intl.Segmenter('zh',{granularity:'grapheme'});
// A few popular wings and hearts are Unicode letters or digit clusters.
// Keep them on screen only at the edges of a readable nickname.
const ornament=/^(?:[ʚɞꨄღ꧁꧂ᰔᥫ᭡𓆩𓆪ᴗᵕ]|꧔ꦿ)\p{Mark}{0,3}$/u;
const namePart=s=>/[\u3400-\u9fffA-Za-z0-9]/u.test(s);
// Preserve a separate foreign spelling next to a readable Chinese name.
// Local speech uses the Chinese part. Don't splice letters out of the
// middle of a word or accept obfuscated account/contact text.
const foreignSpelling=/^[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}0-9]+$/u;
const similarLetters={а:'a',е:'e',і:'i',к:'k',м:'m',о:'o',р:'p',с:'c',т:'t',у:'y',х:'x',ѡ:'w',ν:'v',χ:'x',ο:'o',ι:'i'};
function mixedName(raw,han){
  if(han.length<2 || raw.length>MAX_NICKNAME_LENGTH)return anonymous();
  const spelling=raw.startsWith(han)?raw.slice(han.length).replace(/^[ .·_-]+/u,''):
    raw.endsWith(han)?raw.slice(0,-han.length).replace(/[ .·_-]+$/u,''):'';
  if(!foreignSpelling.test(spelling))return anonymous();
  const folded=raw.toLowerCase().normalize('NFD').replace(/\p{Mark}/gu,'')
    .replace(/\p{Letter}/gu,ch=>similarLetters[ch]??ch);
  if(unsafe(folded)||unsafe(folded.replace(/[^a-z]/gu,''))||/\.(?:com|cn|net|org|top|me|cc|xyz|vip|co|io|app|tv|shop)$/u.test(folded))return anonymous();
  return {display:raw,voice:han};
}
export function publicName(value) {
  if(typeof value!=='string' || value.length>512)return anonymous();
  // A single leading @ before a Chinese nickname is a display decoration.
  // Leave any embedded @, URL or contact text for the existing checks.
  const raw=cleanNickname(value).normalize('NFKC').replace(/^@(?=[\u3400-\u9fff])/u,'');
  if(!raw || /[@:/\\<>]|[.。](?:com|cn|net|org|top|me|cc|xyz|vip|co|io|app|tv|shop)\b|(?:^|\s)(?:sk[-_]|wxid_|uid[-_:])/iu.test(raw))return anonymous();
  // Only the visible nickname reaches this function. Never read an internal
  // id or pronounce a long numeric handle in full. Keep the label stable
  // when the narrator receives an already screened name from the roster.
  if(/^(?:用户)?\d{5,}$/u.test(raw))return publicName('尾号'+raw.slice(-4));
  const intro=/^(叫我|我是)(?=[\u3400-\u9fffA-Za-z])/u.exec(raw);
  if(intro){
    const rest=raw.slice(intro[1].length);
    if(commands.test(rest))return anonymous();
    const who=publicName(rest);
    if(who.display===fallback || !/[\u3400-\u9fffA-Za-z]/u.test(who.display))return anonymous();
    const display=intro[1]+who.display;
    return display.length<=MAX_NICKNAME_LENGTH ? {display,voice:who.voice} : who;
  }
  // Keep decorative emoji and separators in the caption, but test joined
  // and de-obfuscated forms as well. Never speak a long sequence of digits.
  const joined=raw.replace(/[^\u3400-\u9fffA-Za-z0-9]/gu,'');
  const han=joined.replace(/[A-Za-z0-9]/g,'');
  const latin=joined.replace(/[^A-Za-z]/g,'');
  const numberCount=(raw.match(/[\p{Number}零〇一二三四五六七八九幺两壹贰叁肆伍陆柒捌玖]/gu)??[]).length;
  if([raw,joined,han,latin,joined.replace(/\d/g,'')].some(unsafe))return anonymous();
  if(numberCount>=5){
    // Several short decorations and Chinese numerals can add up to five.
    // Use just the readable name, then screen that spelling independently.
    if(han.length>=2 && /\d/u.test(raw) && !/\d{5}/u.test(joined))
      return publicName(raw.replace(/\d+/gu,''));
    return anonymous();
  }
  const symbols=[...units.segment(raw)].map(p=>p.segment);
  if(!han && !latin){
    if(/^\d{1,4}$/u.test(raw))return {display:raw,voice:raw.replace(/\d/g,n=>digits[n])};
    const label=emojiNames.get(symbols[0]?.replace(/\ufe0f/gu,''));
    return label && symbols.length<=4 && symbols.every(s=>s===symbols[0]) ? {display:raw,voice:label}:anonymous();
  }
  // Do not remove unknown letters from inside a handle: a visually similar
  // alphabet or a decorated contact address must not be read as a new name.
  const first=symbols.findIndex(namePart),last=symbols.findLastIndex(namePart);
  const decoration=(s,i)=>(i<first || i>last) && ornament.test(s);
  if(joined.length>MAX_NICKNAME_LENGTH)return anonymous();
  if(symbols.some((s,i)=>!decoration(s,i) && /\p{Letter}/u.test(s.replace(/[\u3400-\u9fffA-Za-z]/gu,''))))
    return mixedName(raw,han);
  const pretty=symbols.filter((s,i)=>decoration(s,i) || /^[\u3400-\u9fffA-Za-z0-9_.·•~()+ \-]$/u.test(s) ||
    /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(s)).join('').trim();
  // A combining decoration can occupy the same grapheme as a Han letter.
  // Never let a surviving icon or digit replace the actual name on screen.
  const display=pretty.length<=MAX_NICKNAME_LENGTH && pretty.replace(/[^\u3400-\u9fffA-Za-z0-9]/gu,'')===joined
    ? pretty : joined;
  const normalized=joined.replace(/\d/g,n=>digits[n]);
  const full=normalized.replace(/[A-Z]?[a-z]+|[A-Z]+(?![a-z])/g,pronounce);
  const voice=full.length<=MAX_NICKNAME_LENGTH?full:
    normalized.replace(/[a-z]/gi,ch=>shortLetters[ch.toUpperCase().charCodeAt(0)-65]);
  if(!voice || !/^[\u3400-\u9fff]+$/u.test(voice) || unsafe(voice) || unsafe(display))return anonymous();
  return {display,voice};
}

// Keep the same words after the public spelling and its local pronunciation.
// Shorten the receipt first so even a 28-character name stays intact.
export function addressed({display,voice},body){
  return {text:display+'，'+body,spoken:voice+'，'+body};
}
const fits=({display,voice},body)=>Math.max(display.length,voice.length)+1+body.length<=48;
const compactThanks=gift=>'谢谢'+gift+'！';
const thanks=[
  gift=>'谢谢你的'+gift+'！',
  gift=>gift+'收到啦，谢谢你！',
  gift=>'谢谢你送来的'+gift+'！',
  gift=>'接住你的'+gift+'啦，谢谢！',
  gift=>'小熊收到'+gift+'啦，谢谢！',
  gift=>'谢谢呀，'+gift+'收到了！',
  gift=>'你的'+gift+'到啦，谢谢！',
  gift=>'谢谢你呀，我收到'+gift+'啦！',
];
function thanksLine(who,gift,action,wording){
  const receipt=thanks[variantIndex(wording)](gift);
  return addressed(who,(fits(who,receipt+action)?receipt:compactThanks(gift))+action);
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
  const who = publicName(name);
  const index=variantIndex(variant);
  const welcome=gift==='小心心' && !queued && !returning && index%4===0 ? arrivals.get(venue)?.[index/4] : null;
  let action = past ? (returning===false&&!queued?'欢迎入队！':'') : welcome || choices[index];
  if(!past && !queued && returning===false && gift!=='小心心'){
    const extra='欢迎入队！'+action;
    const compact={
      大啤酒:n%2?'换熊换道啦！':'换回原样啦！',棒棒糖:'小熊变大啦！',玫瑰:'扔香蕉皮！',
      鲜花:'氮气爆发！',加油鸭:'前排领队！',爱你呦:'美熊计！',天鹅之梦:'跟一二牵手！',
      送你花花:'跟布布牵手！',抖音:'水枪扫射！',墨镜:'皇帝降临！',闪耀星辰:'星耀超跑！',
    };
    action=fits(who,compactThanks(gift)+extra) ? extra : '欢迎入队，'+compact[gift];
  }
  return thanksLine(who,gift,action,wording);
}

const greetings=[
  '欢迎来跑操团！','你好呀，一起看小熊跑步吧！',
  '嗨，咱们在操场见面啦！','你好，跟着鼓点打个招呼吧！',
];
export const GREET_VARIANTS=greetings.length;
const roomCheckIn=['爱心打卡成功！','打卡收到啦！','老队友，打卡啦！','小熊帮你记好打卡啦！',
  '又一次爱心打卡！','打卡记好，操场见！','打卡成功，击个掌！','爱心打卡，集合啦！'];

// Greet events are never admissions. The caller must pass a gift only after
// the game has accepted it; readers own event IDs, combos and deduplication.
export function lobbyLine({name,gift,returning,greet}={},variant=0){
  const i=variantIndex(variant);
  if(greet===true)return addressed(publicName(name),greetings[i%GREET_VARIANTS]);
  gift=canonicalGift(gift);
  if(!lines.has(gift))return null;
  const who=publicName(name);
  if(gift==='小心心'){
    const action=(returning?roomCheckIn:lines.get(gift))[i];
    return thanksLine(who,gift,action,i);
  }
  const {position,icon,action}=giftRule(gift);
  const team=teamRules[icon];
  if(team){
    const effect=icon==='magic'?'对手看呆停步':icon==='rose'?'对方滑倒停步':team.rate<0?'对方减速':'本队加速';
    const intro=gift+'已登记，',detail=action+'，'+effect+'。';
    return addressed(who,intro+(fits(who,intro+'开跑后'+detail)?'开跑后':'')+detail);
  }
  const detail=position?'位置可以被接替。':'动作冲突时以后一个为准。';
  const receipt=gift+'已登记，';
  const hint=fits(who,receipt+detail)
    ? detail : position?'位置可接替。':'冲突时后者优先。';
  return addressed(who,receipt+hint);
}
