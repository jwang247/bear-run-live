// Audience UI uses only public game state. Never echo incoming comment text
// or infer successful delivery from the reader's connection badge.
import {box,text,oval,clamp} from './field.mjs';
import {drawBear} from './bears.mjs';
import {venueFor} from './venues.mjs';
import {LIMIT,ROUND} from './game.mjs';
import {drawName,fitName,virtualStar} from './nametags.mjs';

const green='#155743',ink='#4c341f',paper='#fffdf3',red='#9f3046';
const paused={waiting:'教练准备中',paused:'教练暂停了互动',closed:'本场互动已结束',
  output:'画面同步暂停',offline:'互动连接中断',unattended:'互动已暂停'};
export const atStart=s=>s.trackOnly===true&&!!s.lobby;
export const ready=s=>!!s.source?.connected && !!s.host?.ready && !s.paused;
const nextOnly=s=>s.giftWindow==='next'||s.elapsed>=ROUND-2;
const noSeats=s=>s.nextFull===true||s.waiting>=LIMIT;
const spectating='仅观赛 · 未开放入队';
const acceptsGifts=s=>ready(s)&&!s.host.manual&&s.host.gifts===true&&!s.host.reviewGifts;
export const showGifts=s=>acceptsGifts(s) && !s.host.poll && !s.host.caution &&
  s.players.length<LIMIT && !nextOnly(s) && !noSeats(s) && s.giftWindow!=='mixed';
function reminder(s){
  if(s.host.reviewGifts)return '礼物核对中，暂勿送礼';
  if(s.host.caution)return '即将暂停，暂勿送礼';
  if(noSeats(s))return '下场已满，暂勿送礼';
  if(!acceptsGifts(s))return s.host.poll&&(s.host.feedback?.text||s.invites?.length)?spectating:'';
  if(nextOnly(s))return '礼物排下场，暂勿送礼';
  if(s.players.length>=LIMIT)return '本场已满，暂勿送礼';
  if(s.giftWindow==='mixed')return '时长不足的特效排下场';
  return '';
}
export function hostStatus(s){
  if(s.host?.ready && !s.source?.connected)return paused.offline;
  if(!ready(s))return paused[s.host?.reason]??'互动暂停中';
  if(s.host.caution)return '即将暂停';
  return s.host.manual?'主持人代录':s.host.mic?'教练接管中':'弹幕互动';
}

export function hostMast(c,s,title,clock){
  const live=ready(s),photo=!!s.album && s.photoUntil>s.now;
  // Leave the right-hand platform badge and the outer 54 units clear.
  box(c,61,134,332,33,13,'#fffcef','#fff8e2',1.2,2);
  box(c,61,134,86,33,12,green,'#fff8e2',1.2);
  text(c,s.source.preview?'离线试玩':'北京时间',104,142,10.5,75,'#ffe9a8');
  text(c,clock,104,157,15.5,75,paper,900);
  if(atStart(s))title=venueFor(s.venue).name+' · '+(s.trackShape==='square'?'方块':'椭圆');
  text(c,title,218,144,(s.lobby&&!atStart(s))||photo?16:14.5,128,ink,900);
  text(c,hostStatus(s),218,159,11.8,129,live?green:red);
  box(c,289,139,1,23,.5,'#d8c8aa');
  text(c,'AI 辅助解说',341,143,12,94,ink);
  virtualStar(c,305,158,5.2);
  text(c,'系统陪跑',346,158,11.8,76,'#583489');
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

export function signUp(s,photo=false){
  if(!ready(s))return '暂勿送礼';
  if(s.host.reviewGifts)return '礼物核对中，暂勿送礼';
  if(s.host.caution)return '即将暂停，暂勿送礼';
  if(!acceptsGifts(s))return spectating;
  if(noSeats(s))return '下场名额已满';
  if(photo||nextOnly(s))return '本场入队已结束';
  if(s.players.length>=LIMIT)return '本场已满，等下一场';
  return s.source.preview?'模拟礼物入队':'仅指定礼物可入队';
}

export function hostAssembly(c,s){
  const r=s.lobby, live=ready(s), item=s.host?.feedback;
  box(c,31,319,478,72,17,paper,ink,2,3);
  box(c,39,326,80,29,12,green);
  text(c,'第 '+s.round+' 场',79,340,16,70,paper);
  text(c,live?signUp(s):hostStatus(s),248,340,22,244,live?red:ink,900);
  box(c,379,326,120,29,12,'#e0f2d8');
  text(c,s.players.length+' 人已入队',439,340,18,109,green);
  if(!live){
    text(c,'暂勿送礼',270,372,18,440,red);
  }else if(item?.text){
    receipt(c,item,270,372,450,32,17);
  }else{
    const known=r.likeSource!=='waiting'||r.likes>0;
    text(c,'教练发令后开跑',135,372,17,174,ink);
    if(known){
      box(c,235,367,139,10,5,'#f3e7ce');
      if(r.likes)box(c,235,367,Math.max(6,139*clamp(r.likes/r.goal)),10,5,'#eb805c');
      text(c,'赞 '+r.likes+'/'+r.goal,436,372,15.6,117,ink);
    }else text(c,'发「我在」找自己的小熊',367,372,16.5,242,green);
  }
}

const quickHints=['队员发「我在」查位置','「累了」喝口水','问「还有几圈」','发「小熊跳一下」'];
const speeds={slow:'慢走',normal:'常速',fast:'加速'};
const actions=[['我在','队员定位'],['累了','给熊喝水'],['还有几圈','查看进度'],['小熊跳一下','一起跳跃']];

export function hostBanners(c,s,t,invite){
  const live=ready(s);
  const item=s.host?.feedback;
  box(c,153,327,234,51,19,item&&live?'#fff1bd':paper,live?green:'#b25b40',1.8,2);
  if(!live){
    text(c,hostStatus(s),270,353,20,217,red);
    box(c,150,449,240,247,19,paper,'#fff',2,4);
    drawBear(c,226,544,84,{pose:'stand',white:true,time:t});
    drawBear(c,314,544,84,{pose:'stand',time:t,dir:-1});
    text(c,'暂勿送礼',270,631,24,207,red);
    return;
  }
  if(item?.kind==='coach' && item.decision){
    const {slow,normal,fast,total,choice}=item.decision;
    text(c,total?'慢 '+slow+' · 常 '+normal+' · 快 '+fast:'本轮无人投票',270,342,17,214,ink);
    text(c,(total?'共 '+total+' 票 · ':'')+'教练选'+choice,270,364,18,214,green,900);
  }else if(item?.text){
    receipt(c,item,270,352,218,43,18);
  }else if(invite){
    text(c,invite.title,270,342,16.5,214,green);
    text(c,invite.action,270,364,16.5,214,red);
  }else{
    text(c,signUp(s),270,342,19.2,217,red,900);
    const hint=atStart(s)?(showGifts(s)?'冲突动作以后一个为准':'教练发令后开跑'):
      showGifts(s)?quickHints[Math.floor(t/5)%quickHints.length]:
      '弹幕可换天气';
    text(c,hint,270,364,16.8,215,green);
  }
  const chips=atStart(s)?[[193,'起跑线'],[347,'准备中']]:
    [[193,'教练口令'],[347,speeds[s.host.pace]??speeds.normal]];
  for(const [x,label] of chips){
    box(c,x-38,400,76,27,12,'#fffbedf7',green,1.4,1.5);
    text(c,label,x,413.5,16,69,green,900);
  }
}

export function commandBoard(c,s){
  box(c,150,449,240,247,19,paper,'#fff',2,4);
  if(s.host.poll){
    text(c,'下一段怎么跑？',270,477,22,215,green,900);
    text(c,'发口令投票 · 可改票',270,504,15,210,ink);
    ['slow','normal','fast'].forEach((key,i)=>{
      const y=540+i*44;
      box(c,164,y-18,212,36,12,['#dbede3','#fff0c9','#ffded4'][i]);
      text(c,speeds[key],217,y,20,96,ink,900);
      text(c,s.host.poll[key]+' 票',322,y,19,90,green,900);
    });
    text(c,reminder(s)||'教练现场决定步速',270,671,16,210,red);
    return;
  }
  const title=s.host.feedback?.text||s.invites?.length?signUp(s):'跑操口令';
  text(c,title,270,473,20,215,green,900);
  actions.forEach(([word,label],i)=>{
    const y=514+i*40;
    box(c,161,y-16,109,32,11,i%2?'#fbebd3':'#deefe0');
    text(c,word,215.5,y,18,99,i%2?'#7c431d':green,900);
    text(c,label,329,y,17.5,93,ink);
  });
  text(c,reminder(s)||(s.host.manual?'主持人代录':'弹幕可查进度'),270,674,16,210,red);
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
  if(item?.text)receipt(c,item,270,y,414,46,19);
  else text(c,signUp(s,true)+(s.nextSeats?' · 已占 '+s.nextSeats+' 席':s.waiting?' · 已排队 '+s.waiting+' 人':''),270,y,20,416,green);
  if(!s.photoCaption)text(c,s.album?.players?.length===0?'一二布布完成跑操啦！':'今天也一起跑过啦！',270,822,22,360,green);
  const hold=s.host.caution||noSeats(s)||acceptsGifts(s);
  const next=s.trackOnly?' 秒后回起跑线 · ':' 秒后回客厅 · ';
  const note=hold?reminder(s):item?.text?spectating:'等教练发令';
  text(c,Math.max(1,Math.ceil(s.photoUntil-t))+next+note,270,864,17,403,hold?red:green);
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
