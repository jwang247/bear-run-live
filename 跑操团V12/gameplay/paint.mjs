import {isCharmed,isShowingOff} from './race-course.mjs';
import {clockInBeijing} from './beijing-clock.mjs';
export {clockInBeijing};
import {createTrackHud,icon} from './track-hud.mjs';
import {teamCamera,visibleTeamArea} from './team-camera.mjs';
import {ready,atStart,hostMast,photoResult,waterCup,activityCue} from './host-display.mjs';
import {venueFor} from './venues.mjs';
import {drawSummer,summerMotion} from './summer-art.mjs';
import {drawWinter,winterMotion} from './winter-art.mjs';
const winter=key=>key==='xmas'||key==='snow';
import {playSpace,paintShade,paintAlbum,photoCam,giftPanel,joinPanel} from './phone-stage.mjs';
import {arrangeEffects,drawCharm,drawHop,drawLink,drawFeature,drawJets} from './effects.mjs';
import {teamPainter} from './bears.mjs';
import {drawAlbum} from './race-album.mjs';
import {drawRaceLanes,drawNitro,drawPeels,drawPowerTrails} from './race-effects.mjs';
import {drawGiftArrival,stageRect,glint} from './gift-arrival.mjs';
import {sprintRibbon,teamDisc,captainBadge,drawCaptainCheer} from './camp-effects.mjs';
import {campStyle,drawBadges,fitName,drawName} from './nametags.mjs';
import {WARMUP,LAP_METERS,JUMP_SECONDS,PACER_ROW,advanceCourse,standings,raceRemaining,CAMP_SECONDS,STEP_SECONDS,teamRules,holdLaneEffects} from './game.mjs';
import {trackBounds,clampTrackX,trackLayer,track,runningOrder,runnerSize,layer,oval,seeded,clamp,mix,ease,TAU,W,H,box,text} from './field.mjs';

const rand=seeded(8283);
const drops=Array.from({length:138},()=>({x:rand()*W,y:rand()*H,r:rand(),v:rand()+.55}));

export function liveNotice(c,s,ms=Date.now()) {
  hostMast(c,s,clockInBeijing(ms));
}

// The clue belongs to a moving pacer, not the fixed prompt above the track.
const clues={star:'#9a5106',heart:'#c43862',sun:'#d56b08',flower:'#8a3cac'};
function drawClue(c,cue,anchor,obstacles,view,zoom){
  if(!anchor||!cue||!Object.hasOwn(clues,cue.mark))return;
  const {mark,age}=cue,ink=clues[mark],beat=Math.sin((age||0)*6);
  const {x,y,dir}=anchor;
  const pad=19+3/zoom;
  let best,penalty=Infinity;
  for(const [dx,dy] of [[dir*41,0],[-dir*41,0],[0,-26],[dir*28,-24],[-dir*28,-24]]){
    const cx=clamp(x+dx,view.left+19,view.right-19),cy=clamp(y+dy,view.top+pad,view.bottom-pad);
    let cost=Math.abs(cx-x-dx)+Math.abs(cy-y-dy);
    for(const o of obstacles){
      const w=15+o.w/2-Math.abs(o.x-cx),h=16+o.h/2-Math.abs(o.y-cy);
      if(w>0&&h>0)cost+=w*h*(o.weight??1);
    }
    if(cost<penalty){best={x:cx,y:cy,w:30,h:32,weight:18};penalty=cost;}
    if(!cost)break;
  }
  obstacles.push(best);
  c.save();c.translate(best.x,best.y+beat*1.8);
  oval(c,0,0,16+beat,16+beat,'#fff49d88');
  oval(c,0,0,13.5,13.5,ink);
  oval(c,0,0,12,12,'#fffdf4');
  c.lineJoin='round';c.lineWidth=1.4;c.strokeStyle=ink;
  if(mark==='sun'){
    oval(c,0,0,5,5,'#f39c0b');
    c.strokeStyle='#df8500';c.lineWidth=2;c.lineCap='round';
    for(let i=0;i<8;i++){
      c.beginPath();c.moveTo(0,7.5);c.lineTo(0,9);c.stroke();c.rotate(TAU/8);
    }
  }
  else if(mark==='flower'){
    for(let i=0;i<5;i++){
      oval(c,0,-6,3.5,4.5,'#cd75ef');c.stroke();c.rotate(TAU/5);
    }
    oval(c,0,0,3.8,3.8,'#ffd751');c.stroke();
  }else{
    c.beginPath();
    if(mark==='heart'){
      c.moveTo(0,9);c.bezierCurveTo(-19,-4,-6,-13,0,-6);
      c.bezierCurveTo(6,-13,19,-4,0,9);
    }else{
      for(let i=0;i<10;i++){
        const a=i*TAU/10,r=i%2?5:10.8;
        c.lineTo(r*Math.sin(a),-r*Math.cos(a));
      }
    }
    c.closePath();c.fillStyle=mark==='star'?'#ffcc29':'#ff678c';c.fill();c.stroke();
  }
  c.restore();
}

function weather(c,sky,t,venue) {
  c.save();
  if(sky==='rain') {
    c.fillStyle='#43668927';c.fillRect(0,0,W,H);
    c.strokeStyle='#ecfaffb0';c.lineWidth=1.25;
    c.beginPath();
    for(const d of drops) {
      const y=(d.y+t*520*d.v)%H,x=(W+d.x-y*.18)%W;
      c.moveTo(x,y);c.lineTo(x-3,y+14*d.r+4);
    }
    c.stroke();
  } else if (sky==='snow') {
    c.fillStyle=venue==='xmas'?'#c1e6fa0b':venue==='snow'?'#c1e6fa1c':'#c1e6fa52';c.fillRect(0,0,W,H);
    for(const d of drops) {
      oval(c,d.x+Math.sin(t+d.y)*20,(d.y+t*56*d.v)%H,1+2*d.r,1+2*d.r,'#fffefadc');
    }
  } else {
    for(const d of drops.slice(0,13)) {
      oval(c,d.x+Math.sin(t+d.y)*14,(d.y+t*37*d.v)%H,4,1.9,'#fff9d3c7',t+d.x);
    }
  }
  c.restore();
}

function ground(c,x,y,size,high=false) {
  oval(c,x+1,y+.47*size,size*.39,size*.076,'#49270938');
  if(high){
    c.beginPath();c.ellipse(x,y+.445*size,size*.52,size*.135,0,0,TAU);
    c.strokeStyle='#fff89f';c.lineWidth=3;c.stroke();
  }
}

function flash(c,x,y,t) {
  for(let i=0;i<6;i++){
    const v=i*TAU/6+t*2;
    const r=22+3*Math.sin(t*8+i);
    oval(c,x+r*Math.cos(v),y+r*Math.sin(v),2.2,3,'#fff7a4',v);
  }
}

// Keep existing runners moving on the bend as new viewers join or trade places.
function formation(slots,p,t) {
  const prev=slots.get(p.id);
  const lane=p.lane,row=p.baseRow??p.row,bend=p.bend??0;
  // A change of allegiance swaps sprite and lane in the same frame.
  if (!prev || t<prev.since || prev.camp!==p.camp) {
    slots.set(p.id,{camp:p.camp,lane,row,fromLane:lane,fromRow:row,bend,since:t});
    return p;
  }
  const u=ease((t-prev.since)/.56);
  const fromLane=mix(prev.fromLane,prev.lane,u),fromRow=mix(prev.fromRow,prev.row,u);
  // Blend the change in curvature when the pack opens or closes a file.
  // While the roster stays put, follow the live bend without delaying it.
  const moving=lane!==prev.lane || row!==prev.row;
  const targetBend=moving?prev.bend:bend;
  const fromBend=mix(prev.fromBend??targetBend,targetBend,u);
  if (moving) {
    slots.set(p.id,{camp:p.camp,lane,row,fromLane,fromRow,fromBend,bend,since:t});
  }else prev.bend=bend;
  return {lane:fromLane,row:fromRow+(p.lag??0)+fromBend};
}

// The starter's clock only drives warm-up moves and acknowledgements.
// Timed rides, team effects and the lap clock start on the whistle.
export function startingLine(s){
  const hop=s.lobby.hop;
  return {...s,leader:0,yiMate:0,buMate:0,effects:[],
    jump:hop&&ready(s)?{id:hop.white?-1:-2,at:hop.at,until:hop.at+JUMP_SECONDS}:null};
}

// Backfill arrivals on renderer snapshots from older live hosts. A null
// freeJoinAt is an explicit gift seat, only a missing field needs inference.
const snapshotClock=s=>s.now-(s.lobby?.remaining??0);
const continuous=s=>ready(s)&&s.source.connected&&!s.source.reconnecting&&!(s.photoUntil>s.now);
export function syncWarmHearts(s,last){
  if(!last || s.round!==last.round || s.companionSeed!==last.companionSeed || !s.players.length)return;
  const previous=new Map(last.players.map(p=>[p.id,p]));
  const now=snapshotClock(s),gap=now-snapshotClock(last);
  const fresh=continuous(s)&&continuous(last)&&gap>=0&&gap<=.8;
  const receipts=s.feed?.filter(e=>e.seq>(last.feed?.[0]?.seq??0))??[];
  for(const p of s.players){
    if(p.warmHeartAt!=null || p.id<=0)continue;
    const old=previous.get(p.id);
    if(old){
      if(old.warmHeartAt!=null)p.warmHeartAt=old.warmHeartAt;
      if(p.freeJoinAt===undefined && old.freeJoinAt!=null && now-old.freeJoinAt<2.6)p.freeJoinAt=old.freeJoinAt;
    }else if(s.lobby && last.lobby && ready(s) && ready(last) &&
             receipts.some(e=>e.sound==='heart' && e.message.replace(/ ×\d+$/u,'')===p.name+' · 加入跑操') &&
             !s.players.some(q=>q.id!==p.id && q.name===p.name)){
      p.warmHeartAt=now;
    }else if(p.freeJoinAt===undefined && fresh && p.joined>=last.now-1e-6 &&
             !receipts.some(e=>e.message.startsWith(p.name+' · '))){
      p.freeJoinAt=s.lobby?now:p.joined;
    }
  }
}

// Approach along the runner's own lane, following any change in formation.
// Both the feet and the shadow meet the moving slot at the end of the jump.
function heartArrival(a,age,front,slot,shape,busy){
  a.high=true;
  const u=ease((age-.16)/.82),arc=4*u*(1-u);
  const pop=ease(age/.18),settle=ease((age-.98)/.27);
  const accent=1-ease((age-2.05)/.55);
  const {size}=a;
  a.size=size+(busy?2:6)*accent+(1-u)*mix(-19,busy?8:27,pop);
  if(age<1.25){
    const {x,y}=track(front-(busy?.026:.046)*(1-u),slot.row,slot.lane,shape);
    const lift=busy?34:54;
    a.x=clampTrackX(x,a.size*.56);
    a.y=y-lift*arc-8*Math.sin(Math.PI*settle);
    a.shadow=[a.x,y];
    a.arrival=age;
    a.busyArrival=busy;
    if(u<1)a.pose='run';
  }
  return a;
}

function drawWelcome(c,a){
  const u=clamp(a.arrival/1.25);
  c.save();
  c.globalAlpha*=ease(u/.1)*(1-ease((u-.67)/.33));
  for(const side of a.busyArrival?[1]:[-1,1]){
    const x=a.x+side*(a.size*.47+10*u);
    const y=a.y+a.size*(.21-.63*u)+(side<0?3:-4);
    icon(c,'heart',x,y,(a.busyArrival?9:13)+6*Math.sin(Math.PI*u));
  }
  c.restore();
}

// Follow the same moving lane into the new slot. Keep a separate ground
// point so the shadow, the landing ring and the feet agree even on bends.
function joinArrival(a,age,front,slot,shape){
  a.high=true;
  a.joinAge=age;
  if(age>=1.65)return;
  const packed=a.p.packed;
  const u=ease((age-.14)/1.08),arc=4*u*(1-u);
  const from=track(front-(packed?.028:.052)*(1-u),slot.row,slot.lane,shape);
  const bounce=Math.sin(Math.PI*clamp((age-1.22)/.32));
  const grow=ease(age/.38),settle=ease((age-.86)/.79);
  a.size*=mix(.32,1+(packed?.28:.48)*(1-settle),grow);
  // Limit lift on the top bend to keep ears clear of the vote bar.
  const lift=clamp(from.y-trackBounds.roadTop-a.size*.18,0,packed?49:78);
  a.x=clampTrackX(from.x,a.size*.56);
  a.y=from.y-lift*arc-9*bounce;
  a.dir=from.dir;
  a.shadow=[a.x,from.y];
  if(age<1.54){
    a.pose='jump';
    a.joinHop={arc:arc+.18*bounce,bend:1-grow+.7*Math.max(0,1-Math.abs(age-1.22)/.13)};
  }
}

function joinSparkles(c,a){
  const age=a.joinAge,land=clamp((age-1.22)/.68);
  c.save();
  if(land>0 && land<1){
    const r=a.size*(.35+.65*land);
    c.globalAlpha*=1-land;
    c.beginPath();c.ellipse(a.x,(a.shadow?.[1]??a.y)+a.size*.45,r,r*.26,0,0,TAU);
    c.strokeStyle='#ffbd25';c.lineWidth=8;c.stroke();
    c.strokeStyle='#fffbd0';c.lineWidth=4;c.stroke();
  }
  c.restore();
  c.save();
  c.globalAlpha*=1-ease((age-1.72)/.88);
  for(let i=0;i<(a.p.packed?4:6);i++){
    const angle=age*2.5+i*TAU/(a.p.packed?4:6);
    const r=a.size*(.58+.16*land),star=9+3*Math.sin(9*age+i*2);
    const x=a.x+r*Math.cos(angle),y=a.y+r*.87*Math.sin(angle);
    glint(c,x,y,star+1,'#ffb009');c.strokeStyle='#c56a05';c.lineWidth=1.4;c.stroke();
    glint(c,x,y,star*.68,'#ffffdd');
  }
  c.restore();
}

// The gift close-up always has priority over the short welcome card.
function joinWelcome(c,group){
  const arrivals=group.filter(a=>a.joinAge!=null);
  if(!arrivals.length)return;
  const {p,joinAge:age}=arrivals.reduce((a,b)=>a.joinAge<b.joinAge?a:b);
  const {x,y,width:w,height:h}=stageRect,style=campStyle[p.camp];
  const fade=ease(age/.22)*(1-ease((age-2.18)/.42));
  c.save();c.globalAlpha*=fade;c.translate(x+w/2,y+h/2);c.scale(.88+.12*fade,.88+.12*fade);
  box(c,-w/2,-h/2,w,h,15,'#fff9db','#fff',2,2);
  box(c,-w/2+1,-h/2+1,w-2,h-2,14,'#fff9db',style.rim,2);
  const many=arrivals.length>1;
  text(c,many?'欢迎新队友':'欢迎加入'+style.label,0,-9,13,112,style.ink);
  const name=many?arrivals.length+' 位小熊入队啦':p.name;
  drawName(c,fitName(c,name,w-18,17,1),0,8,style.ink);
  for(const side of [-1,1])glint(c,side*58,-9,6,'#ed9700');
  c.restore();
}

export function cast(s,front,t,slots,order) {
  // Reserve the actual prop rows on entry, even if two senders were
  // side by side. On exit, let the remaining vehicles close the gap together.
  const props=s.effects.filter(e=>e.at<=t && e.until>t && ['emperor','tycoon','water'].includes(e.kind));
  const entering=props.some(e=>slots.get(e.id)?.prop!==e.kind);
  if(entering) for(const e of props)slots.delete(e.id);
  const leader=s.leader;
  const result=[];
  const waiting=atStart(s);
  const racing=!!s.camps && !waiting && !s.photo && ready(s);
  const arrivalClock=waiting?s.now-(WARMUP-Math.min(t,WARMUP)):t;
  const busy=(waiting||s.elapsed<1.25) && s.players.filter(p=>arrivalClock-p.warmHeartAt<1.25).length>1;
  for (const p of order.team) {
    const isLeader=leader===p.id;
    const slot=formation(slots,p,t);
    const prop=props.find(e=>e.id===p.id);
    slots.get(p.id).prop=prop?.kind;
    const position=track(front,slot.row,slot.lane,s.trackShape);
    let {x,y,dir}=position;
    const age=arrivalClock-p.warmHeartAt;
    // Leave room for a second file on crowded tracks. Keep pacers prominent.
    // Hand-holding pairs share a row, including when both teams line up.
    const baseSize=p.mate?(s.weather==='sun'?58:56):mix(runnerSize(p.packed,s.weather),36,p.density??0);
    const captainBonus=p.mate?10:12;
    const arriving=age>=-1e-6 && age<2.6;
    const joinAge=p.freeJoinAt==null?Infinity:arrivalClock-p.freeJoinAt;
    const joining=!arriving && joinAge>=-1e-6 && joinAge<2.6;
    if(waiting){
      const high=ready(s)&&s.lobby.locateUntil>t&&s.lobby.locateId===p.id;
      const size=baseSize+(p.pacer?captainBonus:high?9:0);
      const runner={p,x,y,dir,size,pose:'stand',progress:0,high,isLeader:false};
      if(arriving)heartArrival(runner,age,front,slot,s.trackShape,busy);
      else if(joining)joinArrival(runner,joinAge,front,slot,s.trackShape);
      result.push(runner);
      continue;
    }
    const dressed=s.weather!=='sun';
    let pose='run', size=baseSize, progress=0;
    if (p.pacer || isLeader) size+=captainBonus;
    const high=p.highlight>t;
    // Selection changes the local pose without stealing the group camera.
    if(high&&!p.companion&&!p.pacer&&p.joined+1<t){
      size+=9*ease((p.highlight-t)/.45)*ease((t-p.joined-1)/.45);
    }
    if (p.giant>t) {
      const u=ease((p.giant-t)/.5);
      size=mix(size,3*(dressed ? 34 : 38),u);
    }
    // The lane clock also covers untargeted teammates. Read the projected
    // trip, not just p.fall from the last server snapshot, at touchdown.
    const lane=s.camps?.[p.camp];
    const stop=lane?.banana;
    const charmed=isCharmed(lane);
    const target=s.camps?.[p.camp==='yi'?'bu':'yi'];
    const showingOff=isShowingOff(target,p.id) && !charmed && !(stop>0);
    if (stop>0) {
      const tripped=!prop && !isLeader && !p.mate && !(p.giant>t) &&
        s.effects.some(e=>e.kind==='trip' && e.id===p.id && e.targetCamp===p.camp &&
          e.at<=t+1e-9 && e.until>t);
      pose=tripped?'slip':'stand';
      progress=clamp(1-stop/teamRules.rose.seconds);
    } else if(charmed){
      pose='stand';
    } else if (!joining && !showingOff && t-p.joined<1 && p.joined>s.now-s.elapsed+1e-6 &&
        !isLeader && !p.mate && !s.effects.some(e=>e.id===p.id&&['water','emperor','tycoon'].includes(e.kind))) {
      const a=ease(t-p.joined);
      // Join from the same moving lane, even on the far side of the field.
      const entry=track(front-.026*(1-a),slot.row,slot.lane,s.trackShape);
      x=entry.x;y=entry.y-Math.sin(a*Math.PI)*54;
      size=mix(64,size,a);
    }
    const runner={p,x,y,size,dir,pose,progress,high,isLeader,charmed,showingOff};
    if(stop>0)runner.stoppedAt=t-(teamRules.rose.seconds-stop);
    if(racing && pose==='run' && !isLeader){
      const side=s.camps[p.camp],dt=Math.max(0,t-s.now);
      const boost=side?.boost-dt,ride=side?.ride-dt,nitro=side?.nitro-dt;
      if(boost>0||ride>0||nitro>0){
        // Each complete charge adds a whole number of strides. No phase
        // jump when a new charge is appended or a timer expires.
        const cycles=(left,span,n)=>left>0?n*(left%span)/span:0;
        runner.strideTime=t-2*STEP_SECONDS*(cycles(boost,CAMP_SECONDS,3)
          +cycles(ride,teamRules.emperor.seconds,10)+cycles(nitro,teamRules.popper.seconds,3));
      }
      if(p.pacer && boost>0){
        const prev=track(front,slot.row+.15,slot.lane,s.trackShape);
        runner.boostAngle=Math.atan2(position.y-prev.y,position.x-prev.x);
      }
    }
    if((arriving||joining) && !showingOff && !isLeader && !p.mate && !(p.giant>t) &&
       !s.effects.some(e=>e.id===p.id && ['water','emperor','tycoon'].includes(e.kind))){
      if(arriving && pose==='run')heartArrival(runner,age,front,slot,s.trackShape,busy);
      else if(joining && pose!=='slip')joinArrival(runner,joinAge,front,slot,s.trackShape);
    }
    result.push(runner);
  }
  // An empty lane can still be hit. Keep linked captains holding hands.
  for(const a of result)if(a.stoppedAt!=null && a.p.pacer && !a.p.mate &&
     !result.some(b=>b.p.camp===a.p.camp && b.pose==='slip'))a.pose='slip';
  return result;
}

// Extrapolate between the 10 Hz snapshots with the same two speeds and
// finish instant as the engine. The HUD and both teams share this frame.
export function raceFrame(s,t){
  if(!ready(s)||atStart(s)||s.photoUntil>s.now||t<=s.now||s.camps?.yi.meters==null)return s;
  const left=raceRemaining(s),dt=Math.min(t-s.now,left);
  // A hosted game started before the lap change still sends 30-second
  // laps without lapSeconds, even if its window loads the new client.
  const lapSeconds=s.lapSeconds??(s.hosted?30:undefined);
  const camps=standings(advanceCourse(s.camps,dt,lapSeconds));
  const distance=Math.max(camps.yi.meters,camps.bu.meters)/LAP_METERS;
  const frame={...s,now:s.now+dt,elapsed:s.elapsed+dt,remaining:left-dt,camps,distance,
    front:s.front+(distance-s.distance)};
  // Keep an almost-expired ride from blinking off between server ticks.
  // Only paused lane effects borrow time. Never mutate the source snapshot.
  for(const camp of ['yi','bu']){
    const held=camps[camp].stopped-s.camps[camp].stopped;
    if(held>0)holdLaneEffects(frame,camp,held,true);
  }
  return frame;
}

export function teamScene(s,t,front,slots) {
  const order=runningOrder(s,front);
  const group=cast(s,front,t,slots,order);
  const jets=arrangeEffects(group,s,t,front);
  // Look towards the performer, including the captains and the system pacers.
  for(const key of ['yi','bu']){
    const side=s.camps?.[key];
    if(!isCharmed(side))continue;
    const star=group.find(a=>a.p.id===side.magicBy && a.p.camp!==key);
    for(const a of group)if(a.charmed && a.p.camp===key){
      if(star){
        if(Math.abs(star.x-a.x)>1)a.dir=Math.sign(star.x-a.x);
        a.gazeY=clamp((star.y-a.y)/42,-2,2);
      }
      a.freezeTime=t-(teamRules.magic.seconds-side.magic);
    }
  }
  if (slots.size>group.length) {
    const live=new Set(group.map(a=>a.p.id));
    for (const id of slots.keys()) if(!live.has(id)) slots.delete(id);
  }
  return {group,jets,order,front};
}

export function drawTeam(c,s,t,{group,jets,front=s.front},paintRunner,camera) {
  const view=visibleTeamArea(camera);
  const warmup=atStart(s)&&ready(s);
  if(!atStart(s))drawPowerTrails(c,s,group,front,t);
  if(!atStart(s))drawCharm(c,s,group,t);
  for(const a of group)if(a.boostAngle!=null)sprintRibbon(c,a,t,front,s.trackShape);
  const drink=ready(s)&&(atStart(s)?s.lobby.drinkUntil:s.coachDrinkUntil)>t;
  const cue=activityCue(s);
  let anchor;
  for(const a of group)if(!atStart(s)&&a.p.mate && a.p.pacer){
    const b=group.find(q=>q.p.id===a.p.mate);
    if(b)drawLink(c,a,b,t);
  }
  group.sort((a,b)=>Number(!!a.feature)-Number(!!b.feature)||Number(a.high)-Number(b.high)||a.size-b.size||a.y-b.y);
  const tags=[],captains=[];
  // Keep names out of the screen-space gift board.
  const obstacles=[giftPanel,stageRect,joinPanel].map(({x,y,width,height})=>({
    x:(x+width/2-camera.x)/camera.scale, y:(y+height/2-camera.y)/camera.scale,
    w:(width+6)/camera.scale,h:(height+6)/camera.scale,weight:1000}));
  for (const a of group) {
    const {p,x,y,size,dir,pose,progress,high,isLeader}=a;
    if(a.feature){
      drawFeature(c,a,a.stoppedAt??a.freezeTime??t);
      obstacles.push({x,y,w:a.half*2,h:a.h*2,weight:6});
      tags.push({id:p.id,camp:p.camp,name:p.name,
        x,top:y-a.h-2,bottom:y+a.h+2,high:true,leader:false});
      continue;
    }
    const appearing=a.joinAge<.22;
    if(appearing){c.save();c.globalAlpha*=ease(a.joinAge/.22);}
    teamDisc(c,a,t);
    ground(c,a.shadow?.[0]??x,a.shadow?.[1]??y,size,high);
    drawNitro(c,a,t);
    if(a.hop) drawHop(c,a);
    if(a.tilt){c.save();c.translate(x,y);c.rotate(a.tilt);c.translate(-x,-y);}
    if(high) flash(c,x,y,t);
    paintRunner(c,x,y,size,{time:t+p.id*.31,strideTime:a.strideTime??t,
      charmed:a.charmed,showingOff:a.showingOff,gazeY:a.gazeY,boosted:a.strideTime!=null,camp:p.camp,white:p.white,dir,pose,progress,hop:a.hop??a.joinHop,leader:isLeader,
      paired:!!p.mate,weather:s.weather,warmup});
    if(a.arrival!=null)drawWelcome(c,a);
    if(a.joinAge!=null)joinSparkles(c,a);
    if(a.tilt)c.restore();
    if(appearing){c.restore();continue;}
    if(!a.charmed && ((drink&&p.id===-2)||(!atStart(s)&&p.drinkUntil>t)))waterCup(c,clampTrackX(x+dir*.32*size,13),y+size*.22,t,Math.min(1.45,size/36));
    if (x<=trackBounds.left || x>=trackBounds.right) continue;
    const top=y-size*(s.weather!=='sun' ? .67 : .55);
    obstacles.push({x,y,w:size*.82,h:size*.90});
    obstacles.push({x,y:y-size*.12,w:size*.74,h:size*.57,weight:32});
    if (p.pacer) {
      captains.push({a,top});
    } else {
      tags.push({id:p.id,camp:p.camp,name:p.name,x,top,bottom:y+size*.53,high,leader:isLeader,packed:p.packed,companion:!!p.companion});
    }
  }
  drawPeels(c,s,group,t,icon);
  drawJets(c,jets,t);
  // Reserve the positions of all runners before laying out the two badges.
  for(const captain of captains){
    const {a,top}=captain;
    captain.badge=captainBadge(c,a,top,view,obstacles,camera.scale);
    if(cue?.target===a.p.id)anchor=captain.badge;
  }
  drawClue(c,cue,anchor,obstacles,view,camera.scale);
  const labels=drawBadges(c,tags,obstacles,view,camera.scale);
  if(ready(s)&&!atStart(s)&&!s.host.reviewGifts&&!cue?.mark)
    drawCaptainCheer(c,s,captains,view,camera.scale,labels);
}

export {drawAlbum as portrait};

// The whole track stays inside the stage, clear of the header and votes.
function course(v,shape,teams){
  const background=layer(),cold=winter(v.key);
  (cold?drawWinter:drawSummer)(background,v.key);
  const lanes=trackLayer(v,shape,teams);
  return (c,camera,t,state)=>{
    c.drawImage(background.canvas,0,0,W,H);
    c.save();
    playSpace(c,camera);
    c.drawImage(lanes,trackBounds.left,trackBounds.top,trackBounds.width,trackBounds.height);
    drawRaceLanes(c,state,t);
    c.restore();
    (cold?winterMotion:summerMotion)(c,v.key,t);
  };
}

export function renderer(canvas) {
  const drawHud=createTrackHud();
  const c=canvas.getContext('2d',{alpha:false});
  const slots=new Map(),paintRunner=teamPainter();
  const camera=teamCamera();
  let photoImage,lastPhoto,drawCourse,courseId,lastRound,lastTime;
  c.setTransform(2,0,0,2,0,0);
  return (s,t,caption)=>{
    const dt=t-lastTime;
    if(s.round!==lastRound || dt<-.25){
      slots.clear();
    }
    lastRound=s.round;lastTime=t;
    if(s.photoUntil>s.now && s.album) {
      // A reconnected preview can reuse a round number with a different result.
      const photoKey=[s.album.round,s.album.at,s.album.camps?.winner].join('/');
      if(lastPhoto!==photoKey) {photoImage=drawAlbum(s.album);lastPhoto=photoKey;}
      paintAlbum(c,photoImage);
      paintShade(c,'photo');
      c.save();playSpace(c,photoCam);
      photoResult(c,s,t);
      c.restore();
      if(ready(s)&&t-s.album.at<.35) {
        c.fillStyle='rgba(255,255,255,'+clamp(1-(t-s.album.at)/.35)+')'; c.fillRect(0,0,W,H);
      }
      liveNotice(c,s);
      return;
    }
    if(photoImage)photoImage=lastPhoto=undefined;
    const v=venueFor(s.venue);
    const id=v.key+'/'+s.trackShape;
    if(courseId!==id){
      drawCourse=course(v,s.trackShape,campStyle);courseId=id;
    }
    const waiting=atStart(s);
    s=raceFrame(s,t);
    const state=waiting?startingLine(s):s;
    const front=waiting?PACER_ROW/20:s.front;
    const scene=teamScene(state,t,front,slots);
    drawCourse(c,camera,t,state);
    weather(c,s.weather,t,v.key);
    paintShade(c,v.key);
    c.save();playSpace(c,camera);
    drawTeam(c,state,t,scene,paintRunner,camera);
    c.restore();
    liveNotice(c,s);
    drawHud(c,s,s.distance,t,caption);
    if(!drawGiftArrival(c,s,t) && ready(s))joinWelcome(c,scene.group);
  };
}
