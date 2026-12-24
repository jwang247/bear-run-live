// Audience UI uses only public game state. Never echo incoming comment text
// or infer successful delivery from the reader's connection badge.
import {isCharmed} from './race-course.mjs';
import {box,text,oval} from './field.mjs';
import {drawBear} from './bears.mjs';
import {stageMedia,CAMP_GOAL,LIMIT,raceRemaining} from './game.mjs';
import {drawName,fitName,campStyle as teams} from './nametags.mjs';

const green='#155743',paper='#fffdf3',red='#9f3046';
const paused={waiting:'互动准备中',paused:'互动暂停中',closed:'本场互动已结束',
  output:'画面同步暂停',offline:'互动连接中断'};
export const atStart=s=>!!s.lobby;
export const ready=s=>stageMedia(s) && !!s.host?.ready && !s.paused;
const nextOnly=s=>s.giftWindow==='next'||raceRemaining(s)<=2;
const noSeats=s=>s.nextFull===true||s.waiting>=LIMIT;
const spectating='仅观赛 · 未开放入队';
const acceptsGifts=s=>ready(s)&&!!s.source?.connected&&s.host.gifts===true&&!s.host.reviewGifts;
const canJoin=s=>acceptsGifts(s) && s.players.length<LIMIT && !nextOnly(s) && !noSeats(s);
export const giftsActive=s=>canJoin(s) && s.giftWindow!=='mixed';
function reminder(s){
  if(s.host.reviewGifts)return '礼物记录不清，暂勿送礼';
  if(noSeats(s))return '下场已满，暂勿送礼';
  if(!acceptsGifts(s))return '未开启礼物，暂勿送礼';
  if(nextOnly(s))return '';
  if(s.players.length>=LIMIT)return '本场已满，暂勿送礼';
  if(s.giftWindow==='mixed')return '全队效果最晚到冲线';
  return '';
}
export function hostStatus(s){
  if(s.source?.reconnecting && ready(s))return '互动重连中';
  if(s.host?.ready && !s.source?.connected)return paused.offline;
  if(!ready(s))return paused[s.host?.reason]??'互动暂停中';
  return '弹幕互动';
}

export function hostMast(c,s,clock){
  if(!s.source)return;
  const live=ready(s)&&!!s.source.connected,photo=!!s.album && s.photoUntil>s.now;
  const notice=live && !s.source.preview && !s.demo;
  const width=141+(photo?64:0)+(notice?110:0)+(live?75:101);
  const y=photo?74:61;
  let x=270-width/2;
  box(c,x,y-11,width,22,11,'#173e32dc');
  text(c,s.source.preview?'离线试玩':'北京时间',x+34,y,11.5,49,'#ffe9a8');
  text(c,clock,x+96,y,13.5,65,paper,900);
  x+=141;
  if(photo){
    text(c,'毕业合影',x+26,y,12,52,paper);
    x+=64;
  }
  if(notice){
    text(c,'正常直播无不良引导',x+49,y,11.5,98,paper);
    x+=110;
  }
  if(live)oval(c,x+4,y,3.2,3.2,'#9ceda5');
  text(c,hostStatus(s),x+(live?39:45),y,12,live?54:88,live?paper:'#ffd6ca',900);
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
  if(!ready(s)||!s.source?.connected)return '暂勿送礼';
  if(s.host.reviewGifts)return '礼物记录不清，暂勿送礼';
  if(!acceptsGifts(s))return spectating;
  if(noSeats(s))return '下场名额已满';
  if(nextOnly(s))return '本场入队已结束';
  if(s.players.length>=LIMIT)return '本场已满，等下一场';
  return hints[0];
}

export const activityCue=s=>ready(s)&&!s.host.reviewGifts?s.activity:null;
// Use the same five-second slots whether or not anyone is speaking.
// Late in a race replace only the join prompt with the next-round notice.
export function giftHeading(s,t=0){
  if(!ready(s)||!s.source?.connected)return '礼物玩法 · 暂勿送礼';
  if(canJoin(s)){
    const slot=Math.floor(t/5)%hints.length;
    if(slot || s.giftWindow!=='mixed')return hints[slot];
  }
  return reminder(s)||(s.source.preview?'礼物玩法 · 离线试玩':'礼物玩法');
}

// Two mirrored score ribbons. The outer portraits and the lane colours
// identify the teams, even when a gift changes a runner's costume.
export const campPanel=Object.freeze({x:62,y:592,w:416,h:56});
export const leadPanel=Object.freeze({x:121,y:558,w:298,h:32});
export const voteFace=key=>({x:key==='yi'?86:454,y:campPanel.y+19});
function teamPortrait(c,x,y,r,white){
  c.save();
  oval(c,x,y,r,r,'#fffaf0');
  c.clip();
  drawBear(c,x,y+r*.37,r*2.38,{white,pose:'stand'});
  c.restore();
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);
  c.strokeStyle='#fffef7';c.lineWidth=1.8;c.stroke();
}
function crown(c,x,y,turn){
  c.save();c.translate(x,y);c.rotate(turn);
  c.beginPath();
  c.moveTo(-8,4);c.lineTo(-11,-6);c.lineTo(-4,-2);
  c.lineTo(0,-9);c.lineTo(4,-2);c.lineTo(11,-6);c.lineTo(8,4);c.closePath();
  c.lineJoin='round';c.strokeStyle='#884011';c.lineWidth=2.5;c.stroke();
  c.fillStyle='#ffdc4f';c.fill();
  c.strokeStyle='#fff5a9';c.lineWidth=1;c.stroke();
  oval(c,0,0,1.8,2.3,'#e45138');
  c.restore();
}
export function lanePowers(a){
  const left=seconds=>Math.ceil(seconds)+'秒';
  const slow=a.banana>0?'滑倒停步':isCharmed(a)?'看呆'+(Math.ceil(a.magic*2)/2)+'秒':a.water>0?'水枪↓'+left(a.water):'';
  const quick=a.nitro>0?'氮气↑'+left(a.nitro):'';
  const ride=a.ride>0?(a.theme==='emperor'?'龙轿↑':'跑车↑')+left(a.ride):'';
  return {slow,quick,ride};
}

// The leading lane comes from the finish calculation. Vote totals and
// temporary animations never enter the metre display.
export function leadBoard(c,lead,metres,mode){
  const {y,h}=leadPanel,cy=y+h/2;
  const side=teams[lead],warm=mode==='warm';
  const badge=side?side.ink:green;
  const distance=metres>0?metres+'米':'不足1米';
  const label=side?side.label.slice(0,-1)+'领先':warm?'赛前应援 · 先攒加速':'两队并跑';
  const digits=metres>0?String(metres).length*16+25:91;
  const width=side?Math.max(192,148+digits):warm?234:170;
  const left=270-width/2;
  // A thin double pinstripe stays readable over snow, sand and both lanes.
  box(c,left,y,width,h,17,badge,'#fff9e6',2.5,2);
  for(const sign of [-1,1]){
    const edge=270+sign*width/2;
    for(let i=0;i<2;i++){
      const x=edge+sign*(9+9*i),d=8-i*2;
      c.beginPath();c.moveTo(x+4*sign,cy-d);c.lineTo(x-2*sign,cy);c.lineTo(x+4*sign,cy+d);
      c.lineCap=c.lineJoin='round';
      c.lineWidth=6;c.strokeStyle='#fffcdf';c.stroke();
      c.lineWidth=3.5;c.strokeStyle=side?.rim??green;c.stroke();
    }
  }
  if(side){
    const start=270-(27+85+5+digits)/2;
    crown(c,start+11,cy,-.14);
    text(c,label,start+27,cy,21,85,'#fffefa',900,'left');
    text(c,distance,start+117,cy,metres>0?25.5:21, digits,'#ffe56b',900,'left');
  }else{
    text(c,label,270,cy,warm?19:21,width-44,'#fff9db',900);
    for(const sign of [-1,1]){
      const x=270+sign*(width/2-17);
      oval(c,x,cy,5.5,5.5,sign<0?teams.yi.bright:teams.bu.bright);
      c.strokeStyle='#fff';c.lineWidth=1.5;c.stroke();
    }
  }
}

function campSide(c,key,votes,seconds,mode,power){
  const {ink,rim,cheer}=teams[key],yi=key==='yi';
  const x=yi?64:308,face=voteFace(key);
  const open=mode==='open'||mode==='warm';
  const active=open && (seconds>0 || !!power);
  const slowed=power==='滑倒停步' || power?.startsWith('看呆') || power?.includes('↓');
  const y=campPanel.y+2;
  box(c,x,y,168,52,15,rim,active?slowed?'#b8ffff':'#ffdc43':'',2.5);
  teamPortrait(c,face.x,face.y,14,yi);
  text(c,votes+'票',face.x,y+41,13.5,39,'white',850);
  const start=yi?108:313;
  if(!open){
    text(c,yi?'一二':'布布',start+59,y+25,19,80,'white',900);
    return;
  }
  // A separate instruction on each side makes it clear which four
  // characters to type. The command stays visible during all effects.
  box(c,start,y+5,40,20,6,'#fffaf1');
  text(c,'发弹幕',start+20,y+15,12.8,37,ink,850);
  text(c,cheer,start+81,y+15,19,76,'white',900);
  const part=votes%CAMP_GOAL;
  if(active){
    box(c,start,y+28,77,20,8,slowed?'#d0fcff':'#ffed8a');
    text(c,power||(mode==='warm'?'蓄力':'加速')+seconds+'秒',start+38.5,y+38,15,72,slowed?'#16437c':'#73360b',900);
  }else{
    box(c,start,y+31,77,14,6,ink);
    const unit=71/CAMP_GOAL;
    for(let i=0;i<CAMP_GOAL;i++)
      box(c,start+3+i*unit,y+33,unit-1.25,10,2,i<part?'#ffdf45':'#ffffff59');
  }
  text(c,part+'/'+CAMP_GOAL,start+98,y+38,14.4,39,'white',850);
}

// Never round a runner still short of the line up to the full course.
export const wholeMeters=value=>Math.floor(value+1e-7);
export function raceStanding(camps,photo=false){
  const name=key=>teams[key].label.slice(0,-1);
  if(photo){
    if(!camps.finished)return '提前合影';
    return camps.winner?name(camps.winner)+'率先冲线':'两队同时冲线';
  }
  if(!camps.lead)return '两队并跑';
  const gap=wholeMeters(camps.gap);
  return name(camps.lead)+'领先'+(gap||'不足1')+'米';
}

// Keep the compressed photo score inside the gap above the graduation card.
function finalScore(c,tally){
  box(c,62,-18,416,36,18,paper,'',1,2);
  for(const [key,face,center] of [['yi',80,145],['bu',460,395]]){
    const team=teams[key],won=tally.finished && tally.winner===key;
    const ink=won?'white':team.ink;
    box(c,key==='yi'?64:338,-16,138,32,16,won?team.rim:team.tint);
    teamPortrait(c,face,0,13,key==='yi');
    if(won)crown(c,face,-10,key==='yi'?-.25:.25);
    text(c,key==='yi'?'一二队':'布布队',center-28,0,15,45,ink,850);
    text(c,wholeMeters(tally[key].meters)+'米',center+23,0,16,55,ink,900);
  }
  text(c,raceStanding(tally,true),270,0,18,126,teams[tally.winner]?.ink??green,900);
}

export function campBoard(c,yi,bu,mode,yiSeconds,buSeconds,yiPower,buPower){
  const {x,y,w,h}=campPanel;
  box(c,x,y,w,h,17,paper,'',1,3);
  campSide(c,'yi',yi,yiSeconds,mode,yiPower);
  campSide(c,'bu',bu,buSeconds,mode,buPower);
  if(mode==='paused'){
    text(c,'应援暂停',270,y+28,16,70,green,900);
  }else{
    text(c,'免费应援',270,y+11,14,70,green,800);
    text(c,CAMP_GOAL+'票加速',270,y+28,16,70,'#442c1c',900);
    text(c,'可重复发',270,y+45,13.5,70,green,800);
  }
}

export function photoResult(c,s,t){
  const live=ready(s)&&!!s.source.connected,item=s.host?.feedback;
  const tally=s.album?.camps;
  if(tally?.yi.meters!=null && tally.bu.meters!=null){
    // In portrait coordinates this unused strip falls between the Beijing
    // clock above the photo and the top of the album at y=52.
    c.save();
    c.translate(270,4);
    c.scale(1.2,1.2);
    c.translate(-270,0);
    finalScore(c,tally);
    c.restore();
  }
  // A voiced reply owns rows 749–791. Keep the queue receipt visible
  // directly below it rather than covering either message.
  const y=s.photoCaption?825:771;
  box(c,50,y-27,440,55,18,live?'#e1f2c8':'#fff1df');
  if(!live){
    text(c,hostStatus(s)+' · 暂勿送礼',270,y,18,418,red);
    return;
  }
  const finish=tally?.winner?raceStanding(tally)+'，赢得比赛！':tally?.finished===false?'一起看镜头，茄子！':
    s.album?.players?.length===0?'一二布布完成跑操啦！':'今天也一起跑过啦！';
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
