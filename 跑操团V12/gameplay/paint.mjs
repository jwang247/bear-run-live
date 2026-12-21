import {ready,atStart,signUp,showGifts,hostBanners,commandBoard,photoResult,waterCup} from './host-display.mjs';
import {venueFor,venues} from './venues.mjs';
import {drawSummer,summerMotion} from './summer-art.mjs';
import {drawWinter,winterMotion} from './winter-art.mjs';
const winter=key=>key==='xmas'||key==='snow';
import {flowerFlight,windColumn} from './spiral.mjs';
import {drawAway,roomLines} from './room.mjs';
import {phone,playSpace,mast,lobbyMeter,roomBackground,paintShade,paintAlbum,photoCam} from './phone-stage.mjs';
import {arrangeEffects,drawHop,drawLink,drawFeature,drawJets} from './effects.mjs';
import {drawBear,teamPainter} from './bears.mjs';
import {drawBadges,drawName,fitName,virtualStar} from './nametags.mjs';
import {ROUND,LAP,JUMP_SECONDS,PACER_ROW,gifts,skies} from './game.mjs';
import {field,clipScenery,track,runningOrder,layer,oval,text,box,grad,seeded,clamp,mix,ease,TAU,W,H,COMPANION_COUNT} from './field.mjs';

const icons={};
for (const icon of [...gifts.map(g=>g.icon),'banana']) {
  const im=icons[icon]=new Image(128,128);
  im.src=icon==='water'?'/gifts/water.png':'/gifts/'+(icon==='hug'?'lovehand':icon)+'.svg';
}
function icon(c,key,x,y,w) {
  const im=icons[key];
  if (im?.naturalWidth) c.drawImage(im,x-w/2,y-w/2,w,w);
}
export const clock=secs=>[Math.floor(Math.ceil(secs)/60),Math.ceil(secs)%60].map(v=>String(v).padStart(2,'0')).join(':');
const forest='#193f2b';
const midX=W/2;
const teacherY=408;
const rand=seeded(8283);
const drops=Array.from({length:138},()=>({x:rand()*W,y:rand()*H,r:rand(),v:rand()+.55}));

// Wall time must keep advancing even when the game clock stops. The venue,
// lobby backdrop and group portrait are cached, so paint this after each.
const beijing=new Intl.DateTimeFormat('zh-CN',{
  timeZone:'Asia/Shanghai',hourCycle:'h23',numberingSystem:'latn',
  hour:'2-digit',minute:'2-digit',second:'2-digit'
});
let lastSecond,wallText;
export function clockInBeijing(ms=Date.now()){
  const second=Math.floor(ms/1000);
  if(second!==lastSecond){
    wallText=beijing.format(ms);
    lastSecond=second;
  }
  return wallText;
}
export function liveNotice(c,s,ms=Date.now()) {
  mast(c,s,clockInBeijing(ms),!!s.album && s.photoUntil>s.now);
}

function paw(c,x,y,size,color) {
  c.save(); c.translate(x,y); c.scale(size,size);
  oval(c,0,.15,.38,.27,color);
  for(const i of [-1.5,-.5,.5,1.5]) oval(c,i*.268,-.19+Math.abs(i)*.13-.18,.11,.156,color,i*.25);
  c.restore();
}

export function header(c,s,progress,time) {
  const v=venueFor(s.venue);
  box(c,60,172,420,50,16,'#fffaf2fa','#fffef7',1.8,3);
  drawBear(c,79,184,23,{pose:'stand',white:true,time});
  drawBear(c,96,184,23,{pose:'stand',time,dir:-1});
  text(c,'一二布布跑操团',171,184,16.5,123,forest,900);
  text(c,'观众入队 '+s.players.length+' 人',299,184,13.7,110,forest,800);
  if(atStart(s)){
    // Reserve the same middle strip for live captions as during the race.
    box(c,386,181,84,23,11,v.ink);
    text(c,'等待发令',428,192.5,15.8,73,'#fffdf4',900);
    text(c,'第 '+s.round+' 场',93,206,13.6,57,forest);
    text(c,ready(s)?signUp(s):'暂勿送礼',252,206,14.5,240,'#9f3046',900);
    return;
  }
  box(c,386,181,84,23,11,v.ink);
  c.save();c.beginPath();c.arc(398,192.5,5.8,0,TAU);c.moveTo(398,188);c.lineTo(398,192.5); c.lineTo(401,194);
  c.strokeStyle='#ffffe8';c.lineWidth=1.5;c.stroke();c.restore();
  text(c,clock(Math.max(0,ROUND-s.elapsed)),438,192.5,17.4,54,'#fffdf4',900);
  text(c,'第 '+(Math.floor(progress)+1)+' 圈',93,206,13.6,57,forest);
  const n=clamp(progress%1),pos=n*244;
  box(c,132,202,244,8,4,'#e4e6d7');
  box(c,132,202,Math.max(5,pos),8,4,'#3b9d67');
  oval(c,132+pos,206,8.4,8.4,'#fcfff7');
  paw(c,132+pos,206,11.5,forest);
  text(c,Math.floor(n*100)+'%',431,213,11.5,46,forest);
}

export const welcome='欢迎来操场，弹幕可问「还有多久」';
const jumpLines=['弹幕发送「小熊跳一下」','随机一只小熊跳一下'];
const jumpHint=jumpLines.join('');
const timeLines=['弹幕发「还有多久」','查看本轮剩余时间'];
const timeHint=timeLines.join('');
const likeLines=['双击屏幕','点赞和大家一起玩吧！'];
const likeHint=likeLines.join('');
export function hintsFor(team) {
  const tips=[welcome,timeHint,likeHint,jumpHint];
  if(team.length)tips.push('发「定位小熊」点亮自己的小熊');
  return tips;
}
// Slot the prompts between real events. Keep the first four controls easy
// to discover, then vary what the audience can ask as the race progresses.
export function racePrompt(s,t){
  if(!s.liveReplies || !Number.isInteger(s.jumpsThisRound))return null;
  const slot=Math.floor((s.elapsed??t)/6);
  if(slot<4 && s.round===1)return null;
  if(s.elapsed>=ROUND-12)return ['准备拍毕业照','合影有 8 秒可以截图'];
  if(slot===0 && s.previousRace)return ['想看上场的结果？','弹幕发「上场回顾」'];
  const prompts=[
    ['认出自己的熊了吗？','已入队发「定位小熊」'],
    ['你猜现在是第几圈？','弹幕问「第几圈了」'],
    ['小耳朵一起抖一抖','发「小熊跳一下」'],
    likeLines,
    ['合影怎么留念？','弹幕问「怎么保存合照」'],
    ['跑操时最爱哪一段？','转弯、跳跃还是合影？'],
    ['你跑操时喊什么口号？','和大家聊聊学校跑操吧'],
    ['还有多久到终点？','弹幕问「还有多久」'],
    ['跑道上谁戴着星星？','弹幕问「星标是什么」'],
    ['第一次来跑道吗？','弹幕问「怎么加入」'],
    ['猜猜这一场跳了几次？','弹幕问「跳了几次」'],
    ['脚步跟上节奏了吗？','一起喊「一二一」吧！'],
  ];
  const i=(slot+5*(s.round-1))%prompts.length;
  if(i===0 && !s.players.length)return ['想跟小熊打个招呼？','弹幕里可以说「你好」'];
  if(i===5 && s.previousRace)return ['错过了刚才的合照？','发「上场回顾」看结果'];
  return prompts[i];
}
const menuItems=['heart','love','swan','flowers','hug','water','emperor','tycoon','beer','candy','rose','popper']
  .map(key=>gifts.find(g=>g.icon===key));
const menuColors=['#ffdee8','#ffefc9','#eaf3ff','#ffe7ed','#ffe5ee','#daf5ff','#ffebd6','#eee8ff','#fff1d4','#f4e9ff','#ffe9e5','#e2f6e5'];
function invitation(s,t){
  const pending=(s.invites||[]).filter(invite=>invite.until>t);
  if(!pending.length)return;
  const waiting=pending[Math.floor(t/4)%pending.length];
  const from=s.players.find(p=>p.id===waiting.from);
  const to=s.players.find(p=>p.id===waiting.to);
  if(!from||!to)return;
  const multiple=pending.filter(v=>v.to===to.id).length>1;
  return {
    title:from.name+' 邀请 '+to.name,
    action:'回「'+(multiple?'同意@'+from.name:'同意')+'」牵手 · '+Math.ceil(waiting.until-t)+'秒'
  };
}
function raceMessage(c,s,t){
  const latest=s.feed?.[0],active=latest&&t<latest.until;
  // A browser refresh can load these assets before the old server restarts.
  const hints=hintsFor(s.liveReplies===undefined ? [] : s.players);
  const invite=!active&&invitation(s,t),hot=active||invite;
  const title=active?latest.message:hints[Math.floor(t/6)%hints.length];
  const prompt=!hot && racePrompt(s,t);
  box(c,156,328,228,50,24,hot?'#fff1aa':'#f5ffe3',hot?'#eea039':'#526128',1.8,3);
  if(invite){
    text(c,invite.title,270,342,16,215,'#783914',800);
    text(c,invite.action,270,363,16,215,'#932c4a');
  }else if(prompt){
    text(c,prompt[0],270,342,17,211,forest);
    text(c,prompt[1],270,363,17,211,'#aa3755',900);
  }else if(title===timeHint||title===likeHint||title===jumpHint){
    const lines=title===timeHint?timeLines:title===likeHint?likeLines:jumpLines;
    text(c,lines[0],270,342,17,211,forest);
    text(c,lines[1],270,363,17,211,'#aa3755',900);
  }else if(title===welcome){
    const [first,second]=welcome.split('，');
    text(c,first+'，',270,342,17,212,forest);
    text(c,second,270,363,17,216,'#aa3755',900);
  }else drawName(c,fitName(c,title,214,18,2,42),270,353,active?'#783914':forest);
}

export function menu(c,s,t) {
  if(s.hosted){
    if(!ready(s))return hostBanners(c,s,t);
    hostBanners(c,s,t,invitation(s,t));
    if(!showGifts(s))return commandBoard(c,s);
  }else if(s.source?.connected!==true){
    box(c,156,328,228,50,24,'#fff1df','#a65a35',1.8,3);
    text(c,'互动未接通，请勿送礼',270,353,19,214,'#873f25',800);
    box(c,150,449,240,247,19,'#fffdf3','#fff',3,5);
    drawBear(c,227,540,74,{pose:'run',white:true,time:t,strideTime:t});
    drawBear(c,313,540,74,{pose:'run',time:t,strideTime:t,dir:-1});
    text(c,'等待直播间互动接入',270,627,21,213,'#735b42',800);
    return;
  }else raceMessage(c,s,t);
  // Keep every gift visible on the infield. The two hand-holding gifts
  // share one row, as do the two one-minute rides.
  box(c,150,449,240,247,19,'#fffdf3','#fff',3,5);
  // One quiet surface, a fixed icon gutter and six evenly spaced baselines.
  box(c,269.5,460,1,225,.5,'#e7e3d4');
  for(let row=1;row<6;row++){
    for(const x of [159,278])box(c,x,452.5+40*row,103,.8,.4,'#e7e3d4');
  }
  menuItems.forEach(({icon:key,gift,action},i)=>{
    const x=154+(i%2)*118, y=473+Math.floor(i/2)*40;
    oval(c,x+15,y,13.5,13.5,menuColors[i]);
    icon(c,key,x+15,y,key==='water'?28:23);
    const tx=x+32, isHeart=key==='heart';
    text(c,gift,tx,y-8,11.5,79,isHeart?'#a6395d':'#765d49',500,'left');
    text(c,s.hosted&&isHeart?'入队或打卡':action,tx,y+7.5,action.length>5?13:13.5,79,isHeart?'#ab2450':'#214833',600,'left');
  });
}

const forecasts=[
  ['sun','#ffedb7','#81460c'],['snow','#e0f5ff','#1a5775'],['rain','#e7e5ff','#484288']
];
function skyIcon(c,key,x,y) {
  c.save();
  c.translate(x,y);
  c.lineWidth=2;c.lineCap='round';
  if(key==='rain'){
    for(const [dx,dy,r] of [[-5,-2,4],[0,-4,5.5],[5,-2,4]]) oval(c,dx,dy,r,r,'#7473bd');
    c.strokeStyle='#6463b4';c.beginPath();
    for(const dx of [-5,0,5]) { c.moveTo(dx,5);c.lineTo(dx-1.5,8); }
    c.stroke();
  }else{
    const sun=key==='sun';
    if(sun)oval(c,0,0,5,5,'#f39c0b');
    c.strokeStyle=sun?'#df8500':'#3189b4';
    const rays=sun?8:6;
    for(let i=0;i<rays;i++){
      c.beginPath();c.moveTo(0,sun?7.5:0);c.lineTo(0,9);
      if(!sun){c.moveTo(-2.5,5);c.lineTo(0,7);c.lineTo(2.5,5);}
      c.stroke();c.rotate(TAU/rays);
    }
  }
  c.restore();
}

// A small, quiet weather strip below the outer lane, in screen space.
// It stays outside the track and never replaces a player's event or a gift.
export function forecast(c,s) {
  if(atStart(s)||!s.source?.connected||s.hosted&&!ready(s))return;
  c.save();
  box(c,87,810,366,28,13,'#fffdf0dd','#ffffff7d',.9,1);
  text(c,'弹幕换天气 · 3人同选',161,824,12.6,135,'#3a5247',700);
  box(c,235,816,1,16,.5,'#77857970');
  forecasts.forEach(([key,,ink],i)=>{
    const x=249+i*68,n=s.votes?.[key]??0;
    c.save();c.translate(x,824);c.scale(.76,.76);skyIcon(c,key,0,0);c.restore();
    text(c,skies[key]+' '+n,x+30,824,12.7,44,ink,700);
  });
  c.restore();
}
function disclosure(c){
  box(c,326,844,150,39,14,'#132f42c9','#faffff95',1);
  text(c,'AI 辅助解说',401,855.5,12,126,'#fff8db',700);
  virtualStar(c,346,872,6.4);
  text(c,'星标为 '+COMPANION_COUNT+' 位系统队员',411,872,11.8,118,'#fffdf7',700);
}

function weather(c,sky,t,venue) {
  c.save();
  if(sky==='rain') {
    c.fillStyle='#43668927';c.fillRect(0,0,W,H);
    c.strokeStyle='#ecfaffb0';c.lineWidth=1.25;
    c.beginPath();
    for(const d of drops) {
      const y=(d.y+t*520*d.v)%H,x=(W+d.x-y*.18)%W;
      c.moveTo(x,y);c.lineTo(x-3,y+14*d.r+4);
    }
    c.stroke();
  } else if (sky==='snow') {
    c.fillStyle=venue==='xmas'?'#c1e6fa0b':venue==='snow'?'#c1e6fa1c':'#c1e6fa52';c.fillRect(0,0,W,H);
    for(const d of drops) {
      oval(c,d.x+Math.sin(t+d.y)*20,(d.y+t*56*d.v)%H,1+2*d.r,1+2*d.r,'#fffefadc');
    }
  } else {
    for(const d of drops.slice(0,13)) {
      oval(c,d.x+Math.sin(t+d.y)*14,(d.y+t*37*d.v)%H,4,1.9,'#fff9d3c7',t+d.x);
    }
  }
  c.restore();
}

function ground(c,x,y,size,high=false) {
  oval(c,x+1,y+.47*size,size*.39,size*.076,'#49270938');
  if(high){
    c.beginPath();c.ellipse(x,y+.445*size,size*.52,size*.135,0,0,TAU);
    c.strokeStyle='#fff89f';c.lineWidth=3;c.stroke();
  }
}

function flash(c,x,y,t) {
  for(let i=0;i<6;i++){
    const v=i*TAU/6+t*2;
    const r=22+3*Math.sin(t*8+i);
    oval(c,x+r*Math.cos(v),y+r*Math.sin(v),2.2,3,'#fff7a4',v);
  }
}

// Keep existing runners moving on the bend as new viewers join or trade places.
function formation(slots,p,t) {
  const prev=slots.get(p.id);
  if (!prev || t<prev.since) {
    const item={lane:p.lane,row:p.row,fromLane:p.lane,fromRow:p.row,since:t};
    slots.set(p.id,item);
    return item;
  }
  const u=ease((t-prev.since)/.56);
  const current={lane:mix(prev.fromLane,prev.lane,u),row:mix(prev.fromRow,prev.row,u)};
  if (p.lane!==prev.lane || p.row!==prev.row) {
    slots.set(p.id,{lane:p.lane,row:p.row,fromLane:current.lane,fromRow:current.row,since:t});
  }
  return current;
}

// The starter's clock only drives warm-up moves and acknowledgements.
// Timed rides, airborne effects and the lap clock start on the whistle.
export function startingLine(s){
  const hop=s.lobby.hop;
  return {...s,leader:0,yiMate:0,buMate:0,effects:[],costumeUntil:0,
    jump:hop&&ready(s)?{id:hop.white?-1:-2,at:hop.at,until:hop.at+JUMP_SECONDS}:null};
}

export function cast(s,front,t,slots,order) {
  // Reserve the actual prop rows on entry, even if two senders were
  // side by side. On exit, let the remaining vehicles close the gap together.
  const props=s.effects.filter(e=>e.at<=t && e.until>t && ['emperor','tycoon','hug','water'].includes(e.kind));
  const entering=props.some(e=>slots.get(e.id)?.prop!==e.kind);
  if(entering) for(const e of props)slots.delete(e.id);
  const freeze=t<s.frozenUntil;
  const sleep=s.effects.find(e=>e.kind==='sleep');
  const leader=s.leader;
  const result=[];
  for (const p of order.team) {
    const isLeader=leader===p.id;
    const slot=formation(slots,p,t);
    const prop=props.find(e=>e.id===p.id);
    slots.get(p.id).prop=prop?.kind;
    const position=track(front,slot.row,slot.lane,s.trackShape);
    let {x,y,dir}=position;
    if(atStart(s)){
      const high=ready(s)&&s.lobby.locateUntil>t&&s.lobby.locateId===p.id;
      const size=(s.weather==='sun'?35:32)+(p.pacer?10:high?9:0);
      result.push({p,x,y,dir,size,pose:'stand',progress:0,high,isLeader:false});
      continue;
    }
    if (p.flightUntil>t) {
      result.push({p,isLeader,progress:0,...flowerFlight(p,t,x,y,s.weather==='sun'?35:32)});
      continue;
    }
    const dressed=s.weather!=='sun'||s.costumeUntil>t;
    let pose=freeze?'stand':'run', size=dressed ? 32 : 35, progress=0;
    if (p.pacer || isLeader) size+=10;
    const high=p.highlight>t;
    // Follow the selected runner in place. Moving the full camera loses the
    // opposite edge of the track on a 9:20 screen.
    if(s.hosted&&high&&!p.companion&&!p.pacer&&p.joined+1<t){
      size+=9*ease((p.highlight-t)/.45)*ease((t-p.joined-1)/.45);
    }
    if (p.giant>t) {
      const u=ease((p.giant-t)/.5);
      size=mix(size,3*(dressed ? 34 : 38),u);
      const inset=size*(isLeader ? .77 : .55);
      x=clamp(x,inset,W-inset);
      y=clamp(y,158+size*.67,H-size*.6-5);
    }
    if (p.fall>t) {
      pose='slip';progress=clamp(1-(p.fall-t)/1.65);
    } else if (!isLeader && sleep?.id===p.id) {
      const resting=order.slot(sleep);
      const old=track(sleep.front,resting.row,resting.lane,s.trackShape);
      const elapsed=t-sleep.at, sprint=ease((elapsed-4.6)/2.4);
      const nap=ease(elapsed/.66)*(1-sprint);
      x=mix(mix(old.x,x,sprint),345,nap);
      y=mix(mix(old.y,y,sprint),418,nap);
      size=mix(size,61,nap);
      if (elapsed>.4 && elapsed<4.6) pose='sleep';
      if (elapsed>=4.6) y-=Math.sin(sprint*Math.PI)*55;
    } else if (t-p.joined<1 && !(s.trackOnly&&p.joined<=s.now-s.elapsed+1e-6) &&
        !isLeader && !p.mate && !s.effects.some(e=>e.id===p.id&&['water','emperor','tycoon','hug'].includes(e.kind))) {
      const a=ease(t-p.joined);
      x=mix(midX,x,a);y=mix(432,y,a)-Math.sin(a*Math.PI)*72;
      size=mix(64,size,a);
    }
    result.push({p,x,y,size,dir,pose,progress,high,isLeader});
  }
  return result;
}

function drawTeam(c,s,t,front,slots,paintRunner) {
  const order=runningOrder(s);
  const group=cast(s,front,t,slots,order);
  const jets=arrangeEffects(group,s,t,front);
  if (slots.size>group.length) {
    const live=new Set(group.map(a=>a.p.id));
    for (const id of slots.keys()) if(!live.has(id)) slots.delete(id);
  }
  const nap=s.effects.find(e=>e.kind==='sleep' && e.id!==s.leader);
  for (const e of s.effects) if (e.kind==='peel') {
    const peel=order.slot(e);
    const pos=track(e.front-.02,peel.row,peel.lane,s.trackShape);
    icon(c,'banana',pos.x,pos.y+10-46*Math.sin(clamp((t-e.at)/.4)*Math.PI),33);
  }
  const coachX=midX;
  const crowded=group.filter(a=>a.vortex).length>5;
  let x=coachX,y=teacherY+7;
  const ch=nap && group.find(a=>a.p.id===nap.id);
  if (ch) {
    const at=t-nap.at;
    const u=ease((at-1.6)/2.3)*ease((7-at)/2.3);
    x=mix(coachX,286,u);y-=Math.abs(Math.sin(u*Math.PI*3))*5;
  }
  ground(c,x,y,63);
  drawBear(c,x,y,63,{pose:ch?'chase':'coach',time:t,dir:x<midX-20?-1:1});
  if(atStart(s)&&ready(s)&&s.lobby.drinkUntil>t)waterCup(c,x+20,y+11,t,1.12);
  if (ch && t-nap.at>3.8 && t-nap.at<5) {
    box(c,159,392,88,40,16,'#fffbe1','#ae6227',1.5);
    text(c,'起床！',203,412,20,78,'#833a16');
  }
  for(const a of group)if(!atStart(s)&&a.p.mate && (a.p.pacer||a.p.id>0&&a.p.mate>a.p.id)){
    const b=group.find(q=>q.p.id===a.p.mate);
    if(b)drawLink(c,a,b,t);
  }
  group.sort((a,b)=>Number(!!a.vortex)-Number(!!b.vortex)||Number(!!a.feature)-Number(!!b.feature)||Number(a.high)-Number(b.high)||a.size-b.size||a.y-b.y);
  const tags=[],obstacles=[
    {x:midX,y:353,w:234,h:52,weight:18},{x:midX,y:572.5,w:244,h:251,weight:8},
    {x:coachX,y:teacherY+7,w:62,h:62}
  ];
  for (const a of group) {
    const {p,x,y,size,dir,pose,progress,high,isLeader}=a;
    if(a.feature){
      drawFeature(c,a,t);
      obstacles.push({x,y,w:a.half*2,h:a.h*2,weight:6});
      tags.push({id:p.id,name:a.partner?p.name+' ♥ '+a.partner.name:p.name,
        x,top:y-a.h-2,bottom:y+a.h+2,high:true,leader:false});
      continue;
    }
    if(a.vortex) windColumn(c,a,false,crowded);
    else ground(c,a.shadow?.[0]??x,a.shadow?.[1]??y,size,high);
    if(a.hop) drawHop(c,a);
    if(a.tilt){c.save();c.translate(x,y);c.rotate(a.tilt);c.translate(-x,-y);}
    if(high&&!a.vortex) flash(c,x,y,t);
    const costume=s.costumeUntil>t;
    paintRunner(c,x,y,size,{time:t+p.id*.31,strideTime:t,white:p.white,dir,pose,progress,yaw:a.yaw,hop:a.hop,leader:isLeader,
      paired:!!p.mate,costume,weather:s.weather});
    if(a.tilt)c.restore();
    if(s.hosted && !atStart(s) && p.drinkUntil>t)waterCup(c,clamp(x+dir*.32*size,13,W-13),y+size*.22,t,Math.min(1.45,size/36));
    if(pose==='sleep') text(c,'Z z',x+17,y-30+Math.sin(t*5)*3,17,40,'#36253e');
    if(pose==='slip') icon(c,'banana',x-16*dir,y+13,18);
    if(a.vortex) windColumn(c,a,true,crowded);
    if (x<=0 || x>=W) continue;
    const top=y-size*(s.weather!=='sun'||costume ? .67 : .55);
    obstacles.push({x,y,w:size*.82,h:size*.90});
    obstacles.push({x,y:y-size*.12,w:size*.66,h:size*.51,weight:9});
    if (p.pacer) {
      // Place the warming-up leader's label beside the start line so
      // the jump cannot put it behind the fixed phone scoreboard.
      const beside=atStart(s)&&a.hop;
      const cy=beside?Math.max(158,top-10):top-10;
      const cx=clamp(beside?x+50:x,28,W-28);
      obstacles.push({x:cx,y:cy,w:50,h:18});
      box(c,cx-25,cy-9,50,18,8,p.white?'#fff0f2':'#ffedb6',p.white?'#ce5465':'#ab5b22',1.2,1.5);
      paw(c,cx-15,cy,11,p.white?'#c44158':'#9d4d18');
      text(c,p.name,cx+7,cy,13.6,30,'#452113',900);
    } else if (isLeader || pose!=='sleep') {
      tags.push({id:p.id,name:p.name,x,top,bottom:y+size*.53,high,leader:isLeader,companion:!!p.companion});
    }
  }
  drawJets(c,jets,t);
  drawBadges(c,tags,obstacles);
}

export function portrait(album,hosted=false) {
  const c=layer();
  const {players,round}=album;
  c.fillStyle=grad(c,0,H,'#85d4fd','#fdfbdd','#ceec76','#9fd44e'); c.fillRect(0,0,W,H);
  for(const [x,y,r] of [[0,105,58],[55,133,51],[490,56,61],[426,83,37]]) oval(c,x,y,r,r*.65,'#ffffffe0');
  box(c,23,52,494,856,30,'#fffdf4df','#fff',5,9);
  text(c,(album.venue?venueFor(album.venue).name:'一二布布')+' · 毕业合照',270,117,34,410,forest,900);
  const recap=Number.isInteger(album.laps) ?
    '第 '+round+' 场  ·  '+players.length+' 位队员  ·  跑完 '+album.laps+' 圈'+
      (album.jumps?'  ·  跳跃 '+album.jumps+' 次':album.weatherPicks?'  ·  选天气 '+album.weatherPicks+' 次':'') :
    '第 '+round+' 场    /    '+players.length+' 位小伙伴';
  text(c,hosted&&!players.length?'第 '+round+' 场  ·  观众入队 0 人  ·  系统陪跑':recap,270,162,19,420,'#718056');
  // Give a first-time or small team a proper close-up without inserting
  // extra runners into the real participants' graduation picture.
  const small=hosted&&players.length<=4;
  const cols=small&&players.length===1?1:Math.min(7,Math.max(2,Math.ceil(Math.sqrt(players.length*.88))));
  const rows=Math.ceil(players.length/cols);
  const cw=448/cols,rh=Math.min(small?346:175,520/Math.max(1,rows));
  const names=players.map(p=>fitName(c,p.name,cw-6,small?20:14,4,Math.min(small?60:46,rh*.49)));
  const caption=Math.max(15,...names.map(n=>n.height));
  const h=Math.min(cw*.8,rh*.63,rh-caption-5);
  players.forEach((p,i)=>{
    const row=Math.floor(i/cols), count=Math.min(cols,players.length-row*cols);
    const x=270+((i%cols)-(count-1)/2)*cw,y=460+(row-(rows-1)/2)*rh-caption/2;
    ground(c,x,y,h);drawBear(c,x,y,h,{pose:'photo',white:p.white,time:i*.82,dir:x>270?-1:1});
    drawName(c,names[i],x,y+h*.51+3+names[i].height/2,'#2a2119');
  });
  if (!players.length) {
    drawBear(c,194,444,171,{pose:'photo',time:1.8});
    drawBear(c,345,444,171,{pose:'photo',white:true,dir:-1,time:2.6});
  }

  if(!hosted)text(c,'今天也一起跑过啦！',270,822,22,360,forest);
  const random=seeded(round);
  for(let i=0;i<55;i++) {
    const x=random()*W,y=random()*H;
    if(x<45||x>495||y<86||y>862) oval(c,x,y,3,8,['#f69676','#fffefa','#ffa8ba','#f5c632'][i%4],random()*TAU);
  }
  return c.canvas;
}

export function renderer(canvas) {
  const c=canvas.getContext('2d',{alpha:false});
  const courses=new Map(),slots=new Map(),paintRunner=teamPainter();
  function course(v,shape='oval'){
    const id=v.key+'/'+shape;
    if(!courses.has(id)){
      if(courses.size>=4)courses.delete(courses.keys().next().value);
      courses.set(id,field(v,winter(v.key)?drawWinter:drawSummer,shape,phone));
    }
    return courses.get(id);
  }
  let warmKey;
  // Prepaint both possibilities when a new venue takes the lead. The
  // server draws the actual shape once, at departure, never during a vote.
  function warm(r){
    if(typeof requestIdleCallback!=='function')return;
    const v=venues.reduce((a,b)=>r.venueVotes[a.key]>=r.venueVotes[b.key]?a:b);
    if(warmKey===v.key)return;
    warmKey=v.key;
    requestIdleCallback(()=>{
      if(warmKey!==v.key)return;
      course(v,'oval');
      requestIdleCallback(()=>{if(warmKey===v.key)course(v,'square');});
    });
  }
  let photoImage,lastPhoto,card,cardKey;
  // The connected menu is static between hints or incoming actions. Keep
  // a small transparent crop separate from the weather and the moving coach.
  function drawMenu(s,t) {
    if (!s.source?.connected || !gifts.every(g=>icons[g.icon].naturalWidth)) {
      cardKey=undefined;
      return menu(c,s,t);
    }
    if (!card) {
      const surface=document.createElement('canvas');
      surface.width=520;surface.height=796;
      card=surface.getContext('2d');
      card.setTransform(2,0,0,2,-280,-636);
    }
    const msg=s.feed?.[0],h=s.host;
    const hostKey=s.hosted?[atStart(s),s.source?.preview,s.waiting,h?.ready,s.paused,h?.reason,h?.manual,showGifts(s),h?.pace,h?.caution,h?.gifts,h?.reviewGifts,s.giftWindow,s.nextFull,
      h?.poll?.slow,h?.poll?.normal,h?.poll?.fast,h?.feedback?.seq,h?.feedback?.text,Math.floor(t/5),s.elapsed>=ROUND-2,s.players.length].join('|'):'';
    const key=hostKey+(!s.hosted && msg && t<msg.until?'msg:'+msg.message:s.invites?.length
      ? 'invite:'+Math.floor(t/4)+':'+s.invites.map(v=>[v.from,v.to,Math.ceil(v.until-t)].join('/')).join(',')
      : [Math.floor(t/6),Math.floor(s.elapsed/6),s.liveReplies,s.players.length,s.players.some(p=>p.mate)].join('/'));
    if (key!==cardKey) {
      card.clearRect(140,318,260,398);
      menu(card,s,t);
      cardKey=key;
    }
    c.drawImage(card.canvas,140,318,260,398);
  }
  c.setTransform(2,0,0,2,0,0);
  let lastRound,lastTime;
  return (s,t)=>{
    if(s.round!==lastRound || t<lastTime) { slots.clear();cardKey=undefined; }
    lastRound=s.round;lastTime=t;
    if(s.lobby&&!atStart(s)){
      warm(s.lobby);
      c.save();playSpace(c);
      drawAway(c,s,t,roomBackground,true);
      lobbyMeter(c,s,roomLines(s,t).aside);
      c.restore();
      paintShade(c,'lobby');
      liveNotice(c,s);
      return;
    }
    if(s.photoUntil>s.now && s.album) {
      if(lastPhoto!==s.album.round) {photoImage=portrait(s.album,s.hosted);lastPhoto=s.album.round;}
      paintAlbum(c,photoImage);
      paintShade(c,'photo');
      c.save();playSpace(c,photoCam);
      if(s.hosted){
        photoResult(c,s,t);
      }else{
        if(!s.photoCaption)box(c,76,751,388,43,18,s.source?.connected?'#e1f2c8':'#fff1df');
        const join=s.waiting?'已登记 '+s.waiting+' 人 · 下一场出发':'合照时间 · 可以截图留念啦';
        if(!s.photoCaption)text(c,s.source?.connected?join:'互动未接通，请勿送礼',270,773,18,358,forest);
        text(c,Math.max(1,Math.ceil(s.photoUntil-t))+' 秒后回客厅集合',270,860,17,390,forest);
      }
      c.restore();
      if((!s.hosted||ready(s))&&t-s.album.at<.35) {
        c.fillStyle='rgba(255,255,255,'+clamp(1-(t-s.album.at)/.35)+')'; c.fillRect(0,0,W,H);
      }
      liveNotice(c,s);
      if(!s.hosted)text(c,'AI 辅助解说',421,828,13,120,forest,700);
      return;
    }
    const v=venueFor(s.venue);
    c.drawImage(course(v,s.trackShape),0,0,W,H);
    c.save();playSpace(c);clipScenery(c,s.trackShape);
    c.setTransform(2,0,0,2,0,0);
    (winter(v.key)?winterMotion:summerMotion)(c,v.key,t);c.restore();
    weather(c,s.weather,t,v.key);
    paintShade(c,v.key);
    const waiting=atStart(s);
    const travel=waiting?0:s.distance+Math.max(0,t-Math.max(s.frozenUntil,s.now))/LAP*(s.host?.paceFactor??1);
    c.save();playSpace(c);
    drawMenu(s,t);
    if(waiting)drawTeam(c,startingLine(s),t,PACER_ROW/20,slots,paintRunner);
    else drawTeam(c,s,t,s.front+travel-s.distance,slots,paintRunner);
    c.restore();
    header(c,s,travel,t);
    liveNotice(c,s);
    if(s.source){forecast(c,s);if(!s.hosted)disclosure(c);}
    if (s.paused&&!s.hosted) {
      box(c,176,220,188,34,17,'#233e32eb');
      text(c,'跑操已暂停',270,237,19,146,'#fff');
    }
  };
}
