import {box,oval,text,grad} from './field.mjs';
import {venues} from './venues.mjs';
const brown='#633824';
function postcard(c,key){
  c.save();c.beginPath();c.roundRect(0,0,104,59,11);c.clip();
  const sky={tulip:['#8edcf4','#fff7cb'],beach:['#62cfee','#ffe6b3'],xmas:['#18395a','#4b7d95'],snow:['#8dc9f6','#eaf8ff']};
  c.fillStyle=grad(c,0,59,...sky[key]);c.fillRect(0,0,104,59);
  const dot=(x,y,r,color)=>oval(c,x,y,r,r,color);
  function tri(x,y,w,h,color){
    c.beginPath();c.moveTo(x,y);c.lineTo(x+w,y+h);c.lineTo(x-w,y+h);c.closePath();c.fillStyle=color;c.fill();
  }
  function tree(x,y,s){
    box(c,x-1.8*s,y+17*s,3.6*s,7*s,1,'#8a4c34');
    for(let i=0;i<3;i++)tri(x,y+i*5*s,(5+i*2.5)*s,10*s,i===2?'#1b7357':'#31896a');
  }
  if(key!=='xmas'){
    dot(81,13,8.2,'#fff1a6');
    for(const x of [10,18,24])dot(x,14-(x===18?3:0),5.4,'#ffffffdd');
  }
  if(key==='tulip'){
    oval(c,10,50,82,24,'#95c55e');oval(c,98,50,60,23,'#6bb151');
    box(c,20,26,65,18,1,'#ffce87');box(c,17,23,71,5,1,'#c65342');
    for(let i=0;i<6;i++)box(c,25+10*i,31,5,9,1.5,'#6e9ba3');
    box(c,43,13,19,31,1,'#fff5ca');tri(52.5,3,13,13,'#c8483b');
    dot(52.5,22,5.4,'#763824');dot(52.5,22,4.4,'#fff9e3');
    box(c,52,19,1,3,0,brown);box(c,52,22,3,1,0,brown);
    box(c,49,33,7,11,3,'#a56242');
    for(let i=0;i<12;i++){
      const x=i*9+3,y=43+4*Math.sin(i*1.6),t=['#fd5256','#ffba25','#ff8394'][i%3];
      oval(c,x-2,y+10,2.7,7,'#338754',-.55);oval(c,x+2,y+10,2.9,7,'#3d9744',.5);
      for(const k of [-1,1])oval(c,x+k*1.85,y,2.8,5,t,k*.43);
    }
  }else if(key==='beach'){
    box(c,0,25,105,29,0,'#32b8c8');box(c,0,31,105,10,0,'#188eae');
    oval(c,2,61,114,19,'#fffbe1');oval(c,2,65,115,20,'#ffd087');
    for(let i=0;i<6;i++)oval(c,i*19,29+(i%2)*8,6,1,'#edfff9');
    c.translate(57,2);
    box(c,1,5,2,28,1,brown);tri(-6,6,8,21,'#fcfaf0');tri(11,12,7,15,'#ff7356');
    box(c,-18,29,39,6,3,'#8e4936');box(c,-16,30,35,2,1,'#ffc176');
    c.translate(-57,-2);c.translate(23,34);c.rotate(-.21);
    box(c,-1.5,0,3,21,1,brown);c.fillStyle='#ec5d47';c.beginPath();c.arc(0,3,16,Math.PI,2*Math.PI);c.fill();
    oval(c,0,-4,5.7,8.5,'#fff8db');box(c,-17,2,34,3,1,'#fc6f4c');
  }else{
    if(key==='snow'){
      for(const [x,y] of [[15,16],[43,6],[91,20]]){
        tri(x,y,29,34,'#769dcc');tri(x,y,11.5,14,'#fff');
      }
      tree(14,25,1.15);tree(34,32,.68);
    }else{
      dot(84,12,8,'#ffe8a3');dot(88,9,7,'#295074');
      for(let i=0;i<18;i++)dot((i*37)%104,(i*11)%35,1,'#fff5c7');
      tree(11,20,1.2);tree(87,27,.9);
    }
    oval(c,54,65,100,26,'#d5ecff');oval(c,80,64,90,20,'#fff');
    if(key==='xmas'){
      tree(51,8,1.92);dot(51,8,4,'#ffda5b');
      for(let i=0;i<9;i++)dot(51+Math.sin(i*7.9)*(i+3.5),17+3.1*i,1.95,i%2?'#fff3b0':'#fa7460');
      for(const [x,y,h] of [[21,42,10],[65,39,14]]){
        box(c,x,y,16,h,2,'#dc4e4b');box(c,x+6,y,4,h,1,'#ffd56c');box(c,x-1,y,18,3,1,'#ff8268');
      }
    }else{
      dot(68,40,15,'#fcfeff');dot(68,22,11.3,'#fff');
      box(c,56,27,24,5,2,'#f16054');box(c,74,29,5,12,2,'#c94a45');
      box(c,58,7,20,9,4,'#385284');box(c,54,13,27,3,1,'#263b64');
      dot(63,20,1.3,brown);dot(72,20,1.3,brown);oval(c,66,23.6,3,1.5,'#ff962c');
      dot(68,37,1.6,brown);dot(68,44,1.6,brown);
    }
  }
  c.restore();
}

const printed=new Map();
function makeBoard(active){
  const tile=document.createElement('canvas');tile.width=980;tile.height=280;
  const c=tile.getContext('2d');c.scale(2,2);
  box(c,5,18,480,118,20,'#b87843',brown,2.4);
  box(c,5,13,480,118,20,'#fff4d6',brown,2.4);
  box(c,106,1,278,32,16,'#265f4c',brown,2);
  text(c,active?'弹幕发地名，选下一站':'下一站 · 场地票数',245,16,18,246,'#fff9dc',800);
  for(const [i,v] of venues.entries()){
    const x=15+i*116;
    box(c,x,39,112,84,13,'#fffef7','#e4bb88',1.5);
    c.save();c.translate(x+4,42);c.scale(1,.88);postcard(c,v.key);c.restore();
    text(c,v.short,x+34,107,18,57,v.ink,900);
  }
  return tile;
}
export function drawVoteBoard(c,r,t,active=true){
  if(!printed.has(active))printed.set(active,makeBoard(active));
  c.save();c.translate(25,77);c.scale(1,.87);c.drawImage(printed.get(active),0,0,490,140);
  const best=Math.max(...Object.values(r.venueVotes));
  for(const [i,v] of venues.entries()){
    const x=15+i*116,count=r.venueVotes[v.key],top=best>0 && count===best;
    if(top)box(c,x,39,112,84,13,'#0000',v.ink,2.6);
    const pulse=r.voteReceipt?.venue===v.key ? Math.max(0,1-(t-r.voteReceipt.at)*1.7):0;
    c.save();c.translate(x+85,107);c.scale(1+.14*pulse,1+.14*pulse);
    box(c,-21,-10,42,20,10,top?v.ink:v.tint);
    text(c,count+'票',0,-1,14,37,top?'#fff':v.ink,800);c.restore();
  }
  c.restore();
}