// The app sends 9:16, but Douyin centre-crops that picture on tall phones.
// All coordinates below are in the 540 x 960 logical stage. Scenery bleeds
// to the four edges. Physics, name tags, props and runners share one camera.
import {box,text,oval,grad,layer,clamp,seeded} from './field.mjs';
import {hostMast,hostAssembly} from './host-display.mjs';
import {drawRoom} from './room-art.mjs';
import {venueFor} from './venues.mjs';

export const phone=Object.freeze({x:58.32,y:111,scale:.784});
export const photoCam=Object.freeze({x:64.8,y:116,scale:.76});
export function playSpace(c,f=phone){
  c.translate(f.x,f.y);
  c.scale(f.scale,f.scale);
}
export function phoneCrop(w,h){
  const width=Math.min(540,960*w/h);
  return {left:(540-width)/2,right:(540+width)/2};
}
const palettes={
  snow:['#102649','#274679'],xmas:['#080f29','#0b3437'],beach:['#033750','#13546b'],
  tulip:['#153a54','#174a35'],lobby:['#593020','#5b2c1c'],photo:['#194963','#2d5244']
};
const masks=new Map();
function shade(key){
  if(!masks.has(key)){
    const [night,earth]=palettes[key]??palettes.tulip;
    // One vertical ramp. Keep the play area clear and give the phone's
    // white status icons and lower-left chat a surface to sit on.
    const q=document.createElement('canvas');q.width=4;q.height=1920;
    const b=q.getContext('2d'),g=b.createLinearGradient(0,0,0,1920);
    for(const [p,color] of [[0,night+'ce'],[.075,night+'87'],[.13,night+'52'],[.185,night+'00'],
      [.678,earth+'00'],[.753,earth+'16'],[.835,earth+'65'],[.929,earth+'ab'],[1,earth+'e7']])
      g.addColorStop(p,color);
    b.fillStyle=g;b.fillRect(0,0,4,1920);
    masks.set(key,q);
  }
  return masks.get(key);
}
export function paintShade(c,key){
  c.drawImage(shade(key),0,0,540,960);
}
let home;
export function roomBackground(c){
  if(!home){
    const p=layer();
    p.save();playSpace(p);drawRoom(p);p.restore();
    // Overhead garland belongs to the room, behind the account strip.
    p.beginPath();p.moveTo(-10,38);p.quadraticCurveTo(270,139,550,38);
    p.lineWidth=1.6;p.strokeStyle='#90572f';p.stroke();
    for(let i=0;i<17;i++){
      const x=6+33*i,u=(x+10)/560,y=38+202*u*(1-u);
      p.save();p.translate(x,y);p.rotate(.35-.7*u);
      p.fillStyle=['#ec9074','#6dbbab','#ecb25a','#80b5cf'][i%4];
      p.beginPath();p.moveTo(-11,1);p.lineTo(11,1);p.lineTo(0,20);p.closePath();p.fill();
      p.lineWidth=1.3;p.stroke();p.restore();
    }
    home=p.canvas;
  }
  c.save();c.setTransform(2,0,0,2,0,0);c.drawImage(home,0,0,540,960);c.restore();
}

export function mast(c,s,clock,photo=false){
  if(!s.source)return;
  const home=!!s.lobby,v=venueFor(s.venue),trial=s.source.preview;
  const title=home?'熊熊客厅':photo?'毕业合影':v.name+' · '+(s.trackShape==='square'?'方块':'椭圆');
  if(s.hosted)return hostMast(c,s,title,clock);
  const paper='#fff9e9',ink=home?'#79441d':v.ink;
  const dark=home?'#663b26':v.ink, y=136;
  // Deliberately stop at x=393. The phone's upper-right room badge is
  // outside the game, even if it grows to the width in the reference.
  c.save();
  box(c,60,y,334,30,13,'#fffbedf7',paper,1.1,2);
  box(c,60,y,93,30,13,'#194c40',paper,1.05);
  text(c,trial?'北京时间 · 试玩':'北京时间',106.5,y+7.5,9.2,84,'#ffebad',700);
  c.font='bold 15px Consolas,monospace';c.fillStyle='#fffef8';
  c.fillText(clock,106.5,y+21,82);
  if(home||photo){
    for(const x of [170,274]){
      for(let i=0;i<5;i++)oval(c,x+4.3*Math.cos(i*1.257),151+4.3*Math.sin(i*1.257),2.9,2.9,'#df7751');
      oval(c,x,151,2.6,2.6,'#ffd97c');
    }
  }
  text(c,title,222,151,home||photo?18:14.7,126,ink,900);
  box(c,291,y+5,1,20,.5,'#cebeab');
  if(s.source.connected&&!s.paused&&!s.demo){
    text(c,'互动已连接',343,y+8.5,10.3,93,dark,800);
    text(c,'AI 辅助解说',343,y+21,10.3,89,dark,800);
  }else text(c,s.paused?'暂时休息':'互动连接中',343,y+15,12,90,'#8e432b',800);
  c.restore();
}

export function lobbyMeter(c,s,aside){
  if(s.hosted)return hostAssembly(c,s);
  const r=s.lobby,ok=s.source.connected,known=r.likeSource!=='waiting'||r.likes>0;
  const amount=known?r.likes+' / '+r.goal:'— / '+r.goal;
  box(c,31,319,478,33,15,'#fffbee','#85492d',1.9,2);
  if(!ok||aside){
    text(c,ok?aside:'第 '+s.round+' 场  ·  熊熊客厅',270,335.5,17,450,ok?'#265941':'#79441d',800);
    return;
  }
  box(c,36,323,78,25,12,'#225a47');
  text(c,'第 '+s.round+' 场',75,335,15,70,'#fff8dd',800);
  text(c,'集满赞去跑操',176,335,17.5,115,'#234636',900);
  box(c,241,329.5,137,12,6,'#f2e1cf');
  if(r.likes>0)box(c,241,329.5,Math.max(5,137*clamp(r.likes/r.goal)),12,6,'#ed6b79');
  text(c,amount,440,335,17.5,115,'#9f344b',900);
}

// A quiet full-width sky behind the portrait rather than a second inset video.
let albumBackdrop;
export function paintAlbum(c,card){
  if(!albumBackdrop){
    const g=layer(),r=seeded(8321);
    g.fillStyle=grad(g,0,960,'#64bde3','#f4fbef','#fbf4ce','#90c858');g.fillRect(0,0,540,960);
    for(let i=0;i<90;i++)oval(g,r()*540,r()*960,2+r()*3,5+r()*4,['#ffdc83','#f58d6c','#fcfaf1','#76baab'][i%4],6*r());
    albumBackdrop=g.canvas;
  }
  c.drawImage(albumBackdrop,0,0,540,960);
  c.save();playSpace(c,photoCam);
  c.beginPath();c.roundRect(23,52,494,826,30);c.clip();
  c.drawImage(card,0,0,540,960);c.restore();
}

