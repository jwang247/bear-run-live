// Two independent winter panoramas. Coordinates are in the 540 x 960 stage,
// not device pixels. The track, weather, runners and signs are separate layers.
const ice='#54809b', fir='#15515a', ink='#5f3930', milk='#fffdf0', gold='#ffd35a';
const {cos,sin,PI}=Math, tau=PI*2;
const paths=new Map();
function path(c,d,fill,stroke,w=1.7) {
  let p=paths.get(d);
  if(!p){p=new Path2D(d);paths.set(d,p)}
  if(fill){c.fillStyle=fill;c.fill(p)}
  if(stroke){c.lineWidth=w;c.strokeStyle=stroke;c.stroke(p)}
  return p;
}
function oval(c,x,y,rx,ry,fill,s,w=1.6,angle=0){
  c.beginPath();c.ellipse(x,y,rx,ry,angle,0,tau);
  if(fill){c.fillStyle=fill;c.fill()}
  if(s){c.strokeStyle=s;c.lineWidth=w;c.stroke()}
}
function rect(c,x,y,w,h,r,f,s,l=1.6) {
  c.beginPath();c.roundRect(x,y,w,h,r);
  if(f){c.fillStyle=f;c.fill()}
  if(s){c.strokeStyle=s;c.lineWidth=l;c.stroke()}
}
function line(c,d,color,w=1.5){path(c,d,null,color,w)}
function start(c,x,y,k=1,a=0) {
  c.save();c.translate(x,y);if(k!==1)c.scale(k,k);if(a)c.rotate(a);
}
function tint(c,y,h,...stops) {
  const g=c.createLinearGradient(0,y,0,y+h);
  stops.forEach((color,i)=>g.addColorStop(i/(stops.length-1),color));return g;
}
function glow(c,x,y,r,color){
  const g=c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');
  c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);
}
function twinkle(c,x,y,k,f){
  start(c,x,y,k);path(c,'M0 -7Q.7 -.7 5.5 0Q.7 .7 0 7Q-.7 .7 -5.5 0Q-.7 -.7 0 -7',f);c.restore();
}
function crystal(c,x,y,k,color,turn=0){
  start(c,x,y,k,turn);
  for(let j=0;j<6;j++){
    line(c,'M0 0V-13M-3 -10L0 -7L3 -10M-2 -5L0 -3L2 -5',color,1.65);
    c.rotate(PI/3);
  }c.restore();
}
function star(c,x,y,k,angle=0){
  start(c,x,y,k,angle);
  path(c,'M-2 -11Q0 -15 2 -11L5 -5L12 -4Q15 -3 12 0L7 4L8 11Q8 14 5 12L0 9L-6 12Q-9 13 -8 10L-7 4L-12 -1Q-15 -4 -11 -4L-5 -5Z',gold,'#a04b24',1.65);
  path(c,'M0 -11L1 0L10 -3L5 2L7 10L0 6L-7 10L-2 2L-11 -3L-4 -3Z','#fff398');
  c.restore();
}
function specks(c,night) {
  let state=32482;
  const rng=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296);
  for(let i=0;i<4300;i++){
    const x=540*rng(),y=960*rng();
    oval(c,x,y,.3+rng()*.8,.23+rng()*.47,i%2?(night?'#dbefff24':'#69b6d128'):'#ffffff47');
  }
}

// Overlapping pads of snow leave the shadowed needles visible underneath.
function pine(c,x,y,k,night=false,plain=false){
  start(c,x,y,k);
  const edge=night?'#163f49':'#457892', leaf=night?'#227465':'#55a8ae';
  oval(c,4,0,32,5,night?'#183c535c':'#80c9e872');
  rect(c,-4,-21,8,21,2,'#b17a55',edge,1.8);
  for(let i=0;i<3;i++){
    const s=1-i*.183;
    start(c,0,-8-i*23,s);
    path(c,'M-3 -52Q0 -57 3 -52Q10 -30 32 -7Q37 1 21 -3Q21 6 5 1Q0 7 -7 1Q-23 5 -22 -3Q-37 0 -31 -8Q-12 -29 -3 -52Z',i===1?leaf:night?'#216157':'#438f9e',edge,2.35);
    if(!plain){
      path(c,'M-3 -55Q0 -60 4 -54Q14 -31 29 -15Q33 -8 25 -8L13 -12Q17 -3 8 -5L-1 -10Q-9 1 -14 -9Q-24 -5 -21 -12Q-36 -6 -28 -19Q-13 -34 -3 -55Z',night?'#bfe1ee':'#d9f2ff',edge,1.7);
      path(c,'M-2 -55Q1 -58 4 -53L14 -32Q10 -33 6 -36Q7 -27 -1 -22Q-4 -19 -7 -22Q-24 -11 -27 -16Q-10 -38 -2 -55Z','#fffefa');
    }
    c.restore();
  }
  c.restore();
}
function skyline(c,night){
  const far=night?'#334d74':'#a0d9ef', mid=night?'#35637e':'#82c1de';
  path(c,'M-8 178L16 149L30 157L73 95L97 120L128 91L171 147L196 119L224 139L263 83L310 132L342 100L392 147L455 84L488 128L510 114L548 158V260H-8Z',far);
  path(c,'M-8 185L32 139L44 150L88 112L115 154L150 124L216 178L324 139L359 160L397 110L450 150L480 121L544 191V264H-8Z',mid);
  path(c,'M-8 233L20 175L32 181L69 125Q75 118 80 125L119 173L151 145L215 198L334 173L385 130L442 181L496 112L544 175V268H-8Z',night?'#48728a':'#6cb4d6');
  path(c,'M36 176L69 125Q75 118 80 125L110 162L86 147L90 159L74 144L57 161L60 149Z M457 162L496 112L535 164L502 140L506 151L490 138L483 151L481 141Z',night?'#a3d5df':'#fafdff');
  path(c,'M74 124L58 166L78 143L72 169L92 156L79 153L84 147Z',night?'#78adbf':'#b5e8fd');
  for(let i=0;i<36;i++){
    const x=i*16-8,y=187+11*cos(i*3.7);
    start(c,x,y,.4+.22*cos(i*7));
    path(c,'M-18 0L-8 -20H-13L-5 -39H-9L0 -69L9 -39H5L13 -20H8L19 0Z',night?'#154c55':'#5da8bc');
    c.restore();
  }
  path(c,'M-10 199Q60 172 122 196T276 195T440 174T555 192V958H-10Z',night?'#4f8997':'#c0e7fa');
  path(c,'M-12 240Q28 184 133 190Q253 183 385 203Q497 210 555 179V962H-12Z',night?'#92becb':'#fcffff');
}

function car(c,x,y,a) {
  start(c,x,y,1,a);
  line(c,'M-7 -3L7 2M0 0V8Q1 12 6 13V18','#395675',3);
  for(const b of [-6,6])oval(c,b,b*.34-1,2.8,2.8,'#e4faff','#34536f',1.5);
  rect(c,-18,15,46,34,10,'#df4b45','#683641',2.2);
  rect(c,-17,19,44,19,5,'#ff7357');
  rect(c,-14,21,23,15,4,'#6bc7e5','#6f3942',1.7);
  rect(c,13,21,11,15,3,'#6bc7e5','#6f3942',1.7);
  path(c,'M-10 23H-4L-10 34H-13V29Z M1 23H4L-2 34H-5Z M19 23H22L17 33H15Z','#c5f5ff');
  rect(c,-16,14,42,5,2.5,milk,'#663842',1.7);
  line(c,'M-9 41H18','#fff3bf',2.5);
  oval(c,5,41,4,4,gold,'#9a493a',1.3);c.restore();
}
function snowman(c,x,y,k) {
  start(c,x,y,k);
  oval(c,0,0,48,7,'#69b4d570');
  line(c,'M-17 -32L-44 -53M-38 -49V-59M16 -27L44 -47L43 -54M38 -42L48 -43','#825037',3.5);
  oval(c,0,-27,32,29,tint(c,-48,50,'#ffffff','#fffefe','#cceaf9'),ice,2.3);
  for(const d of [-29,-17,-7])oval(c,4,d,2.8,2.8,'#375a79');
  path(c,'M-22 -51Q-29 -34 -23 -15L-9 -17Q-15 -36 -7 -47Z','#ed5a53','#94423a',2);
  line(c,'M-24 -27L-13 -29M-24 -22L-12 -24','#ffd265',2.4);
  for(let i=0;i<4;i++)line(c,['M-22 -16L-21 -11','M-18 -16L-17 -12','M-15 -16L-14 -13','M-11 -17L-10 -14'][i],'#c63d3b',2);
  path(c,'M-26 -49Q-31 -43 -23 -39Q-1 -31 23 -40Q31 -44 24 -52Z','#f65c51','#9a4438',2.1);
  line(c,'M-16 -41L-14 -47M-10 -39L-8 -46','#ffde77',3);
  oval(c,0,-62,27,23,tint(c,-70,35,'#ffffff','#ffffff','#c2e4fa'),ice,2.2);
  for(const s of [-1,1]){
    oval(c,s*11+3,-63,2.5,3.1,'#3c4759');
    oval(c,s*17+2,-55,5,2.9,'#ffb4ab');
  }
  path(c,'M3 -63Q-2 -60 3 -56L16 -59Z','#ff983a','#b95b32',1.3);
  line(c,'M-4 -54Q1 -49 8 -54','#4d5c73',1.6);
  start(c,-1,-74,1,-.15);
  path(c,'M-25 1C-25 -34 4 -37 17 -24Q25 -16 24 2Z','#2c9fbb','#326382',2);
  path(c,'M-24 -10Q-12 -17 23 -11L22 -18Q6 -23 -20 -18Z','#ffce54');
  rect(c,-28,-5,55,11,5,'#56c5d1','#326382',2);
  for(let i=0;i<8;i++)rect(c,-23+6.3*i,-3,2,6,1,'#98e2e5');
  oval(c,4,-31,8,8,milk,ice,1.7);c.restore();c.restore();
}
function igloo(c,x,y){
  start(c,x,y,.99);
  oval(c,3,1,68,10,'#7bb9d978');
  const dome=path(c,'M-56 -6Q-57 -64 2 -66Q63 -67 65 -6Q3 7 -56 -6Z',tint(c,-65,70,'#fffefa','#dff7ff','#8ecbe6'),ice,2.3);
  c.save();c.clip(dome);
  line(c,'M-47 -57Q-2 -46 56 -57M-55 -44Q-9 -31 62 -43M-59 -27Q0 -15 67 -28M-61 -13Q11 -2 67 -15 M-12 -69L-16 -52M12 -52L16 -37M-34 -54L-39 -40M-29 -38L-33 -24M0 -37L0 -21M33 -39L36 -24M17 -23L19 -9M49 -25L51 -12','#85bacf',1.75);
  c.restore();
  path(c,'M-52 -35Q-41 -69 2 -68Q43 -69 56 -38Q50 -34 44 -39Q32 -33 30 -43Q24 -42 18 -47Q5 -41 -1 -48Q-12 -44 -16 -47Q-26 -39 -33 -44Q-36 -39 -43 -40Q-46 -32 -52 -35Z','#faffff','#82b6ce',1.35);
  path(c,'M-54 0L-49 -21Q-41 -41 -14 -34Q-2 -30 0 0Z','#a8dcf4',ice,2);
  path(c,'M-54 1Q-55 -35 -33 -36Q-11 -37 -10 1Z','#f9ffff',ice,2);
  path(c,'M-46 -1Q-45 -27 -33 -27Q-18 -29 -18 -1Z',tint(c,-26,28,'#294d7a','#5181ac'),ice,1.5);
  line(c,'M-51 -18L-45 -15M-43 -33L-40 -26M-26 -34L-29 -26M-13 -19L-20 -15','#7eb8d1',1.5);
  oval(c,-24,1,26,3,milk);
  for(let i=0;i<3;i++)oval(c,6+i*13,-4-i%2*5,8,7,'#f8ffff',ice,1.4);
  c.restore();
}
function glacier(c,x,y,k) {
  start(c,x,y,k);
  path(c,'M-16 0L-23 -17L-17 -25L-6 -20L-6 -36L3 -48L12 -37L9 -17L20 -24L26 -18L16 0Z','#68bfeb',ice,1.7);
  path(c,'M-15 -1L-22 -17L-16 -22L-10 -4M-4 -3L-5 -35L3 -46L1 -36L2 -5M10 -3L11 -15L20 -23L14 -9Z','#dfffff');
  path(c,'M3 -46L11 -36L1 -33L-5 -36Z','#f4ffff');
  oval(c,2,-1,25,4,'#f4fdff');c.restore();
}
function day(c){
  rect(c,0,0,540,960,0,tint(c,0,250,'#73cdf4','#a7e7fc','#d6f3fc'));
  for(const [x,y,k] of [[48,17,.93],[232,35,1.1],[438,13,.82],[511,30,.75]]){
    start(c,x,y,k);path(c,'M-53 8Q-54 -2 -32 -1Q-24 -19 -6 -12Q17 -34 33 -8Q53 -11 61 7Q19 16 -53 8Z','#f6fdffb8');c.restore();
  }
  skyline(c,false);
  path(c,'M-4 222Q92 267 175 272Q397 228 545 256V963H-4Z',tint(c,240,720,'#c3e9fb','#e9fbff','#caebf6','#aadaee'));
  path(c,'M-8 336Q113 266 252 334Q363 393 551 290V397Q296 470 -4 372Z M-6 585Q89 546 272 596T548 590L551 683Q301 729 -7 620Z','#ffffff5b');
  path(c,'M-5 791Q76 743 168 842Q309 930 428 852Q483 822 547 824V963H-5Z','#f4fdff');
  path(c,'M-6 863Q93 820 179 896T347 905Q442 860 550 883V966H-6Z','#c7eafb');
  specks(c,false);
  for(const [x,y,k] of [[8,234,.76],[98,203,.47],[444,198,.53],[529,237,1.19],[473,212,.79],[504,242,.72],[539,273,.69],[0,286,.83],[15,268,.62]])pine(c,x,y,k);
  line(c,'M-8 121Q92 156 211 177','#3f6082',2.6);
  line(c,'M-8 116Q92 151 211 172','#67899b',1.2);
  car(c,43,137,0);
  for(const [x,y,k] of [[5,831,1.24],[528,841,1.25],[457,850,.48],[101,856,.39]])pine(c,x,y,k);
  igloo(c,500,869);
  snowman(c,43,875,.94);
  for(const [x,y,k] of [[3,891,.8],[95,882,.78],[132,896,.67],[417,891,.67],[535,890,1.02],[160,427,.49],[382,408,.37]])glacier(c,x,y,k);
  for(const [x,y,k] of [[13,9,.7],[332,17,.93],[469,29,.47],[25,213,.48],[177,395,.54],[364,422,.63],[426,867,.46],[545,747,1.25],[6,724,.86]])crystal(c,x,y,k,'#fbffff',x);
  path(c,'M-6 921Q88 898 164 930Q243 949 328 927Q427 893 548 932V965H-6Z','#f9feff');
  for(let j=0;j<15;j++)glacier(c,j*40-4,970,.54+.38*cos(j*1.72));
}

// Christmas evening. The lights are attached to the illustration. Only the
// very small glints and chimney puffs need to be re-painted between frames.
const lamps=['#ff615e','#ffda62','#50d5ac','#fffadb'];
function lightCord(c){
  for(let i=0;i<4;i++){
    start(c,i*135,0);line(c,'M0 -3Q67 32 135 -3','#0a293a',3);
    for(let j=0;j<6;j++){
      const x=10+j*22,u=x/135,y=-3+70*u*(1-u);
      const f=lamps[(i*6+j)%4];
      start(c,x,y,1,.24*cos(i+j*1.2));rect(c,-2.6,-.5,5.2,6,1,'#28433d');
      glow(c,0,8,15,f+'6e');oval(c,0,8,4.7,6.6,f,'#553429',1.25);
      oval(c,-1.3,6,1.5,2.3,milk,null,0,.42);c.restore();
    }c.restore();
  }
}
function gift(c,x,y,k,turn,f,ribbon) {
  start(c,x,y,k,turn);
  rect(c,-16,-25,32,26,3,f,ink,1.95);
  rect(c,-15,-22,30,5,1,'#66282233');
  rect(c,-18,-30,36,8,2,f,ink,1.7);
  rect(c,-4,-30,8,30,1,ribbon,ink,1.25);
  path(c,'M-2 -30Q-15 -30 -14 -37Q-12 -43 -6 -39L0 -32Q8 -44 13 -39Q18 -32 3 -30Z',ribbon,ink,1.7);
  line(c,'M-10 -36L-4 -33M10 -36L5 -33','#fff1ae',1.6);
  oval(c,0,-31,4,4,ribbon,ink,1.4);
  for(const i of [-1,1])oval(c,i*10,-11,1.8,1.8,'#fffce59e');
  c.restore();
}
function tree(c,x,y,k) {
  start(c,x,y,k);
  oval(c,3,-1,58,8,'#24466175');
  rect(c,-8,-26,16,25,3,'#956043',ink,2);
  for(let i=0;i<3;i++){
    start(c,0,-12-i*26,1-i*.19);
    path(c,'M-3 -62Q0 -67 4 -61Q16 -32 48 -9Q55 -1 33 -3Q37 4 17 -1Q15 6 0 1Q-12 6 -18 0Q-37 4 -32 -4Q-56 0 -47 -9Q-16 -32 -3 -62Z',tint(c,-56,58,'#4ebc7d','#319463','#11634f'),fir,2.4);
    path(c,'M-30 -21Q-23 -19 -13 -27Q-15 -19 -4 -20Q0 -16 17 -24Q18 -18 33 -20L15 -38H-14Z','#184d4738');
    line(c,'M-32 -23Q-17 -2 32 -21','#784336',4.1);
    line(c,'M-32 -23Q-17 -2 32 -21','#ffda5e',2.5);
    for(let j=0;j<5;j++){
      const xx=-36+j*18,yy=-6-(j%2?2:5)+sin(i*2+j)*1.8;
      const f=lamps[(i+j)%4];
      oval(c,xx,yy,4.4,4.8,f,ink,1.5);oval(c,xx-1,yy-1.5,1.4,1.5,milk);
    }
    c.restore();
  }
  glow(c,0,-102,28,'#ffda5077');
  star(c,0,-104,1,-.09);c.restore();
}
function cottage(c,x,y,k) {
  start(c,x,y,k);
  oval(c,-7,-1,66,8,'#293d5366');
  rect(c,18,-79,16,33,2,'#ac4942',ink,2);
  rect(c,15,-82,22,8,3,milk,ink,1.7);
  rect(c,-46,-48,95,48,4,'#ba603d',ink,2.2);
  for(let i=0;i<5;i++)rect(c,-45,-46+i*9,93,8,3,i%2?'#d38654':'#ce744a','#7d402f',1);
  path(c,'M-49 -45L0 -84L51 -44Z','#d08a56',ink,2.3);
  path(c,'M-56 -41Q-60 -48 -53 -53L-6 -88Q0 -93 8 -87L55 -53Q62 -46 56 -40L1 -75Z','#b34a3a',ink,2.4);
  path(c,'M-56 -47Q-64 -51 -52 -61L-6 -93Q0 -98 7 -93L56 -59Q68 -51 57 -46Q50 -46 46 -54Q39 -48 33 -61Q20 -58 16 -72Q6 -73 0 -82Q-3 -74 -13 -76Q-16 -65 -25 -68Q-31 -56 -41 -58Q-44 -47 -56 -47Z','#fcfeff','#456479',1.9);
  oval(c,0,-58,9.7,9.7,'#ffbd49',ink,2);
  line(c,'M-8 -58H8M0 -66V-50',ink,1.7);
  rect(c,-11,-34,22,34,[10,10,1,1],'#387466',ink,2);
  oval(c,0,-24,6,6,'#bc433e','#174b42',2);
  oval(c,6,-13,2,2,gold);
  for(const s of [-1,1]){
    start(c,s*28,-23);glow(c,0,0,28,'#ffb02caa');
    rect(c,-10,-12,20,23,3,tint(c,-12,23,'#fffbb2','#ffc048'),ink,2);
    line(c,'M0 -11V10M-9 -1H9','#8d4f2a',1.7);
    rect(c,-13,9,26,4,2,milk,ink,1.2);c.restore();
  }
  for(let j=0;j<10;j++)oval(c,-44+j*10,-43+2*sin(j*2),2.6,2.6,lamps[j%4],ink,1.2);
  path(c,'M-60 0Q-51 -8 -41 -5Q-30 -10 -11 -3H12Q28 -10 39 -5Q48 -9 59 -3V4H-60Z','#f2fbff','#6c8898',1.4);
  c.restore();
}
function cane(c,x,y,k,turn) {
  start(c,x,y,k,turn);
  const d='M0 0V-62C0 -84 33 -84 33 -62';
  line(c,d,ink,15);line(c,d,milk,11.5);
  c.lineCap='butt';c.setLineDash([7.5,7.5]);line(c,d,'#ed4e4a',11.7);c.restore();
}
function sprig(c,x,y,k,a){
  start(c,x,y,k,a);
  line(c,'M0 0Q20 -12 43 -2','#173e47',3.7);
  for(let i=0;i<5;i++)for(const s of [-1,1]){
    start(c,2+i*7,-3-2*sin(i*.7),1,s*(.98-i*.085));
    path(c,'M0 0Q4 -8 16 0Q6 6 0 0Z',i%2?'#31745c':'#409571','#154846',1.3);c.restore();
  }
  for(const [x1,y1] of [[5,-7],[13,-5],[9,0]]){
    oval(c,x1,y1,4.2,4.3,'#ed414a','#85302c',1.2);oval(c,x1-1,y1-1.5,1.3,1.3,milk);
  }
  c.restore();
}
function night(c){
  rect(c,0,0,540,960,0,tint(c,0,234,'#112243','#25466c','#347982','#8dd4bc'));
  path(c,'M0 87Q83 -17 218 54T540 7V46Q336 151 219 98T0 139Z','#64dfaa38');
  for(let i=0;i<40;i++)twinkle(c,270+269*sin(i*61.43),58+84*cos(i*3.75),.26+.14*cos(i),milk);
  skyline(c,true);
  path(c,'M-5 244Q36 200 147 217Q302 276 545 210V968H-5Z',tint(c,233,720,'#588d96','#619b9d','#3a8181','#236f68','#183c4c'));
  path(c,'M-17 330Q97 263 161 320T360 323Q433 275 554 306V510H-18Z','#c1edf135');
  path(c,'M-10 765Q55 822 182 855T394 844Q465 831 556 731V961H-10Z','#c5e3e7');
  path(c,'M-10 845Q118 815 186 892Q259 949 420 866Q480 828 548 836V965H-10Z','#f2fcff');
  specks(c,true);
  for(const [x,y,k] of [[8,204,.92],[88,209,.64],[111,192,.43],[445,209,.82],[532,226,1.14],[3,287,.95],[533,285,.98],[6,843,1.03],[71,828,.46],[465,828,.65],[540,830,1.12]])pine(c,x,y,k,true);
  tree(c,39,242,.95);
  cottage(c,499,231,.98);
  gift(c,13,249,.81,-.12,'#f15149',gold);
  gift(c,42,251,.66,.08,gold,'#fb5845');
  sprig(c,543,249,1.25,PI-.38);
  cane(c,19,873,1.07,-.12);
  gift(c,61,873,1.45,-.12,'#f0474a',gold);
  gift(c,114,888,1.23,.16,'#2eac93','#ffefae');
  gift(c,22,889,.94,-.14,'#ffce4c','#f04c43');
  sprig(c,55,878,1.03,.22);
  tree(c,514,881,1.02);
  gift(c,509,898,1.32,-.08,'#e74a4e',gold);
  gift(c,465,892,.94,-.22,'#52b69a','#ffd35a');
  star(c,441,867,.88,.14);
  for(const [x,y,a] of [[148,412,-.8],[391,410,3.95]])sprig(c,x,y,.81,a);
  for(const [x,y] of [[161,431],[378,436],[533,365],[9,607],[97,833],[455,147]])twinkle(c,x,y,.8,'#ffeb82');
  path(c,'M-8 918Q74 868 137 932T355 929Q449 893 548 912V968H-8Z','#19574d');
  for(let j=0;j<12;j++){
    sprig(c,j*49-12,942+6*cos(j*5),1.34,.43*sin(j*3));
    if(j%2===0)star(c,j*49+16,948,.68,j);
  }
  lightCord(c);
}

export function drawWinter(c,key){
  c.save();c.lineJoin=c.lineCap='round';
  if(key==='xmas')night(c);else day(c);
  c.restore();
}

const glints=[[19,36],[104,19],[385,26],[493,11],[14,232],[522,269],[10,730],[152,418],[379,395],[98,865],[428,866],[536,745]];
export function winterMotion(c,key,t) {
  c.save();c.lineCap=c.lineJoin='round';
  const festive=key==='xmas';
  for(let i=0;i<glints.length;i++){
    const p=.5+.5*sin(t*2.2+i*4.7);
    if(p>.34)twinkle(c,glints[i][0],glints[i][1],.2+.67*p,festive?'#ffe77c':'#ffffff');
  }
  if(festive){
    for(let j=0;j<4;j++){
      const p=(t*.23+j*.25)%1;
      oval(c,525-10*p+sin(t*1.9+j)*2,149-20*p,3+p*5,3+p*3,'rgba(255,250,236,'+(.53*(1-p))+')');
    }
    twinkle(c,36,140,.74+.29*sin(t*2.6),milk);
    twinkle(c,510,772,.7+.26*cos(t*2.8),milk);
    for(let i=0;i<12;i++){
      const p=.5+.5*cos(t*2.7+i*2);
      if(p<.55)continue;
      const u=(10+(i*2%6)*22)/135;
      twinkle(c,Math.floor(i/3)*135+u*135,5+70*u*(1-u),.78*p,milk);
    }
  }else{
    twinkle(c,38,162,.52+.24*cos(t*2.9),milk);
    twinkle(c,80,851,.65+.29*sin(t*2.9),milk);
    twinkle(c,477,812,.58+.23*sin(t*2.1),milk);
  }
  c.restore();
}
