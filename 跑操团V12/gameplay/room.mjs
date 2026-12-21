import {ready,hostStatus,waterCup} from './host-display.mjs';
import {drawActivityBoard} from './activity-board.mjs';
import {drawVoteBoard} from './venue-board.mjs';
import {venueFor} from './venues.mjs';
import {drawRoom} from './room-art.mjs';
import {drawHide} from './room-hide.mjs';
import {drawBear} from './bears.mjs';
import {drawBalloons,drawPillows,roomAct} from './room-play.mjs';
import {drawRoomRides} from './room-rides.mjs';
import {games} from './activities.mjs';
import {fitName,drawName} from './nametags.mjs';
import {box,text,oval,layer,clamp,TAU} from './field.mjs';

const ink='#633824',paper='#fffae9',green='#215947',rust='#954029';
let room;
function backdrop(){
  if(room)return room;
  const c=layer();drawRoom(c);
  room=c.canvas;return room;
}
function sign(c){
  for(const x of [195,345]){
    c.strokeStyle='#955836';c.lineWidth=4;
    c.beginPath();c.moveTo(x,0);c.lineTo(x,30);c.stroke();
  }
  box(c,167,22,206,54,20,'#bb7444',ink,2.5);
  box(c,167,16,206,54,20,paper,ink,2.5);
  box(c,173,22,194,42,15,'#ffefb9','#ffc774',1.6);
  for(const x of [194,346]){
    for(let i=0;i<6;i++){
      const a=TAU*i/6;
      oval(c,x+7*Math.sin(a),43+7*Math.cos(a),4.8,4.8,'#eb8056');
    }
    oval(c,x,43,4.7,4.7,'#fff5ba');
  }
  text(c,'熊熊客厅',270,42,26,119,ink,900);
}
function feedback(r){
  const a=r.activity;
  if(r.receipt)return r.receipt.text??r.receipt.name+'  ·  '+r.receipt.action;
  if(r.hello)return r.hello.text??'欢迎'+r.hello.name+'来客厅玩！';
  if(r.voteReceipt)return (r.voteReceipt.changed?'改投成功，':'收到，')+venueFor(r.voteReceipt.venue).name+'一票！';
  if(!a.feedback||a.done)return '';
  const {name,key}=a.feedback;
  if(a.kind==='hide')return name+' 猜了'+games.hide.choices[key]+'，再找找吧！';
  if(a.kind==='pillow')return name+' 帮'+games.pillow.choices[key]+'扔了一只枕头！';
  return name+(key==='rescue'?' 松开了一个气球！':' 加了一个气球！');
}
const hints={
  balloon:['气球越多，布布飞得越高','发「救布布」松开一个气球','想让布布往上飘？发「再飞高点」'],
  hide:['竖起耳朵，听听谁在偷笑','猜猜布布躲在哪儿？','窗帘、沙发、纸箱，挑一个猜吧'],
  pillow:['左边是一二，右边是布布','发「一二」帮左边扔枕头','发「布布」帮右边扔枕头']
};
const hostedTips=['教练发令后开跑','发「我在」找自己的小熊','发「累了」喝口水','弹幕发地名，选下一站','发「小熊跳一下」试试'];
const shared=['点赞和大家一起玩吧！','换个地名就能改票哦！','发「小熊跳一下」试试','这一场，想去哪儿跑？','没人选场地就随机抽一张！'];
// A live acknowledgement may also be in the room receipt. It belongs in
// one place only, even if the voice player is showing just part of the line.
export function roomLines(s,t){
  const r=s.lobby,a=r.activity;
  if(s.hosted&&!ready(s))return {text:hostStatus(s),speaker:'',aside:''};
  if(!s.source?.connected)return {text:'等互动接通，再一起玩吧',speaker:'',aside:''};
  const cap=s.roomCaption;
  const ack=s.commentary?.room?s.commentary:null;
  const receipt=s.hosted&&s.host.feedback?'':feedback(r);
  const current=ack&&(!cap||cap.ambient)?ack:cap;
  if(current?.text){
    const repeated=receipt===ack?.text || receipt.includes(current.text) || current.text.includes(receipt) ||
      ((ack?.thanks||current.thanks)&&r.receipt) || ((ack?.welcome||current.welcome)&&r.hello);
    return {text:current.text,speaker:current.speaker,aside:repeated?'':receipt};
  }
  if(s.hosted&&r.locateUntil>t){
    const p=s.players.find(p=>p.id===r.locateId);
    if(p)return {text:p.name+'，找到你啦！',speaker:'',aside:''};
  }
  if(s.hosted&&r.drinkUntil>t)return {text:'喝口水，休息一下吧！',speaker:'',aside:''};
  if(receipt)return {text:receipt,speaker:'',aside:''};
  if(s.hosted&&a.done)return {text:'等教练选下一项',speaker:'',aside:''};
  const turn=Math.floor(Math.max(0,t-a.start)/5.2);
  const words=s.hosted?hostedTips:shared;
  const tip=turn%2?words[(a.serial+(turn>>1))%words.length]:hints[a.kind][(a.serial+(turn>>1))%3];
  return {text:a.done?'下一项活动马上来啦！':tip,speaker:'',aside:''};
}

const accents={'一二':['#a13450','#ffe3e7','#cb627c'],'布布':['#79411e','#ffedbd','#b9753a']};
const lastTurn=new WeakMap();
function speech(c,s,t,line){
  const a=s.lobby.activity,prev=lastTurn.get(c);
  if(line.speaker)lastTurn.set(c,{line,at:t,serial:a.serial});
  // Hold the first speaker during the tiny breath before their partner replies.
  else if(prev?.serial===a.serial && t>=prev.at && t-prev.at<.33 &&
    !a.done && !feedback(s.lobby) && s.source?.connected)line=prev.line;
  const colors=accents[line.speaker];
  const label=colors?87:0,layout=fitName(c,line.text,434-label,colors?22:19.5,2,43);
  const w=Math.max(266,layout.width+label+42),h=Math.max(46,layout.height+11);
  const left=(540-w)/2,y=700,top=y-h/2;
  const [tone,tint,border]=colors??[ink,paper,'#976240'];
  box(c,left,top,w,h,20,'#fffef6',border,2.15,3);
  if(colors){
    // Keep the tail neutral while hiding. It must not give away a location.
    const tip=a.kind==='hide'?270:270+(line.speaker==='一二'?-1:1)*(w/2-52);
    c.beginPath();c.moveTo(tip-10,top+1);c.lineTo(tip,top-8);c.lineTo(tip+10,top+1);
    c.fillStyle='#fffef6';c.fill();c.strokeStyle=border;c.lineWidth=2.15;c.stroke();
    box(c,left+7,y-17,83,34,15,tint);
    // The inset face can react even while the real bear stays concealed.
    const white=line.speaker==='一二';
    const actor=roomAct(s.roomCaption,t,white);
    c.save();c.beginPath();c.roundRect(left+7,y-17,83,34,15);c.clip();
    drawBear(c,left+27,y+7-actor.lift*.065,38,{white,pose:'stand',time:t,acting:actor.rig});
    c.restore();
    text(c,line.speaker,left+66.5,y,18,39,tone,900);
  }
  drawName(c,layout,270+label/2,y,colors?'#38241f':ink);
}
function assembly(c,s,t,message){
  const r=s.lobby,online=s.source?.connected;
  const ready=r.likeSource!=='waiting',progress=clamp(r.likes/r.goal);
  box(c,31,861,478,88,21,'#b77840',ink,2.5);
  box(c,31,857,478,87,21,paper,ink,2.5);
  box(c,44,864,88,25,12,green);
  text(c,'第 '+s.round+' 场',88,876,16,78,paper,800);
  text(c,'集满 '+r.goal+' 赞去跑操',245,876,19,207,green,900);
  box(c,53,897,434,10,5,'#eadcc2','#c99e77',1.2);
  if(r.likes>0){
    const w=Math.max(10,430*progress);
    box(c,55,898,w,8,4,'#fa7970');
  }
  c.save();c.translate(63+414*progress,902);const pulse=.75+.04*Math.sin(4*t);c.scale(pulse,pulse);
  c.beginPath();c.moveTo(0,12);c.bezierCurveTo(-24,-4,-8,-18,0,-8);c.bezierCurveTo(8,-18,24,-4,0,12);
  c.fillStyle='#f66468';c.fill();c.strokeStyle='#944137';c.lineWidth=1.7;c.stroke();
  oval(c,-6,-5,2.8,1.7,'#fff6e8',-.65);c.restore();
  text(c,(!ready&&r.likes===0?'—':r.likes)+' / '+r.goal,421,876,17,138,ink,800);
  const tip=!online?'互动未接通，请勿送礼':message||(!ready?'点赞数据待同步 · 先来热热身':
    (s.players.length?s.players.length+' 人已入队  ·  发「小熊跳一下」试试':'双击屏幕点赞  ·  小心心入队'));
  drawName(c,fitName(c,tip,441,16,2,30),270,925,online?ink:rust);
}
export function drawAway(c,s,t,drawBackdrop=null,mobile=false){
  c.save();c.lineCap='round';c.lineJoin='round';
  if(drawBackdrop)drawBackdrop(c,backdrop());
  else c.drawImage(backdrop(),0,0,540,960);
  if(!mobile)sign(c);
  const r=s.lobby,a=r.activity;
  const active=s.hosted?ready(s):s.source?.connected;
  drawVoteBoard(c,r,t,!s.hosted||active);
  drawActivityBoard(c,a,t,active,s.hosted&&!active?'客厅活动暂停':null);
  if(a.kind==='hide')drawHide(c,s,t);
  else if(a.kind==='pillow')drawPillows(c,s,t);
  else if(s.hosted&&mobile){
    // The two-line attendance card sits 39 units lower than the old
    // meter. Fit all seven balloons below it, keeping the rug as anchor.
    c.save();c.translate(270,660);c.scale(.86,.86);c.translate(-270,-660);
    drawBalloons(c,s,t);c.restore();
  }else drawBalloons(c,s,t);
  if(s.hosted&&active&&r.drinkUntil>t)waterCup(c,270,588,t,2);
  const line=roomLines(s,t);
  if(!s.hosted||active)speech(c,s,t,line);
  c.save();c.translate(0,56);drawRoomRides(c,s,t);c.restore();
  if(!mobile&&!s.hosted)assembly(c,s,t,line.aside);
  c.restore();
}
