// The virtual coach sits in screen space, clear of the lanes and the gift card.
// Each moving part is drawn independently in a 240 × 144 tabletop.
import {box,oval,text,grad,clamp,ease,mix,TAU} from './field.mjs';
import {coachTiming as beats} from './coach-cues.mjs';
import {ready} from './host-display.mjs';

const ink='#572e20',fur='#e7a172',light='#ffc994',cream='#fff8df';
const paths=new Map();
function shape(c,d,fill,stroke=ink,width=4){
  if(!paths.has(d))paths.set(d,new Path2D(d));
  const p=paths.get(d);
  if(fill){c.fillStyle=fill;c.fill(p);}
  if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke(p);}
}
function shine(c,x,y,r){
  c.save();c.translate(x,y);c.scale(r,r);
  shape(c,'M0 -1 Q.16 -.16 .82 0 Q.16 .16 0 1 Q-.16 .16 -.82 0 Q-.16 -.16 0 -1Z','#fff69b','#aa5b22',.13);
  c.restore();
}
function heart(c,x,y,size){
  c.save();c.translate(x,y);c.rotate(.18);c.scale(size,size);
  shape(c,'M0 18 C-33 2 -18 -24 0 -11 C18 -24 33 2 0 18Z',grad(c,-15,14,'#ff9baf','#f64c70'),'#9d3546',3);
  oval(c,-10,-8,5,2.6,'#fff8ef',-.6);
  c.restore();
}
function table(c){
  c.fillStyle=grad(c,0,144,'#ffce82','#ffe6b8');c.fillRect(0,0,240,144);
  c.save();c.rotate(-.23);
  for(let i=0;i<11;i++){
    const x=i*53%194-20,y=11+i*17;
    box(c,x,y,64,4,2,'#ec995856');box(c,x+77,y+5,36,3,1.5,'#fff6b092');
  }
  c.restore();
  oval(c,167,96,106,67,'#724330',-.15);
  oval(c,167,93,103,66,'#93c9a6',-.15);
  oval(c,167,89,100,63,'#bef1c9',-.15);
  oval(c,167,89,95,58,'#d3f5d5',-.15);
}

// A downturned paw. The tips always move with the pressed mouse or key.
function paw(c,x,y,angle,r=1){
  c.save();c.translate(x,y);c.rotate(angle);c.scale(r,r);
  shape(c,'M-40 155 L-40 46 C-41 13 -22 -3 -3 3 Q16 -3 25 10 Q43 13 41 48 L40 155',grad(c,0,80,light,fur,'#da895e'));
  shape(c,'M-4 4 Q6 8 6 20 M24 10 Q31 15 29 27',null,ink,3.8);
  shape(c,'M-31 34 Q-28 17 -19 15',null,'#ffdbab',5);
  c.restore();
}
function mouse(c,x,y,press,raise){
  c.save();c.translate(154+x,86+y);c.rotate(-.56);
  oval(c,0,9,54,65,'#915e383b');
  box(c,-52,-62,104,129,47,'#d88f5a',ink,4);
  box(c,-52,-62+press*4,104,120,47,cream,ink,4);
  c.translate(0,press*4);
  shape(c,'M0 -61 L0 -9 M-52 -10 Q0 -19 52 -10',null,ink,3.5);
  box(c,-10,-49,20,32,9,'#79cfa5',ink,3.8);
  shape(c,'M-6 -40 H5 M-6 -33 H5 M-6 -26 H5',null,'#356850',2.3);
  oval(c,-27,-40,7,3,'white',-.55);
  c.restore();
  paw(c,154+x+7*raise,76+y+press*9+142*raise,-.72,.94);
}
function keyboard(c,key,depth){
  c.save();c.translate(16,68);c.rotate(-.34);
  box(c,-35,-7,93,114,12,'#dea477',ink,4);
  box(c,-35,-12,93,113,12,cream,ink,4);
  for(let i=0;i<3;i++){
    const y=i*29-5+(key===i?depth*5:0);
    box(c,-13,y,30,28,7,'#ffe4bd',ink,3);
    box(c,20,y,31,26,7,['#bce9d3','#ffdb87','#ffa7a8'][i],ink,3);
    if(i===2){
      c.save();c.translate(0,y);shape(c,'M42 7 V15 H29 L34 10 M29 15 L34 20',null,'#a53d35',3);c.restore();
    }
    else oval(c,29,y+7,5,2.4,'#fff9df',-.28);
  }
  c.restore();
}
function tea(c,t){
  const lift=ease((t-.28)/.58)*ease((2.25-t)/.55),reach=ease(t/.32)*ease((beats.drink.seconds-t)/.39);
  const sip=lift*Math.sin(t*19),x=32+32*lift,y=31+39*lift+2*sip;
  oval(c,32,55,25,6,'#b1663a78');
  c.save();c.translate(x,y);c.rotate(-.42*lift+.04*sip);c.scale(.78+lift*.54,.78+lift*.54);
  shape(c,'M-27 -13 L-22 21 Q-20 34 0 34 Q20 34 22 21 L27 -13Z','#fff3cf');
  shape(c,'M-22 -3 Q-13 2 0 -2 T22 -3 L19 22 Q16 30 0 30 Q-17 30 -19 21Z','#e89f53',null);
  for(const [a,b] of [[-13,14],[1,21],[10,9],[13,22],[-2,7],[-11,25]])oval(c,a,b,4.6,4.6,ink);
  oval(c,-16,4,2.6,7,'#fffcef');
  box(c,-31,-21,62,11,5,'#fff8de',ink,4);
  shape(c,'M-27 -21 Q-23 -42 0 -41 Q24 -42 27 -21Z','#fff2da');
  shape(c,'M-4 -27 L6 -55 L21 -59',null,ink,12);
  shape(c,'M-4 -27 L6 -55 L21 -59',null,'#ff7474',6);
  shape(c,'M-3 -38 L4 -35 M1 -48 L8 -45',null,cream,3);
  c.restore();
  if(reach)paw(c,x-26,y+14+120*(1-reach),.13,.74);
  if(lift>.85){
    for(let i=0;i<3;i++){
      const u=(t*1.55+i/3)%1;
      oval(c,117+9*Math.sin(u*6),49-46*u,3+3*u,3+3*u,'#fffde4');
    }
  }
}
function celebrate(c,t,rise){
  const sway=Math.sin(t*13);
  for(const side of [-1,1]){
    c.save();c.translate(120+side*(58+6*sway),70+13*sway*side+156*(1-rise));
    c.rotate(side*(.29+.15*sway));c.scale(1.04,1.04);
    shape(c,'M-33 130 L-34 26 C-56 12 -48 -25 -27 -26 Q-19 -53 1 -41 Q24 -47 30 -24 C54 -15 50 17 35 26 L32 130',grad(c,-40,80,light,fur));
    for(const i of [-1,0,1])oval(c,i*23,-24+11*Math.abs(i),8,10,'#dd705d',.35*i);
    oval(c,0,11,22,17,'#dd705d');oval(c,-7,6,7,4,'#ffb09b',-.3);
    c.restore();
  }
  for(let i=0;i<9;i++){
    const u=(t*.97+i*.41)%1;
    c.save();c.translate(14+26*i,u*151-6);c.rotate(TAU*u+i);
    box(c,-4,-7,8,14,3,['#f66165','#18a889','#ffc52e'][i%3]);c.restore();
  }
  shine(c,117,25,13+3*sway);shine(c,16,81,11);shine(c,224,56,12);
}


const pulse=(age,at,half=.1)=>ease(1-Math.abs(age-at)/half);
function click(c,a,at,x,y,pink){
  const u=(a-at)/.52;
  if(u<-.10||u>=1)return;
  c.save();c.translate(x,y);c.globalAlpha*=ease((1-u)*3);
  const k=ease((u+.1)*5);
  if(pink)heart(c,24-k*4,5-18*u,1.1*k);
  else shine(c,24,2-17*u,17*k);
  c.scale(k,k);
  shape(c,'M-17 -14 L-24 -23 M-23 -2 L-36 -7 M-24 10 L-35 14',null,'#fff9e5',10);
  shape(c,'M-17 -14 L-24 -23 M-23 -2 L-36 -7 M-24 10 L-35 14',null,'#f86950',5);
  c.restore();
}
function action(c,kind,t,x,y){
  const raise=kind==='cheer'?ease(t/.22)*ease((beats.cheer.seconds-t)/.28):0;
  const typing=kind==='chat'||kind==='reply',reply=kind==='reply';
  const reach=typing?ease(t/.2)*ease((beats[kind].seconds-t)/.21):0;
  const hits=beats[kind]?.hits;
  const press=kind==='heart'||kind==='gift'?hits.reduce((sum,at)=>sum+pulse(t,at),0):0;
  const enter=reply?pulse(t,hits.at(-1),.14):0;
  const typingEnd=typing?hits.length-(reply?2:1):0;
  const tap=typing?clamp(Math.round((t-hits[0])/.15),0,typingEnd):0;
  const depth=typing?Math.max(enter,pulse(t,hits[tap],.078)):0;
  const key=enter?2:tap%2;
  table(c);
  keyboard(c,key,depth);
  mouse(c,x,y,press,raise);
  tea(c,kind==='drink'?t:0);
  if(reach){
    const u=ease((t-.87)/.17),beat=Math.cos((t-hits[0])/.15*Math.PI);
    const px=mix(55-5*beat,71,u),py=mix(77-13*beat,116,u);
    paw(c,px,py+(1-reach)*114-8*(1-depth),.15,.74);
    if(depth>.09){
      c.save();c.globalAlpha*=depth;c.translate(px,py-19);
      shape(c,'M-12 0 L-17 -10 M1 -4 V-16 M14 0 L20 -10',null,'#fff8ef',7);
      c.restore();
    }
    if(reply&&t>.98){
      c.save();c.globalAlpha*=ease((t-.98)*10)*ease((1.48-t)*5);
      c.translate(97,58-(t-1)*50);c.rotate(-.16);
      shape(c,'M-22 -6 L24 -17 L6 17 L-2 5Z',cream,'#167863',3.5);
      shape(c,'M-2 4 L22 -16',null,'#167863',3);
      c.restore();
    }
  }
  if(raise)celebrate(c,t,raise);
  if(kind==='heart')click(c,t,hits[0],156,24,true);
  if(kind==='gift'){click(c,t,hits[0],154,26,false);click(c,t,hits[1],193,30,false);}
}

// Interpolate the desk pointer between 10 Hz snapshots, separately per canvas.
// On stale frames and pauses the tabletop rests immediately.
export function coachDesk(){
  let dx=0,dy=0,last;
  return (c,s,time)=>{
    if(s.photoUntil>s.now)return;
    const a=ready(s)?s.coach:null;
    const t=a?a.age+clamp(time-(s.lobby?.time??s.now),0,.24):0;
    const point=a?.kind==='pointer'&&a.pointer;
    const dt=last==null?0:time-last;
    last=time;
    if(point){
      const factor=1-Math.exp(-18*clamp(dt,0,.24));
      dx=mix(dx,(point.x-.5)*52,factor);
      dy=mix(dy,(point.y-.5)*29,factor);
    }else if(ready(s)&&dt>0&&dt<.25){
      dx*=Math.exp(-dt*20);dy*=Math.exp(-dt*20);
    }else dx=dy=0;

    c.save();
    c.translate(350,s.trackShape==='square'?795:786);
    box(c,0,0,127,102,18,'#fffdea','#fffff2',1,3);
    box(c,2.5,2.5,122,97,16,'#155740');
    oval(c,28,17,4.7,3.3,'#ffdb89');
    for(const i of [-1.5,-.5,.5,1.5])oval(c,28+3.4*i,10+Math.abs(i)*1.7,1.45,2.05,'#ffdb89',i*.28);
    text(c,'虚拟教练',74,15,15.5,77,'#fffef0',900);
    c.translate(2.5,27);
    c.beginPath();c.roundRect(0,0,122,72.5,[8,8,16,16]);c.clip();
    c.scale(122/240,72.5/144);c.lineCap=c.lineJoin='round';
    action(c,a?.kind,t,dx,dy);
    c.restore();
  };
}
