// Shared by the panel reader, game, narrator and browser. A gift name
// typed in chat is a question only. Admission requires a gift event.
export const gifts=Object.freeze([
  {gift:'小心心',icon:'heart',action:'加入跑操',question:'repeatHeart',topic:'arrive'},
  {gift:'大啤酒',icon:'beer',action:'换熊换道',question:'beer'}, // Fixed local answer
  {gift:'棒棒糖',icon:'candy',action:'熊熊变大',question:'giant',topic:'giant'},
  {gift:'玫瑰',icon:'rose',action:'扔香蕉皮',question:'banana',topic:'banana'},
  {gift:'鲜花',icon:'popper',action:'氮气爆发',question:'flower',topic:'lift'},
  {gift:'加油鸭',icon:'love',action:'前排领队',question:'leaderHelp',topic:'lead',position:'leader'},
  {gift:'爱你呦',icon:'magic',action:'美熊计',question:'magic',topic:'magic'},
  {gift:'天鹅之梦',icon:'swan',action:'和一二牵手',question:'holdYi',topic:'together',position:'yiMate'},
  {gift:'送你花花',icon:'flowers',action:'和布布牵手',question:'holdBu',topic:'together',position:'buMate'},
  {gift:'抖音',icon:'water',action:'水枪扫射',question:'water',topic:'spray'},
  {gift:'墨镜',icon:'emperor',action:'皇帝降临',question:'emperor',topic:'parade'},
  {gift:'闪耀星辰',icon:'tycoon',action:'星耀超跑',question:'car',topic:'ride'},
].map(Object.freeze));

export const canonicalGift = name => name === '爱你哟' ? '爱你呦'
  : name === '抖音音符' ? '抖音'
  : typeof name === 'string' && /^thug\s*life$/i.test(name) ? '墨镜' : name;

const byName=new Map(gifts.map(rule=>[rule.gift,rule]));
const byQuestion=new Map(gifts.map(rule=>[rule.question,rule]));
export const giftRule=name=>byName.get(canonicalGift(name));
// Only a confirmed gift event can use this fallback. Chat, the effect
// menu and voice templates must keep using the exact lookup above.
export function receivedGift(value){
  if(typeof value!=='string'||/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value))return;
  const gift=value.normalize('NFC').trim();
  const rule=giftRule(gift);
  if(rule)return rule;
  if(!gift||Array.from(gift).length>32||!/\p{L}/u.test(gift))return;
  if(/^(?:未知(?:礼物)?|礼物|空白|未命名|未知名称|未识别|图片|图标|礼物名称|null|undefined|unknown|image|icon)$|(?:图标|图片)$|[:：×✕*…<>]|\.{2}|[xXＸｘ](?:\d+|未知|[?？]+)$|连击|送出了?|赠送了?/iu.test(gift))return;
  return {gift,icon:'join',action:'加入跑操'};
}
export const giftForQuestion=key=>byQuestion.get(key==='hold'?'holdYi':key);
export const positions=Object.freeze(gifts.filter(rule=>rule.position).map(rule=>rule.position));

// The banana is a prop. It has a sprite but never occupies a menu slot.
export const giftImages=Object.freeze(Object.fromEntries([...gifts.map(rule=>rule.icon),'banana']
  .map(icon=>[icon,icon==='water'?'gifts/water.png':'gifts/'+(icon==='magic'?'lovehand':icon)+'.svg'])));
