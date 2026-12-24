// All lane artwork is painted in track space, underneath names and runners.
// A lane owns the animation even when its original sender has switched sides.
import {trackBounds,track,clipCampTrack,laneRail,box,oval,clamp,mix,ease,TAU} from './field.mjs';
import {campLane,LAP_METERS,RACE_LAPS} from './game.mjs';
import {BANANA_FLIGHT,isCharmed} from './race-course.mjs';

function line(c,stroke,width){
  c.strokeStyle=stroke;c.lineWidth=width;c.stroke();
}

function star(c,x,y,r,colour){
  c.beginPath();
  for(let i=0;i<8;i++){
    const a=i*TAU/8,size=i%2?r*.29:r;
    c.lineTo(x+Math.sin(a)*size,y+Math.cos(a)*size);
  }
  c.closePath();c.fillStyle=colour;c.fill();
}

function cloud(c,x,y,k){
  c.save();c.translate(x,y);c.scale(k,k);
  c.beginPath();
  c.moveTo(-23,6);c.quadraticCurveTo(-18,5,-15,0);
  c.bezierCurveTo(-13,-5,-9,-6,-5,-4);
  c.bezierCurveTo(0,-17,16,-12,13,0);
  c.bezierCurveTo(22,-2,23,7,15,7);
  c.closePath();c.fillStyle='#fff1a4c7';c.fill();line(c,'#b75b14b5',1.5);
  c.beginPath();c.moveTo(-12,3);c.lineTo(4,3);
  c.bezierCurveTo(12,3,8,-7,4,-4);line(c,'#d68425',1.6);
  c.restore();
}

// A gold dragon weaves along the lane beside the pack, without crossing
// the centre divider. The head follows the tangent through either bend.
function dragon(c,u,lane,shape,t){
  const body=[];
  c.beginPath();
  for(let i=0;i<=40;i++){
    const p=track(u-i*.0021,0,lane+.32+Math.sin(t*4+i*.23)*.105,shape);
    body.push(p);c.lineTo(p.x,p.y);
  }
  line(c,'#b04712',14);line(c,'#ffb229',11);line(c,'#ffed7b',5);
  for(let i=4;i<40;i+=3){
    const {x,y}=body[i];
    oval(c,x,y,2.2,2.2,'#ffffcb');
  }
  const p=body[0],q=body[2];
  c.save();c.translate(p.x,p.y);c.rotate(Math.atan2(p.y-q.y,p.x-q.x));c.scale(.82,.82);
  for(const sign of [-1,1]){
    c.save();c.scale(1,sign);
    c.beginPath();c.moveTo(-4,6);c.lineTo(-12,16);c.lineTo(-19,16);
    c.moveTo(-12,16);c.lineTo(-13,20);
    line(c,'#a64812',5);line(c,'#fff8bf',2.6);
    c.beginPath();c.moveTo(-3,6);c.lineTo(-20,13);c.lineTo(-14,4);
    c.fillStyle='#fb6724';c.fill();line(c,'#ae3d0a',1.4);
    c.restore();
  }
  oval(c,0,0,13,13,'#ffca33');line(c,'#b84912',2);
  oval(c,10,0,10,8,'#ffea8f');line(c,'#ad4a11',1.6);
  for(const sign of [-1,1]){
    oval(c,3,sign*8,3.4,3.4,'#fffcea');
    oval(c,4,sign*8,2.1,2.4,'#4e2317');
    oval(c,16,sign*3,1.5,1.5,'#c65b19');
    c.beginPath();c.moveTo(13,sign*6);
    c.bezierCurveTo(25,sign*14,13,sign*21,5,sign*(18+Math.sin(t*6)*2));
    line(c,'#c86617',3);line(c,'#fffbb4',1.5);
  }
  star(c,-4,0,5,'#fff9b5');
  c.restore();
}

function arrows(c,u,lane,shape,t){
  const p=track(u,0,lane,shape),q=track(u+.001,0,lane,shape);
  c.save();c.translate(p.x,p.y);c.rotate(Math.atan2(q.y-p.y,q.x-p.x));
  for(const i of [-1,1]){
    c.beginPath();c.moveTo(i*5-4,-12);c.lineTo(i*5+5,0);c.lineTo(i*5-4,12);
    line(c,'#663cc797',8);line(c,i<0?'#70feff':'#fda2ff',4.5);line(c,'#fff9fb',1.2);
  }
  star(c,13,-18,5+2*Math.sin(t*6+u*25),'#fff');
  c.restore();
}

// Moving ceremonial standards on the red carpet, or twin comets running
// down opposite edges of the violet speedway. All paths follow the bend.
function standard(c,p,t){
  c.save();c.translate(p.x,p.y);c.rotate(.11*Math.sin(5*t));
  c.beginPath();c.moveTo(-9,12);c.lineTo(-9,-14);c.lineTo(11,-14);
  line(c,'#a63e0d',4);line(c,'#ffe681',2);
  c.beginPath();c.moveTo(-7,-12);c.lineTo(9,-12);
  c.lineTo(9,6);c.lineTo(1+2*Math.sin(7*t),13);c.lineTo(-7,6);c.closePath();
  c.fillStyle='#b11924';c.fill();line(c,'#ffe372',1.5);
  star(c,1,-2,6,'#ffec85');
  oval(c,-9,-15,2.8,2.8,'#fff4bd');c.restore();
}
function comet(c,u,lane,shape,sign,t){
  let last;
  for(let i=0;i<=10;i++){
    const k=i/10,p=track(u-.031*k,0,lane+sign*(.417+.08*Math.sin(5*k+t*4)),shape);
    if(!i){
      star(c,p.x,p.y,10+Math.sin(8*t)*2,'#ffffff');
    }else{
      c.beginPath();c.moveTo(last.x,last.y);c.lineTo(p.x,p.y);
      line(c,sign<0?'#02eaffb0':'#ff67e699',12-9*k);
      line(c,'#fffaff',5-4*k);
    }
    last=p;
  }
}

function nitroLane(c,u,lane,shape,t){
  // A pair of aqua pulses converges towards the front of the peloton.
  for(const sign of [-1,1]){
    laneRail(c,lane+sign*.53,shape);
    line(c,'#13558b80',12);line(c,'#15ecd9',6);line(c,'#cafff7',2);
  }
  for(let i=0;i<6;i++){
    const phase=(i/6+t*.72)%1;
    const v=u-.30+phase*.44;
    const p=track(v,0,lane,shape),q=track(v+.001,0,lane,shape);
    c.save();c.translate(p.x,p.y);c.rotate(Math.atan2(q.y-p.y,q.x-p.x));
    c.globalAlpha*=Math.sin(phase*Math.PI);
    for(const sign of [-1,1]){
      c.beginPath();c.moveTo(-9,sign*33);c.lineTo(4,sign*18);c.lineTo(4,sign*10);
      line(c,'#053e7a',9);line(c,'#34f8ed',6);line(c,'#fffec2',2.5);
    }
    c.restore();
  }
}

// Hearts pulse in place along the edges, leaving the middle clear for
// the runners. Anchor them to the stopped team rather than the camera.
function charmLane(c,u,lane,shape,t){
  laneRail(c,lane,shape);
  line(c,'#ff86b64d',98);
  for(const sign of [-1,1]){
    laneRail(c,lane+sign*.62,shape);
    line(c,'#f0378b80',11);line(c,'#ffe3ee',3);
  }
  for(let i=0;i<18;i++){
    const heart=track(u+i/18-.012,0,lane+(i%2?.39:-.39),shape);
    const pulse=Math.sin(6*t+i*2),beat=.9+.12*pulse;
    c.save();c.translate(heart.x,heart.y);c.scale(beat,beat);
    oval(c,0,0,21,21,'#fff0f34d');
    oval(c,0,0,16,16,'#fff9db80');
    c.beginPath();c.moveTo(0,12);
    c.bezierCurveTo(-25,-3,-8,-19,0,-8);
    c.bezierCurveTo(8,-19,25,-3,0,12);c.closePath();
    line(c,'#bd255c',5);line(c,'#fff5db',3.5);
    c.fillStyle='#ff396f';c.fill();
    oval(c,-6,-5,3,1.8,'#fff6e8',-.6);
    star(c,14,-12,5-2*pulse,'#fffbe0');
    c.restore();
  }
}

export function drawRaceLanes(c,s,t){
  if(s.lobby||!s.camps)return;
  const shape=s.trackShape,sprint=s.distance>=RACE_LAPS-5,last=s.distance>=RACE_LAPS-1;
  for(const camp of ['yi','bu']){
    const a=s.camps[camp],lane=campLane(camp);
    if(!a)continue;
    const charmed=isCharmed(a);
    if(!(a.ride||a.nitro||a.water||a.banana||charmed||sprint))continue;
    c.save();clipCampTrack(c,camp,shape);c.lineCap=c.lineJoin='round';
    const royal=a.theme==='emperor',u=a.meters/LAP_METERS;
    if(charmed){
      charmLane(c,u,lane,shape,t);
      c.restore();
      continue;
    }
    if(a.ride){
      // Keep the pink/blue team colour visible through the gilding.
      c.fillStyle=royal?'#f561118c':'#3721a5a8';c.fillRect(trackBounds.left,trackBounds.top,trackBounds.width,trackBounds.height);
      for(const sign of [-1,1]){
        laneRail(c,lane+sign*.61,shape);
        line(c,royal?'#e79421':'#653be8',10);
        line(c,royal?'#ffec64':sign<0?'#84ffff':'#ff90f4',5);
        line(c,royal?'#fff9cb':'#fffcff',1.8);
      }
    }
    // A stopped lane retains its livery, without moving speed marks.
    if(a.ride && !a.banana){
      for(let i=0;i<12;i++){
        const v=i/12+t*.022;
        if(royal){
          const p=track(v,0,lane+(i%2?.31:-.31),shape);
          if(i%3===0)standard(c,p,t+i);
          else cloud(c,p.x,p.y,i%2?.83:.68);
        }else arrows(c,v,lane,shape,t);
        const b=track(v+.035,0,lane+Math.cos(i*7.2)*.4,shape);
        star(c,b.x,b.y,4+Math.sin(i+t*4)*2,royal?'#fffad2':'#94fcff');
      }
      if(royal){
        // With a close camera the road ahead can be entirely off-screen.
        // Pass the formation every six seconds, even on very long straights.
        const head=u+.049+.058*Math.sin(t*1.62);
        dragon(c,head,lane,shape,t);
        dragon(c,u-.16+t/6,lane,shape,t);
      }else{
        for(const sign of [-1,1])comet(c,u-.25+((t*.62+(sign<0?.5:0))%1)*.39,lane,shape,sign,t);
      }
    }
    if(a.nitro && !a.banana)nitroLane(c,u,lane,shape,t);
    if(!a.banana && (a.nitro || sprint)){
      const n=a.nitro?22:last?16:10;
      c.beginPath();
      for(let i=0;i<n;i++){
        const v=i/n+t*(a.nitro?.105:last?.074:.055);
        const l=lane+(i%2?1:-1)*(.42+.066*(i%4));
        const p=track(v,0,l,shape),q=track(v+.009+.003*(i%3),0,l,shape);
        c.moveTo(p.x,p.y);c.lineTo(q.x,q.y);
      }
      if(a.nitro)line(c,'#00baf9cc',7);
      line(c,a.nitro?'#ecffff':last?'#fff7b8e8':'#fffbea94',a.nitro?3:2);
    }
    if(a.water||a.banana){
      const wet=a.water>0 && !a.banana;
      for(let i=0;i<10;i++){
        const v=i/10,l=lane+.35*Math.sin(8*i),p=track(v,0,l,shape);
        if(wet){
          const k=(t*1.3+i*.73)%1;
          oval(c,p.x,p.y,20,8,'#39c7f4bd');
          oval(c,p.x,p.y,5+14*k,2+5*k,'#a8fdff80');line(c,'#e9ffffdf',1.6);
          oval(c,p.x+9,p.y-6-k*11,2.5,3,'#d8ffff');
        }else{
          const q=track(v+.014,0,l,shape);
          c.beginPath();
          for(const off of [-3,3]){
            c.moveTo(p.x+off,p.y-off);c.lineTo(q.x+off,q.y-off);
          }
          line(c,'#9f661fab',4);line(c,'#ffed77',2);
        }
      }
    }
    c.restore();
  }
}

// Render the wakes behind *all* runners. Screen-facing bear sprites stay
// upright on vertical straights, so use the road tangent for the jets.
export function drawPowerTrails(c,s,group,front,t){
  if(!s.camps)return;
  for(const camp of ['yi','bu']){
    const side=s.camps[camp];
    if(!(side?.nitro || side?.ride) || side.banana>0 || isCharmed(side))continue;
    c.save();clipCampTrack(c,camp,s.trackShape);
    c.lineCap=c.lineJoin='round';
    for(const a of group){
      const {p,x,y,feature}=a;
      if(p.camp!==camp || a.pose!=='run')continue;
      const jet=p.nitroUntil>t,royal=feature==='emperor',car=feature==='tycoon';
      const boost=s.camps[camp].nitro>0;
      if(!(jet||royal||car||boost))continue;
      const strength=jet||car||royal?1:p.pacer?.62:.34;
      const radius=car||royal?18:jet?12:8;
      const tail=car?.046:royal?.032:jet?.035:.014;
      const ink=royal?'#ffac0e':car?'#bb5bff':'#00d2ea';
      const hot=royal?'#fff590':car?'#77ffff':'#97fff5';
      const floor=y+(a.h??a.size*.42)*.78;
      for(const sign of [-1,1]){
        const lane=p.lane+sign*radius/72;
        const q=track(front,p.row,lane,s.trackShape);
        const mid=track(front,p.row,p.lane,s.trackShape);
        const x0=x+q.x-mid.x,y0=floor+q.y-mid.y;
        const length=tail*(1+.09*Math.sin(t*20+sign));
        c.beginPath();c.moveTo(x0,y0);
        for(let i=1;i<=5;i++){
          const b=track(front-length*i/5,p.row,lane,s.trackShape);
          c.lineTo(x0+b.x-q.x,y0+b.y-q.y);
        }
        line(c,ink+'64',strength*16);line(c,ink+'ca',strength*9);
        line(c,hot,strength*5);line(c,'#ffffff',strength*2);
        if(strength<1)continue;
        for(let i=0;i<5;i++){
          const k=(i/5+t*1.5)%1;
          const b=track(front-tail*(.4+k),p.row,lane+Math.sin(i*31)*k*.16,s.trackShape);
          star(c,x0+b.x-q.x,y0+b.y-q.y,(1-k)*5+1,i%2?'#ffffff':hot);
        }
      }
      const entry=s.entrances?.find(e=>e.id===p.id && e.camp===camp);
      if(!entry)continue;
      const age=t-entry.at;
      if(age<0||age>1.35)continue;
      c.save();c.translate(x,floor);
      for(const delay of [0,.35]){
        const k=ease(age-delay);
        if(!(k>0 && k<1))continue;
        c.globalAlpha=1-k;
        oval(c,0,0,12+65*k,6+27*k,ink+'66');line(c,hot,4);
        for(let j=0;j<10;j++){
          const ang=TAU*j/10;
          star(c,(15+54*k)*Math.cos(ang),(12+47*k)*Math.sin(ang)-k*36,3+3*k,'#fff9bf');
        }
      }
      c.restore();
    }
    c.restore();
  }
}

export function drawNitro(c,a,t){
  if(a.charmed||a.feature||a.pose!=='run'||!(a.p.nitroUntil>t))return;
  c.save();c.translate(a.x,a.y);const size=Math.min(a.size,49);c.scale(size/36,size/36);
  for(const sign of [-1,1]){
    const k=3*Math.cos(t*24+sign);
    c.save();c.translate(sign*14,1);c.rotate(-sign*.23);
    for(const [w,h,fill] of [[5,29+k,'#127bd3'],[3.8,26+k,'#29ffe3'],[2.5,21+k*.8,'#ffffbe']]){
      c.beginPath();c.moveTo(-w,10);c.quadraticCurveTo(-w,17,0,h);
      c.quadraticCurveTo(w,17,w,10);c.fillStyle=fill;c.fill();
    }
    box(c,-4.5,8,9,4,1,'#152f66','#aeffff',1);
    box(c,-4.2,-6,8.4,15,3,'#46cef6','#143d70',1.6);
    box(c,-3.4,-3,6.8,5,1,'#0a5491');box(c,-3,-2,6,3,1,'#fff291');
    oval(c,-1,-4.5,1.7,.8,'white');c.restore();
  }
  c.restore();
}

// Resolve moving endpoints each frame. If the intended target changes
// teams, land on the opposing track by its captain instead.
export function drawPeels(c,s,group,t,icon){
  for(const e of s.effects){
    if(e.kind!=='peel'||t<e.at||t>=e.until)continue;
    const from=group.find(a=>a.p.id===e.id && a.p.camp!==e.targetCamp)
      ??group.find(a=>a.p.pacer && a.p.camp!==e.targetCamp);
    const to=group.find(a=>a.p.id===e.target && a.p.camp===e.targetCamp)
      ??group.find(a=>a.pose==='slip' && a.p.camp===e.targetCamp)
      ??group.find(a=>a.p.pacer && a.p.camp===e.targetCamp);
    if(!to)continue;
    const u=clamp((t-e.at)/BANANA_FLIGHT);
    const x=mix(from?.x??to.x,to.x+to.dir*12,u);
    const y=mix(from?.y??to.y,to.y+to.size*.38,u)-Math.sin(u*Math.PI)*58;
    c.save();c.translate(x,y);c.rotate(u*TAU);
    c.globalAlpha*=clamp((e.until-t)*3);
    // One peel per throw, with a single burst where it hits the road.
    const impact=(t-e.at-BANANA_FLIGHT)/.35;
    if(impact>=0 && impact<1){
      for(const sign of [-1,1]){
        star(c,sign*(13+impact*10),-6-12*impact,7*(1-impact),'#fff472');
        star(c,sign*(9+impact*7),7+4*impact,5*(1-impact),'#fffef2');
      }
    }
    icon(c,'banana',0,0,24+Math.sin(u*Math.PI)*10);
    c.restore();
  }
}
