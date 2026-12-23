// Distances, not frame counts or vote totals, decide the result.
// All clocks here use unpaused race seconds. Both the engine and the
// renderer integrate exactly to every expiry and to the first finish.
export const RACE_LAPS=20, LAP_METERS=400, LAP=36;
export const ROUND=RACE_LAPS*LAP, RACE_METERS=RACE_LAPS*LAP_METERS;
export const CAMP_GOAL=10, CAMP_SECONDS=8, CAMP_EXTRA_METERS=16;
const sharedRide=Object.freeze({seconds:60,rate:1.6});
export const teamRules=Object.freeze({
  emperor:sharedRide,tycoon:sharedRide,
  popper:Object.freeze({seconds:6,rate:4}),
  water:Object.freeze({seconds:5,rate:-4}),
  rose:Object.freeze({seconds:3,rate:-2}),
});
const timers=()=>({boost:0,ride:0,theme:null,nitro:0,banana:0,water:0,hits:0,resist:0});
const startLane=()=>({meters:0,...timers()});
export const startCourse=()=>({yi:startLane(),bu:startLane()});
export function clearTimers(course){
  for(const side of [course.yi,course.bu])Object.assign(side,timers());
}

export function teamGift(course,camp,kind,count=1){
  const rule=teamRules[kind];
  if(!rule)return;
  const own=course[camp],opponent=course[camp==='yi'?'bu':'yi'];
  const extend=(left,limit=3)=>Math.min(limit*rule.seconds,left+count*rule.seconds);
  switch(kind){
    case 'emperor':case 'tycoon':
      own.ride=extend(own.ride,2);
      own.theme=kind;
      break;
    case 'popper':own.nitro=extend(own.nitro);break;
    case 'rose':opponent.banana=extend(opponent.banana);break;
    case 'water':opponent.water=extend(opponent.water);break;
  }
}

const bonusSpeed=CAMP_EXTRA_METERS/CAMP_SECONDS;
const nearLine=1e-7;
export function laneSpeed(side,lapSeconds=LAP){
  const slow=side.water>0?teamRules.water.rate:side.banana>0?teamRules.rose.rate:0;
  return LAP_METERS/lapSeconds+(side.boost>0?bonusSpeed:0)+(side.ride>0?sharedRide.rate:0)
    +(side.nitro>0?teamRules.popper.rate:0)+slow*(side.resist>0?.5:1);
}
const clocks=['boost','ride','nitro','banana','water','resist'];
// Input is a private copy, so projecting the next frame or estimating
// arrival never consumes the live timers. No per-frame time stepping.
function run(side,seconds,lapSeconds){
  let spent=0;
  while(seconds>0 && side.meters<RACE_METERS){
    const speed=laneSpeed(side,lapSeconds);
    const hit=side.water>0||side.banana>0;
    const exposed=hit && !(side.resist>0);
    const arrival=(RACE_METERS-side.meters)/speed;
    let dt=Math.min(seconds,arrival);
    if(exposed)dt=Math.min(dt,6-side.hits);
    for(const key of clocks)if(side[key]>0)dt=Math.min(dt,side[key]);
    side.meters+=speed*dt;
    if(dt>=arrival||RACE_METERS-side.meters<nearLine)side.meters=RACE_METERS;
    for(const key of clocks)if(side[key]>0)side[key]=side[key]>dt+1e-9?side[key]-dt:0;
    if(!side.ride)side.theme=null;
    side.hits=exposed?side.hits+dt:0;
    if(side.hits>=6-1e-9){
      side.hits=0;side.resist=4;
    }else if(!side.water&&!side.banana)side.hits=0;
    spent+=dt;
    seconds-=dt;
  }
  return spent;
}
export function raceRemaining(s){
  if(s.photo||s.photoUntil>s.now)return 0;
  if(!s.course)return s.remaining??Math.max(0,ROUND-s.elapsed);
  return Math.min(run({...s.course.yi},Infinity,s.lapSeconds),run({...s.course.bu},Infinity,s.lapSeconds));
}
export function advanceCourse(course,seconds,lapSeconds=LAP){
  let yi={...course.yi};
  const bu={...course.bu};
  const tYi=run(yi,seconds,lapSeconds),tBu=run(bu,tYi,lapSeconds);
  // A late tick must not let the second finisher erase the winning gap.
  if(bu.meters===RACE_METERS && tBu<tYi){
    yi={...course.yi};
    run(yi,tBu,lapSeconds);
  }
  return {yi,bu};
}
export function standings({yi,bu}){
  const delta=yi.meters-bu.meters;
  const lead=Math.abs(delta)<nearLine?null:delta>0?'yi':'bu';
  const finished=yi.meters===RACE_METERS || bu.meters===RACE_METERS;
  return {yi,bu,lead,gap:lead?Math.round(Math.abs(delta)*1e7)/1e7:0,finished,winner:finished?lead:null};
}
