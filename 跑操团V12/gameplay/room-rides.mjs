import {drawBear} from './bears.mjs';
import {oval,box,grad,TAU,clamp} from './field.mjs';
import {fitName,drawName} from './nametags.mjs';

const ink='#59352c',cream='#fff9e4',gold='#ffc44b',coral='#f45e53';
const {sin,cos}=Math;
const outlines=new Map(),desks=new WeakMap();
const speed=146, gap=136/speed, pass=650/speed;

// The leading edge of the next toy can enter as soon as the previous
// nameplate clears the gate. An existing rider finishes their own pass even
// when the roster grows or a gift moves them to the front of the race.
function slots(c,s,t,roster) {
  const times=s.lobby.riderTimes||{};
  let desk=desks.get(c);
  if(!desk||desk.round!==s.round||t<desk.time-.16||t-desk.time>pass*2) {
    desk={round:s.round,last:Math.max(0,t-pass+.54)-gap,history:new Map(),guestStreak:0};
    desks.set(c,desk);
  }
  desk.time=t;
  const list=desk.history;
  for(const record of list.values())record.player=null;
  for(const player of roster){
    if(!player||!Number.isSafeInteger(player.id)||player.id===0||player.demo||
        (player.id<0&&!Array.isArray(s.lobby.riders)))continue;
    const id=player.id,joined=Number.isFinite(player.at)?player.at:Number.isFinite(times[id])?times[id]:0;
    let record=list.get(id);
    if(!record||record.joined!==joined){
      record={joined,start:-Infinity,name:player.name,toy:(Math.abs(id)-1)%4};
      // If a guest joins the race mid-pass, keep their ride moving instead
      // of painting two copies or teleporting them back to the edge.
      if(id>0)for(const [oldId,old] of list){
        if(oldId<0 && old.name===player.name && t-old.start<pass){
          record.start=old.start;record.toy=old.toy;list.delete(oldId);break;
        }
      }
      list.set(id,record);
    }
    record.player=player;
  }
  for(const [id,record] of list)if(!record.player)list.delete(id);
  // At most one ride per person on screen. New arrivals go first, then
  // the least recently seen. Simultaneous joins keep their original order.
  const locate=s.hosted&&s.lobby.locateUntil>t?s.lobby.locateId:null;
  while(desk.last+gap<=t){
    let next=null,due=Infinity;
    for(const r of list.values()){
      const at=Math.max(desk.last+gap,r.joined,r.start+pass);
      if(at>t)continue;
      // Put a requested rider in the next free slot, even when a full
      // roster takes longer to rotate than the four-second locator.
      if(r.player.id===locate){next=r;due=at;break;}
      // Keep the roster in rotation even when entirely new visitors come
      // in faster than this single lane can display them.
      const priority=next && desk.guestStreak>=3 && (r.player.id>0)!==(next.player.id>0);
      if(!next||at<due||(at===due&&(priority ? r.player.id>0 :
          r.start<next.start||(r.start===next.start&&r.joined>next.joined)))){next=r;due=at}
    }
    if(!next)break;
    next.start=desk.last=due;
    desk.guestStreak=next.player.id>0?0:desk.guestStreak+1;
  }
  return list;
}

function paint(c,d,fill,stroke=ink,width=1.6) {
  let p=outlines.get(d);
  if(!p){p=new Path2D(d);outlines.set(d,p)}
  if(fill){c.fillStyle=fill;c.fill(p)}
  if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke(p)}
}
function line(c,d,s=ink,w=1.6){paint(c,d,null,s,w)}
function at(c,x,y,theta=0,k=1){
  c.save();c.translate(x,y);if(theta)c.rotate(theta);if(k!==1)c.scale(k,k);
}
function dot(c,x,y,r,fill,edge=ink,w=1.3) {
  oval(c,x,y,r,r,fill);
  if(edge){c.lineWidth=w;c.strokeStyle=edge;c.stroke()}
}
function star(c,x,y,k){
  at(c,x,y,-.12,k);
  paint(c,'M0 -7L2 -3L7 -2L4 1L4 6L0 4L-4 6L-4 1L-7 -2L-2 -3Z',cream,'#b2782a',1.1);
  c.restore();
}
function wheel(c,x,y,r,d,color,spokes=false){
  at(c,x,y,d/r,r/10);
  dot(c,0,0,9.6,'#4a3b46',ink,1.4);
  dot(c,0,0,7.1,spokes?'#fff6d5':color,ink,1.25);
  if(spokes){
    for(let i=0;i<3;i++){line(c,'M0 -6.8V6.8','#b37852',1.2);c.rotate(TAU/6)}
  }else{
    line(c,'M-5.2 -1Q-4 -5 0 -5.2',cream,1.75);
    dot(c,4.8,1.6,1.15,cream,null);
  }
  dot(c,0,0,2.55,spokes?coral:cream,ink,1.1);c.restore();
}
function paw(c,p,x,y,k=1){
  at(c,x,y,.21,k);oval(c,0,0,4.2,3.3,p.white?'#fffdf8':'#e6b090');
  c.strokeStyle=ink;c.lineWidth=1.35;c.stroke();c.restore();
}
function bear(c,p,x,y,t,angle=0){
  at(c,x,y,angle);
  // Clip below the hips so the same supplied rig can sit in each toy.
  c.beginPath();c.rect(-32,-33,64,51);c.clip();
  drawBear(c,0,0,52,{white:p.white,pose:sin(.92*t)>.56?'photo':'stand',time:t});
  c.restore();
}
function trike(c,p,t,d) {
  const ped=d/14;
  wheel(c,-30,-13,8,d,'#61bdd0');
  paint(c,'M-35 -15L-19 -10L23 -14L13 -27L-8 -24L-19 -15Z','#65d2ca');
  box(c,-39,-28,23,14,4,'#ef8155',ink,1.6);
  box(c,-41,-30,27,5,2,'#ffc849',ink,1.4);
  star(c,-30,-20,.68);
  line(c,'M-10 -13L-8 -30M-15 -27H-3',ink,4.8);
  wheel(c,25,-14,14,d,'#ffb744',true);
  line(c,'M25 -14L14 -37H5',ink,4.6);line(c,'M25 -14L14 -37H5','#55b9c1',2);
  box(c,12,-40,8,5,2,gold,ink,1.4);
  bear(c,p,-7,-43+1.2*sin(ped),t,.035*sin(ped));
  // A bent leg follows the crank instead of sliding over the frame.
  at(c,-9,-28,-.24+.21*cos(ped));
  paint(c,'M-5 -1Q-9 3 -3 11L4 13Q11 11 6 6L2 3L4 -1',p.white?'#fffdf8':'#e6b090',ink,1.45);
  box(c,-1,9,10,5,2.5,'#e9674d',ink,1.3);c.restore();
  wheel(c,-21,-10,10,d,'#ffd25b',true);
  paw(c,p,6,-36);
}
function car(c,p,t,d) {
  at(c,0,-1+.8*sin(t*9));
  paint(c,'M-40 -16L-42 -27L-34 -28L-24 -19H14L23 -14Z','#da4544');
  box(c,-43,-30,17,5,2.5,gold,ink,1.5);
  bear(c,p,-7,-43+.75*sin(6*t),t,.035*sin(t*4));
  line(c,'M12 -17L8 -32M3 -30L13 -34',ink,3.2);
  paint(c,'M21 -19L15 -36Q14 -40 19 -37L33 -19Z','#8edbea');
  line(c,'M20 -33L24 -26','#effefe',1.8);
  paint(c,'M-39 -20Q-38 -31 -25 -31L-13 -25H13L19 -27Q38 -28 41 -16L42 -9Q37 -6 28 -7H-32Q-43 -8 -39 -20Z',grad(c,-31,-8,'#ff9170','#f6534a','#d9443d'),ink,2);
  line(c,'M-35 -23L-24 -25M18 -24Q29 -26 34 -21','#ffcca1',2);
  box(c,-13,-15,26,4,2,'#ffc047');
  box(c,32,-20,9,6,3,cream,ink,1.2);
  star(c,0,-19,.98);paw(c,p,-17,-25);paw(c,p,7,-32,.92);
  c.restore();
  wheel(c,-24,-10,10,d,gold);wheel(c,25,-10,10,d,gold);
}
function pony(c,p,t){
  const a=sin(t*4.65);
  at(c,0,-4+a*a*1.35,.116*a);
  paint(c,'M-24 -29Q-45 -41 -42 -17Q-40 -14 -43 -11Q-30 -10 -30 -21Q-29 -25 -20 -22Z','#f6a74b');
  line(c,'M-28 -27Q-38 -29 -37 -18','#ffe288',1.9);
  bear(c,p,-6,-40,t,-.05*a);
  paint(c,'M-28 -19Q-32 -30 -17 -30H6Q13 -31 14 -39L21 -53Q28 -52 30 -45L40 -37Q45 -28 36 -28L26 -30L20 -18L25 -6H16L10 -17H-13L-18 -6H-27L-22 -18Z',cream,ink,1.85);
  paint(c,'M11 -26Q14 -36 21 -42Q14 -39 16 -43Q20 -47 23 -47Q25 -52 19 -51Q9 -49 10 -43Q4 -44 7 -37Q0 -36 5 -30Z','#f79f43',ink,1.5);
  paint(c,'M22 -46Q16 -59 22 -55L29 -47','#ffdbad',ink,1.6);
  dot(c,29,-41,1.7,ink,null);oval(c,36,-33.8,5.5,3.9,'#ffab94',-.02);
  dot(c,38,-35,1.1,ink,null);line(c,'M30 -34Q21 -36 19 -40','#ce7657',1.4);
  paint(c,'M-18 -30H4L1 -21Q-7 -16 -17 -22Z','#ec7362');star(c,-7,-25,.6);
  paw(c,p,-10,-18,.96);paw(c,p,7,-35);
  paint(c,'M-40 -13Q0 2 40 -13Q44 -14 42 -9Q3 8 -42 -8Q-45 -11 -40 -13Z','#e59948',ink,1.8);
  line(c,'M-27 -7Q0 0 27 -7','#ffdf83',1.8);
  c.restore();
}
function dino(c,p,t,d){
  const a=sin(7*t);
  at(c,0,-1+a*.94);
  bear(c,p,-6,-44+a*.65,t,-.036*a);
  paint(c,'M-38 -20L-40 -30L-31 -27L-29 -34L-19 -29M12 -40Q8 -46 16 -47Q10 -52 19 -53Q17 -62 25 -57L32 -52Z','#ff9b54',ink,1.65);
  paint(c,'M-40 -26Q-34 -20 -24 -27Q-15 -32 -3 -29Q12 -26 13 -41Q12 -56 25 -55Q37 -55 37 -45Q46 -43 42 -35Q39 -31 31 -32Q30 -9 11 -8H-8Q-35 -8 -40 -26Z',grad(c,-52,-9,'#92df86','#50c696'),ink,1.85);
  paint(c,'M-9 -11Q7 -12 17 -27Q21 -34 29 -33Q27 -11 11 -10Z','#ffefa5',null);
  for(let i=0;i<3;i++)oval(c,-27+i*7,-21-i%2*3,2.6,2.2,'#278d77');
  dot(c,26,-46,2.15,ink,null);dot(c,38,-41,1.05,ink,null);
  oval(c,23,-40,3.6,2.3,'#ff9990');line(c,'M33 -38Q36 -35 40 -37',ink,1.1);
  paint(c,'M-17 -29Q-14 -32 3 -30L2 -22Q-7 -18 -15 -22Z',gold,ink,1.4);
  paw(c,p,-8,-20);paw(c,p,10,-35);
  c.restore();
  wheel(c,-18,-8,8,d,'#ffae55');wheel(c,17,-8,8,d,'#ffae55');
}
const toys=[trike,pony,dino,car];
const trims=['#c7882e','#cc7764','#4b9a75','#d8654c'];
function label(c,p,x,kind,found){
  // Plate widths are smaller than the 136px spacing. Move only the edge
  // plates inward and fade the complete name, never a clipped substring.
  const a=clamp(Math.min(x-48,492-x)/17);
  if(!a)return;
  const layout=fitName(c,p.name,105,14.3,2,30);
  const w=Math.max(43,layout.width+13),h=Math.ceil(layout.height)+5;
  const center=clamp(x,w/2+3,537-w/2),bottom=713;
  c.save();c.globalAlpha*=a;
  box(c,center-w/2,bottom-h+1.5,w,h,8,'#9c62375c');
  box(c,center-w/2,bottom-h,w,h,8,found?'#ffeb81':'#fffef6',found?'#ae681c':trims[kind],found?2.4:1.55);
  const ptr=clamp(x,center-w/2+12,center+w/2-12);
  at(c,ptr,bottom);
  paint(c,'M-5 -.7L0 4L5 -.7','#fffef6',trims[kind],1.45);
  c.restore();
  drawName(c,layout,center,bottom-h/2,'#4b3024');
  c.restore();
}

export function drawRoomRides(c,s,t){
  const roster=Array.isArray(s.lobby?.riders)?s.lobby.riders:s.players;
  if(!s.lobby||!roster?.length){desks.delete(c);return}
  if(!Number.isFinite(t))return;
  const riders=slots(c,s,t,roster);
  c.save();c.beginPath();c.rect(0,677,540,120);c.clip();
  c.lineJoin=c.lineCap='round';
  for(const r of riders.values()){
    const age=t-r.start;
    if(age<0||age>=pass)continue;
    const p=r.player,d=age*speed,x=d-49;
    if(x>589)continue;
    const kind=r.toy;
    const phase=t+1.383*p.id;
    const ground=788+sin(phase*2.1)*1.25;
    at(c,x,ground);
    oval(c,0,-.3,40,4,'#9e623839');
    line(c,'M-53 -12H-46M-57 -19H-49','#fffef0d9',2);
    toys[kind](c,p,phase,d);
    c.restore();
    label(c,p,x,kind,s.hosted&&s.lobby.locateId===p.id&&s.lobby.locateUntil>t);
  }
  c.restore();
}
