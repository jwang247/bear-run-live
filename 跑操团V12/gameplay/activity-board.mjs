import {games} from './activities.mjs';
import {box,clamp,oval,TAU,text} from './field.mjs';
import {fitName,drawName} from './nametags.mjs';

const ink='#633824',paper='#fffdf1',rust='#99382c';
const tabs=[
  {key:'balloon',color:'#a53743',tint:'#ffe1d7',icon:balloons},
  {key:'hide',color:'#18655f',tint:'#d3efe1',icon:lens},
  {key:'pillow',color:'#70417b',tint:'#f1e2f6',icon:pillows},
];
const paths=new Map();
function art(c,d,fill,stroke=ink,width=1.55){
  let p=paths.get(d);
  if(!p){p=new Path2D(d);paths.set(d,p)}
  if(fill){c.fillStyle=fill;c.fill(p)}
  if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke(p)}
}
function dot(c,x,y,r,col){oval(c,x,y,r,r,col)}
function balloons(c){
  art(c,'M-9 1Q-6 14 2 13L4 17M9 1Q9 10 2 13M0 -1L2 13',null,'#76412d',1.5);
  for(const [x,y,fill,tilt] of [[-8,0,'#6fd5bd',-.35],[8,-1,'#ffca50',.34],[0,-7,'#ff727a',0]]){
    c.save();c.translate(x,y);c.rotate(tilt);
    art(c,'M0 7L-2 10H2Z',fill,ink,1.1);
    art(c,'M0 8C-8 6 -11 -8 0 -9C11 -9 8 6 0 8Z',fill);
    oval(c,-2.7,-4,1.5,2.6,'#fff9de',.48);
    c.restore();
  }
  art(c,'M2 13Q-6 6 -5 14Q-3 17 2 13Q10 8 9 14Q9 18 2 13Z','#ff9b64',ink,1.25);
}
function lens(c){
  art(c,'M4 5L13 14',null,ink,8);
  art(c,'M4 5L13 14',null,'#df8050',4.45);
  dot(c,-3,-3,13,ink);dot(c,-3,-3,11.2,'#ffcd61');
  dot(c,-3,-3,9,ink);dot(c,-3,-3,7.7,'#a4e5ef');
  art(c,'M-8 -5Q-7 -9 -2 -9',null,'#fffff3',2.5);
  dot(c,1,-.8,1.5,paper);
  art(c,'M11 -17Q11 -12 16 -11Q11 -10 11 -5Q10 -10 6 -11Q10 -12 11 -17Z','#ffe690','#a0542f',1.15);
}
function pillows(c){
  for(const d of [-1,1]){
    c.save();c.translate(6*d,2*d);c.rotate(-.42*d);
    art(c,'M-9 -11Q-13 -16 -4 -12Q0 -13 5 -12Q12 -15 9 -8Q12 1 9 8Q12 15 4 12Q0 13 -5 12Q-12 15 -9 8Q-12 0 -9 -11Z',
      d<0?'#93d9f2':'#ff9c8d',ink,1.7);
    art(c,'M-6 -8Q-8 -2 -6 7Q0 9 6 7Q8 0 6 -8Q1 -10 -6 -8Z',null,paper,1.35);
    art(c,'M0 4C-8 -1 -2 -5 0 -2C3 -5 7 -1 0 4Z',paper,null);
    c.restore();
  }
  art(c,'M6 -12Q4 -17 13 -17Q14 -12 6 -12Z',paper,ink,1.3);
}

function headings(c,kind,t){
  for(const [i,tab] of tabs.entries()){
    const x=39+i*156,active=tab.key===kind;
    const fill=active?tab.color:'#fff1d5';
    box(c,x,active?234:236,150,active?37:34,13,fill,active?ink:'#e8c491',active?1.8:1.25);
    if(active){
      c.save();c.translate(x+75,270);
      art(c,'M-10 -1L-2 6Q0 8 2 6L10 -1',fill,ink,1.8);
      art(c,'M-12 -3H12L0 5Z',fill,null);
      c.restore();
    }
    c.save();c.translate(x+23,252+(active?1.15*Math.sin(t*3):0));
    c.scale(.89,.89);
    if(active)dot(c,0,0,17.5,'#fff9e8');
    tab.icon(c);c.restore();
    text(c,games[tab.key].title,x+93,252,19.5,101,active?paper:ink,900);
  }
}
function tally(c,a,x,y,color,width){
  if(a.kind==='pillow'){
    const {yi,bu}=a.score;
    text(c,'一二 '+yi,x-width*.26,y,17,width*.43,'#a33449',900);
    text(c,'∶',x,y,18,10,ink,900);
    text(c,bu+' 布布',x+width*.26,y,17,width*.43,'#784221',900);
  }else{
    const line=a.kind==='balloon'?'气球 '+a.balloons+' 个':a.done?'藏在'+games.hide.choices[a.spot]:'布布躲在哪儿？';
    text(c,line,x,y,18,width,color,900);
  }
}
function clock(c,a,t,color){
  const seconds=games[a.kind].seconds;
  const left=clamp(a.end-t,0,seconds),ratio=left/seconds;
  const accent=left<=5?rust:color;
  // Stopwatch and bar use the same shared deadline as the game.
  dot(c,58,290,9.5,accent);dot(c,58,290,7.5,paper);
  art(c,'M56 278H60M58 279V281M58 285V290L62 292',null,accent,2);
  text(c,Math.ceil(left)+'秒',92,290,18,42,accent,900);
  box(c,122,285,195,10,5,'#efdcc0');
  if(ratio>0){
    const w=Math.max(3,195*ratio);
    box(c,122,285,w,10,5,accent);
    if(w>10)box(c,126,287,w-8,2,1,'#ffffff66');
  }
  tally(c,a,412,290,color,164);
}

// Each colored label is a literal chat command from the simulation dictionary.
function commands(c,a,tab){
  const words=games[a.kind].choices;
  function key(label,x,w){
    box(c,x-w/2,305,w,26,9,tab.tint);
    text(c,label,x,317,19,w-10,tab.color,900);
  }
  const say=(label,x,w)=>text(c,label,x,317,18,w,ink,800);
  if(a.kind==='balloon'){
    say('弹幕发',113,58);key(words.rescue,184,73);say('减气球',254,60);
    key(words.higher,344,94);say('加气球',427,60);
  }else if(a.kind==='hide'){
    say('弹幕猜',151,60);
    key(words.curtain,224,67);key(words.sofa,303,67);key(words.box,382,67);
  }else{
    say('弹幕发',136,60);key(words.yi,205,61);say('或',252,24);
    key(words.bu,298,61);say('帮它扔枕头',386,98);
  }
}
function result(c,a,tab){
  const first=a.kind==='hide'&&a.winner;
  box(c,43,280,145,50,13,tab.tint);
  text(c,first?'首位猜中':a.kind==='hide'?'时间到':'本局结果',115.5,292,16,123,tab.color,900);
  tally(c,a,115.5,315,tab.color,137);
  let line;
  if(a.kind==='hide')line=first||'找到啦！布布在'+games.hide.choices[a.spot]+(a.spot==='box'?'里':'后面');
  else if(a.kind==='balloon')line=a.balloons?'扑通！布布落在沙发上啦！':'气球全松开啦，布布安全着陆！';
  else{
    const {yi,bu}=a.score;
    line=yi===bu?(yi?'平局！两只小熊都很厉害':'枕头放好，下一局再来！'):(yi>bu?'一二':'布布')+'赢啦！满屋都是小羽毛';
  }
  drawName(c,fitName(c,line,291,21,2,48),346,305,tab.color);
}
export function drawActivityBoard(c,a,t,online,notice){
  const tab=tabs.find(item=>item.key===a.kind);
  c.save();c.translate(0,-27);c.lineCap='round';c.lineJoin='round';
  box(c,31.5,233,477,108.5,20,'#b87843',ink,2.5);
  box(c,31.5,227.5,477,109,20,paper,ink,2.5);
  headings(c,a.kind,t);
  if(a.done&&online)result(c,a,tab);
  else{
    if(a.done)tally(c,a,270,290,tab.color,180);
    else clock(c,a,t,tab.color);
    if(online)commands(c,a,tab);
    else{
      box(c,92,305,356,26,10,'#ffe3cf');
      text(c,notice||'互动未接通，请勿送礼',270,317,19,324,rust,900);
    }
  }
  c.restore();
}
