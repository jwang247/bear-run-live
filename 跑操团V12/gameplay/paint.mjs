import {giftImages} from './gifts.mjs';
import {coachDesk} from './coach.mjs';
import {ready,atStart,hostMast,signUp,giftsActive,giftHeading,hostBanners,hintIndex,speeds,photoResult,waterCup,activityCue} from './host-display.mjs';
import {venueFor} from './venues.mjs';
import {drawSummer,summerMotion} from './summer-art.mjs';
import {drawWinter,winterMotion} from './winter-art.mjs';
const winter=key=>key==='xmas'||key==='snow';
import {flowerFlight,windColumn} from './spiral.mjs';
import {phone,playSpace,paintShade,paintAlbum,photoCam,lowerRow} from './phone-stage.mjs';
import {arrangeEffects,drawHop,drawLink,drawFeature,drawJets} from './effects.mjs';
import {drawBear,teamPainter} from './bears.mjs';
import {drawBadges,drawName,fitName,virtualStar} from './nametags.mjs';
import {WARMUP,ROUND,LAP,JUMP_SECONDS,PACER_ROW,gifts,skies} from './game.mjs';
import {field,clipScenery,track,runningOrder,COMPANION_COUNT,layer,oval,text,box,grad,seeded,clamp,mix,ease,TAU,W,H} from './field.mjs';

const icons={};
for(const [icon,path] of Object.entries(giftImages)){
  const im=icons[icon]=new Image(128,128);
  im.src='/'+path;
}
function icon(c,key,x,y,w) {
  const im=icons[key];
  if (im?.naturalWidth) c.drawImage(im,x-w/2,y-w/2,w,w);
}
export const clock=secs=>[Math.floor(Math.ceil(secs)/60),Math.ceil(secs)%60].map(v=>String(v).padStart(2,'0')).join(':');
const forest='#193f2b';
const midX=W/2;
const teacherY=415;
const rand=seeded(8283);
const drops=Array.from({length:138},()=>({x:rand()*W,y:rand()*H,r:rand(),v:rand()+.55}));

// Keep wall time independent of the cached scenery and the simulation clock.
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
  hostMast(c,s,clockInBeijing(ms));
}

function paw(c,x,y,size,color) {
  c.save(); c.translate(x,y); c.scale(size,size);
  oval(c,0,.15,.38,.27,color);
  for(const i of [-1.5,-.5,.5,1.5]) oval(c,i*.268,-.19+Math.abs(i)*.13-.18,.11,.156,color,i*.25);
  c.restore();
}

function warmupHeader(c,s,time,count){
  const live=ready(s),seconds=Math.max(1,Math.ceil(s.lobby.remaining));
  const urgent=live && seconds<=10;
  const ink=!live?'#50605f':urgent?'#a52040':'#104d40';
  const gold=live?'#ffdb76':'#dce6e3';
  const hint=Math.floor(s.lobby.time/6)%2?'发「跳」或「找找」':'热身后自动开跑';
  text(c,'一二布布跑操团',125,185,15.5,115,forest,900);
  drawBear(c,89,206,22,{pose:'stand',white:true,time});
  drawBear(c,105,206,22,{pose:'stand',time,dir:-1});
  text(c,'第 '+s.round+' 场',148,206,13.6,60,forest);
  text(c,count,415,185,15,114,forest,900);
  text(c,giftsActive(s)?hint:signUp(s),415,206,13.4,114,'#9f3046',800);

  // Stay between the venue strip and the jumping leader's name tag.
  box(c,midX-78,171,156,53,15,ink,gold,2.5,2);
  text(c,live?'距离开跑':'倒计时暂停',midX,181.5,14,84,gold,900);
  for(const side of [-1,1]){
    c.fillStyle=gold;
    for(let j=0;j<2;j++)for(let i=0;i<5;i++)
      if((i+j)%2===0)c.fillRect(midX+side*(44+i*4)-2,178+j*4,4,4);
  }
  // Accent each of the last three beats without changing the timer's footprint.
  const pulse=live && seconds<=3 ? 1-ease((time-Math.floor(time))/.33) : 0;
  text(c,clock(seconds),midX,204.5,34+2.5*pulse,137,'#fffdf4',900);
}

export function header(c,s,progress,time) {
  box(c,60,172,420,50,16,'#fffaf2fa','#fffef7',1.8,3);
  const count=(s.players.length+2+COMPANION_COUNT)+'只小熊一起跑';
  if(atStart(s))return warmupHeader(c,s,time,count);
  const v=venueFor(s.venue);
  drawBear(c,79,184,23,{pose:'stand',white:true,time});
  drawBear(c,96,184,23,{pose:'stand',time,dir:-1});
  text(c,'一二布布跑操团',171,184,16.5,123,forest,900);
  text(c,count,299,184,13.7,110,forest,800);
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

const menuItems=['heart','love','swan','flowers','hug','water','emperor','tycoon','beer','candy','rose','popper']
  .map(key=>gifts.find(g=>g.icon===key));
const menuColors=['#ffdee8','#ffefc9','#eaf3ff','#ffe7ed','#ffe5ee','#daf5ff','#ffebd6','#eee8ff','#fff1d4','#f4e9ff','#ffe9e5','#e2f6e5'];

export function menu(c,s,t,warmCaption) {
  hostBanners(c,s,t,warmCaption);
  // Keep every gift visible on the infield. The two hand-holding gifts
  // share one row, as do the two one-minute rides.
  const top=474,step=37;
  box(c,150,449,240,247,19,'#fffdf3','#fff',3,5);
  const active=giftsActive(s);
  const tone=active?'#175940':'#923248';
  box(c,153,451,234,23,[15,15,6,6],tone);
  if(active){
    paw(c,173,463,10,'#ffdb89');
    paw(c,367,463,10,'#ffdb89');
  }
  text(c,giftHeading(s),270,462.5,14,active?166:218,'#fffdf6',900);
  box(c,269.5,top+5,1,6*step-12,.5,'#e7e3d4');
  for(let row=1;row<6;row++){
    for(const x of [159,278])box(c,x,top+step*row,103,.8,.4,'#e7e3d4');
  }
  menuItems.forEach(({icon:key,gift,action},i)=>{
    const x=154+(i%2)*118, y=top+(Math.floor(i/2)+.5)*step;
    oval(c,x+15,y,13.5,13.5,menuColors[i]);
    icon(c,key,x+15,y,key==='water'?28:23);
    const tx=x+32, isHeart=key==='heart';
    text(c,gift,tx,y-8,11.5,79,isHeart?'#a6395d':'#765d49',500,'left');
    text(c,isHeart?'入队或打卡':action,tx,y+7.5,action.length>5?13:13.5,79,isHeart?'#ab2450':'#214833',600,'left');
  });
}

const forecasts=[
  ['sun','#834707','#ffe8ad'],['snow','#155577','#dbefff'],['rain','#514087','#ebe3ff']
];
const paces=[
  ['slow','#205539','#def2da'],['normal','#78511d','#ffedc2'],['fast','#8c3431','#ffddd4']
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

// A moving picture clue, distinct from the purple stars on system name tags.
// Stay inside the phone scoreboard, ballot and infield, even during a jump.
const clues={star:'#9a5106',heart:'#c43862',sun:'#d56b08',flower:'#8a3cac'};
function drawClue(c,cue,anchor,obstacles){
  if(!anchor||!cue||!Object.hasOwn(clues,cue.mark))return;
  const {mark,age}=cue,ink=clues[mark],beat=Math.sin((age||0)*6);
  const {x,y,dir}=anchor;
  for(const x of [193,347])obstacles.push({x,y:413.5,w:76,h:27,weight:12});
  let best,penalty=Infinity;
  for(const [dx,dy] of [[dir*41,0],[-dir*41,0],[0,-26],[dir*28,-24],[-dir*28,-24]]){
    const cx=clamp(x+dx,18,W-18),cy=clamp(y+dy,161,870);
    let cost=Math.abs(cx-x-dx)+Math.abs(cy-y-dy);
    for(const o of obstacles){
      const w=15+o.w/2-Math.abs(o.x-cx),h=16+o.h/2-Math.abs(o.y-cy);
      if(w>0&&h>0)cost+=w*h*(o.weight??1);
    }
    if(cost<penalty){best={x:cx,y:cy,w:30,h:32,weight:18};penalty=cost;}
    if(!cost)break;
  }
  obstacles.push(best);
  c.save();c.translate(best.x,best.y+beat*1.8);
  oval(c,0,0,16+beat,16+beat,'#fff49d88');
  oval(c,0,0,13.5,13.5,ink);
  oval(c,0,0,12,12,'#fffdf4');
  c.lineJoin='round';c.lineWidth=1.4;c.strokeStyle=ink;
  if(mark==='sun')skyIcon(c,'sun',0,0);
  else if(mark==='flower'){
    for(let i=0;i<5;i++){
      oval(c,0,-6,3.5,4.5,'#cd75ef');c.stroke();c.rotate(TAU/5);
    }
    oval(c,0,0,3.8,3.8,'#ffd751');c.stroke();
  }else{
    c.beginPath();
    if(mark==='heart'){
      c.moveTo(0,9);c.bezierCurveTo(-19,-4,-6,-13,0,-6);
      c.bezierCurveTo(6,-13,19,-4,0,9);
    }else{
      for(let i=0;i<10;i++){
        const a=i*TAU/10,r=i%2?5:10.8;
        c.lineTo(r*Math.sin(a),-r*Math.cos(a));
      }
    }
    c.closePath();c.fillStyle=mark==='star'?'#ffcc29':'#ff678c';c.fill();c.stroke();
  }
  c.restore();
}

// Switching the question changes only the ballot contents.
export function forecast(c,s) {
  if(atStart(s)||!ready(s))return;
  const {ballotX:x,ballotWidth:w,y,height:h,radius:r}=lowerRow;
  const poll=s.host.poll,mid=x+w/2,ink='#1b563d';
  const pad=8,gap=5,col=(w-2*pad-2*gap)/3;
  c.save();
  box(c,x,y,w,h,r,'#fffdf3','#fffef8',1.5,2);
  const title=poll?'弹幕投步速 · 可改票':'弹幕换天气 · 3 人同选';
  text(c,title,mid,y+17,15.5,169,ink,900);
  for(const side of [-1,1]){
    box(c,mid+side*120-12,y+16,24,1.5,.75,'#d1dcbf');
    paw(c,mid+side*96,y+17,13,'#79a36a');
  }
  (poll?paces:forecasts).forEach(([key,color,fill],i)=>{
    const left=x+pad+i*(col+gap),cy=y+48;
    box(c,left,cy-16,col,32,10,fill);
    if(poll){
      text(c,speeds[key],left+20,cy,14.5,31,color,900);
      text(c,poll[key]+' 票',left+(col+33)/2,cy,14,col-40,color,800);
    }else{
      c.save();c.translate(left+13,cy);c.scale(.84,.84);skyIcon(c,key,0,0);c.restore();
      text(c,skies[key]+' '+(s.votes?.[key]??0)+'票',left+(col+19)/2,cy,14.5,col-26,color,800);
    }
  });
  c.restore();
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
  return {...s,leader:0,yiMate:0,buMate:0,effects:[],
    jump:hop&&ready(s)?{id:hop.white?-1:-2,at:hop.at,until:hop.at+JUMP_SECONDS}:null};
}

// A running V15 host may predate warmHeartAt. Annotate only the renderer's
// snapshot, and only for a new seat with an unambiguous, fresh heart receipt.
export function syncWarmHearts(s,last){
  if(!last || s.round!==last.round || !s.players.length || (!s.lobby && s.elapsed>=2.6))return;
  const previous=new Map(last.players.map(p=>[p.id,p]));
  const hearts=s.lobby && last.lobby && ready(s) && ready(last)
    ? s.feed?.filter(e=>e.sound==='heart' && e.seq>(last.feed?.[0]?.seq??0)) : null;
  for(const p of s.players){
    if(p.warmHeartAt!=null || p.id<=0)continue;
    const old=previous.get(p.id);
    if(old){
      if(old.warmHeartAt!=null)p.warmHeartAt=old.warmHeartAt;
    }else if(hearts?.some(e=>e.message.replace(/ ×\d+$/u,'')===p.name+' · 加入跑操') &&
             !s.players.some(q=>q.id!==p.id && q.name===p.name)){
      p.warmHeartAt=s.now-s.lobby.remaining;
    }
  }
}

// Approach along the runner's own lane, following any change in formation.
// Both the feet and the shadow meet the moving slot at the end of the jump.
function heartArrival(a,age,front,slot,shape,busy){
  a.high=true;
  const u=ease((age-.16)/.82),arc=4*u*(1-u);
  const pop=ease(age/.18),settle=ease((age-.98)/.27);
  const accent=1-ease((age-2.05)/.55);
  const {size}=a;
  a.size=size+(busy?2:6)*accent+(1-u)*mix(-19,busy?8:27,pop);
  if(age<1.25){
    const {x,y}=track(front-(busy?.026:.046)*(1-u),slot.row,slot.lane,shape);
    const nearMenu=y>696 && x>130 && x<410;
    const lift=clamp(y-(nearMenu?721:211),0,busy?34:54);
    a.x=clamp(x,a.size*.56,W-a.size*.56);
    a.y=y-lift*arc-8*Math.sin(Math.PI*settle);
    a.shadow=[a.x,y];
    a.arrival=age;
    a.busyArrival=busy;
    if(u<1)a.pose='run';
  }
  return a;
}

function drawWelcome(c,a){
  const u=clamp(a.arrival/1.25);
  c.save();
  c.globalAlpha*=ease(u/.1)*(1-ease((u-.67)/.33));
  for(const side of a.busyArrival?[1]:[-1,1]){
    const x=a.x+side*(a.size*.47+10*u);
    const y=a.y+a.size*(.21-.63*u)+(side<0?3:-4);
    icon(c,'heart',x,y,(a.busyArrival?9:13)+6*Math.sin(Math.PI*u));
  }
  c.restore();
}

export function cast(s,front,t,slots,order) {
  // Reserve the actual prop rows on entry, even if two senders were
  // side by side. On exit, let the remaining vehicles close the gap together.
  const props=s.effects.filter(e=>e.at<=t && e.until>t && ['emperor','tycoon','hug','water'].includes(e.kind));
  const entering=props.some(e=>slots.get(e.id)?.prop!==e.kind);
  if(entering) for(const e of props)slots.delete(e.id);
  const leader=s.leader;
  const result=[];
  const waiting=atStart(s);
  const arrivalClock=waiting?s.now-(WARMUP-Math.min(t,WARMUP)):t;
  const busy=(waiting||s.elapsed<1.25) && s.players.filter(p=>arrivalClock-p.warmHeartAt<1.25).length>1;
  for (const p of order.team) {
    const isLeader=leader===p.id;
    const slot=formation(slots,p,t);
    const prop=props.find(e=>e.id===p.id);
    slots.get(p.id).prop=prop?.kind;
    const position=track(front,slot.row,slot.lane,s.trackShape);
    let {x,y,dir}=position;
    const age=arrivalClock-p.warmHeartAt;
    const arriving=age>=-1e-6 && age<2.6;
    if(waiting){
      const high=ready(s)&&s.lobby.locateUntil>t&&s.lobby.locateId===p.id;
      const size=(s.weather==='sun'?35:32)+(p.pacer?10:high?9:0);
      const runner={p,x,y,dir,size,pose:'stand',progress:0,high,isLeader:false};
      if(arriving)heartArrival(runner,age,front,slot,s.trackShape,busy);
      result.push(runner);
      continue;
    }
    if (p.flightUntil>t) {
      result.push({p,isLeader,progress:0,...flowerFlight(p,t,x,y,s.weather==='sun'?35:32)});
      continue;
    }
    const dressed=s.weather!=='sun';
    let pose='run', size=dressed ? 32 : 35, progress=0;
    if (p.pacer || isLeader) size+=10;
    const high=p.highlight>t;
    // Follow the selected runner in place. Moving the full camera loses the
    // opposite edge of the track on a 9:20 screen.
    if(high&&!p.companion&&!p.pacer&&p.joined+1<t){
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
    } else if (t-p.joined<1 && p.joined>s.now-s.elapsed+1e-6 &&
        !isLeader && !p.mate && !s.effects.some(e=>e.id===p.id&&['water','emperor','tycoon','hug'].includes(e.kind))) {
      const a=ease(t-p.joined);
      x=mix(midX,x,a);y=mix(432,y,a)-Math.sin(a*Math.PI)*72;
      size=mix(64,size,a);
    }
    const runner={p,x,y,size,dir,pose,progress,high,isLeader};
    if(arriving && !isLeader && !p.mate && pose==='run' && !(p.giant>t) &&
       !s.effects.some(e=>e.id===p.id && ['water','emperor','tycoon','hug'].includes(e.kind)))
      heartArrival(runner,age,front,slot,s.trackShape,busy);
    result.push(runner);
  }
  return result;
}

export function drawTeam(c,s,t,front,slots,paintRunner) {
  const warmup=atStart(s)&&ready(s);
  const order=runningOrder(s);
  const group=cast(s,front,t,slots,order);
  const jets=arrangeEffects(group,s,t,front);
  if (slots.size>group.length) {
    const live=new Set(group.map(a=>a.p.id));
    for (const id of slots.keys()) if(!live.has(id)) slots.delete(id);
  }
  for (const e of s.effects) if (e.kind==='peel') {
    const peel=order.slot(e);
    const pos=track(e.front-.02,peel.row,peel.lane,s.trackShape);
    icon(c,'banana',pos.x,pos.y+10-46*Math.sin(clamp((t-e.at)/.4)*Math.PI),33);
  }
  const crowded=group.filter(a=>a.vortex).length>5;
  ground(c,midX,teacherY,63);
  drawBear(c,midX,teacherY,63,{pose:'coach',time:t,dir:1,warmup});
  if(ready(s)&&(atStart(s)?s.lobby.drinkUntil:s.coachDrinkUntil)>t)waterCup(c,midX+20,teacherY+11,t,1.12);
  const cue=activityCue(s);
  let anchor;
  for(const a of group)if(!atStart(s)&&a.p.mate && a.p.pacer){
    const b=group.find(q=>q.p.id===a.p.mate);
    if(b)drawLink(c,a,b,t);
  }
  group.sort((a,b)=>Number(!!a.vortex)-Number(!!b.vortex)||Number(!!a.feature)-Number(!!b.feature)||Number(a.high)-Number(b.high)||a.size-b.size||a.y-b.y);
  const tags=[],obstacles=[
    {x:midX,y:353,w:234,h:52,weight:18},{x:midX,y:572.5,w:244,h:251,weight:8},
    {x:midX,y:teacherY,w:62,h:62}
  ];
  for (const a of group) {
    const {p,x,y,size,dir,pose,progress,high,isLeader}=a;
    if(a.feature){
      drawFeature(c,a,t);
      if(a.feature==='hug'&&cue?.target<0&&s.effects.some(e=>e.id===p.id&&e.kind==='hug'&&
          e.partner===cue.target&&e.at<=t&&t<e.until))anchor={x:x+dir*12,y:y-25,dir};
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
    paintRunner(c,x,y,size,{time:t+p.id*.31,strideTime:t,white:p.white,dir,pose,progress,yaw:a.yaw,hop:a.hop,leader:isLeader,
      paired:!!p.mate,weather:s.weather,warmup});
    if(a.arrival!=null)drawWelcome(c,a);
    if(a.tilt)c.restore();
    if(!atStart(s) && p.drinkUntil>t)waterCup(c,clamp(x+dir*.32*size,13,W-13),y+size*.22,t,Math.min(1.45,size/36));
    if(pose==='slip') icon(c,'banana',x-16*dir,y+13,18);
    if(a.vortex) windColumn(c,a,true,crowded);
    if (x<=0 || x>=W) continue;
    const top=y-size*(s.weather!=='sun' ? .67 : .55);
    obstacles.push({x,y,w:size*.82,h:size*.90});
    obstacles.push({x,y:y-size*.12,w:size*.66,h:size*.51,weight:9});
    if (p.pacer) {
      // Place the warming-up leader's label beside the start line so
      // the jump cannot put it behind the fixed phone scoreboard.
      const beside=atStart(s)&&a.hop;
      const cy=atStart(s)?Math.max(161,top-10):top-10;
      const cx=clamp(beside?x+50:x,28,W-28);
      if(cue?.target===p.id)anchor={x:cx,y:cy,dir};
      obstacles.push({x:cx,y:cy,w:50,h:18});
      box(c,cx-25,cy-9,50,18,8,p.white?'#fff0f2':'#ffedb6',p.white?'#ce5465':'#ab5b22',1.2,1.5);
      paw(c,cx-15,cy,11,p.white?'#c44158':'#9d4d18');
      text(c,p.name,cx+7,cy,13.6,30,'#452113',900);
    } else {
      tags.push({id:p.id,name:p.name,x,top,bottom:y+size*.53,high,leader:isLeader,companion:!!p.companion});
    }
  }
  drawJets(c,jets,t);
  drawClue(c,cue,anchor,obstacles);
  drawBadges(c,tags,obstacles,atStart(s)?151:undefined);
}

export function portrait(album) {
  const c=layer();
  const {players,round}=album;
  c.fillStyle=grad(c,0,H,'#85d4fd','#fdfbdd','#ceec76','#9fd44e'); c.fillRect(0,0,W,H);
  for(const [x,y,r] of [[0,105,58],[55,133,51],[490,56,61],[426,83,37]]) oval(c,x,y,r,r*.65,'#ffffffe0');
  box(c,23,52,494,856,30,'#fffdf4df','#fff',5,9);
  text(c,(album.venue?venueFor(album.venue).name:'一二布布')+' · 毕业合照',270,117,34,410,forest,900);
  const recap=Number.isInteger(album.laps) ?
    '第 '+round+' 场  ·  '+players.length+' 位队员  ·  跑完 '+album.laps+' 圈' :
    '第 '+round+' 场    /    '+players.length+' 位小伙伴';
  const stats=[];
  if(Number.isInteger(album.jumps)&&album.jumps>0)stats.push('跳跃 '+album.jumps+' 次');
  if(Number.isInteger(album.weatherPicks)&&album.weatherPicks>0)stats.push('选天气 '+album.weatherPicks+' 次');
  text(c,!players.length?'第 '+round+' 场  ·  观众入队 0 人':recap,270,stats.length?154:162,19,420,'#718056');
  if(stats.length)text(c,stats.join('  ·  '),270,180,17,420,forest,900);
  // Give a first-time or small team a proper close-up without inserting
  // extra runners into the real participants' graduation picture.
  const small=players.length<=4;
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

  const random=seeded(round);
  for(let i=0;i<55;i++) {
    const x=random()*W,y=random()*H;
    if(x<45||x>495||y<86||y>862) oval(c,x,y,3,8,['#f69676','#fffefa','#ffa8ba','#f5c632'][i%4],random()*TAU);
  }
  return c.canvas;
}

export function renderer(canvas) {
  const drawCoach=coachDesk();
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
  let photoImage,lastPhoto,card,cardKey,hintStart;
  function drawMenu(s,caption) {
    // Keep the three hints rotating even when the simulation clock is paused.
    const now=performance.now();
    hintStart??=now;
    const t=(now-hintStart)/1000;
    if (!s.source?.connected || !gifts.every(g=>icons[g.icon].naturalWidth)) {
      cardKey=undefined;
      return menu(c,s,t,caption);
    }
    if (!card) {
      const surface=document.createElement('canvas');
      surface.width=520;surface.height=796;
      card=surface.getContext('2d');
      card.setTransform(2,0,0,2,-280,-636);
    }
    const h=s.host;
    const key=[hintIndex(t),atStart(s),ready(s),h?.pace,!!h?.poll,h?.pollSeconds,
      giftsActive(s),giftHeading(s),caption?.speaker,caption?.label,caption?.text].join('|');
    if (key!==cardKey) {
      card.clearRect(140,318,260,398);
      menu(card,s,t,caption);
      cardKey=key;
    }
    c.drawImage(card.canvas,140,318,260,398);
  }
  c.setTransform(2,0,0,2,0,0);
  let lastRound,lastTime;
  return (s,t,warmCaption)=>{
    if(s.round!==lastRound || t<lastTime) { slots.clear();cardKey=undefined; }
    lastRound=s.round;lastTime=t;
    if(s.photoUntil>s.now && s.album) {
      hintStart=undefined;
      if(lastPhoto!==s.album.round) {photoImage=portrait(s.album);lastPhoto=s.album.round;}
      paintAlbum(c,photoImage);
      paintShade(c,'photo');
      c.save();playSpace(c,photoCam);
      photoResult(c,s,t);
      c.restore();
      if(ready(s)&&t-s.album.at<.35) {
        c.fillStyle='rgba(255,255,255,'+clamp(1-(t-s.album.at)/.35)+')'; c.fillRect(0,0,W,H);
      }
      liveNotice(c,s);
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
    const travel=waiting?0:s.distance+Math.max(0,t-s.now)/LAP*(s.host?.paceFactor??1);
    c.save();playSpace(c);
    drawMenu(s,waiting&&ready(s)?warmCaption:null);
    if(waiting)drawTeam(c,startingLine(s),t,PACER_ROW/20,slots,paintRunner);
    else drawTeam(c,s,t,s.front+travel-s.distance,slots,paintRunner);
    c.restore();
    header(c,s,travel,t);
    liveNotice(c,s);
    forecast(c,s);
    drawCoach(c,s,t);
    if(s.source){
      const x=lowerRow.deskX,y=lowerRow.y+lowerRow.height+5;
      box(c,x,y,lowerRow.deskWidth,21,10,'#fffdf3ed');
      virtualStar(c,x+14,y+10.5,6);
      text(c,'星标为系统陪跑',x+65,y+10.5,11.5,91,'#563879');
    }
  };
}
