import {clamp,oval,box,text,track,TAU} from './field.mjs';
import {campLane} from './game.mjs';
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

export function captainBadge(c,a,top,view,obstacles){
  const {p}=a,side=campStyle[p.white?'yi':'bu'];
  const active=a.boostAngle!=null;
  // A tight inner turn can put a follower's face immediately above the
  // captain. Slide the label just far enough to clear that face.
  const centre=clamp(a.x,view.left+34,view.right-34);
  const y=clamp(top-14,view.top+13,view.bottom-16);
  let x=centre;
  for(const o of obstacles){
    if(o.weight<20 || !o.weight || Math.abs(o.y-y)>=o.h/2+12)continue;
    const gap=o.w/2+34;
    if(Math.abs(o.x-x)>=gap)continue;
    const shifted=o.x+(o.x<x?gap:-gap);
    x=clamp(shifted,Math.max(view.left+34,centre-24),Math.min(view.right-34,centre+24));
  }
  // Keep moving name tags clear of the white rim and pointer.
  obstacles.push({x,y,w:72,h:29,weight:28});
  box(c,x-32,y-11,64,22,8,active?side.ink:side.rim,active?'#ffe65b':'#fffdfa',2,2);
  c.save();c.translate(x,y);
  const tip=clamp(a.x-x,-23,23);
  c.beginPath();c.moveTo(tip-5,10);c.lineTo(tip,15);c.lineTo(tip+5,10);
  c.fillStyle=active?side.ink:side.rim;c.fill();
  c.strokeStyle=active?'#ffe65b':'#fffdfa';c.lineWidth=2;c.lineJoin='round';c.stroke();
  if(active){
    c.beginPath();c.moveTo(-23,-8);c.lineTo(-17,-8);c.lineTo(-21,-2);
    c.lineTo(-16,-2);c.lineTo(-26,9);c.lineTo(-23,2);c.lineTo(-28,2);
    c.closePath();c.fillStyle='#ffea5b';c.fill();
  }else{
    oval(c,-22,2,4.8,3.6,'white');
    for(const i of [-1.5,-.5,.5,1.5])oval(c,-22+i*3.3,Math.abs(i)*2-6,1.42,2,'white',i*.26);
  }
  c.restore();
  text(c,p.camp?side.label:p.name,x+7,y,15.3,46,'white',900);
  return {x,y,dir:a.dir};
}
