// Logical stage is 540 × 960. The same path generates lane stripes and runner positions.
import {PACER_ROW,LAP_METERS,campLane,runnerAppearance} from './game.mjs';
export const W=540, H=960;
export const clamp=(x,min=0,max=1)=>Math.min(max,Math.max(min,x));
export const mix=(a,b,u)=>a+(b-a)*u;
export const ease=x=>(x=clamp(x),x*x*(3-2*x));
export const TAU=Math.PI*2;

export function layer(width=W,height=H) {
  const surface=document.createElement('canvas');
  surface.width=width*2; surface.height=height*2;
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

// Specify the clear infield width directly. Each band occupies 1.5 lane
// units, so the divider is exactly one band beyond the inside edge.
const infieldWidth=440, laneUnit=72, cornerOffset=52.8, fileOffset=.375;
const dividerRadius=infieldWidth/2+1.5*laneUnit;
// Scale the course and formation from the original 198 px divider radius.
// The stripe offsets and file separation stay fixed, including on bends.
export const trackScale=dividerRadius/198,trackCenterY=516;
const cx=W/2,straight=2*Math.round(152*trackScale);
const top=trackCenterY-straight/2,bottom=trackCenterY+straight/2;
const rx=lane=>dividerRadius+laneUnit*(1-lane);
const ry=lane=>Math.round(154*trackScale)+laneUnit*(1-lane);
// The upper turn now extends above world y=0. The transparent layer
// includes the finish arrow (14 px above the road) and outer stroke.
const roadTop=top-ry(-.5),roadBottom=bottom+ry(-.5);
const halfLayer=Math.ceil(rx(-.5)+6);
const layerTop=Math.floor(roadTop-16),layerBottom=Math.ceil(roadBottom+6);
export const trackBounds=Object.freeze({
  left:cx-halfLayer,right:cx+halfLayer,width:2*halfLayer,
  top:layerTop,bottom:layerBottom,height:layerBottom-layerTop,roadTop,roadBottom
});
export const clampTrackX=(x,inset)=>clamp(x,trackBounds.left+inset,trackBounds.right-inset);

// Invert the divider's arc length so that the group stays aligned
// and the reference path maintains a constant speed through both turns.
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

// Numbers describe a continuous transverse coordinate, not lane indices.
// A single divider at 1 separates the two equally wide coloured bands.
const boundaries=[-.5,1,2.5];
const gap=PACER_ROW;
const pacers=[
  {id:-1,name:'一二',...runnerAppearance('yi'),pacer:true},
  {id:-2,name:'布布',...runnerAppearance('bu'),pacer:true},
];
const companions=['yi','bu','yi','bu'];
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
// Shuffle once per session, not on every frame. Deal four distinct names
// per round, without reusing any of the 300 names until the deck wraps.
let deckSeed,deck;
function companionRow(round, players, seed) {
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
  return companions.map((camp,i)=>{
    const base=deck[start+i];
    let name=base,suffix=1;
    // Never rename a viewer when a character happens to share their name.
    while(players.some(p=>p.name===name)) name=base+'·'+(++suffix);
    return {id:-3-i, name, ...runnerAppearance(camp), companion:true};
  });
}

// Use the inner edge of the pack as a ruler. A fixed fraction of a lap
// would stack runners at a tight bend. All files within a camp follow the
// same ruler so side-by-side runners stay aligned. The centre of a single
// file and the inside of a double file have different turn radii.
const rulers=new Map();
const steps=1024;
function distanceRuler(shape,camp,wide) {
  const key=shape+camp+wide;
  if(rulers.has(key))return rulers.get(key);
  const lane=campLane(camp)+(wide?fileOffset:0);
  const lengths=new Float64Array(steps+1);
  let prev=track(0,0,lane,shape);
  for(let i=1;i<=steps;i++){
    const p=track(i/steps,0,lane,shape);
    lengths[i]=lengths[i-1]+Math.hypot(p.x-prev.x,p.y-prev.y);
    prev=p;
  }
  const lap=lengths[steps];
  function at(front,row){
    const u=front-row/20;
    const index=(u-Math.floor(u))*steps;
    // Just before the start line, rounding can put us exactly at 1 lap.
    const i=Math.min(steps-1,Math.floor(index));
    return mix(lengths[i],lengths[i+1],index-i);
  }
  function behind(front,row){
    const origin=at(front,row);
    return distance=>{
      const target=(origin-distance%lap+lap)%lap;
      let lo=0,hi=steps;
      while(hi-lo>1){
        const mid=(hi+lo)>>1;
        if(lengths[mid]<target)lo=mid;
        else hi=mid;
      }
      const phase=(lo+(target-lengths[lo])/(lengths[hi]-lengths[lo]))/steps;
      const delta=front-row/20-phase;
      return row+20*(delta-Math.floor(delta));
    };
  }
  const result={lap,behind};
  rulers.set(key,result);
  return result;
}

// Leave room for winter hats. In two files each runner gets a 54-unit lane.
export function runnerSize(packed,weather='sun'){
  if(packed)return weather==='sun'?53:52;
  return weather==='sun'?69:65;
}

// One coloured band per team. In crowded races stagger two files inside
// that same band. Even a completely empty opposing lane stays off limits.
export function runningOrder(state,front=state.front??0) {
  const {yi,bu}=state.camps??{};
  const diff=((yi?.meters??0)-(bu?.meters??0))*20/LAP_METERS;
  const {players,leader,now,source,round=1,companionSeed=0,yiMate=0,buMate=0,effects=[],trackShape='oval'}=state;
  const active=effects.filter(e=>e.until>now && e.at<=now);
  const roles=new Set(active.filter(e=>['emperor','tycoon'].includes(e.kind)).map(e=>e.id));
  const big=players.some(p=>p.id===leader && p.giant>now);
  const duckGap=(gap+.24+(big?.65:0))/trackScale;
  const escorts=source?companionRow(round,players,companionSeed):[];
  const runners=players.map(p=>{
    const camp=p.id===yiMate?'yi':p.id===buMate?'bu':p.camp??(p.white?'yi':'bu');
    return {...p,...runnerAppearance(camp),mate:0};
  });
  const captains=[];
  for(const captain of pacers){
    const {camp}=captain,centre=campLane(camp),sign=camp==='yi'?1:-1;
    // The formation is relative to the faster captain. Keep the full deficit
    // (including complete laps) outside the formation's slot interpolation.
    const lag=Math.max(0,-sign*diff);
    const file=runners.filter(p=>p.camp===camp);
    const mate=file.find(p=>p.id===(camp==='yi'?yiMate:buMate));
    const place=(p,baseRow,lane=centre)=>{
      Object.assign(p,{lane,baseRow,lag,row:baseRow+lag});
    };
    const first={...captain,mate:mate?.id??0};
    place(first,gap,centre-(mate?sign*fileOffset:0));
    captains.push(first);
    if(mate){
      mate.mate=first.id;
      place(mate,gap,centre+sign*fileOffset);
    }
    const head=file.find(p=>p.id===leader);
    if(head)place(head,gap-duckGap);
    const followers=file.filter(p=>p!==mate && p!==head);
    const special=followers.filter(p=>roles.has(p.id));
    const normal=followers.filter(p=>!roles.has(p.id));
    // Star companions run in the same formation as ordinary viewers.
    // The captain, partner, duck leader and large props have their own slots.
    const stars=escorts.filter(p=>p.camp===camp);
    const pack=[...stars,...normal];
    const wide=pack.length>6;
    const step=wide?.5:1;
    const ruler=distanceRuler(trackShape,camp,wide);
    const unit=ruler.lap/20;
    // Spread out the files so the name above each runner has room
    // on the vertical straights in the full-stage view.
    const pitch=(wide?1.65:1.45)/trackScale;
    const captainGap=1.65/trackScale;
    const span=head?17.8-duckGap:18.9;
    // Reserve room before and after each large prop. A pair of vehicles
    // needs more space than a vehicle alongside an ordinary runner.
    // Reserve space for the largest outfit using the clearance in fitRide().
    const runnerRadius=Math.ceil(runnerSize(wide)*.56);
    const radius=p=>p && roles.has(p.id)?56:runnerRadius;
    const widths=special.map((p,i)=>(radius(p)+radius(special[i-1]))/unit);
    const trailing=special.length && normal.length?(radius(special.at(-1))+runnerRadius)/unit:0;
    const reserve=widths.reduce((a,b)=>a+b,trailing);
    const firstFile=special.length?stars:pack;
    const fileGaps=n=>Math.max(0,n-1)*step;
    const headroom=firstFile.length?captainGap-pitch:0;
    const intervals=(firstFile.length?1+fileGaps(firstFile.length):0)+(trailing?fileGaps(normal.length):0);
    // Keep the last runner well behind the head of the previous lap.
    const ratio=clamp((span-.57*intervals/trackScale)/Math.max(1,reserve+headroom));
    const spacing=Math.min(pitch,(span-(reserve+headroom)*ratio)/Math.max(1,intervals));
    const compact=clamp(((wide?1.04:.72)-spacing*trackScale)/.29);
    // Vehicles and the inner file need uniform physical distances through bends.
    const correction=(special.length || (wide && camp==='bu'))?1:compact;
    const behind=correction?ruler.behind(front,first.row):null;
    const follow=(p,delta,lane)=>{
      place(p,gap+delta,lane);
      if(behind){
        const aligned=behind(unit*delta);
        p.bend=mix(p.row,aligned,correction)-p.row;
        p.row+=p.bend;
      }
    };
    let cursor=0;
    const placeFile=(people,firstGap)=>{
      for(const [i,p] of people.entries()){
        cursor+=i?spacing*step:firstGap;
        const lane=centre+(wide?(i%2?fileOffset:-fileOffset):0);
        follow(p,cursor,lane);
        p.packed=wide;
        p.density=compact;
      }
    };
    const firstGap=spacing+headroom*ratio;
    placeFile(firstFile,firstGap);
    if(special.length){
      for(const [i,p] of special.entries()){
        cursor+=widths[i]*ratio;
        follow(p,cursor,centre);
      }
      placeFile(normal,trailing*ratio);
    }
  }
  return {team:[...captains,...escorts,...runners]};
}

// A portrait-sized square course. Border paths and positions share these
// dimensions. A little more space above each straight keeps the scenery visible.
function square(lane){
  const radius=Math.round(118*trackScale)+cornerOffset*(1-lane);
  const x=rx(lane),y=trackCenterY-Math.round(284*trackScale)+laneUnit*(lane-1);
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

// World-space hit test shared by vehicle fitting and the painted edges.
// Positive insets leave the white outlines clear of the vehicle.
function insideEdge(x,y,shape,lane,inset){
  const dx=Math.abs(x-cx);
  if(shape==='square'){
    const q=square(lane);
    const cornerX=Math.max(0,dx-q.flat);
    const cornerY=Math.max(0,Math.abs(y-trackCenterY)-q.side/2);
    return cornerX*cornerX+cornerY*cornerY<=(q.radius-inset)**2;
  }
  const dy=Math.max(0,top-y,y-bottom);
  return (dx/(rx(lane)-inset))**2+(dy/(ry(lane)-inset))**2<=1;
}

export function isOnCampTrack(x,y,shape,camp,margin=0){
  const i=camp==='yi'?0:1;
  return insideEdge(x,y,shape,boundaries[i],margin) &&
    !insideEdge(x,y,shape,boundaries[i+1],-margin);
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

// Follow the same edges as the artwork. Leave the finish tiles uncovered.
export function clipCampTrack(c,camp,shape){
  const i=camp==='yi'?0:1;
  c.beginPath();
  edge(c,boundaries[i]+.045,shape);edge(c,boundaries[i+1]-.045,shape);
  c.clip('evenodd');
  const start=track(0,0,-.5,shape).y,end=track(0,0,2.5,shape).y;
  const tile=(end-start)/22;
  c.beginPath();c.rect(trackBounds.left,trackBounds.top,trackBounds.width,trackBounds.height);c.rect(cx-tile,start,2*tile,end-start);c.clip('evenodd');
}

export function laneRail(c,lane,shape){
  c.beginPath();edge(c,lane,shape);
}

// A transparent track, drawn once at native resolution. Scenery stays
// behind it, so pulling out past the edge never uncovers a blank canvas.
export function trackLayer(venue,shape='oval',teams) {
  const c=layer(trackBounds.width,trackBounds.height),rand=seeded(7239);
  c.translate(-trackBounds.left,-trackBounds.top);
  const [startColor,middle,outer,endColor]=venue?.lanes||['#eb906e','#ffa184','#fa9b7c','#ee876c'];
  const laneLine=venue?.key==='xmas'?'#ffefc4':'#fffdf3';
  // Follow the same curves as the runners, with a narrow raised border.
  c.beginPath();edge(c,-.5,shape);edge(c,2.5,shape);
  c.strokeStyle=venue?.ink||'#ab5a47';c.globalAlpha=.38;c.lineWidth=9;c.stroke();c.globalAlpha=1;
  for(const [i,camp] of ['yi','bu'].entries()) {
    c.beginPath();edge(c,boundaries[i],shape);edge(c,boundaries[i+1],shape);
    c.fillStyle=grad(c,roadTop,roadBottom,...(teams?.[camp]?.road??[startColor,i===1?middle:outer,endColor]));
    c.fill('evenodd');
    c.save(); c.clip('evenodd');
    for(let j=0;j<8300*trackScale*trackScale;j++) {
      c.fillStyle=j%2?'#fffdf455':'#6b433024';
      c.fillRect(trackBounds.left+rand()*trackBounds.width,trackBounds.top+rand()*trackBounds.height,1.4,.9);
    }
    c.restore();
  }
  for(const lane of boundaries) {
    c.beginPath();edge(c,lane,shape);
    c.strokeStyle=laneLine;c.lineWidth=lane===1?3.5:4;c.stroke();
    if(lane!==1 && venue?.key==='xmas'){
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
  for (const side of [-1,1]) for (const lane of [campLane('yi'),campLane('bu')]) {
    c.save(); c.translate(cx+side*rx(lane),(top+bottom)/2); c.scale(1,side);
    c.strokeStyle='#fff8e69e'; c.lineWidth=3; c.lineCap='round'; c.lineJoin='round';
    for (const y of [-6,4]) {
      c.beginPath(); c.moveTo(-7,y-3); c.lineTo(0,y+3); c.lineTo(7,y-3); c.stroke();
    }
    c.restore();
  }
  return c.canvas;
}
