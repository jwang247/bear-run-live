// Audience UI uses only public game state. Never echo incoming comment text
// or infer successful delivery from the reader's connection badge.
import {box,text,oval} from './field.mjs';
import {LIMIT,ROUND} from './game.mjs';
import {drawName,fitName} from './nametags.mjs';

const green='#155743',paper='#fffdf3',red='#9f3046';
const paused={waiting:'互动准备中',paused:'互动暂停中',closed:'本场互动已结束',
  output:'画面同步暂停',offline:'互动连接中断'};
export const atStart=s=>!!s.lobby;
export const ready=s=>!!s.source?.connected && !!s.host?.ready && !s.paused;
const nextOnly=s=>s.giftWindow==='next'||s.elapsed>=ROUND-2;
const noSeats=s=>s.nextFull===true||s.waiting>=LIMIT;
const spectating='仅观赛 · 未开放入队';
const acceptsGifts=s=>ready(s)&&s.host.gifts===true&&!s.host.reviewGifts;
const canJoin=s=>acceptsGifts(s) && s.players.length<LIMIT && !nextOnly(s) && !noSeats(s);
export const giftsActive=s=>canJoin(s) && s.giftWindow!=='mixed';
function reminder(s){
  if(s.host.reviewGifts)return '礼物记录不清，暂勿送礼';
  if(noSeats(s))return '下场已满，暂勿送礼';
  if(!acceptsGifts(s))return '未开启礼物，暂勿送礼';
  if(nextOnly(s))return '';
  if(s.players.length>=LIMIT)return '本场已满，暂勿送礼';
  if(s.giftWindow==='mixed')return '时长不足的特效排下场';
  return '';
}
export function hostStatus(s){
  if(s.host?.ready && !s.source?.connected)return paused.offline;
  if(!ready(s))return paused[s.host?.reason]??'互动暂停中';
  return '弹幕互动';
}

export function hostMast(c,s,clock){
  if(!s.source)return;
  const live=ready(s),photo=!!s.album && s.photoUntil>s.now;
  const notice=live && !s.source.preview && !s.demo;
  // The course name is part of the scoreboard. Keep the connection state
  // and wall clock on a separate line even when the race clock is frozen.
  const width=141+(photo?64:0)+(notice?110:0)+(live?75:101);
  let x=270-width/2;
  box(c,x,63,width,22,11,'#173e32dc');
  text(c,s.source.preview?'离线试玩':'北京时间',x+34,74,11.5,49,'#ffe9a8');
  text(c,clock,x+96,74,13.5,65,paper,900);
  x+=141;
  if(photo){
    text(c,'毕业合影',x+26,74,12,52,paper);
    x+=64;
  }
  if(notice){
    text(c,'正常直播无不良引导',x+49,74,11.5,98,paper);
    x+=110;
  }
  if(live)oval(c,x+4,74,3.2,3.2,'#9ceda5');
  text(c,hostStatus(s),x+(live?39:45),74,12,live?54:88,live?paper:'#ffd6ca',900);
}

function receipt(c,item,x,y,width,height,size){
  const color=item.kind==='warn'||item.kind==='gift'?red:green;
  const layout=fitName(c,item.text,width,size,2,height);
  // Keep closing punctuation with its sentence. fitName memoizes layouts,
  // so leave them untouched even when another player has the same label.
  const [first,last]=layout.lines;
  const trailing=last?.match(/^[，。、！？）」～]+/u)?.[0];
  if(trailing && trailing.length<last.length){
    drawName(c,{...layout,lines:[first+trailing,last.slice(trailing.length)]},x,y,color);
  }else drawName(c,layout,x,y,color);
}

const hints=[
  '任意礼物都可以加入跑操哦！',
  '发「找我」点亮自己的小熊吧～',
  '发「小熊跳一下」随机一只小熊跳起来～',
  '双击屏幕点赞和大家一起玩吧！',
];

export function signUp(s){
  if(!ready(s))return '暂勿送礼';
  if(s.host.reviewGifts)return '礼物记录不清，暂勿送礼';
  if(!acceptsGifts(s))return spectating;
  if(noSeats(s))return '下场名额已满';
  if(nextOnly(s))return '本场入队已结束';
  if(s.players.length>=LIMIT)return '本场已满，等下一场';
  return hints[0];
}

export const activityCue=s=>ready(s)&&!s.host.poll&&!s.host.reviewGifts?s.activity:null;
export const speeds={slow:'慢走',normal:'常速',fast:'加速'};
// Use the same five-second slots through speech, pauses in narration and polls.
// Late in a race replace only the join prompt with the next-round notice.
export function giftHeading(s,t=0){
  if(!ready(s))return '礼物玩法 · 暂勿送礼';
  if(canJoin(s)){
    const slot=Math.floor(t/5)%hints.length;
    if(slot || s.giftWindow!=='mixed')return hints[slot];
  }
  return reminder(s)||(s.source.preview?'礼物玩法 · 离线试玩':'礼物玩法');
}

export function photoResult(c,s,t){
  const live=ready(s),item=s.host?.feedback;
  // A voiced reply owns rows 749–791. Keep the queue receipt visible
  // directly below it rather than covering either message.
  const y=s.photoCaption?825:771;
  box(c,50,y-27,440,55,18,live?'#e1f2c8':'#fff1df');
  if(!live){
    text(c,hostStatus(s)+' · 暂勿送礼',270,y,18,418,red);
    return;
  }
  const finish=s.album?.players?.length===0?'一二布布完成跑操啦！':'今天也一起跑过啦！';
  const warning=s.host.reviewGifts||noSeats(s);
  const status=warning?reminder(s):!acceptsGifts(s)?spectating:'';
  if(item?.text)receipt(c,item,270,y,414,46,19);
  else text(c,finish,270,y,22,416,green,900);
  const countdown=Math.max(1,Math.ceil(s.photoUntil-t))+' 秒后回起跑线';
  text(c,status?countdown+' · '+status:countdown,270,s.photoCaption?864:828,18,410,warning?red:green,800);
}

// A cup, straw and two glints sit beside the participating bear.
export function waterCup(c,x,y,t,size){
  c.save();c.translate(x,y+1.8*Math.sin(t*4));c.scale(size,size);
  c.rotate(-.1);
  box(c,-10,-10,20,24,5,'#effeff','#285467',1.8,2);
  box(c,-8,-3,16,15,3,'#66cfe1');
  c.strokeStyle='#96394b';c.lineWidth=3;c.lineCap='round';
  c.beginPath();c.moveTo(1,7);c.lineTo(1,-17);c.lineTo(9,-21);c.stroke();
  box(c,-12,-12,24,4,2,'#fbb057','#754430',1.2);
  oval(c,-5,2,1.6,3,'white');oval(c,6,7,1.2,1.2,'white');
  c.restore();
}
