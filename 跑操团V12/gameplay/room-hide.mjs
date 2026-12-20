import {drawBear} from './bears.mjs';
import {roomAct} from './room-play.mjs';
import {JUMP_SECONDS} from './game.mjs';
import {box,clamp,ease,grad,mix,oval,TAU,text} from './field.mjs';

const ink='#683823',cream='#fff8dc';
const places={
  curtain:{x:90,stop:149,label:'窗帘',tint:'#f9ccc1',edge:'#a8423d'},
  sofa:{x:270,stop:211,label:'沙发',tint:'#cfefce',edge:'#28755f'},
  box:{x:446,stop:387,label:'纸箱',tint:'#ffe3a3',edge:'#8d5329'},
};
const paths=new Map();
function paint(c,d,fill,edge=ink,width=2){
  let p=paths.get(d);
  if(!p){p=new Path2D(d);paths.set(d,p)}
  if(fill){c.fillStyle=fill;c.fill(p)}
  if(edge){c.strokeStyle=edge;c.lineWidth=width;c.stroke(p)}
  return p;
}
function stroke(c,d,col,width=2){paint(c,d,null,col,width)}
function at(c,x,y,angle=0,scale=1){
  c.save();c.translate(x,y);
  if(angle)c.rotate(angle);
  if(scale!==1)c.scale(scale,scale);
}
function dot(c,x,y,d,color){oval(c,x,y,d,d,color)}
function paw(c,x,y,turn,size,col){
  at(c,x,y,turn,size);
  oval(c,0,3,7,5.5,col);
  for(const [u,v] of [[-8,-2],[-3,-7],[3,-7],[8,-2]])oval(c,u,v,2.4,3,col,u*.05);
  c.restore();
}
function flower(c,x,y,r,col,heart){
  at(c,x,y,.2,r);
  for(let j=0;j<5;j++){oval(c,0,5.6,3.4,4.7,col);c.rotate(TAU/5)}
  dot(c,0,0,3.9,heart);c.restore();
}
function glint(c,x,y,r,col){
  at(c,x,y,0,r);
  paint(c,'M0 -11Q1 -2 8 0Q1 2 0 11Q-1 2 -8 0Q-1 -2 0 -11Z',col,'#a96a35',1.5);
  c.restore();
}
const wave=(p,a,b,d,e)=>ease((p-a)/(b-a))*(1-ease((p-d)/(e-d)));
function tag(c,place,active,t){
  const {x,label,tint,edge}=place;
  at(c,x,376-active*2,active*.04*Math.sin(t*10));
  box(c,-44,-12,88,32,12,'#b37a49',ink,1.9);
  box(c,-44,-15,88,32,12,active?'#fff4a8':cream,ink,2);
  for(const sign of [-1,1]){
    dot(c,sign*33,0,4,edge);
    dot(c,sign*33,0,2.5,tint);
  }
  text(c,label,0,.5,20,49,active?'#974225':ink,900);
  c.restore();
}

// Draw the curtains in front of the cubby. Only a completed game reveals it.
function curtain(c,t,opening,reveal,party){
  at(c,places.curtain.x,407);
  oval(c,0,160,84,12,'#83422443');
  box(c,-76,143,152,20,7,'#bf7045',ink,2.4);
  box(c,-78,141,156,12,5,'#ffcc81',ink,2);
  stroke(c,'M-73 144H72','#fff3c6',2.3);
  box(c,-69,-2,138,156,7,grad(c,0,156,'#613b4a','#985a58','#ec9568'),ink,2.5);
  box(c,-61,136,122,15,4,'#cb8555','#97573d',1.7);
  for(let i=0;i<4;i++)glint(c,-27+i*18,60+17*Math.sin(i*3.7),.41,'#ffda9f');
  if(reveal){
    const x=reveal*3*Math.cos(t*6);
    oval(c,0,142,39,7,'#49243444');
    found(c,x,92-10*Math.sin(reveal*Math.PI),102,t,reveal,party);
  }
  for(const sign of [-1,1]){
    at(c,sign*70,0);
    c.scale(-sign*(1-.74*opening),1);
    const cloth=paint(c,'M-2 0Q34 -5 70 0Q66 37 73 80L75 145Q71 159 55 151Q43 163 30 152Q11 164 -5 149Q4 104 0 63Z',
      grad(c,0,158,'#ff9b87','#f98379','#d8595b'),ink,2.7);
    c.save();c.clip(cloth);
    paint(c,'M9 0Q18 55 6 152L24 154Q25 87 19 0ZM48 0Q42 61 47 156L58 152Q49 86 57 0Z','#ffb09c',null);
    paint(c,'M26 0Q37 56 29 156L39 159Q33 61 35 0ZM62 0Q66 67 62 151L77 157V0Z','#b4364b55',null);
    for(let row=0;row<4;row++)for(let i=0;i<2;i++){
      const x=16+32*i+row%2*9;
      flower(c,x,28+row*28,.6,'#ffe0c7','#e98555');
    }
    stroke(c,'M-3 134Q15 145 29 136Q43 145 56 135Q68 142 79 134','#ffd394',3.6);
    stroke(c,'M-3 140Q15 151 29 142Q43 151 56 141Q68 148 79 140',cream,2.1);
    c.restore();
    stroke(c,'M2 3Q36 10 69 4','#ffd4b3',3);
    c.restore();
  }
  box(c,-77,-10,154,9,4,'#d8904f',ink,2.2);
  stroke(c,'M-73 -8H71','#ffe5a1',2);
  for(const x of [-76,76]){
    dot(c,x,-6,7.2,ink);dot(c,x,-6,5.3,'#f7b250');dot(c,x-1.4,-8,2,'#fff0a8');
  }
  for(const sign of [-1,1])for(let i=0;i<4;i++){
    const x=sign*(63-i*17*(1-opening*.72));
    box(c,x-3,-10,6,15,3,'#fee39d','#935538',1.35);
  }
  c.restore();
}

function cushion(c,x,y,tilt,size){
  at(c,x,y,tilt);c.scale(size,1);
  const d='M-62 -35Q-57 -43 -40 -37Q-7 -42 37 -38Q68 -45 62 -22Q69 3 62 21Q66 43 43 37Q3 44 -42 37Q-69 45 -62 22Q-68 3 -62 -22Z';
  const panel=paint(c,d,grad(c,-42,37,'#ffe599','#f9bb63'),'#865036',2.7);
  c.save();c.clip(panel);
  for(let i=-4;i<=4;i++){
    box(c,i*18-4,-45,8,90,0,'#fffce46e');
    box(c,-69,i*18-4,138,8,0,'#fffce46e');
  }
  paint(c,'M-65 6Q-37 51 68 17V56H-70Z','#ac623626',null);
  c.restore();
  c.setLineDash([4,4]);stroke(c,'M-54 -29Q-5 -34 54 -29Q59 4 54 29Q-7 36 -54 29Q-59 2 -54 -29Z','#c17b46',1.3);c.setLineDash([]);
  flower(c,0,0,2.75,'#d9844e','#f59b43');
  flower(c,0,-2,2.57,'#fffef4','#ffae41');
  c.restore();
}
function sofa(c,t,opening,reveal,party){
  at(c,places.sofa.x,0);
  // Use the existing two-seater's backrest. The quilt and moving pillow
  // sit on its seat, with the hidden bear behind both layers.
  box(c,-75,497,150,55,13,'#47816f',ink,2);
  box(c,-72,492,144,55,10,'#95d9bf','#316957',2);
  for(let i=0;i<10;i++){
    const x=-63+i*14;
    box(c,x-4,494,8,50,2,'#c9efd1');
    oval(c,x,551,3.2,5.5,'#fff4d5');
  }
  stroke(c,'M-65 536H65',cream,2);
  for(const x of [-91,91]){
    box(c,x-16,484,32,66,15,'#76b99b',ink,2.2);
    box(c,x-19,475,38,32,15,'#b9e8be',ink,2.3);
    oval(c,x-4,482,8,2,'#eff9cb',-.22);
  }
  if(reveal){
    c.save();
    const edge=446+66*reveal;
    c.beginPath();c.rect(-71,398,142,edge-398);c.clip();
    const y=mix(501,462,reveal)-9*Math.sin(Math.PI*reveal);
    if(reveal>.9)oval(c,4,506,37,6,'#45766044');
    found(c,10*reveal,y,103,t,reveal,party);
    c.restore();
  }
  const lift=Math.sin(Math.PI*opening);
  oval(c,-40*opening,511,60-opening*19,8,'#5b623442');
  cushion(c,-55*opening,482+19*opening-6*lift,-.055-.28*opening-.05*lift,1-.38*opening);
  c.restore();
}

function carton(c,t,opening,reveal,party){
  at(c,places.box.x,0);
  oval(c,2,569,83,13,'#7a4d3240');
  // Rear fold and gussets. The back lid pivots away as the front flap falls.
  const lift=opening;
  paint(c,'M-65 467L-48 440H66L75 468Z','#885039',ink,2.3);
  at(c,0,441);
  c.scale(1,.25+.75*lift);
  paint(c,'M-48 0L-54 -37H73L66 0Z','#e7a861',ink,2.3);
  paint(c,'M-2 0L-6 -36H18L19 0Z','#f6ca85',null);
  stroke(c,'M-42 -31H58','#ffe6ae',2.2);c.restore();
  paint(c,'M-66 467L-87 455L-60 432L-47 442Z','#ffd492',ink,2.1);
  paint(c,'M61 467L76 442L85 458L75 475Z','#fac07c',ink,2.2);
  if(reveal){
    c.save();c.beginPath();c.rect(-65,398,129,77);c.clip();
    const y=mix(521,456,reveal)-9*Math.sin(reveal*Math.PI);
    found(c,3*Math.sin(t*5),y,100,t,reveal,party);
    c.restore();
  }
  paint(c,'M-66 466H60V570H-66Z',grad(c,465,570,'#ffda91','#f3b567'),ink,2.6);
  paint(c,'M60 466L76 444V544L60 570Z','#cc8043',ink,2.4);
  paint(c,'M-15 466H9V569H-15Z','#ffdfa7',null);
  stroke(c,'M-14 480V566M7 480V566','#edbc78',1.2);
  stroke(c,'M-61 563H51M65 478V552','#ffe7ae',2.2);
  at(c,-32,530,-.16);
  box(c,-21,-19,42,38,6,'#fff4d0','#aa5936',1.75);
  paw(c,0,0,-.07,1.28,'#bd6040');
  c.restore();
  at(c,31,537);
  stroke(c,'M-11 12H13M-6 7V-10M-12 -4L-6 -10L0 -4M9 7V-10M3 -4L9 -10L15 -4','#9d623d',2.9);c.restore();
  at(c,0,467);
  c.scale(1,.63+.55*lift);
  paint(c,'M-66 0H60L53 29H-73Z','#f7bc72',ink,2.2);
  paint(c,'M-16 1H8L3 28H-21Z','#ffdfa7',null);
  stroke(c,'M-61 5H54','#ffe2a5',3);
  c.restore();
  if(reveal>.8)for(const sign of [-1,1]){
    oval(c,sign*28,465,10,7.5,'#55271c');
    oval(c,sign*28,465,8,5.7,'#e6b090');
  }
  c.restore();
}
function found(c,x,y,h,t,reveal,won){
  const u=ease((reveal-.8)/.2);
  const wave=Math.sin(t*9);
  const lift=u*(won?8:3)*Math.abs(Math.sin(t*4.7));
  const acting=roomAct(null,t,false).rig;
  acting.tilt+=u*.13*Math.cos(t*4.7);
  acting.left=.5+u*(1.23+.47*wave);
  acting.right=.42+u*(won?1.42-.39*wave:.13);
  acting.smile=u>.6&&wave>.1;
  drawBear(c,x,y-lift,h,{white:false,time:t,dir:-1,pose:'stand',acting});
}

// A six-stop search with a pause to listen at each stop. The route has
// no access to the secret location, even when the hidden character speaks.
const stops=[270,397,205,122,318,413];
function trail(t,serial){
  const step=t/2.32+(serial%2)*3, index=Math.floor(step);
  return mix(stops[index%6],stops[(index+1)%6],ease((step-index)/.65));
}
// A probe may replace an unfinished probe. Begin the new approach at the
// previous painted location so fast comments never teleport the seeker.
const walks=new WeakMap();
function position(c,a,t,focus,since){
  const time=Math.max(0,t-a.start),base=trail(time,a.serial);
  const target=places[focus]?.stop??base;
  const walk=walks.get(c);
  const continuous=walk?.serial===a.serial&&t>=walk.time&&t-walk.time<.28;
  const w=continuous?walk:{x:base,time:t,focus:null,since:null,dir:1,serial:a.serial};
  if(focus!==w.focus||since!==w.since){
    w.begin=w.x;w.focus=focus;w.since=since;
  }
  const dt=t-since;
  let x=base;
  if(focus){
    x=mix(w.begin,target,ease(dt/.58));
    // The simulation releases a missed probe after 1.9 seconds.
    if(!a.done&&a.finish==null)x=mix(x,base,ease((dt-1.18)/.7));
  }
  const speed=continuous&&t>w.time?(x-w.x)/(t-w.time):(trail(time+.01,a.serial)-base)*100;
  const looking=focus&&dt>=.53&&(a.done||a.finish!=null||dt<1.22);
  if(looking)w.dir=Math.sign(places[focus].x-target);
  else if(Math.abs(speed)>7)w.dir=Math.sign(speed);
  w.time=t;w.x=x;walks.set(c,w);
  return {x,dir:w.dir,walking:!looking&&Math.abs(speed)>20};
}
function magnifier(c,t,dir,looking,scan){
  c.save();c.scale(dir,1);
  c.translate(24-4*scan,22-4*scan);c.rotate((looking?-.28:.09)+.065*Math.sin(t*6)-.75*scan);
  stroke(c,'M0 6L17 -15',ink,9);
  stroke(c,'M0 6L17 -15','#de8752',5);
  dot(c,27,-26,20,ink);dot(c,27,-26,17.5,'#ffbd49');dot(c,27,-26,14.5,ink);
  dot(c,27,-26,12.7,'#a9e5ed');
  stroke(c,'M19 -28Q20 -34 28 -35','#fffdf3',3.6);
  dot(c,33,-21,2.3,'#ecfcff');
  oval(c,-1,3,8.9,7.7,'#501c13',-.55);oval(c,-1,3,7,5.9,'#fffdf9',-.55);
  c.restore();
}
function seeker(c,r,a,t,reveal,focus,since,caption){
  const {x,dir,walking}=position(c,a,t,focus,since);
  const action=roomAct(caption,t,true),rig=action.rig;
  const survey=(t-a.start)%2.32;
  const scan=focus||reveal?0:wave(survey,1.29,1.67,1.98,2.31);
  const listen=focus||reveal||caption?.speaker!=='布布'?0:action.listen;
  const p=r.hop?clamp((t-r.hop.at)/JUMP_SECONDS):0;
  const hop=p>0&&p<1?{arc:Math.sin(Math.PI*clamp((p-.13)/.68)),
    bend:Math.sin(Math.PI*clamp(p/.2))+.72*Math.sin(Math.PI*clamp((p-.79)/.21))}:null;
  const lift=hop?hop.arc*55:action.lift*.64;
  const looking=focus&&!walking&&!reveal;
  const pose=hop?'jump':walking?'run':reveal>.8?'photo':'stand';
  const bounce=walking?Math.abs(Math.sin(t*8))*5:0;
  rig.gazeY-=scan*2.6+listen;
  rig.gazeX+=walking?1.3:2*Math.sin(t*4)*scan;
  rig.tilt+=.13*scan-.17*listen;
  if(!hop){
    rig.left=Math.min(2.4,.5+action.paw+listen*1.63+(walking ? .53*(1+Math.sin(t*8)) : 0));
    rig.right=1.23+scan*.72;
  }
  oval(c,x,657,44-lift*.33,9,'#97513542');
  at(c,x,603-lift-bounce,dir*((looking ? .105 : 0)+.095*scan+action.lean));
  drawBear(c,0,0,108,{white:true,dir,time:t,pose,hop,acting:rig});
  if(reveal<.8)magnifier(c,t,dir,looking,scan);
  if(listen>.17){
    at(c,-dir*43,-31,-dir*.28,listen);
    c.scale(-dir,1);
    stroke(c,'M1 -5Q7 0 1 5M7 -10Q18 0 7 10',ink,5.5);
    stroke(c,'M1 -5Q7 0 1 5M7 -10Q18 0 7 10','#ffe492',2.5);
    c.restore();
  }
  if(looking){
    at(c,dir*55,-36+3*Math.sin(t*6),dir*.15);
    stroke(c,'M-8 -6Q-7 -15 2 -14Q13 -13 9 -4Q6 1 0 1V5',ink,5.5);
    stroke(c,'M-8 -6Q-7 -15 2 -14Q13 -13 9 -4Q6 1 0 1V5','#fff3ba',2.5);
    dot(c,0,12,3,ink);c.restore();
  }
  if(hop)for(const sign of [-1,1])glint(c,sign*45,26-lift*.25,.62,'#ffc549');
  c.restore();
}
function burst(c,spot,t,delta,party){
  const {x}=places[spot],y=spot==='curtain'?473:448;
  for(let i=0;i<6;i++){
    const side=i%2?1:-1,step=i>>1;
    const dy=step*29-34+4*Math.sin(4*t+i);
    glint(c,x+side*(51+8*Math.sin(i+t*4)),y+dy,.71+.23*Math.sin(i*2+t*5),i%3?cream:'#ffce4b');
  }
  if(!party||delta>1.7)return;
  for(let i=0;i<14;i++){
    const v=clamp((delta-.16-i%4*.045)/1.22);
    if(!v||v===1)continue;
    at(c,x+(i%2?1:-1)*(14+(43+i%5*8)*v),y+5-52*Math.sin(v*Math.PI)+67*v*v+i%4*6,i+v*9);
    c.globalAlpha*=1-ease((v-.6)/.4);
    box(c,-3,-5,6,10,2,['#ed7058','#269d83','#f5af2c','#ff8cb2'][i%4]);
    c.restore();
  }
}

export function drawHide(c,s,t){
  const r=s.lobby,a=r?.activity;
  if(a?.kind!=='hide'||!Object.hasOwn(places,a.spot))return;
  const end=a.finish??(a.done||t>=a.end?a.end:null);
  const finished=end!=null,delta=finished?t-end:0;
  const reveal=finished?ease((delta-.18)/.47):0;
  const probe=a.probe,age=probe?t-probe.at:Infinity;
  const focus=finished?a.spot:age<1.9?probe.spot:null;
  const since=finished?(a.winner&&probe?.spot===a.spot?probe.at:end):probe?.at??a.start;
  c.save();c.lineCap='round';c.lineJoin='round';
  c.beginPath();c.rect(0,350,540,325);c.clip();
  for(const [key,draw] of [['curtain',curtain],['sofa',sofa],['box',carton]]){
    const here=key===a.spot;
    const inspect=probe?.spot===key&&!here?wave(age,.37,.68,1.23,1.72):0;
    const opening=here?reveal:inspect;
    draw(c,t,opening,here?reveal:0,!!a.winner);
    tag(c,places[key],Math.max(inspect,here?reveal:0),t);
  }
  if(reveal>.6)burst(c,a.spot,t,delta,!!a.winner);
  seeker(c,r,a,t,reveal,focus,since,s.roomCaption);
  c.restore();
}
