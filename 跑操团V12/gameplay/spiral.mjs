import {clamp, ease, mix, oval, TAU, W} from './field.mjs';
import {FLIGHT_SECONDS} from './game.mjs';

// The vortex rides the moving lane. Each six-second segment starts and ends
// at the current foot position, even on bends, pauses and consecutive gifts.
export function flowerFlight(p,t,x,y,size) {
  const elapsed=Math.max(0,t-p.flightStart)%FLIGHT_SECONDS;
  const rise=ease((elapsed-.16)/1.95), fall=ease((elapsed-4.08)/1.8);
  const lift=rise*(1-fall), wind=ease(elapsed/.57)*ease((FLIGHT_SECONDS-elapsed)/.65);
  const u=elapsed/FLIGHT_SECONDS;
  const spin=TAU*5*(u-Math.sin(TAU*u)*.115);
  const theta=spin+p.id*2.39996, depth=Math.sin(theta);
  const radius=(16+7*(1-lift))*wind;
  const lowerBend=ease((y-680)/64)*(1-ease((Math.abs(x-W/2)-150)/50));
  // Give the menu its own space along the lower bend and keep clear of the clock.
  const bottom=lowerBend*clamp(746-(y-110),0,110);
  const headroom=Math.max(0,y-173);
  const altitude=Math.min(headroom,110-bottom)*lift;
  const axis=mix(x,clamp(x,60,W-60),wind);
  const side=ease((y-382)/55)*(1-ease((y-748)/58))*wind;
  const dist=axis-W/2;
  const cx=axis+Math.sign(dist)*Math.max(0,179-Math.abs(dist))*side*ease(Math.abs(dist)/90);
  const bob=wind*(6*depth-4*Math.sin(theta*.6));
  const cy=y-altitude;
  const landing=Math.sin(Math.PI*clamp((elapsed-5.76)/.24));
  const dip=Math.sin(Math.PI*clamp(elapsed/.28));
  return {
    x:cx+radius*Math.cos(theta), y:cy+bob+3*(dip+landing),
    size:mix(size,54+depth*5,wind)-3*(dip+landing),
    pose:'flight',dir:1,high:true,
    tilt:wind*(.24*Math.sin(theta)-.08),yaw:spin,
    vortex:{x,y:y+size*.45,cx,cy:cy+6,wind,lift,theta,elapsed}
  };
}

function petal(c,x,y,r,angle,shade){
  c.save();
  c.translate(x,y);c.rotate(angle);c.scale(r,r);
  c.beginPath();c.moveTo(0,1.26);
  c.bezierCurveTo(-1.75,.04,-.87,-1.57,0,-.72);
  c.bezierCurveTo(.87,-1.57,1.75,.04,0,1.26);
  c.fillStyle=shade;c.fill();c.strokeStyle='#a7395266';c.lineWidth=.17;c.stroke();
  c.restore();
}
const pink=['#ff719a','#ffcdde','#ffac5f','#fff0ef','#f95886'];

// Back and front passes keep the flower wake wrapped around the runner.
// The shadow stays on the ground while the breeze spirals up from the feet.
export function windColumn(c,a,front=false,compact=false){
  const {x,y,cx,cy,wind,lift,theta,elapsed}=a.vortex;
  if(!front){
    oval(c,x,y,14-5*lift,3.9-1.6*lift,'#5e253751');
    c.save();c.globalAlpha=.88*wind;
    c.lineWidth=1.7;c.strokeStyle='#fff3cc';
    c.beginPath();c.ellipse(x,y,23+3*Math.cos(theta*2),5,0,0,TAU);c.stroke();
    c.restore();
  }
  if(wind<.015)return;
  c.save();c.globalAlpha=wind;c.lineCap='round';
  const rings=compact?2:3;
  for(let i=0;i<rings;i++){
    const f=(elapsed*.9+i/rings)%1;
    const xx=mix(x,cx,f),yy=mix(y,cy+9,f);
    const r=10+(20+5*lift)*f;
    const start=(front?0:Math.PI)+.23+.16*Math.sin(theta+5*f);
    c.beginPath();c.ellipse(xx,yy,r,3+r*.13,0,start,start+2.56);
    c.strokeStyle=i%2?'#ff78abbd':'#fff9eddf';c.lineWidth=1.2+(1-f)*1.5;c.stroke();
  }
  const count=compact?7:17;
  for(let i=0;i<count;i++){
    const f=(elapsed*(.53+(i%3)*.043)+i*.618034)%1;
    const angle=theta*.72+f*TAU*1.6+i*2.4;
    const depth=Math.sin(angle);
    if((depth>0)!==front)continue;
    const px=mix(x,cx,f)+Math.cos(angle)*(15+22*f);
    const py=mix(y,cy-28,f)+depth*6;
    const r=(2.6+1.7*(i%3)*.5+.8*depth)*Math.sin(Math.PI*f)**.48;
    petal(c,px,py,r,angle*1.6+i,pink[i%pink.length]);
  }
  if(!front&&!compact){
    for(let i=0;i<3;i++){
      const q=theta*.45+TAU*i/3;
      const xx=a.x+Math.cos(q)*33,yy=a.y+Math.sin(q)*25;
      const r=2.3+1.4*Math.cos(2*theta+3*i);
      oval(c,xx,yy,r*1.25,1.05,'#fffbc1');oval(c,xx,yy,1.05,r*1.68,'#fffbc1');
    }
  }
  c.restore();
}
