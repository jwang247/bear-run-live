// All positions are in 540 × 960 screen space.
import {isCharmed} from './race-course.mjs';
import {drawBear} from './bears.mjs';
import {box,clamp,COMPANION_COUNT,ease,oval,TAU,text} from './field.mjs';
import {RACE_LAPS,RACE_METERS,LAP_METERS,WARMUP,CAMP_GOAL,JOIN_TEXT} from './game.mjs';
import {giftImages,gifts} from './gifts.mjs';
import {atStart,campBoard,campPanel,leadBoard,leadPanel,voteFace,lanePowers,giftHeading,joinCommand,signUp,ready,wholeMeters} from './host-display.mjs';
import {campStyle} from './nametags.mjs';
import {venueFor} from './venues.mjs';
import {giftPanel,joinPanel} from './phone-stage.mjs';
import {teamFrame} from './team-camera.mjs';

const paper='#fffdf3',green='#23543e',pink='#ad2748';
const icons={};
let artRevision=0;
if(typeof Image!=='undefined')for(const [key,path] of Object.entries(giftImages)){
  const img=icons[key]=new Image(128,128);
  img.onload=()=>{artRevision++;};
  img.src='/'+path;
}
export function icon(c,key,x,y,w){
  const im=icons[key];
  if(im?.naturalWidth)c.drawImage(im,x-w/2,y-w/2,w,w);
}

export const clock=secs=>[Math.floor(Math.ceil(secs)/60),Math.ceil(secs)%60].map(v=>String(v).padStart(2,'0')).join(':');

const forest='#193f2b';
function progressPaw(c,amount,team,warm,racing){
  const x=163,y=123.5,width=racing?298:181;
  const pos=amount*width;
  box(c,x,y-4,width,8,4,'#e2e7d9');
  if(pos>0)box(c,x,y-4,Math.max(8,pos),8,4,team?.rim??'#46a070');
  if(!warm){
    c.fillStyle='#fffdf3de';
    for(let lap=1;lap<RACE_LAPS;lap++)c.fillRect(x+lap*width/RACE_LAPS-.8,y-4,1.6,8);
  }
  const ink=team?.ink??forest;
  oval(c,x+pos,y,9.8,9.8,'#fffef9');
  c.save();c.translate(x+pos,y);c.scale(13.5,13.5);
  oval(c,0,.15,.38,.27,ink);
  for(const i of [-1.5,-.5,.5,1.5])oval(c,i*.268,Math.abs(i)*.13-.37,.11,.156,ink,i*.25);
  c.restore();
}

function lapFlag(c,x,y){
  c.save();c.translate(x,y);c.rotate(.12);
  box(c,0,0,14,10,1,'#fffffc',forest,1);
  c.fillStyle=forest;
  for(let j=0;j<3;j++)for(let i=j%2;i<4;i+=2)c.fillRect(i*3.5,j*10/3,3.5,10/3);
  box(c,-1,-1,2,17,1,forest);
  c.restore();
}

// Use the front runner's course progress, shared with the paw and lap count.
// Show the last metre until the line is crossed, even on a partial frame.
function finishDistance(c,progress,live,finalLap){
  const covered=wholeMeters(clamp(progress,0,RACE_LAPS)*LAP_METERS);
  const value=String(progress>=RACE_LAPS?0:Math.max(1,RACE_METERS-covered));
  const digits=value.length*11;
  const x=417-(54+digits)/2;
  box(c,363,83,108,27.5,13.75,!live?'#50605f':finalLap?'#a33421':green);
  text(c,'距终点',x+18.5,96.5,12.5,37,paper,750);
  text(c,value,x+40+digits/2,96.5,20,digits,paper,900);
  text(c,'米',x+47.5+digits,96.5,13,13,paper,800);
}

export function header(c,s,progress,time){
  const warm=atStart(s),live=ready(s);
  const amount=clamp(warm?1-s.lobby.remaining/WARMUP:progress/RACE_LAPS);
  const racing=!warm&&s.camps,team=racing&&campStyle[s.camps.lead];
  const count=s.players.length+2+COMPANION_COUNT;

  // A fixed title row keeps the two mascots in place as the race changes.
  box(c,62,78,416,61,18,'#fffbf2fa','#fffef7',1.8,3);
  drawBear(c,84,97,30,{pose:'stand',white:true,time});
  drawBear(c,105,97,30,{pose:'stand',time,dir:-1});
  text(c,'一二布布跑操团',194,96,20,140,forest,900);
  text(c,count+'只小熊一起跑',313,96,13.7,90,'#49614f',750);

  // The gap lives with the cheers. Reserve the second line for lap progress.
  progressPaw(c,amount,team,warm,racing);
  if(warm){
    const seconds=Math.max(1,Math.ceil(s.lobby.remaining));
    const urgent=live && seconds<=10;
    const pulse=urgent && seconds<=3?1-ease((time-Math.floor(time))/.33):0;
    text(c,venueFor(s.venue).name,111,123,15,80,forest,800);
    text(c,live?'距离开跑':'倒计时暂停',420,123,15.5,100,urgent?'#a52040':green,850);
    box(c,371,83,100,27.5,13.75,!live?'#50605f':urgent?'#a52040':green);
    c.save();
    c.beginPath();c.arc(387,96.75,7.5,0,TAU);
    c.moveTo(387,91.75);c.lineTo(387,96.75);c.lineTo(391,99.25);
    c.strokeStyle=paper;c.lineWidth=1.8;c.lineCap='round';c.stroke();c.restore();
    text(c,clock(seconds),431,96.5,22+2*pulse,65,paper,900);
  }else{
    const lap=Math.min(RACE_LAPS,Math.floor(progress+1e-8)+1);
    const finalLap=lap===RACE_LAPS;
    // Use the flag's slot for the sprint cue, never the caption row.
    if(lap>RACE_LAPS-5 && !finalLap){
      box(c,69,113.5,30,20,7,'#ffdf9d');
      text(c,'冲刺',84,123,12.5,26,'#823710',900);
      text(c,lap+'/'+RACE_LAPS+'圈',126,123,15,50,forest,850);
    }else{
      lapFlag(c,78,115.5);
      text(c,finalLap?'最后一圈':lap+'/'+RACE_LAPS+'圈',122,123,15.5,58,finalLap?'#a33421':forest,850);
    }
    if(!racing)text(c,venueFor(s.venue).name,413,123,16,112,green,900);
    finishDistance(c,progress,live,finalLap);
  }
}

const menuItems=['heart','love','swan','flowers','magic','beer','candy','popper','rose','water','emperor','tycoon']
  .map(key=>gifts.find(rule=>rule.icon===key));
function drawGiftHeading(c,title){
  const {x,y,width}=giftPanel;
  const center=x+width/2,titleY=y+12.5;
  const lead=title.match(/^(任意礼物|发「[^」]+」|双击屏幕点赞)/u)?.[0];
  box(c,x,y,width,25,[15,15,0,0],lead?'#ffefc5':'#ffe3d8');
  if(!lead){
    text(c,title,center,titleY,13,width-12,'#962d45',850);
    return;
  }
  // Constrain both halves together so even the longest command stays inside.
  const unit=Math.min(13,(width-12)/title.length);
  const start=center-title.length*unit/2;
  text(c,lead,start,titleY,13,lead.length*unit,'#a03039',900,'left');
  text(c,title.slice(lead.length),start+lead.length*unit,titleY,13,(title.length-lead.length)*unit,'#6e4628',750,'left');
}
// Each gift keeps its action as the headline. The small badge is secondary.
const features={
  magic:  {tag:'对手看呆',bg:'#ffe4f4',badge:'#ffc4e4',ink:'#982250'},
  water:  {tag:'对手减速',bg:'#e1f4ff',badge:'#c0e4ff',ink:'#104e87'},
  rose:   {tag:'对手滑倒',bg:'#fff2cd',badge:'#ffde97',ink:'#863806'},
  popper: {tag:'本队加速',bg:'#dcf9eb',badge:'#b3ebd7',ink:'#006050'},
  emperor:{tag:'龙袍登基',bg:'#ffe8d2',badge:'#ffcd92',ink:'#9b2323'},
  tycoon: {tag:'超级加速',bg:'#f0e7ff',badge:'#dbcbff',ink:'#51318e'},
};
function drawGifts(c){
  const {x:left,y:top,width:w,height:h}=giftPanel;
  box(c,left,top,w,h,15,paper,'#fff8dc',1.4,3);
  const column=(w-4)/2;
  menuItems.forEach(({gift,icon:key,action},i)=>{
    const x=left+2+(i%2)*column,y=top+43+33*Math.floor(i/2);
    const feature=features[key];
    const start=x+26,available=column-29;
    if(feature)box(c,x+1,y-15.5,column-2,31,6,feature.bg);
    if(i%2&&!feature)box(c,x,y-12,1,24,.5,'#efe7d4');
    icon(c,key,x+13.5,y,key==='water'?24:22);
    if(!feature){
      text(c,gift,start,y-7.1,12.8,available,i===0?pink:'#785e49',650,'left');
      text(c,action,start,y+7.1,13.8,available,i===0?pink:'#213c2a',850,'left');
      return;
    }
    const {tag,badge,ink}=feature;
    // Share the top line between the name and badge, including two four-character labels.
    const unit=Math.min(10.5,(available-6)/(gift.length+tag.length));
    const tagWidth=tag.length*unit+4;
    text(c,gift,start,y-7.2,Math.min(13,unit+2.5),available-tagWidth-2,'#352e25',800,'left');
    const tagX=start+available-tagWidth;
    box(c,tagX,y-13.6,tagWidth,13.4,4,badge);
    text(c,tag,tagX+2,y-7.1,Math.min(11.5,unit+2),tagWidth-4,ink,800,'left');
    text(c,action,start,y+7.2,15.5,available,ink,900,'left');
  });
}

function drawJoin(c,prompt){
  const {x,y,width,height}=joinPanel;
  const mid=x+width/2;
  box(c,x,y,width,height,15,'#073e35','#fffdf3',2,2);
  box(c,mid+1,y+2,65,25,10,'#ffe347');
  text(c,'发弹幕',mid-35,y+14,21,65,'#ffffff',900);
  text(c,JOIN_TEXT,mid+33.5,y+14,25,57,'#90232b',900);
  text(c,prompt.slice(joinCommand.length),mid,y+37,20,132,'#fff59e',900);
}

function speakerTag(speaker,label){
  if(speaker==='主持人')return '';
  return speaker?(label?label+' · '+speaker:speaker):'';
}

// The raised track leaves a clear row below both lanes, out of the name tags.
const speechY=teamFrame.bottom+24;
function drawBubble(c,line,speaker,label){
  const white=speaker==='一二',host=speaker==='主持人';
  const tag=speakerTag(speaker,label);
  const tagSize=tag?(label?75:42):0;
  const lineSize=speaker?16:15;
  const lineWidth=Math.min(344-tagSize,Array.from(line).length*lineSize);
  const width=51+tagSize+lineWidth,x=270-width/2;
  box(c,x,speechY-17,width,34,17,'#fffbe9','',1,2);
  if(host){
    oval(c,x+17,speechY,17,17,'#d5f1e4');
    [6,13,20,10,6].forEach((h,i)=>box(c,x+6+i*4.8,speechY-h/2,2.8,h,1.4,green));
  }else{
    oval(c,x+17,speechY,17,17,white?campStyle.yi.tint:campStyle.bu.tint);
    c.save();c.clip();
    drawBear(c,x+17,speechY+7,36,{white,pose:'stand'});
    c.restore();
  }
  if(tag)text(c,tag,x+39,speechY,14,tagSize-4,white?campStyle.yi.ink:campStyle.bu.ink,900,'left');
  text(c,line,x+39+tagSize,speechY,lineSize,lineWidth,'#573624',800,'left');
}

// Store only the last frame for each panel. In particular,
// speaking or changing hints must not redraw all twelve gift icons.
function cached(x,y,w,h,draw){
  if(typeof document==='undefined')return draw;
  const surface=document.createElement('canvas');
  surface.width=w*2;surface.height=h*2;
  const tile=surface.getContext('2d');
  tile.setTransform(2,0,0,2,-2*x,-2*y);
  let previous;
  return (c,...args)=>{
    if(!previous || args.some((value,i)=>value!==previous[i])){
      tile.clearRect(x,y,w,h);
      draw(tile,...args);
      previous=args;
    }
    c.drawImage(surface,x,y,w,h);
  };
}

export function menu(c,s,t,caption,panels){
  (panels?.gifts??drawGifts)(c,artRevision);
  (panels?.heading??drawGiftHeading)(c,giftHeading(s,t));
  const prompt=signUp(s);
  if(prompt)(panels?.join??drawJoin)(c,prompt);
  if(ready(s)&&caption?.text){
    (panels?.bubble??drawBubble)(c,caption.text,caption.speaker,caption.label);
  }
}

// Keep one acknowledgement per side, driven by authoritative vote changes.
// A repeated snapshot, a reconnect or reopening a running scene is not a vote.
export function voteFeedback(){
  let last;
  const hits={yi:null,bu:null};
  return (c,s,t,mode)=>{
    const {yi,bu}=s.camps;
    const skip=!last||last.round!==s.round||last.mode!==mode||mode==='paused'||t<last.t;
    for(const key of ['yi','bu']){
      const total=s.camps[key].votes;
      if(skip||total<last[key])hits[key]=null;
      else if(total>last[key]){
        const crossed=Math.floor(total/CAMP_GOAL)>Math.floor(last[key]/CAMP_GOAL);
        hits[key]={at:t,delta:total-last[key],crossed};
      }
      const hit=hits[key];
      if(!hit || t-hit.at>.85)continue;
      const u=(t-hit.at)/.85,pop=Math.sin(Math.min(1,u*2.5)*Math.PI);
      const {x,y}=voteFace(key),team=campStyle[key];
      c.save();
      c.globalAlpha=clamp((1-u)*4);
      const r=14+1.6*pop;
      oval(c,x,y,r,r,hit.crossed?'#ffe95b':team.ink);
      c.lineWidth=2;c.strokeStyle='#fffdf2';c.stroke();
      text(c,'+'+hit.delta,x,y,15+2*pop,28,hit.crossed?'#6e3608':'white',900);
      c.restore();
    }
    last={round:s.round,mode,t,yi:yi.votes,bu:bu.votes};
  };
}

// Brief attacks must be visible right away. Reuse the team's progress
// strip so a moving label can never cover a runner or their nickname.
export function laneStatus(a,t){
  const {slow,quick,ride}=lanePowers(a);
  if(a.banana>0 || isCharmed(a))return slow;
  if(!slow&&!quick&&!ride)return '';
  // Preserve both short effects when an attack coincides with nitro.
  if(slow && quick)return Math.floor(t/1.2)%2?quick:slow;
  if(slow||quick)return slow||quick;
  return a.boost>0 && Math.floor(t/2.5)%2?'':ride;
}

export function createTrackHud(){
  const votes=voteFeedback();
  const panels={
    gifts:cached(giftPanel.x-8,giftPanel.y-8,giftPanel.width+16,giftPanel.height+16,drawGifts),
    heading:cached(giftPanel.x-1,giftPanel.y-1,giftPanel.width+2,27,drawGiftHeading),
    join:cached(joinPanel.x-5,joinPanel.y-5,joinPanel.width+10,joinPanel.height+10,drawJoin),
    bubble:cached(65,speechY-22,410,46,drawBubble),
    lead:cached(leadPanel.x-5,leadPanel.y-4,leadPanel.w+10,leadPanel.h+9,leadBoard),
    camps:cached(campPanel.x-5,campPanel.y-4,campPanel.w+10,campPanel.h+9,campBoard),
  };
  let hintStart;
  return (c,s,travel,t,caption)=>{
    const now=performance.now();
    hintStart??=now;
    header(c,s,travel,t);
    menu(c,s,(now-hintStart)/1000,caption,panels);
    const camps=s.camps;
    if(camps?.yi.votes!=null && camps.bu.votes!=null){
      const {yi,bu}=camps;
      const mode=!ready(s)||!s.source?.connected?'paused':atStart(s)?'warm':'open';
      // Only whole seconds are visible. Keep frame-by-frame timer changes
      // out of the cache key, even when both teams are boosting.
      // A changing distance must not repaint the two portraits.
      if(Number.isFinite(camps.gap) && (!atStart(s)||mode==='warm')){
        panels.lead(c,atStart(s)?null:camps.lead,wholeMeters(camps.gap),mode);
      }
      panels.camps(c,yi.votes,bu.votes,mode,Math.ceil(yi.boost),Math.ceil(bu.boost),
        laneStatus(yi,s.now),laneStatus(bu,s.now));
      votes(c,s,t,mode);
    }
  };
}
