import {clamp,oval,box,text,track,TAU} from './field.mjs';
import {isCharmed,teamRules} from './race-course.mjs';
import {campLane,RACE_LAPS} from './game.mjs';
import {campStyle} from './nametags.mjs';

// Use the course path, not the sprite's facing direction. On the verticals
// the bears face the camera, while the ribbons still need to travel north/south.
export function sprintRibbon(c,a,t,front,shape){
  const side=campStyle[a.p.camp];
  if(!side||a.boostAngle==null||a.feature)return;
  const lane=campLane(a.p.camp);
  const at=(distance,l=lane)=>track(front,a.p.row+distance,l,shape);
  c.save();
  c.lineCap='round';c.lineJoin='round';
  c.beginPath();
  for(let i=0;i<=32;i++){
    const p=at(i*.12);
    if(i===0)c.moveTo(p.x,p.y);
    else c.lineTo(p.x,p.y);
  }
  c.strokeStyle=side.rim+'78';c.lineWidth=29;c.stroke();
  c.strokeStyle=side.bright+'ab';c.lineWidth=19;c.stroke();
  // Flowing white streaks down both edges. Sample short segments so no
  // stroke cuts across an adjacent lane on the tight inside corners.
  for(const edge of [-.33,.33]){
    c.beginPath();
    for(let i=0;i<7;i++){
      const u=(i/7+t*.67+(edge>0?.07:0))%1;
      const start=at(u*3.7,lane+edge),end=at(u*3.7+.19,lane+edge);
      c.moveTo(start.x,start.y);c.lineTo(end.x,end.y);
    }
    c.lineWidth=2;c.strokeStyle='#fffdf6e0';c.stroke();
  }
  for(let i=0;i<6;i++){
    const u=(i/6+t*.64)%1,distance=.24+u*3.4;
    const p=at(distance),q=at(distance+.08);
    c.save();
    c.translate(p.x,p.y);
    c.rotate(distance<.36?a.boostAngle:Math.atan2(p.y-q.y,p.x-q.x));
    c.globalAlpha=Math.min(1,(1-u)*3);
    c.beginPath();c.moveTo(-6,-9);c.lineTo(2,0);c.lineTo(-6,9);
    c.strokeStyle=side.ink+'9a';c.lineWidth=7.5;c.stroke();
    c.strokeStyle=i%2?'#fff9ed':'#ffe54d';c.lineWidth=4.5;c.stroke();
    c.restore();
  }
  c.restore();
}

export function teamDisc(c,a,t){
  const {p,size,shadow}=a,side=campStyle[p.camp];
  if(!side||a.feature||a.isLeader)return;
  const x=shadow?.[0]??a.x,y=(shadow?.[1]??a.y)+size*.46;
  const boosted=a.strideTime!=null;
  const r=Math.min(25,size*(p.pacer?.51:.41));
  oval(c,x,y,r,r*.29,side.rim);
  c.strokeStyle=boosted?'#ffe74b':'#fffbed';
  c.lineWidth=boosted?2.3:p.pacer?1.8:1.1;c.stroke();
  if(!boosted||!p.pacer)return;
  // A short expanding ring and two sparks on the ground under the captain.
  const u=(t*1.85)%1;
  c.save();
  c.globalAlpha=1-u;
  c.beginPath();c.ellipse(x,y,r+u*12,(r+u*12)*.31,0,0,TAU);
  c.lineWidth=2.8;c.strokeStyle='#fff5a7';c.stroke();
  c.restore();
  for(const sign of [-1,1]){
    const v=(u+(sign>0?.5:0))%1;
    const dx=x+sign*(r+v*6),dy=y-10-v*28;
    const len=1+Math.sin(v*Math.PI)*5;
    oval(c,dx,dy,len*.34,len,'#fff5a3');
    oval(c,dx,dy,len*.9,len*.28,'#ffffff');
  }
}

export function captainBadge(c,a,top,view,obstacles,zoom=1){
  const {p}=a,side=campStyle[p.white?'yi':'bu'];
  const active=a.boostAngle!=null;
  // A tight inner turn can put a follower's face immediately above the
  // captain. Slide the label just far enough to clear that face.
  const centre=clamp(a.x,view.left+30,view.right-30);
  const y=clamp(top-14,view.top+13,view.bottom-16);
  let x=centre;
  for(const o of obstacles){
    if(o.weight<20 || !o.weight || Math.abs(o.y-y)>=o.h/2+12)continue;
    const gap=o.w/2+30;
    if(Math.abs(o.x-x)>=gap)continue;
    const shifted=o.x+(o.x<x?gap:-gap);
    x=clamp(shifted,Math.max(view.left+30,centre-21),Math.min(view.right-30,centre+21));
  }
  // Keep moving name tags clear of the white rim and pointer.
  obstacles.push({x,y,w:62,h:29,weight:28});
  box(c,x-28,y-11,56,22,8,active?side.ink:side.rim,active?'#ffe65b':'#fffdfa',2,2);
  c.save();c.translate(x,y);
  const tip=clamp(a.x-x,-18,18);
  c.beginPath();c.moveTo(tip-5,10);c.lineTo(tip,15);c.lineTo(tip+5,10);
  c.fillStyle=active?side.ink:side.rim;c.fill();
  c.strokeStyle=active?'#ffe65b':'#fffdfa';c.lineWidth=2;c.lineJoin='round';c.stroke();
  c.translate(4,0);
  if(active){
    c.beginPath();c.moveTo(-23,-8);c.lineTo(-17,-8);c.lineTo(-21,-2);
    c.lineTo(-16,-2);c.lineTo(-26,9);c.lineTo(-23,2);c.lineTo(-28,2);
    c.closePath();c.fillStyle='#ffea5b';c.fill();
  }else{
    oval(c,-22,2,4.8,3.6,'white');
    for(const i of [-1.5,-.5,.5,1.5])oval(c,-22+i*3.3,Math.abs(i)*2-6,1.42,2,'white',i*.26);
  }
  c.restore();
  text(c,p.name,x+7,y,clamp(16/Math.sqrt(zoom),15.8,18),36,'white',900);
  return {x,y,dir:a.dir};
}

// Local artwork only. A turn belongs to one captain and uses unpaused
// race time, so opening a preview never posts a message or requests speech.
const cheers={
  even:['一起冲呀！','跟紧我！','冲到前面！','加油加油！','小步快跑！','咱们能行！','向前冲！','齐心跑呀！'],
  ahead:['稳住呀！','守住领先！','保持节奏！','别松劲！','再拉开点！','继续冲！'],
  behind:['追上去！','争取反超！','一起追呀！','别掉队！','再加把劲！','快跟上！'],
  boost:['冲起来！','跟我加速！','乘风冲呀！','快跑快跑！'],
  slow:['稳住脚步！','站稳再冲！','别慌加油！'],
  finish:['向终点冲！','最后一圈！','全力冲呀！','终点见！','一鼓作气！']
};
function cheerText(s,key,turn){
  const {lead}=s.camps,team=s.camps[key];
  const mood=s.distance>=RACE_LAPS-1?'finish':team.water?'slow':
    team.boost||team.ride||team.nitro?'boost':!lead?'even':lead===key?'ahead':'behind';
  const pool=cheers[mood];
  return pool[(Math.floor(turn/2)+(key==='bu'?3:0)+(s.round??1)-1)%pool.length];
}

// Locate the speech tail on the badge, leaving every name and runner in
// place. Candidate dimensions are in screen pixels even at maximum zoom-out.
function bubbleSpot({a,badge},view,zoom,{placed,obstacles,scale},width,preferred){
  const {x,y}=badge;
  const dx=28*zoom+10+width/2,dy=11*zoom+24;
  const headX=(a.x-x)*zoom,headY=(a.y-a.size*.1-y)*zoom;
  const edgeX=a.size*.45*zoom+9+width/2;
  // A small offset below the captain clears the infield sign on either straight.
  const below=(a.y+a.size*.5-y)*zoom+24;
  const slots=[[0,-dy,0],[width*.42,-dy,0],[-width*.42,-dy,0],
    [dx,0,1],[-dx,0,-1],[headX+edgeX,headY,1],[headX-edgeX,headY,-1],
    [headX,below,2],[headX+6,below,2],[headX-6,below,2]];
  const left=(view.left-x)*zoom+width/2+3,right=(view.right-x)*zoom-width/2-3;
  const top=(view.top-y)*zoom+17,bottom=(view.bottom-y)*zoom-17;
  for(const slot of preferred==null?slots.keys():[preferred]){
    const [ox,oy,side]=slots[slot];
    if(oy<top||oy>bottom)continue;
    const cx=clamp(ox,left,right);
    const vertical=side===0||side===2;
    const aim=side===2?headX:clamp(cx,-17*zoom,17*zoom);
    if(vertical?Math.abs(cx-aim)>width/2-12:cx!==ox)continue;
    const collision=o=>Math.abs((o.x*scale-x)*zoom-cx)<(width+o.w*scale*zoom)/2+3 &&
      Math.abs((o.y*scale-y)*zoom-oy)<(28+o.h*scale*zoom)/2+3;
    if(placed.some(collision)||obstacles.some(collision))continue;
    return {slot,cx,cy:oy,tx:vertical?aim:cx-side*width/2,ty:vertical?oy+(side?-14:14):oy,side};
  }
}

// Lock the sentence for each brief call. After the initial pop-in, retire
// it early on a crowded bend rather than darting repeatedly between names.
const activeCheers=new WeakMap();
export function drawCaptainCheer(c,s,captains,view,zoom,labels){
  if(!s.camps?.yi||!s.camps.bu||s.camps.finished)return;
  const {yi,bu}=s.camps;
  const caught=isCharmed(yi)&&(!isCharmed(bu)||yi.magicOrder>bu.magicOrder)?'yi':isCharmed(bu)?'bu':null;
  const turn=Math.floor((s.elapsed-1.2)/7.6);
  const key=caught??((turn+(s.round??1))%2?'yi':'bu');
  const lane=s.camps[key];
  const age=caught?teamRules.magic.seconds-lane.magic:s.elapsed-1.2-turn*7.6;
  if(!caught && (s.elapsed<1.2 || age>=3 || lane.banana>0))return;
  const captain=captains.find(({a})=>a.p.camp===key);
  if(!captain)return;
  let call=activeCheers.get(c);
  if(!call||call.round!==s.round||call.turn!==turn||call.caught!==caught){
    const line=caught?'看呆啦！':cheerText(s,key,turn),font=zoom<.68?14:16;
    call={turn,caught,round:s.round,line,font,width:line.length*font+18};
    activeCheers.set(c,call);
  }
  if(call.done)return;
  let spot=bubbleSpot(captain,view,zoom,labels,call.width,call.slot);
  if(!spot && call.slot!=null && age<1.2)spot=bubbleSpot(captain,view,zoom,labels,call.width);
  if(!spot && call.slot==null){
    // A short chant can still fit in the gap between two parallel lanes.
    call.line=caught?'哇！':['加油！','冲呀！','跟上！','快跑！'][turn%4];
    call.font=13;
    call.width=51;
    spot=bubbleSpot(captain,view,zoom,labels,call.width);
  }
  if(!spot){
    if(call.slot!=null)call.done=true;
    return;
  }
  call.slot=spot.slot;
  const {line,font,width}=call,anchor=captain.badge;
  const {cx,cy,side,tx,ty}=spot,team=campStyle[key],paper='#fffef6';
  c.save();c.translate(anchor.x,anchor.y);c.scale(1/zoom,1/zoom);
  c.globalAlpha=clamp(Math.min(age/.16,(caught?lane.magic:3-age)/.25));
  box(c,cx-width/2,cy-14,width,28,13,paper,team.rim,2,2);
  c.save();c.translate(tx,ty);
  c.rotate(side*Math.PI/2);
  c.beginPath();c.moveTo(-5,-1);c.lineTo(0,6);c.lineTo(5,-1);
  c.fillStyle=paper;c.fill();c.strokeStyle=team.rim;c.lineWidth=2;c.lineJoin='round';c.stroke();
  c.restore();
  text(c,line,cx,cy,font,width-14,team.ink,900);
  c.restore();
}
