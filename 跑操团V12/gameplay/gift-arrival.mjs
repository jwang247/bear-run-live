// Close-up in the left margin, clear of the moving team, speech, votes and
// gift legend. Use the same live drawings as the track, never a replay.
import {box,ease,grad,oval,text,TAU} from './field.mjs';
import {drawRide} from './rides.mjs';
import {drawBear} from './bears.mjs';
import {drawNitro} from './race-effects.mjs';
import {drawName,fitName} from './nametags.mjs';
import {ready} from './host-display.mjs';
import {giftPanel} from './phone-stage.mjs';
import {gifts} from './gifts.mjs';
import {teamRules,isCharmed} from './race-course.mjs';

const styles={
  magic:{rim:'#ffdf9a',top:'#832049',mid:'#ff88b0',base:'#841e4a',glow:'#fff1e7'},
  emperor:{rim:'#ffe078',top:'#731325',mid:'#fd9b21',base:'#690c1a',glow:'#ffe774'},
  tycoon:{rim:'#8affff',top:'#161250',mid:'#8e45d5',base:'#1b0b48',glow:'#ff99fb'},
  popper:{rim:'#a1ffea',top:'#023e61',mid:'#00bda8',base:'#06305b',glow:'#c6ff68'}
};
for(const {icon,action} of gifts)if(styles[icon])styles[icon].title=action;
const left=64,width=giftPanel.x-left-10,top=giftPanel.y+3,height=giftPanel.height-6;
export const stageRect={x:left,y:top,width,height};

function glint(c,x,y,r,colour){
  c.beginPath();
  for(let i=0;i<8;i++){
    const a=TAU*i/8,len=i%2?r*.25:r;
    c.lineTo(x+Math.cos(a)*len,y+Math.sin(a)*len);
  }
  c.closePath();c.fillStyle=colour;c.fill();
}

function backdrop(c,kind,style,t,w,h){
  const {top,mid,base,rim,glow}=style;
  box(c,0,0,w,h,17,grad(c,0,h,top,mid,base,base));
  c.save();c.translate(w/2,h*.44);
  c.lineWidth=2;
  if(kind==='magic'){
    // Velvet curtains draw back as the performer arrives under two spotlights.
    const open=ease(t/teamRules.magic.windup);
    for(const side of [-1,1]){
      c.save();c.scale(side,1);
      c.beginPath();c.moveTo(58,-105);c.lineTo(82,-105);
      c.lineTo(34,52);c.lineTo(-65,52);c.closePath();
      c.fillStyle='#fff4c96e';c.fill();
      c.translate(w*.5,0);
      const edge=-(w*.49-63*open);
      for(let fold=0;fold<3;fold++){
        const x=edge+10*fold;
        c.beginPath();c.moveTo(x,-h*.45);
        c.quadraticCurveTo(x+3,9,x+22,31);c.lineTo(0,61);c.lineTo(2,-h*.45);
        c.closePath();c.fillStyle=['#ad1c59','#df2968','#f9527e'][fold];c.fill();
        c.strokeStyle=fold?'#ff7799':rim;c.stroke();
      }
      c.restore();
    }
    oval(c,0,53,68,11,'#ffce89');
    oval(c,0,51,63,10,'#fff1cc');
    oval(c,0,50,32,5,'#ae486f55');
  }else if(kind==='emperor'){
    c.save();c.rotate(t*.21);
    for(let i=0;i<16;i++){
      c.rotate(TAU/16);
      c.beginPath();c.moveTo(0,0);c.lineTo(220,-17);c.lineTo(220,18);
      c.closePath();c.fillStyle='#ffe2574f';c.fill();
    }
    c.restore();
    const r=h*.275;
    oval(c,0,0,r,r,'#ffb831');c.strokeStyle='#fff192';c.stroke();
    oval(c,0,0,r-6,r-6,'#ffde56');c.strokeStyle='#e56a12';c.stroke();
    for(const s of [-1,1]){
      c.save();c.translate(s*(w/2-15),-h*.44);c.rotate(.09*Math.sin(t*5+s));
      box(c,-2,0,4,47,2,'#ffcc35');box(c,-3,54,6,19,2,'#fe4926',rim,1);
      oval(c,0,43,10,14,'#de2412',0);c.strokeStyle=rim;c.stroke();
      oval(c,0,43,4.5,14,'#ff492a');c.stroke();
      box(c,-6,27,12,5,2,rim);box(c,-6,54,12,5,2,rim);c.restore();
    }
  }else{
    for(let i=0;i<23;i++){
      const x=w*.6-((t*(108+i%5*44)+i*61)%(w+114));
      const y=h*((i*13%23)/23-.44);
      c.beginPath();c.moveTo(x,y);c.lineTo(x+35+i%6*6,y-12);
      c.lineWidth=i%4===0?4:1.4;c.strokeStyle=(i%2?rim:glow)+'91';c.stroke();
    }
    if(kind==='tycoon'){
      const v=h*.16;
      for(let i=-5;i<=5;i++){
        c.beginPath();c.moveTo(0,v-6);c.lineTo(i*52,v+55);
        c.strokeStyle='#ffabfd9e';c.lineWidth=1.3;c.stroke();
      }
      for(let i=0;i<5;i++){
        const y=v+44*((i/5+t*.85)%1)**2;
        box(c,-w/2,y,w,1.5,0,rim);
      }
      c.rotate(-.28);
      for(let i=0;i<2;i++){
        oval(c,0,0,w*.45,h*.145+i*6,'#b5cdff0a');
        c.strokeStyle=i?rim:glow;c.stroke();
        const a=t*4+Math.PI*i;
        glint(c,w*.45*Math.cos(a),(h*.145+i*6)*Math.sin(a),8,'#ffffff');
      }
    }else{
      for(const sign of [-1,1])for(let i=0;i<3;i++){
        const x=sign*(w*.4-23+i*14),d=6*Math.sin(t*10);
        c.beginPath();c.moveTo(x-4,-17);c.lineTo(x+7+d,0);c.lineTo(x-4,17);
        c.strokeStyle=i%2?glow:rim;c.lineWidth=6;c.stroke();
      }
    }
  }
  c.restore();
}

function sprite(c,entry,x,y,k,time,age){
  const {camp,kind}=entry,white=camp==='yi';
  c.save();
  if(kind==='magic'){
    const beat=Math.sin(age*5);
    const entrance=ease(age/teamRules.magic.windup);
    const size=98+12*Math.sin(entrance*Math.PI);
    c.translate(x,y+2-14*Math.sin(entrance*Math.PI));
    c.rotate((1-entrance)*-.38+beat*.045);
    drawBear(c,0,0,size,{camp,white,time:age,pose:'stand',showingOff:true});
    for(let i=0;i<4;i++){
      const u=(age*.83+i*.25)%1,sign=i%2?1:-1;
      const r=Math.sin(u*Math.PI)*1.06;
      c.save();c.translate(sign*(39+u*24),20-74*u);c.rotate(sign*.26);c.scale(r,r);
      c.beginPath();c.moveTo(0,8);c.bezierCurveTo(-18,-2,-6,-13,0,-6);
      c.bezierCurveTo(6,-13,18,-2,0,8);c.fillStyle='#f83270';c.fill();
      c.strokeStyle='#fff2de';c.lineWidth=1.9;c.stroke();c.restore();
    }
    c.restore();
    return;
  }
  const inwards=ease(age/.44);
  c.translate(x-(kind==='emperor'?0:64)*(1-inwards),y-(kind==='emperor'?32:0)*(1-inwards));
  const zoom=k*(1+.12*Math.sin(inwards*Math.PI));
  c.scale(zoom,zoom);
  if(kind==='popper'){
    c.rotate(.14);
    c.scale(2,2);
    drawNitro(c,{p:{nitroUntil:entry.until},pose:'run',size:36,x:0,y:0},time);
    drawBear(c,0,0,36,{camp,white,time:time*1.5,pose:'run',boosted:true});
  }else drawRide(c,kind,0,0,1,white,time);
  c.restore();
}

function plate(c,entry,time,lane){
  const w=width,h=height;
  const age=time-entry.at,style=styles[entry.kind];
  const {title,rim,glow,base}=style;
  const show=ease(age/.18)*ease((entry.until-time)/.33);
  c.save();c.translate(left,top+(1-show)*10);c.globalAlpha*=show;
  box(c,0,0,w,h,17,base,'#fffdf4',3,3);
  c.save();c.beginPath();c.roundRect(0,0,w,h,17);c.clip();
  backdrop(c,entry.kind,style,age,w,h);
  const mid=w*.5;
  sprite(c,entry,mid,h*.44,1.18,time,age);
  for(let i=0;i<18;i++){
    const u=(i*.273+age*(.34+i%3*.12))%1;
    const offset=(i%2===0?1:-1)*(w*(.31+(i%6)*.026)+4*Math.cos(11*u+i));
    glint(c,w/2+offset,h*(1-u),Math.sin(u*Math.PI)*(3+i%4),i%2?glow:'#fffde7');
  }
  c.restore();
  box(c,5,h-63,w-10,58,12,base+'eb');
  c.save();c.shadowColor=base;c.shadowBlur=6;
  text(c,title,mid,24,26,141,base,900);
  text(c,title,mid,22,26,141,'#fff7cd',900);c.restore();
  for(const sign of [-1,1])glint(c,mid+65*sign,22,6,rim);
  const layout=fitName(c,entry.name,w-19,20,2,30);
  drawName(c,layout,mid,h-46,'#ffffff');
  const tag=entry.tag??(entry.camp==='yi'?'一二队':'布布队')+(lane?.banana>0?'滑倒啦':isCharmed(lane)?'看呆了':'加速');
  const tagY=h-18;
  box(c,mid-64,tagY-11,128,22,11,rim);
  text(c,tag,mid,tagY,16,114,base,900);
  c.beginPath();c.roundRect(1,1,w-2,h-2,16);c.lineWidth=2.8;c.strokeStyle=rim;c.stroke();
  c.restore();
}

// The newest sender owns the close-up. A slip delays the rival's recovery
// but never keeps the performer on stage past their five seconds.
function entryFor(s,t){
  const {yi,bu}=s.camps??{};
  const side=bu?.magicShow>0 && (!(yi?.magicShow>0) || bu.magicOrder>yi.magicOrder)?bu:yi;
  if(side?.magicShow>0 && side.magicBy!=null){
    const actor=s.players.find(p=>p.id===side.magicBy);
    if(actor){
      // Refresh the close-up without closing the curtains or backing the
      // camera out on consecutive gifts during the same performance.
      const {windup,showSeconds}=teamRules.magic;
      const age=Math.max(showSeconds-side.magicShow,windup-side.magicWindup);
      const camp=side===bu?'yi':'bu';
      const tag=isCharmed(side)?(side===bu?'布布队':'一二队')+'看呆了':side.magicWindup>0?'闪亮登场':'等对手起身';
      return {kind:'magic',camp,name:actor.name,tag,at:t-age,until:t+side.magicShow};
    }
  }
  return s.entrances?.[0];
}

export function drawGiftArrival(c,s,t){
  if(s.lobby||s.photoUntil>s.now||s.camps?.finished||!ready(s)||s.host.reviewGifts)return false;
  const entry=entryFor(s,t);
  if(!entry||!styles[entry.kind]||t<entry.at||t>=entry.until)return false;
  plate(c,entry,t,s.camps?.[entry.camp]);
  return true;
}
