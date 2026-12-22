// All positions are in 540 × 960 screen space. The moving course camera
// never scales the timer, captions, ballot or gift labels.
import {drawBear} from './bears.mjs';
import {box,clamp,COMPANION_COUNT,ease,oval,TAU,text} from './field.mjs';
import {ROUND,WARMUP} from './game.mjs';
import {giftImages,gifts} from './gifts.mjs';
import {atStart,giftHeading,ready,speeds} from './host-display.mjs';
import {venueFor} from './venues.mjs';
import {giftPanel} from './phone-stage.mjs';

const paper='#fffdf3',green='#23543e',brown='#66412a',pink='#ad2748';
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

export function header(c,s,progress,time){
  const warm=atStart(s),live=ready(s);
  const seconds=warm?Math.max(1,Math.ceil(s.lobby.remaining)):Math.max(0,ROUND-s.elapsed);
  const urgent=warm && live && seconds<=10;
  const pulse=urgent && seconds<=3?1-ease((time-Math.floor(time))/.33):0;
  const amount=clamp(warm?1-s.lobby.remaining/WARMUP:progress%1);
  const count=s.players.length+2+COMPANION_COUNT;
  const pace=s.host?.pace;
  const paceLabel=pace && pace!=='normal' && speeds[pace]?' · '+speeds[pace]:'';
  const phase=warm?(live?'距离开跑':'倒计时暂停'):'第 '+(Math.floor(progress)+1)+' 圈'+paceLabel;
  box(c,72,92,396,47,20,paper,'',1,2);
  box(c,86,129,368,4.5,2.25,'#e6e8d4');
  if(amount>0)box(c,86,129,Math.max(4.5,368*amount),4.5,2.25,'#58b583');
  for(const x of [174,286])box(c,x,103,1.5,16,.75,'#d8d6bb');
  text(c,venueFor(s.venue).name,126,110.5,16.5,84,'#203e30',900);
  text(c,count+'只小熊一起跑',231,110.5,14.5,103,brown,750);
  box(c,364,96.5,99,28,14,!live?'#50605f':urgent?'#a52040':green);
  c.save();
  c.beginPath();c.arc(381,110.5,7.5,0,TAU);
  c.moveTo(381,105.5);c.lineTo(381,110.5);c.lineTo(385,112.5);
  c.strokeStyle=paper;c.lineWidth=1.8;c.lineCap='round';c.stroke();c.restore();
  text(c,phase,325,110.5,warm||!paceLabel?14.5:13,68,urgent?'#a52040':brown,750);
  text(c,clock(seconds),427,110.5,22+2*pulse,65,paper,900);
}

const menuItems=['heart','love','swan','flowers','hug','water','emperor','tycoon','beer','candy','rose','popper']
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
function drawGifts(c){
  const {x:left,y:top,width:w,height:h}=giftPanel;
  box(c,left,top,w,h,15,paper,'#fff8dc',1.4,3);
  menuItems.forEach(({gift,icon:key,action},i)=>{
    const x=left+2+(i%2)*96,y=top+43+33*Math.floor(i/2);
    if(i%2)box(c,x,y-12,1,24,.5,'#efe7d4');
    icon(c,key,x+16,y,key==='water'?26:23);
    text(c,gift,x+31,y-7.1,12.8,60,i===0?pink:'#785e49',550,'left');
    text(c,action,x+31,y+7.1,action.length===5?12.4:13.7,62,i===0?pink:'#213c2a',850,'left');
  });
}

function drawBubble(c,line,speaker,label){
  const white=speaker==='一二';
  const tag=speaker?(label?label+' · '+speaker:speaker):'';
  const tagSize=tag?(label?75:42):0;
  const lineSize=speaker?16:15;
  const lineWidth=Math.min(344-tagSize,Array.from(line).length*lineSize);
  const width=51+tagSize+lineWidth,x=270-width/2;
  box(c,x,149,width,34,17,'#fffbe9','',1,2);
  oval(c,x+17,166,17,17,white?'#ffe1e8':'#ffefcb');
  c.save();c.clip();
  drawBear(c,x+17,173,36,{white,pose:'stand'});
  c.restore();
  if(tag)text(c,tag,x+39,166,14,tagSize-4,white?'#932c4a':'#7a3d17',900,'left');
  text(c,line,x+39+tagSize,166,lineSize,lineWidth,'#573624',800,'left');
}

const paces=[
  ['slow','#205539','#def2da'],['normal','#78511d','#ffedc2'],['fast','#8c3431','#ffddd4']
];
// Keep a compact second line during speech so the pace ballot stays visible.
export function forecast(c,s,caption){
  if(atStart(s)||!ready(s)||!s.host.poll)return false;
  const {poll,pollSeconds}=s.host;
  const detail=pollSeconds?'剩 '+pollSeconds+' 秒 · 可改票':'可改票';
  const y=caption?175:166;
  box(c,66,caption?144:147,408,caption?41:38,15,paper,'',1,2);
  if(caption){
    const {label,speaker,text:line}=caption;
    text(c,label?label+' · '+speaker:speaker,148,154,13,78,speaker==='一二'?pink:brown,900);
    text(c,line,302,154,14,222,brown,800);
    text(c,'弹幕投步速',106,y,12.5,65,green,900);
    text(c,detail,184,y,11.5,83,green);
  }else{
    text(c,'弹幕投步速',126,158,14.5,96,green,900);
    text(c,detail,126,174,12,104,green);
  }
  const start=caption?229:184,step=(470-start)/3;
  paces.forEach(([key,ink,fill],i)=>{
    const x=start+i*step,h=caption?18:28;
    box(c,x,y-h/2,step-4,h,9,fill);
    text(c,speeds[key],x+19,y,caption?12:14,30,ink,900);
    text(c,(poll[key]??0)+' 票',x+(step+30)/2,y,caption?12:13.5,step-43,ink);
  });
  return true;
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
  const voice=ready(s)&&caption?.text?caption:null;
  if(!forecast(c,s,voice)&&voice){
    (panels?.bubble??drawBubble)(c,voice.text,voice.speaker,voice.label);
  }
}

export function createTrackHud(){
  const panels={
    gifts:cached(giftPanel.x-8,giftPanel.y-8,giftPanel.width+16,giftPanel.height+16,drawGifts),
    heading:cached(giftPanel.x-1,giftPanel.y-1,giftPanel.width+2,27,drawGiftHeading),
    bubble:cached(65,144,410,46,drawBubble),
  };
  let hintStart;
  return (c,s,travel,t,caption)=>{
    const now=performance.now();
    hintStart??=now;
    header(c,s,travel,t);
    menu(c,s,(now-hintStart)/1000,caption,panels);
  };
}
