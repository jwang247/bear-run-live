// All lane artwork is painted in track space, underneath names and runners.
// A lane owns the animation even when its original sender has switched sides.
import {trackBounds,track,clipCampTrack,laneRail,box,oval,clamp,mix,TAU} from './field.mjs';
import {campLane,LAP_METERS,RACE_LAPS} from './game.mjs';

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

export function drawRaceLanes(c,s,t){
  if(s.lobby||!s.camps)return;
  const shape=s.trackShape,sprint=s.distance>=RACE_LAPS-5,last=s.distance>=RACE_LAPS-1;
  for(const camp of ['yi','bu']){
    const a=s.camps[camp],lane=campLane(camp);
    if(!a||!(a.ride||a.nitro||a.water||a.banana||sprint))continue;
    c.save();clipCampTrack(c,camp,shape);c.lineCap=c.lineJoin='round';
    const royal=a.theme==='emperor',u=a.meters/LAP_METERS;
    if(a.ride){
      // Keep the pink/blue team colour visible through the gilding.
      c.fillStyle=royal?'#ff901c88':'#4828ae98';c.fillRect(trackBounds.left,trackBounds.top,trackBounds.width,trackBounds.height);
      for(const sign of [-1,1]){
        laneRail(c,lane+sign*.61,shape);
        line(c,royal?'#e79421':'#653be8',10);
        line(c,royal?'#ffec64':sign<0?'#84ffff':'#ff90f4',5);
        line(c,royal?'#fff9cb':'#fffcff',1.8);
      }
      for(let i=0;i<12;i++){
        const v=i/12+t*.022;
        if(royal){
          const p=track(v,0,lane+(i%2?.31:-.31),shape);
          cloud(c,p.x,p.y,i%2?.83:.68);
        }else arrows(c,v,lane,shape,t);
        const b=track(v+.035,0,lane+Math.cos(i*7.2)*.4,shape);
        star(c,b.x,b.y,4+Math.sin(i+t*4)*2,royal?'#fffad2':'#94fcff');
      }
      if(royal){
        // With a close camera the road ahead can be entirely off-screen.
        // Pass the formation every six seconds, even on very long straights.
        const head=u-.12+t/12;
        dragon(c,head,lane,shape,t);
        dragon(c,head+.5,lane,shape,t);
      }
    }
    if(a.nitro || sprint){
      const n=a.nitro?22:last?16:10;
      c.beginPath();
      for(let i=0;i<n;i++){
        const v=i/n+t*(a.nitro?.105:last?.074:.055);
        const l=lane+(i%2?1:-1)*(.42+.066*(i%4));
        const p=track(v,0,l,shape),q=track(v+.009+.003*(i%3),0,l,shape);
        c.moveTo(p.x,p.y);c.lineTo(q.x,q.y);
      }
      if(a.nitro)line(c,'#ff8427dc',6);
      line(c,a.nitro?'#ffffab':last?'#fff7b8e8':'#fffbea94',a.nitro?3:2);
    }
    if(a.water||a.banana){
      const wet=a.water>0;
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

export function drawNitro(c,a,t){
  if(a.feature||a.pose!=='run'||!(a.p.nitroUntil>t))return;
  c.save();c.translate(a.x,a.y);c.scale(a.size/36,a.size/36);
  for(const sign of [-1,1]){
    const x=sign*12,k=3*Math.cos(t*26+sign);
    c.beginPath();c.moveTo(x-4,10);c.lineTo(x,25+k);c.lineTo(x+4,10);
    c.fillStyle='#ff7315';c.fill();
    oval(c,x,13,2.7,5+k*.55,'#fff89c');
    box(c,x-4,-3,8,15,3,'#46cef6','#274474',1.6);
    box(c,x-3,3,6,4,1,'#fff291');
  }
  c.restore();
}

// Resolve moving endpoints each frame. If the intended target changes
// teams, land on the opposing track by its captain instead.
export function drawPeels(c,s,group,t,icon){
  for(const e of s.effects){
    if(e.kind!=='peel'||t<e.at||t>=e.until)continue;
    const from=group.find(a=>a.p.id===e.id);
    const to=group.find(a=>a.p.id===e.target && a.p.camp===e.targetCamp)
      ??group.find(a=>a.p.pacer && a.p.camp===e.targetCamp);
    if(!from||!to||from.p.camp===e.targetCamp||to.pose==='slip')continue;
    const u=clamp((t-e.at)/.44);
    const x=mix(from.x,to.x+to.dir*12,u);
    const y=mix(from.y,to.y+to.size*.38,u)-Math.sin(u*Math.PI)*58;
    c.save();c.translate(x,y);c.rotate(u*TAU);
    c.globalAlpha*=clamp((e.until-t)*3);
    icon(c,'banana',0,0,24+Math.sin(u*Math.PI)*10);
    c.restore();
  }
}
