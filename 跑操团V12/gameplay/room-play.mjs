import {drawBear} from './bears.mjs';
import {JUMP_SECONDS} from './game.mjs';
import {clamp,ease,mix,oval,TAU} from './field.mjs';

// All motion is derived from the shared lobby clock, including short-lived
// debris. Rendering a duplicate frame or joining midway has no side effects.
const ink='#603323',milk='#fff9df',paths=new Map();
const {sin,cos,PI}=Math;
const arc=x=>sin(PI*clamp(x));
const beat=(t,at,length)=>arc((t-at)/length);

// Acting is strictly visual. The speaker takes the beat, and the listener
// follows it with a smaller, later response. Nothing here creates a game event.
export function roomAct(caption,t,white){
  const p=clamp(caption?.progress??0);
  const speaking=caption?.speaker===(white?'一二':'布布');
  const gesture=caption?.gesture??(caption?.thanks||caption?.welcome?'wave':'nod');
  const speakingWeight=speaking?ease(p/.09)*ease((1-p)/.15):0;
  const listen=!speaking&&caption?beat(p,.23,.74):0;
  const mood=key=>gesture===key?speakingWeight:0;
  const syllables=clamp((caption?.text?.replace(/[，。！？、…～]/gu,'').length??0)*.86,3,12);
  const pulse=sin(PI*p*syllables+.32*sin(p*PI*3))**2;
  const smile=mood('laugh')+mood('cheer'),startled=mood('surprise');
  const giggle=mood('laugh')*sin(p*PI*4)**2;
  const spring=mood('bounce')+mood('cheer');
  const nod=mood('nod')+mood('think')*.48;
  const paw=mood('wave')*(1.7+.5*sin(p*PI*6))+
    mood('point')*1.48+mood('cheer')*1.85+startled*1.65;
  return {
    speakingWeight,listen,gesture,paw,
    lift:21*spring*beat(p,.09,.57)+10*spring*beat(p,.65,.34)+6*giggle+14*startled*beat(p,0,.58),
    lean:.095*(mood('look')+mood('point')-startled)-.068*listen+.04*sin(PI*4*p)*speakingWeight,
    rig:{
      gazeX:1.2*sin(t*1.78+(white?0:1.9))+mood('look')*2.4+listen*1.7,
      gazeY:1.9*mood('shy')-2.1*mood('think')-startled,
      wide:startled>.24||mood('look')>.5,
      smile:smile>.37||mood('shy')>.55,
      nod:3.3*nod*sin(p*PI*2)**2+giggle*1.65+2.7*mood('shy')+2*listen*beat(p,.36,.53),
      tilt:.025*sin(t*2.35)+.14*mood('look')-.16*mood('think')-.1*mood('shy')+.08*listen,
      mouth:speakingWeight*(.05+.95*pulse)
    }
  };
}

function glimmer(c,actor,x,y,side){
  const power=actor.speakingWeight;
  if(power<.15)return;
  const {gesture}=actor;
  if(gesture==='cheer'||gesture==='laugh'||gesture==='bounce'){
    star(c,x+8*side,y,9*power,.5);
    star(c,x+side*20,y-14,5*power,-.2,'#fffdcc');
  }else if(gesture==='surprise'||gesture==='wave'||gesture==='point'){
    at(c,x,y,side*.12,power*side,power);
    draw(c,'M0 -3L8 -21L14 -17L4 0ZM7 4L24 -4L25 3L8 8Z','#ffd753','#a15a2e',1.5);
    c.restore();
  }
}
function draw(c,d,fill,edge=ink,w=1.9){
  let p=paths.get(d);
  if(!p){p=new Path2D(d);paths.set(d,p);}
  if(fill){c.fillStyle=fill;c.fill(p);}
  if(edge){c.strokeStyle=edge;c.lineWidth=w;c.stroke(p);}
  return p;
}
function at(c,x,y,a=0,sx=1,sy=sx){
  c.save();c.translate(x,y);c.rotate(a);c.scale(sx,sy);
}
function begin(c){
  c.save();c.lineCap='round';c.lineJoin='round';
  c.beginPath();c.rect(0,350,540,325);c.clip();
}
function star(c,x,y,r,a,fill='#ffdb56'){
  if(r<.1)return;
  at(c,x,y,a,r/10);
  draw(c,'M0 -12Q2 -2 10 0Q2 2 0 12Q-2 2 -10 0Q-2 -2 0 -12Z',fill,'#935220',1.45);
  c.restore();
}
function hopAt(lobby,t,white){
  if(lobby.hop?.white!==white)return {arc:0,bend:0};
  const u=clamp((t-lobby.hop.at)/JUMP_SECONDS);
  return {arc:arc((u-.13)/.68),bend:arc(u/.2)+.72*arc((u-.79)/.21)};
}
function finishAge(a,t){
  const end=a.finish??(a.done?a.end:null);
  return end==null?-1:t-end;
}
function shade(c,x,y,r,lift){
  const w=r*(1-clamp(lift/150)*.43);
  oval(c,x,y,w,w*.19,'#97522e25');
  oval(c,x,y,w*.65,w*.105,'#9145221a');
}

// The right sofa cushion projects towards the rug. Its top seam is the
// contact surface for the landing, so the fabric and the feet recoil together.
function chaise(c,x,y,bend){
  shade(c,x,647,116,0);
  at(c,x,y,0,1+.05*bend,1-.18*bend);
  draw(c,'M-82 -91Q-75 -109 -59 -110H62Q85 -109 87 -88L109 -1Q118 34 96 44Q0 55 -94 44Q-117 40 -107 -2Z','#62ab91',ink,2.6);
  draw(c,'M-82 -92Q-74 -108 -55 -107H61Q81 -107 86 -87L106 -12C117 15 96 19 68 20H-69Q-118 19 -106 -10Z','#91d7b3',ink,2.4);
  draw(c,'M-79 -81Q-73 -96 -56 -96H56Q73 -96 77 -79L93 -21Q104 6 60 6H-66Q-103 6 -94 -21Z','#b9ecc6',null);
  draw(c,'M-101 -14L-82 -81Q-74 -101 -57 -101H57M-95 10Q-47 18 -17 13',null,'#e6ffdb',3.7);
  draw(c,'M-101 25Q-16 38 99 25',null,'#438777',2);
  c.setLineDash([4,6]);draw(c,'M-96 29Q0 40 96 29',null,'#c5f3ce',1.6);c.setLineDash([]);
  c.restore();
}
const latex=[
  ['#ff8587','#ed4d65','#b93249'],['#ffd160','#ed9728','#b26923'],
  ['#80d9fa','#389ad5','#2977ad'],['#74e5cf','#2fab9b','#267b72'],
  ['#f7a2d1','#e562a8','#ac3e79'],['#baa6ff','#8b70d5','#6e50ab'],
  ['#ffb36c','#f37340','#b24d27'],
];
// Stable left and right places let viewers follow the exact balloon that
// popped. A new balloon inflates from its knot instead of replacing the fan.
const fan=[[0,-2,.95],[-46,7,.94],[46,7,.94],[-87,23,.89],[87,23,.89],[-124,45,.81],[124,45,.81]];
function bob(i,t,x,y){
  const [dx,dy,size]=fan[i];
  const a=dx*.0035+.07*sin(2.7*t+i);
  const cx=x+dx+2.6*sin(t*2.1+i),cy=y+dy+2.3*cos(t*2.5+i*2);
  return {x:cx,y:cy,a,size,tx:cx-36*size*sin(a),ty:cy+36*size*cos(a)};
}
function balloon(c,b,i,k){
  if(k<=.01)return;
  const [light,dark,rim]=latex[i];
  at(c,b.tx,b.ty,b.a,b.size*k);c.translate(0,-36);
  const g=c.createRadialGradient(-10,-14,1,-4,-6,41);
  g.addColorStop(0,'#fff4ce');g.addColorStop(.24,light);g.addColorStop(.82,dark);g.addColorStop(1,rim);
  draw(c,'M-1 30L-5 38Q0 40 5 38L1 30Z',dark,rim,1.7);
  draw(c,'M0 33C-11 32 -27 14 -27 -5C-27 -42 27 -42 27 -5C27 14 11 32 0 33Z',g,'#703722',2.1);
  draw(c,'M-19 -9Q-17 -20 -8 -22',null,'#fff9e4e8',4.2);
  oval(c,-20,-2,2,2.9,'#fffdf9cd',-.2);
  draw(c,'M19 9Q14 21 5 25',null,'#ffffff54',2.5);
  if(i===0||i===4){
    at(c,3,1,-.15,.76);
    draw(c,'M0 11C-1 9 -16 1 -11 -6Q-6 -14 0 -6Q8 -14 12 -6C15 0 5 8 0 11Z','#fff6ddc9',null);
    c.restore();
  }
  c.restore();
}
function burst(c,b,i,age){
  if(age<0||age>.68)return;
  const u=clamp(age/.68);
  c.save();c.globalAlpha*=1-ease((u-.48)/.52);
  for(let j=0;j<10;j++){
    const a=j*TAU/10+i, r=(24+28*(j%3)/2)*(1-(1-u)**3);
    const x=b.x+cos(a)*r,y=b.y+sin(a)*r+36*u*u;
    if(j%3===0)star(c,x,y,6*(1-u*.72),a+u,'#fff49a');
    else{
      at(c,x,y,a+u*6,1-u*.58);
      draw(c,'M-6 -3Q0 0 5 -3L3 4Q-1 3 -6 1Z',latex[i][j%2],latex[i][2],1.1);c.restore();
    }
  }
  if(u<.38){
    c.globalAlpha*=1-u/.38;
    at(c,b.x,b.y,.13,1.22+u);
    draw(c,'M0 -26L6 -11L23 -18L16 -3L27 4L10 8L13 23L0 14L-13 25L-10 7L-27 3L-13 -6L-21 -21L-5 -12Z','#fffbd7','#f3a53d',1.7);
    c.restore();
  }
  c.restore();
}
function ribbon(c,x,y,side){
  at(c,x,y,-.09*side,side,1);
  draw(c,'M-26 -4Q-5 3 26 -4L25 5Q0 11 -25 4Z','#fa7469',ink,1.9);
  draw(c,'M-21 -1Q0 5 21 -1',null,'#ffc990',2);
  draw(c,'M2 1L-12 15L-11 9L-18 10L-8 -1M2 2L13 15L14 8L21 9L9 -3','#e95757',ink,1.5);
  draw(c,'M0 0C-15 -13 -24 -7 -17 3Q-13 10 0 3C16 12 23 6 17 -5Q12 -11 0 0Z','#ff9382',ink,1.8);
  draw(c,'M-12 -3L-4 1M5 2L12 -3',null,'#c74c48',1.4);
  oval(c,0,1,5,5,'#ffd568');c.strokeStyle=ink;c.lineWidth=1.5;c.stroke();c.restore();
}
function landingPuffs(c,x,y,dt){
  if(dt<0||dt>.48)return;
  const u=dt/.48;
  for(const side of [-1,1]){
    c.save();c.globalAlpha*=1-ease(u);
    at(c,x+side*(35+47*ease(u)),y-6-16*u,0,side*(.6+u),.6+u);
    draw(c,'M-11 4Q-14 -1 -8 -3C-10 -12 4 -14 6 -6Q16 -9 16 0Q16 5 10 5Z',milk,'#ad7e51',1.35);
    oval(c,21,-8,2,2,milk);c.restore();c.restore();
  }
}
export function drawBalloons(c,s,t){
  const l=s.lobby,a=l.activity,n=clamp(a.balloons??5,0,7),age=t-a.start;
  const end=finishAge(a,t),change=a.change,dt=change?t-change.at:10;
  const count=change?mix(change.from,change.to,ease(dt/.4)):n;
  const serial=a.serial??0,clock=t+serial*.61;
  const lifted=ease(age/.82),release=ease(end/.51);
  const tension=lifted*(1-release);
  const drop=clamp(end/.52),flight=lifted*(1-drop*drop);
  const bounce=18*arc((end-.52)/.34)+5*arc((end-.86)/.21);
  const bend=arc((end-.48)/.17)+.48*arc((end-.84)/.13)+.4*arc(age/.21);
  const yi=roomAct(s.roomCaption,t,true),bu=roomAct(s.roomCaption,t,false);
  const phase=(age+.42*(serial%3))%8.6;
  // A slow pendulum pass, a brief gust and a gentle tug on real balloon changes.
  const glide=beat(phase,.65,2.95)-.82*beat(phase,4.25,3.15);
  const pull=change?Math.sign(change.to-change.from)*beat(dt,0,.62):0;
  const x=345+tension*(10*sin(clock*1.44)+4*sin(clock*2.41)-31*glide);
  const y=535+(bend*9)-bounce-flight*(9+count*3.45+4.8*sin(clock*2.65)+
    8*glide*glide+7*pull+.5*bu.lift);
  const rot=(.095*sin(clock*2.44)+.135*glide-.5*bu.lean)*tension+.065*arc((end-.47)/.45);
  const h=130,otherHop=hopAt(l,t,false);
  const py=y-otherHop.arc*22,waist=py+38-6*bend,anchor=x-38*sin(rot);
  const fanX=338+10*sin(clock*1.41-.37)-19*glide,fanY=389+2.4*cos(clock*1.94)+7*(1-lifted);
  const away=ease(end/.42);
  begin(c);
  chaise(c,345,600+3*bend,bend);
  shade(c,x,600+3*bend,47,535-py);
  // Knot lines run behind the head to two sides of a broad waist sash.
  c.save();c.globalAlpha*=1-away;
  for(let i=0;i<n;i++){
    const b=bob(i,clock,fanX,fanY),side=fan[i][0]<0?-1:1;
    if(i===0){
      // The centre balloon carries a split bridle down the outside of both
      // arms. Even the last remaining balloon visibly joins the waist bow.
      for(const sign of [-1,1]){
        const ax=anchor+sign*26;
        c.beginPath();c.moveTo(b.tx,b.ty);
        c.bezierCurveTo(b.tx+sign*99,b.ty+19,ax+sign*64,waist-32,ax,waist);
        c.strokeStyle='#824332';c.lineWidth=3;c.stroke();
        c.strokeStyle='#ffc98d';c.lineWidth=1.45;c.stroke();
      }
      continue;
    }
    const ax=anchor+side*26;
    c.beginPath();c.moveTo(b.tx,b.ty);
    c.bezierCurveTo(b.tx+5*sin(clock*3+i),b.ty+16,ax+side*52,waist-35,ax,waist);
    c.strokeStyle='#734733';c.lineWidth=2.25;c.stroke();
    c.strokeStyle=i%2?'#ffbf89':'#fff8d6';c.lineWidth=.98;c.stroke();
  }
  c.restore();
  // The jumping friend reaches up on the beat. Chat jumps take precedence.
  const whiteHop=hopAt(l,t,true);
  const reach=(beat(phase,1.43,.84)+.56*beat(phase,2.35,.57)+
    .85*beat(phase,5.51,.94)+.46*beat(phase,7.74,.61))*tension;
  const up=Math.max(reach*.86,whiteHop.arc,yi.lift/66);
  const crouch=Math.max(whiteHop.bend,beat(phase,1.22,.29),beat(phase,5.29,.31));
  const wx=Math.min(x-119,152+11*sin(clock*1.6)+up*21+19*glide);
  shade(c,wx,662,58,up*66);
  at(c,wx,581.5-up*66+crouch*8,.05-.19*up+yi.lean);
  yi.rig.gazeY-=2.15*tension;
  yi.rig.gazeX+=1.8*tension;
  if(!whiteHop.arc){
    yi.rig.right=Math.min(2.36,.6+1.65*reach+yi.paw+.44*(1+sin(clock*3.2)));
    yi.rig.left=.46+reach*1.36+.36*(1+cos(clock*2))+.63*yi.paw;
  }
  drawBear(c,0,0,155,{white:true,time:t,dir:1,pose:tension>.1||up>0?'jump':'photo',
    hop:{arc:.11+.87*up,bend:crouch},acting:yi.rig});
  c.restore();
  glimmer(c,yi,wx-68,530-60*up,-1);
  if(tension>.25){
    for(let i=0;i<3;i++)star(c,wx+75+12*i,553-62*up+10*sin(clock*3+i),4+3*sin(clock*4+i),-.2+i*.35);
  }
  at(c,x,py,rot,1+bend*.11,1-bend*.12);
  bu.rig.gazeY+=1.4*tension;
  bu.rig.right=1.25+.43*sin(clock*6)+.4*bu.paw;
  bu.rig.left=1.52-.46*sin(clock*6)+.19*pull;
  bu.rig.wide ||= Math.abs(pull)>.26;
  drawBear(c,0,0,h,{time:clock*.77,dir:-1,pose:flight>.06||bounce>.45?'flight':'photo',
    yaw:.18*sin(clock*2.15)+.18*glide,acting:bu.rig});
  if(tension>.1||end>=0&&end<.56){
    c.save();c.globalAlpha*=1-ease((end-.28)/.28);ribbon(c,0,38,1);c.restore();
  }
  c.restore();
  glimmer(c,bu,x+63,py-28,1);
  if(tension>.25){
    for(const side of [-1,1]){
      const flip=.5+.5*sin(clock*8.47+side*PI/2);
      at(c,x+side*(26+flip*5),py+58,side*-.06,side,1);
      c.globalAlpha*=flip*tension;
      draw(c,'M5 -4Q10 4 3 10M11 -7Q18 3 11 9',null,'#94512c',1.8);c.restore();
    }
  }
  landingPuffs(c,x,601,end-.52);
  for(const i of [5,6,1,2,0,3,4]){
    const b=bob(i,clock,fanX,fanY);
    if(i<n){
      const born=change && i>=change.from?dt:age+.18-i*.039;
      const k=ease(born/.27)+.14*arc((born-.17)/.26);
      c.save();c.globalAlpha*=1-ease(end/.35);
      c.translate(0,-12*away);balloon(c,b,i,k);c.restore();
    }
    if(change && i>=change.to && i<change.from)burst(c,b,i,dt);
  }
  c.restore();
}

// Two quilted covers, each with a contrasting welt, gathered corners,
// embroidered motif and stitched hem. A single path is reused for clipping.
const cover='M-37 -22Q-47 -40 -27 -31Q-3 -38 26 -31Q46 -40 37 -21Q44 0 37 21Q45 38 27 31Q0 38 -27 31Q-47 39 -37 21Q-44 0 -37 -22Z';
function pillow(c,x,y,angle,white,sx=1,sy=sx){
  at(c,x,y,angle,sx,sy);
  const seam=white?'#ae623b':'#685194',base=white?'#ffb460':'#ad95ed',light=white?'#fff0a4':'#e2d7ff';
  const p=draw(c,cover,base,ink,2.7);
  c.save();c.clip(p);
  const g=c.createLinearGradient(0,-31,0,33);
  g.addColorStop(0,light);g.addColorStop(.62,base);g.addColorStop(1,seam);
  c.fillStyle=g;c.fillRect(-45,-38,90,76);
  if(white){
    c.fillStyle='#fff9d856';
    for(let n=-3;n<=3;n++){c.fillRect(n*15-3,-40,6,80);c.fillRect(-45,n*15-3,90,6);}
  }else{
    for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++)oval(c,i*18+(j%2)*8,j*14,2.15,2.15,'#fff6e0bd');
  }
  draw(c,'M-44 2Q-9 38 42 8V44H-44Z','#7d423424',null);
  draw(c,'M-27 -25Q-7 -31 17 -26',null,'#fff9e5a8',3.2);
  c.restore();
  draw(c,'M-33 -23L-25 -16M34 -24L26 -17M-34 25L-26 18M32 25L25 18',null,seam,1.6);
  c.setLineDash([2.4,3.2]);
  draw(c,'M-28 -23Q-1 -29 28 -23Q36 -1 28 23Q1 29 -28 23Q-35 3 -28 -23Z',null,'#fffbe5',1.25);
  c.setLineDash([]);
  if(white){
    for(let i=0;i<6;i++){c.rotate(PI/3);oval(c,0,-10,5.3,7.3,'#fffced');}
    oval(c,0,0,6.3,6.3,'#f27949');oval(c,-1.5,-2,2,1.5,'#ffcb83');
  }else{
    draw(c,'M0 -17Q2 -17 5 -6L16 -5Q19 -4 10 4L11 15Q10 17 0 10L-11 15Q-13 14 -10 4L-17 -4Q-17 -6 -5 -6Z','#ffea87',seam,1.5);
    oval(c,-4,0,1.35,1.85,ink);oval(c,4,0,1.35,1.85,ink);
    draw(c,'M-1 3Q0 5 1 3',null,ink,1.1);
  }
  c.restore();
}
function feather(c,x,y,a,k){
  at(c,x,y,a,k);
  draw(c,'M-11 5Q-11 -9 4 -8L2 -5L7 -7Q12 -7 14 -5Q12 1 7 3L5 1L5 4Q-5 9 -11 5Z','#fffef1','#a86e44',1.1);
  draw(c,'M-15 9Q-6 1 9 -3',null,'#d79859',1.4);c.restore();
}
const hitAt=.43;
function pose(l,a,t,white,shots,end,caption){
  const side=white?1:-1,dir=white?'yi':'bu';
  const rel=shots.findLast(v=>v.side===dir && v.at<=t),incoming=shots.findLast(v=>v.side!==dir && v.at+hitAt<=t);
  const shot=rel?t-rel.at:5,hit=incoming?t-incoming.at-hitAt:5;
  const jumping=hopAt(l,t,white),wink=arc(hit/.28),toss=arc(shot/.29);
  const recoil=arc(hit/.43),kick=arc((hit-.035)/.36);
  const win=end>0 && (white?a.score?.yi>a.score?.bu:a.score?.bu>a.score?.yi);
  const cheer=win?arc(end/.57)+.58*arc((end-.57)/.49):0;
  const gait=t*3.55+(white?0:2.8);
  const actor=roomAct(caption,t,white);
  // Between real throws they take turns feinting and hiding behind a pillow.
  // Neither the pillow nor a point changes sides until an actual shot arrives.
  const beatTime=(t-a.start+(a.serial%4)*.64+(white?0:4.6))%9.2;
  const last=shots.at(-1);
  const free=(end>=0?0:ease((a.end-t)/.65))*(last?ease((t-last.at-.8)/.59):1)*
    (1-clamp(jumping.arc*2+jumping.bend));
  const feint=beat(beatTime,.58,1.76)*free;
  const guard=beat(beatTime,5.61,1.66)*free;
  const doubleStep=(beat(beatTime,.32,.46)+.82*beat(beatTime,.86,.46))*free;
  const cuddle=beat(beatTime,2.83,1.36)*free;
  const lift=Math.max(cheer*40,jumping.arc*63,kick*22,toss*7,actor.lift*free,16*doubleStep);
  const x=(white?123:417)+side*(sin(gait)*4+13*toss-27*recoil+36*feint-14*guard);
  const y=575-lift+8*jumping.bend+5*wink+1.8*cos(gait)+5*guard;
  const tilt=side*(.027*sin(gait)-.21*recoil+.115*toss+.125*feint-.107*guard+actor.lean*free);
  const rig=actor.rig;
  rig.gazeX+=1.6+feint;
  rig.tilt+=.13*cuddle-.095*guard;
  rig.wide ||= guard>.24;
  rig.smile ||= cuddle>.54&&!actor.speakingWeight;
  if(free>.1){
    rig.left=.6+feint+.36*guard;
    rig.right=Math.min(2.45,.3+.26*(1+sin(gait))+actor.paw+1.2*doubleStep+.47*guard);
  }
  return {white,side,x,y,shot,hit,lift,toss,wink,tilt,jumping,cheer,gait,guard,feint,cuddle,actor};
}
function fighter(c,p,t,end){
  const {white,x,y,side,wink,toss,shot,tilt,jumping,cheer,gait,guard,feint,cuddle,actor}=p;
  shade(c,x,654,57,p.lift);
  const reach=Math.max(toss,cheer,jumping.arc);
  at(c,x,y,tilt,1+wink*.12,1-wink*.09);
  drawBear(c,0,0,152,{white,time:t+(white?0:.36),dir:side,acting:actor.rig,
    pose:wink>.42?'slip':reach>.03?'jump':'photo',progress:0,
    hop:{arc:reach,bend:jumping.bend}});
  c.restore();
  glimmer(c,actor,x-side*68,y-43,-side);
  const reload=shot<.045?1:ease((shot-.26)/.25);
  if(reload>.015){
    const rest=ease(end/.48);
    const px=x+side*(49+5*cos(gait*.8)+rest*20-25*guard+9*feint-37*cuddle);
    const py=mix(y+37+sin(gait)*3-34*guard-26*feint-9*cuddle,634,rest);
    const k=.88*reload*(1-rest*.16);
    pillow(c,px,py,-side*(.29+.08*cos(gait)-.15*wink+.69*guard-.49*feint-.43*cuddle),white,k);
    if(rest<.1 && k>.55){
      // One paw overlaps the seam so the pillow reads as held.
      at(c,px-side*k*29,py+2,side*.18,side*k,k);
      draw(c,'M-10 -6C-4 -13 12 -12 12 -3Q14 9 0 9Q-6 8 -10 4',white?'#fafaf8':'#e6b090','#462119',2.6);
      c.restore();
    }
  }
  if(cheer>.05){
    star(c,x-side*72,y-56,12*cheer,.18);
    star(c,x+side*71,y-68,8*cheer,-.27,'#fff3a1');
  }
}
function impact(c,x,y,dt,side,seed){
  const u=clamp(dt/.32);
  if(u<1){
    at(c,x,y,side*.16,.45+ease(u)*.93);
    c.globalAlpha*=1-ease((u-.38)/.62);
    draw(c,'M-48 -14L-32 -22L-37 -44L-14 -35L-4 -54L8 -36L31 -47L29 -25L50 -21L37 -4L51 9L30 15L33 39L10 31L0 46L-11 30L-35 36L-31 15L-52 11L-38 -1Z','#fff1a9','#e89445',1.9);
    c.restore();
  }
  for(let i=0;i<8;i++){
    const v=clamp(dt/(.82+(i%4)*.098)),dir=i%2?-1:1;
    if(v>=1)continue;
    const dx=dir*(32+(i*37%69))*(1-(1-v)**3)+8*sin(seed+i+v*7);
    const dy=-(54+15*(i%4))*4*v*(1-v)+v*v*68;
    c.save();c.globalAlpha*=1-ease((v-.68)/.32);
    if(i===0||i===3)star(c,x+dx,y+dy,9-4*v,side*v*3);
    else feather(c,x+dx,y+dy,seed+i+dir*v*5.2,.55+i*.065);
    c.restore();
  }
}
function volley(c,l,t,shot,from,to){
  const u=t-shot.at;
  if(u<.04||u>1.6)return;
  const side=from.side,white=from.white,seed=shot.at*2;
  const dt=u-hitAt;
  // Predict the target's height at contact using the same public jump arc.
  const leap=hopAt(l,shot.at+hitAt,to.white).arc;
  const hitX=(white?417:123)-side*45,hitY=552-leap*63;
  if(dt<0){
    const f=clamp((u-.04)/(hitAt-.04)),h=white?114:72;
    const x=mix(from.x+side*52,hitX,f),y=mix(from.y+30,hitY,f)-4*h*f*(1-f);
    shade(c,x,655,30,655-y);
    at(c,x,y,side*(-.5+f*.75),side,1);
    c.globalAlpha*=arc(f);
    draw(c,'M-40 -9Q-64 -7 -80 0M-38 3Q-65 9 -73 15M-39 14L-57 21',null,'#fffbe7',3.8);
    c.restore();
    pillow(c,x,y,side*(-.29+f*PI*1.1),white,.88+arc(f)*.14);
    return;
  }
  impact(c,hitX,hitY,dt,side,seed);
  if(dt<.49){
    const p=clamp(dt/.49),squish=arc(dt/.15),k=.93-.56*ease(p);
    c.save();c.globalAlpha*=1-ease((p-.58)/.42);
    pillow(c,hitX-side*62*p,hitY-37*arc(p)+78*p*p,-side*(.14+p*2.1),white,k*(1-.43*squish),k*(1+.28*squish));
    c.restore();
  }
}
export function drawPillows(c,s,t){
  const l=s.lobby,a=l.activity,shots=a.shots??[],end=finishAge(a,t);
  const yi=pose(l,a,t,true,shots,end,s.roomCaption),bu=pose(l,a,t,false,shots,end,s.roomCaption);
  begin(c);
  for(let i=0;i<5;i++)feather(c,90+i*88,658+5*sin(i*4),i+.12*sin(t*2+i),.59+.09*(i%3));
  // A loose sofa feather follows a draught. No hit effect or score is implied.
  const swirl=(t-a.start+a.serial)%7.3;
  if(swirl<4 && !shots.length && end<0){
    const u=swirl/4;
    c.save();c.globalAlpha*=beat(u,0,1);
    feather(c,255+53*sin(u*8.4),408+232*u+8*cos(u*16),.82*sin(u*14),.86);
    c.restore();
  }
  fighter(c,yi,t,end);fighter(c,bu,t,end);
  for(const shot of shots){
    const white=shot.side==='yi';
    volley(c,l,t,shot,white?yi:bu,white?bu:yi);
  }
  c.restore();
}
