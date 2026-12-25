import {isCharmed,teamRules} from './race-course.mjs';
import {drawRide,rideExtents} from './rides.mjs';
import {trackBounds,clampTrackX,track,trackCenterY,isOnCampTrack,box,oval,clamp,ease,TAU,W} from './field.mjs';

function stroke(c,points,width,color){
  c.beginPath(); c.moveTo(...points[0]);
  for(const p of points.slice(1))p.length===2 ? c.lineTo(...p) : c.quadraticCurveTo(...p);
  c.strokeStyle=color; c.lineWidth=width; c.lineCap=c.lineJoin='round'; c.stroke();
}
function heart(c,x,y,size){
  c.save();c.translate(x,y);c.scale(size/20,size/20);
  c.beginPath();c.moveTo(0,9);c.bezierCurveTo(-20,-5,-6,-14,0,-6);
  c.bezierCurveTo(6,-14,20,-5,0,9);c.closePath();
  c.fillStyle='#ff4679';c.strokeStyle='#fffcfb';c.lineWidth=2;c.fill();c.stroke();
  oval(c,-4,-4,2,1.4,'#ffdce7',-.4);c.restore();
}

// A single heart links the gift sender to the opposite captain. Both ends
// track the actual runners, including through curved sections of the course.
export function drawCharm(c,s,group,t){
  for(const target of ['yi','bu']){
    const side=s.camps?.[target];
    if(!(side?.magicShow>0))continue;
    const actor=group.find(a=>a.p.id===side.magicBy && a.showingOff);
    if(!actor)continue;
    const {x,y,size,feature}=actor;
    const r=feature?actor.h:size*.49;
    c.save();
    c.translate(x,y+r*.67);
    oval(c,0,0,r*1.22,r*.46,'#fff7c166');
    c.strokeStyle='#ff4679';c.lineWidth=2;c.stroke();
    oval(c,0,0,r*1.04,r*.37,'#fff4eb55');
    c.strokeStyle='#fff6e0';c.lineWidth=1.2;c.stroke();
    c.restore();
    if(side.magicWindup>0){
      const captain=group.find(a=>a.p.camp===target && a.p.pacer);
      if(!captain)continue;
      const p=1-side.magicWindup/teamRules.magic.windup;
      for(let i=2;i>=0;i--){
        const u=ease((p-i*.066)/.97);
        if(u>0 && u<1)heart(c,x+(captain.x-x)*u,y+(captain.y-y)*u-39*Math.sin(Math.PI*u),27-7*i);
      }
    }else if(isCharmed(side)){
      for(const sign of [-1,1])heart(c,x+sign*(r+4),y-r*.62+Math.sin(t*6+sign)*3,11);
    }
  }
}

// Rides stay upright even on the turns. Both oval and rounded-square bands
// are symmetric and monotone away from the centre in each coordinate.
// Checking the far corner and the nearest point of the entire box therefore
// protects the inside edge too, even when it bows in between two corners.
function fitRide(a,shape,group,rides){
  const {half,h}=rides.get(a.p.id);
  const {x,y,p}=a;
  const cx=W/2,cy=trackCenterY;
  const sx=x<cx?-1:1,sy=y<cy?-1:1;
  let low=0,high=.86;
  for(let i=0;i<10;i++){
    const mid=(low+high)/2,dx=half*mid,dy=h*mid;
    if(isOnCampTrack(x+sx*dx,y+sy*dy,shape,p.camp,4) &&
       isOnCampTrack(clamp(cx,x-dx,x+dx),clamp(cy,y-dy,y+dy),shape,p.camp,4))low=mid;
    else high=mid;
  }
  // Adjacent cars share the available space symmetrically, independent of
  // gift order. Keep a passing jump or a seat change from erasing a ride.
  let scale=low;
  for(const b of group){
    if(a===b || p.camp!==b.p.camp)continue;
    const dx=Math.abs(x-b.x)-3,dy=Math.abs(y-b.y)-3;
    const other=rides.get(b.p.id);
    const limit=other
      ? Math.max(.05,dx/(half+other.half),dy/(h+other.h))
      : Math.max(.25,(dx-b.size*.46)/half,(dy-b.size*.56)/h);
    scale=Math.min(scale,limit);
  }
  return scale;
}

export function arrangeEffects(group,s,t,front){
  const byId=new Map(group.map(a=>[a.p.id,a]));
  const jets=[];
  const rides=new Map();
  for(const e of s.effects){
    if(e.at<=t && t<e.until && rideExtents[e.kind])rides.set(e.id,rideExtents[e.kind]);
  }
  for(const e of s.effects){
    if(t<e.at||t>=e.until)continue;
    const a=byId.get(e.id);
    if(!a)continue;
    const art=rideExtents[e.kind];
    if(art){
      const scale=fitRide(a,s.trackShape,group,rides)*(.91+.09*ease(Math.min(t-e.at,e.until-t)/.25));
      Object.assign(a,{feature:e.kind,high:true,scale,half:art.half*scale,h:art.h*scale});
    }else if(e.kind==='water'){
      // A paused spray keeps its sweep phase, but has no airborne targets.
      if(isCharmed(s.camps?.[e.targetCamp]) || a.charmed)continue;
      a.high=true;
      const point=track(front+.001,a.p.row,a.p.lane,s.trackShape), here=track(front,a.p.row,a.p.lane,s.trackShape);
      const tangent=Math.atan2(point.y-here.y,point.x-here.x);
      const targets=e.targets.map(id=>byId.get(id)).filter(q=>q && q.p.camp===e.targetCamp);
      if(!targets.length){
        const captain=group.find(q=>q.p.pacer&&q.p.camp===e.targetCamp);
        if(captain)targets.push(captain);
      }
      const elapsed=t-e.at,duration=e.until-e.at;
      const sweep=targets.some(q=>q.p.pacer)?targets.map(q=>q.p.id):e.sweep||e.targets;
      const spacing=(duration-1.40)/Math.max(1,sweep.length-1);
      const shots=targets.map(q=>({q,start:.06+spacing*sweep.indexOf(q.p.id)}));
      jets.push({a,targets,shots,elapsed,tangent,duration,spacing});
      for(const {q,start} of shots){
        const i=sweep.indexOf(q.p.id);
        const phase=clamp((elapsed-start-.16)/1.13),arc=4*phase*(1-phase);
        if(phase<=0||phase>=1||q.feature||q.p.pacer||q.stoppedAt!=null)continue;
        const ahead=track(front-.006*arc,q.p.row,q.p.lane,s.trackShape);
        q.shadow=[q.x,q.y];
        q.x=clampTrackX(q.x+ahead.x-track(front,q.p.row,q.p.lane,s.trackShape).x,26);
        q.y=Math.max(trackBounds.roadTop+22,q.y-(13+i%3*4)*arc);
        q.tilt=(i%2?-1:1)*arc*.32;
      }
    }
  }
  // Apply exactly one hop after gift choreography. Gifts always take precedence.
  const jump=s.jump;
  if(jump && t>=jump.at && t<jump.until){
    const a=byId.get(jump.id);
    if(a && !a.charmed && !a.showingOff && a.stoppedAt==null && !a.feature && !a.shadow && !a.p.mate && !a.isLeader &&
       !(a.p.giant>t) && (a.pose==='run'||a.pose==='stand') &&
       !s.effects.some(e=>e.at<=t && e.until>t && (e.id===a.p.id || e.targets?.includes(a.p.id)))){
      const u=clamp((t-jump.at)/(jump.until-jump.at));
      const air=clamp((u-.105)/.76);
      const arc=4*air*(1-air);
      const bend=Math.sin(Math.PI*clamp(u/.105))+Math.sin(Math.PI*clamp((u-.865)/.135));
      const start=a.y, x=a.x;
      const inset=ease((Math.abs(x-W/2)-136)/32);
      // The outer bend moved up with the infield. Reserve room for the
      // captain badge without pinning a jumper to the old finish line.
      const floor=trackBounds.roadTop-7+(a.p.pacer?16:0)+a.size*.55;
      const lower=ease((start-675)/56)*(1-inset);
      const maxRise=Math.min(70,Math.max(0,start-floor),70-lower*clamp(70-(start-719-a.size*.45),0,70));
      a.shadow=[x,start];a.hop={arc,bend,air};
      a.y=start-maxRise*arc+3*bend;
      a.pose='jump';a.high=true;
      a.tilt=(a.dir||1)*.15*Math.sin(air*TAU);
    }
  }
  return jets;
}

// The two short trails follow the body. The expanding puff stays at its feet.
export function drawHop(c,a){
  const {arc,bend}=a.hop;
  const {x,y,size}=a;
  c.save();
  if(arc>.04){
    c.globalAlpha=Math.min(1,arc*1.8);
    for(const side of [-1,1]){
      const sx=x+side*size*.38, sy=y+size*.34;
      stroke(c,[[sx,sy],[sx+side*3,sy+5],[sx+side*4,sy+7+8*arc]],2.2,'#fffce9');
      stroke(c,[[sx+side*4,sy-5],[sx+side*7,sy+1]],1.9,'#ffd452');
    }
  }
  if(bend>.005){
    c.globalAlpha=bend*.93;
    const feet=a.shadow[1]+size*.43;
    for(const side of [-1,1]){
      const spread=side*(size*.32+5*bend);
      oval(c,x+spread,feet-2,5,3.3,'#fffbe3');
      oval(c,x+spread+6*side,feet-6,2.8,2.3,'#fffbe3');
    }
  }
  c.restore();
}

export function drawLink(c,a,b,t){
  const x=a.x,y=a.y+7,X=b.x,Y=b.y+7;
  if(Math.hypot(X-x,Y-y)>90)return;
  const m=(x+X)/2,n=(y+Y)/2+1.5*Math.sin(t*7);
  const arms=[[x,y],[m,n],[X,Y]];
  stroke(c,arms,6.3,'#78381e');stroke(c,arms,4.1,'#ffd7b7');
  heart(c,m,n-1,14+Math.sin(t*5)*1.8);
}

export function drawFeature(c,a,t){
  const {x,y,dir,p,feature}=a;
  drawRide(c,feature,x,y,dir,p.white,t,a.scale);
}

function jet(c,x,y,X,Y,phase,t,life){
  const u=clamp(phase/.17), endX=x+(X-x)*u,endY=y+(Y-y)*u;
  const mid=[(x+endX)/2,(y+endY)/2-16];
  const curve=[[x,y],[...mid,endX,endY]];
  c.save();c.globalAlpha*=ease((life-phase)/.18);
  stroke(c,curve,8.7,'#0879b6');stroke(c,curve,6.5,'#3acfff');stroke(c,curve,2.6,'#d9ffff');
  for(let j=0;j<8;j++){
    const ang=j*TAU/8+t*3,r=5+((j*7+t*80)%20);
    const px=endX+Math.cos(ang)*r,py=endY+Math.sin(ang)*r;
    oval(c,px,py,4.5,2.3,'#168ac5',ang);oval(c,px,py-.6,3.7,1.7,'#9dfbff',ang);
  }
  c.restore();
}

export function drawJets(c,jets,t){
  for(const {a,shots,elapsed,tangent,duration,spacing} of jets){
    const x=clampTrackX(a.x,36),y=a.y+7;
    const active=shots.filter(({start})=>start<=elapsed && elapsed-start<Math.min(1.14,spacing+.23));
    const focus=active.at(-1)?.q??shots.find(shot=>shot.start>elapsed)?.q??shots.at(-1)?.q;
    const angle=focus?Math.atan2(focus.y-y,focus.x-x):tangent+Math.sin(elapsed*5)*.32;
    const dx=Math.cos(angle),dy=Math.sin(angle);
    c.save();c.globalAlpha=ease(elapsed/.09)*ease((duration-elapsed)/.38);
    const oX=x+23*dx,oY=y+23*dy;
    for(const {q,start} of active)jet(c,oX,oY,q.x,q.y,elapsed-start,t,Math.min(1.14,spacing+.23));
    if(!active.length && elapsed>.08){
      jet(c,oX,oY,focus?.x??clampTrackX(x+80*dx,24),focus?.y??clamp(y+80*dy,trackBounds.roadTop+11,trackBounds.roadBottom-18),elapsed,t,duration);
    }
    c.translate(x+dx*14,y+dy*14);c.rotate(angle);if(dx<0)c.scale(1,-1);
    box(c,-6,-2,8,15,3,'#ff9a41','#632c22',1.4);
    box(c,-11,-6,27,12,4,'#00bfdd','#123c67',1.5);
    box(c,-7,-10,15,8,4,'#fff795','#63322b',1.3);
    box(c,11,-5,8,10,2,'#ff973b','#763525',1.3);
    stroke(c,[[-7,-2],[5,-2]],1.6,'#a1f7ff');
    c.restore();
  }
}
