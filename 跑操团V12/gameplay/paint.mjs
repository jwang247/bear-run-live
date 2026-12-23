import {createTrackHud,icon} from './track-hud.mjs';
import {teamCamera,visibleTeamArea} from './team-camera.mjs';
import {coachDesk} from './coach.mjs';
import {ready,atStart,hostMast,photoResult,waterCup,activityCue} from './host-display.mjs';
import {venueFor} from './venues.mjs';
import {drawSummer,summerMotion} from './summer-art.mjs';
import {drawWinter,winterMotion} from './winter-art.mjs';
const winter=key=>key==='xmas'||key==='snow';
import {playSpace,paintShade,paintAlbum,photoCam} from './phone-stage.mjs';
import {arrangeEffects,drawHop,drawLink,drawFeature,drawJets} from './effects.mjs';
import {drawBear,teamPainter} from './bears.mjs';
import {drawRaceLanes,drawNitro,drawPeels} from './race-effects.mjs';
import {sprintRibbon,teamDisc,captainBadge} from './camp-effects.mjs';
import {campStyle,drawBadges,drawName,fitName} from './nametags.mjs';
import {WARMUP,LAP_METERS,JUMP_SECONDS,PACER_ROW,advanceCourse,standings,raceRemaining,CAMP_SECONDS,STEP_SECONDS,teamRules} from './game.mjs';
import {trackScale,trackBounds,clampTrackX,trackLayer,track,runningOrder,layer,oval,text,box,grad,seeded,clamp,mix,ease,TAU,W,H} from './field.mjs';

const forest='#193f2b';
const rand=seeded(8283);
const drops=Array.from({length:138},()=>({x:rand()*W,y:rand()*H,r:rand(),v:rand()+.55}));

// Keep wall time independent of the cached scenery and the simulation clock.
const beijing=new Intl.DateTimeFormat('zh-CN',{
  timeZone:'Asia/Shanghai',hourCycle:'h23',numberingSystem:'latn',
  hour:'2-digit',minute:'2-digit',second:'2-digit'
});
let lastSecond,wallText;
export function clockInBeijing(ms=Date.now()){
  const second=Math.floor(ms/1000);
  if(second!==lastSecond){
    wallText=beijing.format(ms);
    lastSecond=second;
  }
  return wallText;
}
export function liveNotice(c,s,ms=Date.now()) {
  hostMast(c,s,clockInBeijing(ms));
}

// The clue belongs to a moving pacer, not the fixed prompt above the track.
const clues={star:'#9a5106',heart:'#c43862',sun:'#d56b08',flower:'#8a3cac'};
function drawClue(c,cue,anchor,obstacles,view){
  if(!anchor||!cue||!Object.hasOwn(clues,cue.mark))return;
  const {mark,age}=cue,ink=clues[mark],beat=Math.sin((age||0)*6);
  const {x,y,dir}=anchor;
  let best,penalty=Infinity;
  for(const [dx,dy] of [[dir*41,0],[-dir*41,0],[0,-26],[dir*28,-24],[-dir*28,-24]]){
    const cx=clamp(x+dx,view.left+19,view.right-19),cy=clamp(y+dy,view.top+19,view.bottom-19);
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

// A running V15 host may predate warmHeartAt. Annotate only the renderer's
// snapshot, and only for a new seat with an unambiguous, fresh heart receipt.
export function syncWarmHearts(s,last){
  if(!last || s.round!==last.round || !s.players.length || (!s.lobby && s.elapsed>=2.6))return;
  const previous=new Map(last.players.map(p=>[p.id,p]));
  const hearts=s.lobby && last.lobby && ready(s) && ready(last)
    ? s.feed?.filter(e=>e.sound==='heart' && e.seq>(last.feed?.[0]?.seq??0)) : null;
  for(const p of s.players){
    if(p.warmHeartAt!=null || p.id<=0)continue;
    const old=previous.get(p.id);
    if(old){
      if(old.warmHeartAt!=null)p.warmHeartAt=old.warmHeartAt;
    }else if(hearts?.some(e=>e.message.replace(/ ×\d+$/u,'')===p.name+' · 加入跑操') &&
             !s.players.some(q=>q.id!==p.id && q.name===p.name)){
      p.warmHeartAt=s.now-s.lobby.remaining;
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

// One ordinary gap plus a little room for the trailing name tag.
const tailRows=1/trackScale;
export function cast(s,front,t,slots,order) {
  // Reserve the actual prop rows on entry, even if two senders were
  // side by side. On exit, let the remaining vehicles close the gap together.
  const props=s.effects.filter(e=>e.at<=t && e.until>t && ['emperor','tycoon','hug','water'].includes(e.kind));
  const entering=props.some(e=>slots.get(e.id)?.prop!==e.kind);
  if(entering) for(const e of props)slots.delete(e.id);
  const leader=s.leader;
  const result=[],tails=new Map();
  const waiting=atStart(s);
  const racing=!!s.camps && !waiting && !s.photo && ready(s);
  const arrivalClock=waiting?s.now-(WARMUP-Math.min(t,WARMUP)):t;
  const busy=(waiting||s.elapsed<1.25) && s.players.filter(p=>arrivalClock-p.warmHeartAt<1.25).length>1;
  for (const p of order.team) {
    const isLeader=leader===p.id;
    const slot=formation(slots,p,t);
    // Use the visible row during a change of formation. Each team may be
    // rounding a different bend, even when the two tails share a lap.
    const tail=tails.get(p.camp);
    if(!tail||slot.row>tail.slot.row)tails.set(p.camp,{slot,index:result.length});
    const prop=props.find(e=>e.id===p.id);
    slots.get(p.id).prop=prop?.kind;
    const position=track(front,slot.row,slot.lane,s.trackShape);
    let {x,y,dir}=position;
    const age=arrivalClock-p.warmHeartAt;
    const baseSize=mix(s.weather==='sun'?35:32,28,p.density??0);
    const arriving=age>=-1e-6 && age<2.6;
    if(waiting){
      const high=ready(s)&&s.lobby.locateUntil>t&&s.lobby.locateId===p.id;
      const size=baseSize+(p.pacer?10:high?9:0);
      const runner={p,x,y,dir,size,pose:'stand',progress:0,high,isLeader:false};
      if(arriving)heartArrival(runner,age,front,slot,s.trackShape,busy);
      result.push(runner);
      continue;
    }
    const dressed=s.weather!=='sun';
    let pose='run', size=baseSize, progress=0;
    if (p.pacer || isLeader) size+=10;
    const high=p.highlight>t;
    // Selection changes the local pose without stealing the group camera.
    if(high&&!p.companion&&!p.pacer&&p.joined+1<t){
      size+=9*ease((p.highlight-t)/.45)*ease((t-p.joined-1)/.45);
    }
    if (p.giant>t) {
      const u=ease((p.giant-t)/.5);
      size=mix(size,3*(dressed ? 34 : 38),u);
      // Keep the runner on its lane. The group camera fits the enlarged pose.
    }
    const fall=p.companion?s.effects.find(e=>e.kind==='trip'&&e.id===p.id&&t>=e.at)?.until:p.fall;
    if (fall>t) {
      pose='slip';progress=clamp(1-(fall-t)/1.65);
    } else if (t-p.joined<1 && p.joined>s.now-s.elapsed+1e-6 &&
        !isLeader && !p.mate && !s.effects.some(e=>e.id===p.id&&['water','emperor','tycoon','hug'].includes(e.kind))) {
      const a=ease(t-p.joined);
      // Join from the same moving lane, even on the far side of the field.
      const entry=track(front-.026*(1-a),slot.row,slot.lane,s.trackShape);
      x=entry.x;y=entry.y-Math.sin(a*Math.PI)*54;
      size=mix(64,size,a);
    }
    const runner={p,x,y,size,dir,pose,progress,high,isLeader};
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
    if(arriving && !isLeader && !p.mate && pose==='run' && !(p.giant>t) &&
       !s.effects.some(e=>e.id===p.id && ['water','emperor','tycoon','hug'].includes(e.kind)))
      heartArrival(runner,age,front,slot,s.trackShape,busy);
    result.push(runner);
  }
  for(const {slot,index} of tails.values()){
    result[index].trail=track(front,slot.row+tailRows,slot.lane,s.trackShape);
  }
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
  return {...s,now:s.now+dt,elapsed:s.elapsed+dt,remaining:left-dt,camps,distance,
    front:s.front+(distance-s.distance)};
}

export function teamScene(s,t,front,slots) {
  const order=runningOrder(s,front);
  const group=cast(s,front,t,slots,order);
  const jets=arrangeEffects(group,s,t,front);
  if (slots.size>group.length) {
    const live=new Set(group.map(a=>a.p.id));
    for (const id of slots.keys()) if(!live.has(id)) slots.delete(id);
  }
  return {group,jets,order,front};
}

export function drawTeam(c,s,t,{group,jets,front=s.front},paintRunner,camera) {
  const view=visibleTeamArea(camera);
  const warmup=atStart(s)&&ready(s);
  for(const a of group)if(a.boostAngle!=null)sprintRibbon(c,a,t,front,s.trackShape);
  const drink=ready(s)&&(atStart(s)?s.lobby.drinkUntil:s.coachDrinkUntil)>t;
  const cue=activityCue(s);
  let anchor;
  for(const a of group)if(!atStart(s)&&a.p.mate && a.p.pacer){
    const b=group.find(q=>q.p.id===a.p.mate);
    if(b)drawLink(c,a,b,t);
  }
  group.sort((a,b)=>Number(!!a.feature)-Number(!!b.feature)||Number(a.high)-Number(b.high)||a.size-b.size||a.y-b.y);
  const tags=[],obstacles=[],captains=[];
  for (const a of group) {
    const {p,x,y,size,dir,pose,progress,high,isLeader}=a;
    if(a.feature){
      drawFeature(c,a,t);
      if(drink&&a.partner&&s.effects.some(e=>e.id===p.id&&e.partner===-2&&e.at<=t&&t<e.until))
        waterCup(c,x+dir*24,y-9,t,1);
      if(a.feature==='hug'&&cue?.target<0&&s.effects.some(e=>e.id===p.id&&e.kind==='hug'&&
          e.partner===cue.target&&e.at<=t&&t<e.until))anchor={x:x+dir*12,y:y-25,dir};
      obstacles.push({x,y,w:a.half*2,h:a.h*2,weight:6});
      tags.push({id:p.id,camp:p.camp,name:a.partner?p.name+' ♥ '+a.partner.name:p.name,
        x,top:y-a.h-2,bottom:y+a.h+2,high:true,leader:false});
      continue;
    }
    teamDisc(c,a,t);
    ground(c,a.shadow?.[0]??x,a.shadow?.[1]??y,size,high);
    drawNitro(c,a,t);
    if(a.hop) drawHop(c,a);
    if(a.tilt){c.save();c.translate(x,y);c.rotate(a.tilt);c.translate(-x,-y);}
    if(high) flash(c,x,y,t);
    paintRunner(c,x,y,size,{time:t+p.id*.31,strideTime:a.strideTime??t,boosted:a.strideTime!=null,camp:p.camp,white:p.white,dir,pose,progress,hop:a.hop,leader:isLeader,
      paired:!!p.mate,weather:s.weather,warmup});
    if(a.arrival!=null)drawWelcome(c,a);
    if(a.tilt)c.restore();
    if((drink&&p.id===-2)||(!atStart(s)&&p.drinkUntil>t))waterCup(c,clampTrackX(x+dir*.32*size,13),y+size*.22,t,Math.min(1.45,size/36));
    if(pose==='slip') icon(c,'banana',x-16*dir,y+13,18);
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
  for(const {a,top} of captains){
    const captain=captainBadge(c,a,top,view,obstacles);
    if(cue?.target===a.p.id)anchor=captain;
  }
  drawClue(c,cue,anchor,obstacles,view);
  drawBadges(c,tags,obstacles,view,camera.scale);
}

export function portrait(album) {
  const c=layer();
  const {players,round}=album;
  c.fillStyle=grad(c,0,H,'#85d4fd','#fdfbdd','#ceec76','#9fd44e'); c.fillRect(0,0,W,H);
  for(const [x,y,r] of [[0,105,58],[55,133,51],[490,56,61],[426,83,37]]) oval(c,x,y,r,r*.65,'#ffffffe0');
  box(c,23,52,494,856,30,'#fffdf4df','#fff',5,9);
  text(c,(album.venue?venueFor(album.venue).name:'一二布布')+' · 毕业合照',270,117,34,410,forest,900);
  const recap=Number.isInteger(album.laps) ?
    '第 '+round+' 场  ·  '+players.length+' 位队员  ·  跑完 '+album.laps+' 圈' :
    '第 '+round+' 场    /    '+players.length+' 位小伙伴';
  const stats=[];
  if(Number.isInteger(album.jumps)&&album.jumps>0)stats.push('跳跃 '+album.jumps+' 次');
  text(c,!players.length?'第 '+round+' 场  ·  观众入队 0 人':recap,270,stats.length?154:162,19,420,'#718056');
  if(stats.length)text(c,stats.join('  ·  '),270,180,17,420,forest,900);
  // Give a first-time or small team a proper close-up without inserting
  // extra runners into the real participants' graduation picture.
  const small=players.length<=4;
  const cols=small&&players.length===1?1:Math.min(7,Math.max(2,Math.ceil(Math.sqrt(players.length*.88))));
  const rows=Math.ceil(players.length/cols);
  const cw=448/cols,rh=Math.min(small?346:175,520/Math.max(1,rows));
  const names=players.map(p=>fitName(c,p.name,cw-6,small?20:14,4,Math.min(small?60:46,rh*.49)));
  const caption=Math.max(15,...names.map(n=>n.height));
  const h=Math.min(cw*.8,rh*.63,rh-caption-5);
  players.forEach((p,i)=>{
    const row=Math.floor(i/cols), count=Math.min(cols,players.length-row*cols);
    const x=270+((i%cols)-(count-1)/2)*cw,y=460+(row-(rows-1)/2)*rh-caption/2;
    ground(c,x,y,h);drawBear(c,x,y,h,{pose:'photo',camp:p.camp,white:p.white,time:i*.82,dir:x>270?-1:1});
    drawName(c,names[i],x,y+h*.51+3+names[i].height/2,campStyle[p.camp]?.ink??'#2a2119');
  });
  if (!players.length) {
    drawBear(c,194,444,171,{pose:'photo',time:1.8});
    drawBear(c,345,444,171,{pose:'photo',white:true,dir:-1,time:2.6});
  }

  const random=seeded(round);
  for(let i=0;i<55;i++) {
    const x=random()*W,y=random()*H;
    if(x<45||x>495||y<86||y>862) oval(c,x,y,3,8,['#f69676','#fffefa','#ffa8ba','#f5c632'][i%4],random()*TAU);
  }
  return c.canvas;
}

// Cache the moving lanes separately from the fixed skyline and foreground.
// Fade just the ends of the track into the same landscape, under the HUD.
function course(v,shape,teams){
  const background=layer(),cold=winter(v.key);
  (cold?drawWinter:drawSummer)(background,v.key);
  const lanes=trackLayer(v,shape,teams);
  const edges=layer();
  edges.drawImage(background.canvas,0,0,W,H);
  edges.globalCompositeOperation='destination-in';
  const fade=edges.createLinearGradient(0,0,0,H);
  for(const [y,alpha] of [[140,1],[202,0],[675,0],[885,1]])
    fade.addColorStop(y/H,'rgba(0,0,0,'+alpha+')');
  edges.fillStyle=fade;
  edges.fillRect(0,0,W,H);
  return (c,camera,t,state)=>{
    c.drawImage(background.canvas,0,0,W,H);
    c.save();
    c.beginPath();c.rect(0,140,W,745);c.clip();
    playSpace(c,camera);
    c.drawImage(lanes,trackBounds.left,trackBounds.top,trackBounds.width,trackBounds.height);
    drawRaceLanes(c,state,t);
    c.restore();
    for(const [y,h] of [[140,62],[675,210]])c.drawImage(edges.canvas,0,y*2,W*2,h*2,0,y,W,h);
    (cold?winterMotion:summerMotion)(c,v.key,t);
  };
}

export function renderer(canvas) {
  const drawCoach=coachDesk(),drawHud=createTrackHud();
  const c=canvas.getContext('2d',{alpha:false});
  const slots=new Map(),paintRunner=teamPainter();
  let photoImage,lastPhoto,drawCourse,courseId,camera,lastRound,lastTime;
  c.setTransform(2,0,0,2,0,0);
  return (s,t,caption)=>{
    const dt=t-lastTime;
    if(s.round!==lastRound || dt<-.25){
      slots.clear();camera=undefined;
    }
    lastRound=s.round;lastTime=t;
    if(s.photoUntil>s.now && s.album) {
      camera=undefined;
      if(lastPhoto!==s.album.round) {photoImage=portrait(s.album);lastPhoto=s.album.round;}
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
    const v=venueFor(s.venue);
    const id=v.key+'/'+s.trackShape;
    if(courseId!==id){
      drawCourse=course(v,s.trackShape,campStyle);courseId=id;camera=undefined;
    }
    const waiting=atStart(s);
    s=raceFrame(s,t);
    const state=waiting?startingLine(s):s;
    const front=waiting?PACER_ROW/20:s.front;
    const scene=teamScene(state,t,front,slots);
    camera=teamCamera(scene.group,camera,Math.max(0,dt));
    drawCourse(c,camera,t,state);
    weather(c,s.weather,t,v.key);
    paintShade(c,v.key);
    c.save();playSpace(c,camera);
    drawTeam(c,state,t,scene,paintRunner,camera);
    c.restore();
    liveNotice(c,s);
    drawHud(c,s,s.distance,t,caption);
    drawCoach(c,s,t);
  };
}
