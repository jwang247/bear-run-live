// Logical stage is 540 × 960. The same path generates lane stripes and runner positions.
import {PACER_ROW} from './game.mjs';
export const W=540, H=960;
export const clamp=(x,min=0,max=1)=>Math.min(max,Math.max(min,x));
export const mix=(a,b,u)=>a+(b-a)*u;
export const ease=x=>(x=clamp(x),x*x*(3-2*x));
export const TAU=Math.PI*2;

export function layer() {
  const surface=document.createElement('canvas');
  surface.width=W*2; surface.height=H*2;
  const c=surface.getContext('2d');
  c.scale(2,2);
  return c;
}

export function oval(c,x,y,w,h,color,angle=0) {
  c.beginPath(); c.ellipse(x,y,w,h,angle,0,TAU);
  c.fillStyle=color; c.fill();
}

export function box(c,x,y,w,h,r,color,stroke='',line=1,shadow=0) {
  c.save();
  c.beginPath(); c.roundRect(x,y,w,h,r);
  if (shadow) {
    c.shadowColor='#4834124a'; c.shadowBlur=shadow*2; c.shadowOffsetY=shadow;
  }
  c.fillStyle=color;c.fill();
  c.shadowColor='transparent';
  if(stroke) {c.strokeStyle=stroke;c.lineWidth=line;c.stroke();}
  c.restore();
}

export const fontSpec=(size,weight=800)=>weight+' '+size+'px "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif';
export function text(c,value,x,y,size,maxWidth=540,fill='#2a2119',weight=800,align='center') {
  c.textAlign=align; c.textBaseline='middle';
  c.font=fontSpec(size,weight);
  c.fillStyle=fill;
  c.fillText(value,x,y+size*.04,maxWidth);
}

export function grad(c,y1,y2,...colors) {
  const g=c.createLinearGradient(0,y1,0,y2);
  colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));
  return g;
}

export function seeded(seed) {
  return ()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0; return seed/4294967296;};
}

const cx=W/2, top=364, bottom=668, straight=bottom-top;
const rx=lane=>235-40*lane;
const ry=lane=>184-51*lane;
// Invert the middle lane's arc length so that the group stays aligned
// and the middle runner maintains a constant speed through both turns.
const samples=160, quarter=TAU/4, lengths=new Float64Array(samples+1);
for (let i=1;i<=samples;i++) {
  const u=(i-.5)*quarter/samples;
  lengths[i]=lengths[i-1]+Math.hypot(rx(1)*Math.cos(u),ry(1)*Math.sin(u))*quarter/samples;
}
const arc=lengths[samples], half=2*arc+straight;
function angleAt(distance) {
  let lo=0, hi=samples;
  while (hi-lo>1) {
    const mid=(lo+hi)>>1;
    if (lengths[mid]<distance) lo=mid;
    else hi=mid;
  }
  return (lo+(distance-lengths[lo])/(lengths[hi]-lengths[lo]))*quarter/samples;
}

// Track coordinates are measured in twentieths of a lap. Reserve the tip of
// the formation for the gift sender, then a permanent two-wide mascot row.
// Mascots live only on the track, never in the viewer list or on a leaderboard.
const gap=PACER_ROW;
const pacers=[
  {id:-1, name:'一二', white:true, lane:.30, row:gap, pacer:true},
  {id:-2, name:'布布', white:false, lane:1.70, row:gap, pacer:true},
];

// These five runners exist only in the interactive stage's drawing order.
// Stagger their names over three rows and mark each tag with a star.
const companions = [
  [.1, 1.23], [1.9, 1.23], [1, 2.2], [.1, 3.17], [1.9, 3.17],
];
export const COMPANION_COUNT=companions.length;
// Original character names. They are never used for real viewers or gift receipts.
const roster = [
  ["半颗话梅","小方不圆","周五快来","阿屿ovo","橘子海"],
  ["晚风签收员","小卷毛","酸奶盖儿","困困Zz","南枝"],
  ["爱穿拖鞋的鱼","山茶拿铁","咕叽","一只阿满","晚点再早起"],
  ["阿桃同学","野生面包师","风往北吹","小七呀","差点睡过头"],
  ["今夜有薄雾","圆仔","不许抢我薯条","栗子酱","晴天按键"],
  ["小熊借把伞","阿白w","路边摊常客","松露","云朵收藏家"],
  ["甜度刚好","阿星在漫游","山海见","躲在被窝里","年糕🍡"],
  ["许愿瓶","背包里有猫","月亮偏西","卷耳","排骨多来点"],
  ["随便逛逛呀","小麦穗","橙色星期天","山雀","加冰不加班"],
  ["风筝断了线","圆脸小余","白桃乌龙","我先眯会儿","浅蓝"],
  ["喂喂听得到吗","夏末尾巴","团子君","早八先睡了","九里"],
  ["烤鱼翻个面","小草莓呀","阿布丁","一页晴空","瓜瓜不甜"],
  ["清醒三分钟","米粒儿","向日葵邮局","团团转","泡泡oO"],
  ["光脚踩水的猫","脆筒","山间小路","小松饼","慢一点等我"],
  ["桃气包🍑","人间散步中","窗台的绿萝","阿舟","煎蛋要双黄"],
  ["豆花走甜","风落在肩上","毛球球","小南喵","等红灯的鹿"],
  ["有点想吃烤串","木棉花开","阿迟呀","海盐饼干","空白格子"],
  ["橘猫zz","绿豆沙冰","小野回信","月牙儿","蹭一下暖气"],
  ["甜筒化啦","晨雾","路过的土豆","池池","汽水九号"],
  ["鲤鱼吹泡泡","吃饱了再说","山桃","贝壳🐚","柚子不酸"],
  ["再睡五分钟","青柠气泡","星星眨个眼","阿秋啾","棕色小狗"],
  ["小梨涡","雨季","奶油面包边","野渡","猫猫今天没烦恼"],
  ["左耳机去哪儿了","西瓜籽","糯叽叽","雨后公园","想养只鸭"],
  ["掉进橙汁里","一杯麦茶","抱抱小云","南风里","忙着看夕阳"],
  ["日落映像","皮蛋瘦肉周","小暖","街角碰个面","芋泥啵啵"],
  ["慢热选手","花卷睡着了","星河入海","小川川","今天吃面吗"],
  ["睡个回笼觉","月光便利店","一口冰沙","阿禾呀","想去吹海风"],
  ["小夏Sunny","泡芙酱","小树洞","正在晾衣服","云间客"],
  ["花生粒","猫爪印章","有空来坐坐","远山青","小葵🌻"],
  ["向左转个弯","圆月不圆","小笼包呀","轻舟过岸","风里有点甜"],
  ["小叶要加油","晚安电台","今天又忘带伞","酥酥","春日来电"],
  ["路灯下的影子","小北同桌","黄桃罐头","半格电量","温水"],
  ["橙子熟了没","雨声慢慢","十七呀","毛线团","想念那碗粉"],
  ["阿九呀","梅子味的风","栗栗子","猫在纸箱里","往事随云"],
  ["麦芽糖罐","静音模式中","小清欢","散步去呀","咸鱼会翻身"],
  ["楼下等外卖","花园来信🌷","西西呀","迷糊ing","Mint呀"],
  ["云边看晚霞","跑调的小喇叭","大碗米线","阿团","奶泡多一点"],
  ["松子没剥壳","纸船慢悠悠","恰好晴天","小路灯","早起看运气"],
  ["小记","白云租客","煎饼加俩蛋","无糖小茶","点点星光"],
  ["手里捧着花","可乐去冰","阿饭饭","阿墨","不爱穿袜子"],
  ["小麻椒","小猫踩奶","和风一起走","芝麻开门呀","夏日限定蓝"],
  ["打包两份快乐","小雪梨","橘色车票","西瓜最中间","懒得改名啦"],
  ["吃口热的","软糖罐","云仔","晚来风","圆圆的句号"],
  ["午后晒太阳","钝钝","糖醋小排","芒果🥭","拾光慢递"],
  ["阿柚来咯","退潮见","奶茶三分甜","一颗小石子","听风"],
  ["耳朵有点凉","圈圈呀","爱笑的阿蓝","夏至未眠","等下吃什么"],
  ["泡面不要葱","小鹿晃悠悠","捉住一阵风","慢半拍","西米露"],
  ["海风寄给你","睡前关个灯","小碗馄饨","奶黄包包","周末出逃"],
  ["阿云在路上","椰椰拿铁","鱼仔冒泡","沐晴","翻页的声音"],
  ["树洞回信","鹅鹅好饿","茶里有冰","八点半","圆脸Q"],
  ["小兔爱溜达","散装开心果","叮当铃","两三点","赶上末班车"],
  ["软柿子呀","一张旧车票","看海要趁早","阿帆呀","今天不赶路"],
  ["满口袋星星","柴犬不拆家","三花同学","小雨转晴","草莓挞"],
  ["小满在路上","青山","可可碎","躺平一会儿","北岸"],
  ["旧巷子口","天生卷","2点17分","香菜派","木子喵"],
  ["桃桃冰淇淋","桌边的台灯","踢掉小石头","南瓜粥","三秒就笑场"],
  ["一筐小橘灯","借月光看书","快乐加载中…","米椒","海盐"],
  ["坐在窗边发呆","咕噜苏打","兜里有花生","向晚","鱼干醒啦"],
  ["桂花乌龙茶","下楼晒被子","球衣07","追云去","半朵棉花糖"],
  ["煎个荷包蛋","六月吹过风","慢慢走吧","阿圆呀","等个大晴天"],
];
// Shuffle once per session, not on every frame. Deal five distinct names
// per round, without reusing any of the 300 names until the deck wraps.
let deckSeed,deck;
function companionRow(round, extra, players, seed) {
  if(!deck || deckSeed!==seed){
    const random=seeded(seed);
    deck=roster.flat();
    for(let i=deck.length-1;i>0;i--){
      const j=Math.floor(random()*(i+1));
      [deck[i],deck[j]]=[deck[j],deck[i]];
    }
    deckSeed=seed;
  }
  const start=((round-1)*COMPANION_COUNT)%deck.length;
  return companions.map(([lane, offset],i)=>{
    const base=deck[start+i];
    let name=base,suffix=1;
    // Never rename a viewer when a character happens to share their name.
    while(players.some(p=>p.name===name)) name=base+'·'+(++suffix);
    return {id:-3-i, name, white:(round+i)%2===0, companion:true, lane, row:gap+extra+offset};
  });
}

// The two mascot pairs have their own rows. Reserve a full slot for each
// large effect, so a passenger and their old place are never both drawn.
export function runningOrder({players,leader,now,source,round=1,companionSeed=0,yiMate=0,buMate=0,effects=[]}) {
  const special=new Map(), carried=new Set(), pairLinks=new Map();
  const active=effects.filter(e=>e.until>now && e.at<=now);
  for(const e of active)if(e.kind==='hug')carried.add(e.partner);
  const big=players.some(p=>p.id===leader && p.giant>now);
  if(leader)special.set(leader,{row:0,lane:1});
  const start=gap+(big?.72:0), paired=!!(yiMate||buMate);
  let r=start;
  const frontBears=[];
  for(const [i,p] of pacers.entries()){
    const partner=i===0?yiMate:buMate;
    const lane=paired?(partner?(i===0?.36:1.64):1):p.lane;
    frontBears.push({...p,row:r,lane,mate:partner});
    if(partner){
      special.set(partner,{row:r,lane:2-lane});
      pairLinks.set(partner,p.id);
    }
    if(!carried.has(p.id) && paired)r+=1.18;
  }
  const offset=(paired?Math.max(start,r-1.18):start)-gap;
  const escorts=source?companionRow(round,offset,players,companionSeed):[];
  const tail=escorts.length?escorts.at(-1).row:gap+offset;
  const rides=active.filter(e=>e.kind==='emperor'||e.kind==='tycoon'||e.kind==='hug')
    .sort((a,b)=>a.at-b.at || a.id-b.id);
  // In a mixed demo the nearest five available targets can be the escorts,
  // with two vehicles between them and the sender. Keep the spray local.
  const frontShots=rides.length ? active.filter(e=>e.kind==='water' && e.targets?.length && e.targets.every(id=>id<-2)) : [];
  for(const [i,e] of frontShots.entries())special.set(e.id,{row:tail+1.14+Math.floor(i/3)*.97,lane:frontShots.length===1?1:[1,0,2][i%3]});
  const rear=tail+(frontShots.length?1.14+Math.floor((frontShots.length-1)/3)*.97:0);
  const normal=players.filter(p=>!special.has(p.id)&&!carried.has(p.id)&&!rides.some(e=>e.id===p.id));
  const rows=[...new Set(normal.map(p=>p.row))].sort((a,b)=>a-b);
  const reserved=rides.reduce((n,e)=>n+(e.kind==='hug'?1.45:2.25),0);
  const budget=Math.max(3,18.7-rear);
  const room=Math.max(budget*.62,budget-rows.length*1.09);
  const ratio=Math.min(1,room/Math.max(.01,reserved));
  let cursor=rear+.39;
  for(const e of rides){
    const width=(e.kind==='hug'?1.45:2.25)*ratio;
    special.set(e.id,{row:cursor+width/2,lane:1});
    cursor+=width;
  }
  const spacing=Math.min(1.25,Math.max(.1,(18.85-cursor)/Math.max(1,rows.length)));
  const base=cursor+Math.min(.96,spacing);
  function slot(p){
    if(special.has(p.id))return special.get(p.id);
    const index=rows.indexOf(p.row);
    return {row:base+(index===-1?p.row/1.25:index)*spacing,lane:p.lane};
  }
  const team=players.filter(p=>!carried.has(p.id)).map(p=>({...p,...slot(p),
    mate:pairLinks.get(p.id) || 0}));
  return {team:[...frontBears.filter(p=>!carried.has(p.id)),...escorts,...team],slot};
}

// A portrait-sized square course. Border paths and positions share these
// dimensions. A little more space above each straight keeps the scenery visible.
function square(lane){
  const radius=74+34*(1-lane),x=rx(lane),y=177+43*(lane+.5);
  return {x,y,radius,flat:x-radius,side:top+bottom-2*(y+radius)};
}
const middle=square(1);
const bend=middle.radius*quarter;
const squareHalf=2*(middle.flat+bend)+middle.side;
function squareTrack(lap,lane){
  const turn=lap<.5?1:-1, d=(turn>0?lap:lap-.5)*2*squareHalf;
  const near=d<=squareHalf/2, u=near?d:squareHalf-d;
  const {x,y,radius,flat,side}=square(lane);
  let px,py;
  if(u<middle.flat){
    px=flat*u/middle.flat;
    py=y;
  }else if(u<middle.flat+bend){
    const theta=(u-middle.flat)/middle.radius;
    px=flat+radius*Math.sin(theta);
    py=y+radius*(1-Math.cos(theta));
  }else{
    px=x;
    py=y+radius+(u-middle.flat-bend)*side/middle.side;
  }
  const down=near?turn:-turn;
  // Turn the sprite as the second corner starts, not midway down a straight.
  const dir=d<=middle.flat+bend+middle.side?turn:-turn;
  return {x:cx+turn*px,y:down>0?py:top+bottom-py,dir};
}

// Zero is the top centre. The opposite half is an exact 180-degree rotation.
export function track(front,row,lane,shape='oval') {
  const s=front-row/20;
  const lap=s-Math.floor(s), side=lap<.5?1:-1;
  if(shape==='square')return squareTrack(lap,lane);
  const d=(side===1?lap:lap-.5)*2*half;
  const a=rx(lane),b=ry(lane);
  const start=side===1?top:bottom, end=side===1?bottom:top;
  if (d<arc) {
    const t=angleAt(d);
    return {x:cx+side*a*Math.sin(t),y:start-side*b*Math.cos(t),dir:side};
  }
  if (d<arc+straight) return {x:cx+side*a,y:start+side*(d-arc),dir:side};
  const t=angleAt(half-d);
  return {x:cx+side*a*Math.sin(t),y:end+side*b*Math.cos(t),dir:-side};
}

function edge(c,lane,shape) {
  if(shape==='square'){
    const {x,y,radius}=square(lane);
    c.roundRect(cx-x,y,2*x,top+bottom-2*y,radius);
    return;
  }
  const x=rx(lane), y=ry(lane);
  c.moveTo(cx-x,top);
  c.ellipse(cx,top,x,y,0,-TAU/2,0);
  c.lineTo(cx+x,bottom);
  c.ellipse(cx,bottom,x,y,0,0,TAU/2);
  c.closePath();
}

function lawn(c,rand) {
  c.fillStyle=grad(c,0,H,'#88cd49','#c3e95a','#def879','#c1e956','#acd948','#83bf3a');
  c.fillRect(0,0,W,H);
  // Paint a mottled field once, with fine tufts and small light patches.
  for(let i=0;i<5300;i++){
    const x=rand()*W, y=rand()*H, r=5+rand()*30;
    const g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,i%2?'#59932215':'#ffffac36');
    g.addColorStop(1,'#e3f76500');
    c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);
  }
  for(let i=0;i<64000;i++){
    oval(c,rand()*W,rand()*H,.3+rand()*.6,.4+rand()*2.8,
      i%2?'#608b1c13':'#fffcc029',rand()*3-1.5);
  }
  for(let i=0;i<140;i++){
    const x=rand()*W, y=rand()*H;
    oval(c,x-3,y,1.25,3,'#64a63a63',-.72);
    oval(c,x,y-1,1.15,4,'#8ac3429c',.2);
    oval(c,x+3,y+1,1,2.9,'#6bac2e65',.88);
    if(i%4===0){
      for(let j=0;j<5;j++) oval(c,x+4+Math.sin(j*TAU/5)*3,y-3+Math.cos(j*TAU/5)*3,2,2.3,'#fffef5df');
      oval(c,x+4,y-3,2,2,'#ffbe2e');
    }
  }
}

const petals=[['#fff1b4','#ffce19','#f88b01'],['#ff98b3','#fa3f64','#c51645'],
  ['#ffe5ec','#ff98b6','#e35383'],['#fffffb','#ffffee','#f5dcb6']];
function tulip(c,x,y,s,index,tilt) {
  c.save();
  c.translate(x,y); c.scale(s,s); c.rotate(tilt);
  c.fillStyle='#50892c';c.fillRect(-1.5,5,3,58);
  for(const side of [-1,1]){
    c.save();c.scale(side,1);
    c.fillStyle=grad(c,6,63,'#abd641','#609c29','#2f7129');
    c.beginPath();c.moveTo(0,59);c.quadraticCurveTo(4,24,19,18);
    c.quadraticCurveTo(17,42,0,59);c.fill();
    c.fillStyle='#cbeb659e';c.beginPath();c.moveTo(0,59);c.quadraticCurveTo(4,24,19,18);
    c.quadraticCurveTo(9,31,0,59);c.fill();c.restore();
  }
  const [hi,mid,dark]=petals[index%4];
  oval(c,0,1,10,12,dark);
  for(const side of [-1,1]){
    c.save(); c.scale(side,1);
    const g=c.createLinearGradient(-4,9,9,-7);
    g.addColorStop(0,dark);g.addColorStop(.6,mid);g.addColorStop(1,hi);
    c.fillStyle=g; c.beginPath();c.moveTo(-5,10);
    c.bezierCurveTo(-3,1,6,-10,11,-10);c.bezierCurveTo(16,-2,11,16,-5,10);c.fill();
    oval(c,9,-3,1,4,'#ffffff61',.3);
    c.restore();
  }
  c.restore();
}

export function clipScenery(c,shape){
  c.beginPath();c.rect(0,0,W,H);edge(c,-.5,shape);edge(c,2.5,shape);
  c.clip('evenodd');
}

export function field(venue,drawScenery,shape='oval',camera=null) {
  const c=layer(),rand=seeded(7239);
  if(drawScenery) {
    c.save();drawScenery(c,venue.key);c.restore();
  } else lawn(c,rand);
  // Only the lanes use the same phone-safe transform as the runners.
  if(camera){c.translate(camera.x,camera.y);c.scale(camera.scale,camera.scale);}
  const [startColor,middle,outer,endColor]=venue?.lanes||['#eb906e','#ffa184','#fa9b7c','#ee876c'];
  const laneLine=venue?.key==='xmas'?'#ffefc4':'#fffdf3';
  // Follow the same curves as the runners, with a narrow raised border.
  c.beginPath();edge(c,-.5,shape);edge(c,2.5,shape);
  c.strokeStyle=venue?.ink||'#ab5a47';c.globalAlpha=.38;c.lineWidth=9;c.stroke();c.globalAlpha=1;
  for(let i=0;i<3;i++) {
    c.beginPath();edge(c,i-.5,shape);edge(c,i+.5,shape);
    c.fillStyle=grad(c,160,860,startColor,i===1?middle:outer,endColor);
    c.fill('evenodd');
    c.save(); c.clip('evenodd');
    for(let j=0;j<8300;j++) {
      c.fillStyle=j%2?'#fffdf455':'#6b433024';
      c.fillRect(rand()*W,rand()*H,1.4,.9);
    }
    c.restore();
  }
  for(let i=0;i<=3;i++) {
    c.beginPath();edge(c,i-.5,shape);
    c.strokeStyle=laneLine;c.lineWidth=i%3===0?4:2;c.stroke();
    if(i%3===0 && venue?.key==='xmas'){
      c.save();c.setLineDash([6,10]);c.strokeStyle='#dc5344';c.lineWidth=2.8;c.stroke();c.restore();
    }
  }
  const start=track(0,0,-.5,shape).y,end=track(0,0,2.5,shape).y,tile=(end-start)/22;
  for(let j=0;j<22;j++) for(let i=0;i<2;i++) {
    c.fillStyle=(i+j)%2?'#fffef7':'#553f36';
    c.fillRect(cx+(i-1)*tile,start+tile*j,tile,tile);
  }
  for (const [y,sign] of [[start-10,1],[end+10,-1]]) {
    c.save(); c.translate(cx,y); c.scale(1,sign);
    c.beginPath(); c.moveTo(-7,-4); c.lineTo(7,-4); c.lineTo(0,5); c.closePath();
    c.fillStyle='#fff'; c.fill(); c.restore();
  }
  // Faint direction markings on the two straights.
  for (const side of [-1,1]) for (const lane of [0,1,2]) {
    c.save(); c.translate(cx+side*rx(lane),(top+bottom)/2); c.scale(1,side);
    c.strokeStyle='#fff8e69e'; c.lineWidth=3; c.lineCap='round'; c.lineJoin='round';
    for (const y of [-6,4]) {
      c.beginPath(); c.moveTo(-7,y-3); c.lineTo(0,y+3); c.lineTo(7,y-3); c.stroke();
    }
    c.restore();
  }
  if(drawScenery)return c.canvas;
  // Keep all flowers in the grass, following both outer bends.
  for(const side of [-1,1]) {
    for(let i=0;i<7;i++) {
      const x=24+i*13;
      tulip(c,side===1?W-x:x,218-i*9+rand()*7,.55+rand()*.2,i%4,side*(rand()*.25+.06));
    }
  }
  for(let i=0;i<4;i++) for(let j=0;j<26;j++) {
    const x=j*22+rand()*11-10;
    const y=893+i*27+rand()*11-116*Math.pow(Math.abs(x-cx)/cx,2.6);
    tulip(c,x,y,.78+rand()*.5,Math.floor(rand()*4),rand()*.64-.32);
  }
  return c.canvas;
}
