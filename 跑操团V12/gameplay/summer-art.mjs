// The landscape is painted once, at the same resolution as the running lanes.
// Only the sails, butterflies and reflected light are drawn on subsequent frames.
import {W,H,TAU,grad,seeded,box,oval} from './field.mjs';

const paper='#fff9de', ink='#8b4e36', stem='#437f53';
const paths=new Map();
function shape(c,d,fill,stroke,width=1.6){
  let p=paths.get(d);
  if(!p){p=new Path2D(d);paths.set(d,p)}
  if(fill){c.fillStyle=fill;c.fill(p)}
  if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke(p)}
  return p;
}
function line(c,d,col,w){shape(c,d,null,col,w)}
function set(c,x,y,s=1,turn=0){
  c.save();c.translate(x,y);
  if(turn)c.rotate(turn);
  if(s!==1)c.scale(s,s);
}
function dot(c,x,y,r,color){oval(c,x,y,r,r,color)}
function cloud(c,x,y,s){
  set(c,x,y,s);
  shape(c,'M-56 4Q-62 -8 -41 -10Q-37 -24 -20 -22C-10 -44 23 -39 28 -16Q42 -21 48 -6Q63 -4 58 4Q20 9 -56 4Z','#fffefa');
  shape(c,'M-54 3Q-43 -8 -29 -5Q-14 -16 -3 -5Q19 -13 31 0Q44 -6 57 4Q29 11 -54 3Z','#e1f6fc');
  line(c,'M-56 11H-21M-11 11H3','#fffef9c9',2.2);
  c.restore();
}

function bunting(c){
  for(const side of [0,1]){
    set(c,side*W,0);
    if(side)c.scale(-1,1);
    line(c,'M-7 1Q126 34 270 -1','#3e7c85',2);
    for(let i=0;i<11;i++){
      const u=(i+.5)/11;
      set(c,-7+266*u+11*u*u,1+66*u-68*u*u,1,Math.atan((66-136*u)/(266+22*u)));
      shape(c,'M-10 1H10L1 19Q0 21 -1 19Z',
        ['#ff7966','#ffe273','#48c8ae','#fff8d7','#ee8daf'][(i+side*2)%5],'#ffffffc4',1);
      line(c,'M-7 4H6','#fff8d798',1.5);c.restore();
    }
    c.restore();
  }
}

function academy(c){
  // Apricot brick, sea-glass windows, and a clock with separate brass studs.
  set(c,53,164);
  oval(c,8,49,84,10,'#50834562');
  box(c,-64,13,138,33,1,'#ffd58e',ink);
  shape(c,'M-68 16L-58 0H61L78 16Z','#df634d',ink,2);
  line(c,'M-64 13H75','#ffae67',2);
  for(const x of [-47,-32,32,47,62]){
    box(c,x-5,22,10,17,[5,5,1,1],'#75bec5','#fff3cf',2);
    box(c,x-4,31,8,1.2,.6,'#fff1ca');
    box(c,x-3.4,26,2.5,7,1.2,'#d5f7f2');
    box(c,x-7,39,14,2,1,'#c57750');
  }
  box(c,-23,-19,46,68,1,'#ffc77b',ink,2);
  box(c,-19,-18,32,67,0,'#ffebbd');
  box(c,13,-17,7,64,0,'#f5b575');
  line(c,'M-19 19H18M-20 21H18','#cc794b',1.3);
  for(const x of [-16,16])box(c,x-2.5,24,5,21,2,'#fff8d6','#d68a50',1);
  box(c,-9,25,18,24,[9,9,0,0],'#438c9f',ink,1.6);
  line(c,'M0 27V48M-7 35H7','#e9edcb',1.7);
  box(c,-15,46,30,3,1,'#fce6bd',ink,1.2);
  dot(c,0,-1,18,ink);dot(c,0,-1,16.2,'#efa64e');dot(c,0,-1,14.4,'#fff9e6');
  set(c,0,-1);
  for(let i=0;i<12;i++){dot(c,0,-11.5,i%3===0?1.45:.75,'#8c543a');c.rotate(TAU/12)}
  line(c,'M-5 -6L0 0 8 -5','#653f38',2.25);dot(c,0,0,2.15,'#fa8761');c.restore();
  line(c,'M0 -48V-61',ink,2);
  shape(c,'M1 -60Q8 -64 17 -59L23 -60L20 -55L24 -51Q12 -48 1 -52Z','#ff7361',ink,1.2);
  shape(c,'M-29 -20Q-18 -30 -4 -48Q0 -55 4 -48Q19 -28 29 -20Z','#e45846',ink,2.2);
  shape(c,'M-23 -22Q-14 -30 0 -49L-5 -23Z','#ff9771');
  box(c,-30,-22,60,5,2,'#ffe9b6',ink,1.7);
  dot(c,0,-50,3.5,ink);dot(c,0,-50,2.1,'#ffe16a');
  c.restore();
}

const millX=482,millY=155;
function mill(c){
  set(c,millX,millY);
  oval(c,-5,61,45,8,'#45844875');
  shape(c,'M-14 -2H14L27 58Q1 65 -27 58Z',grad(c,5,60,'#f5c7a0','#fff4ce','#ffdfaf'),ink,2);
  shape(c,'M9 3H15L26 57Q22 59 12 60Z','#e6ad7f');
  shape(c,'M-21 3Q-22 -17 -3 -23L0 -26L4 -22Q21 -16 21 3Z','#df6652',ink,2);
  line(c,'M-15 -6Q-12 -15 -3 -17','#ffb379',3);
  box(c,-23,0,46,6,3,'#ffc773',ink,1.8);
  box(c,-7,35,14,25,[7,7,0,0],'#5ab4a5',ink,1.6);
  line(c,'M0 36V59','#368776',1.3);dot(c,3,49,1.4,'#fff6cc');
  for(const x of [-9,9])box(c,x-3.3,15,6.6,9,3,'#91d9e4',ink,1.2);
  box(c,-23,28,46,3,1.4,'#dc7b50',ink,1.2);
  c.restore();
}
function blades(c,t){
  set(c,millX,millY,1,t*.44+.43);
  for(let i=0;i<4;i++){
    line(c,'M0 0V-41',ink,3.4);
    shape(c,'M0 -13L-9 -17L-12 -41H0Z','#fff8d9',ink,1.65);
    line(c,'M-10 -34H-1M-9 -28H-1M-8 -22H-1M-5 -40L-4 -18','#e5af72',1.2);
    shape(c,'M-11 -40H-1V-36H-10.5Z','#f1745a');
    c.rotate(TAU/4);
  }
  dot(c,0,0,7.1,ink);dot(c,0,0,5.3,'#ffbf48');dot(c,-1,-1,2.5,'#fff4ab');
  c.restore();
}

function shrub(c,x,y,s){
  set(c,x,y,s);
  shape(c,'M-28 3Q-32 -14 -16 -13Q-9 -27 3 -18Q19 -25 19 -10Q34 -8 28 4Q-8 11 -28 3Z','#64b45c','#478956',1.4);
  shape(c,'M-27 -3Q-26 -13 -13 -11Q-7 -24 2 -15Q15 -23 17 -10Q7 -15 2 -9Q-9 -15 -13 -6Q-19 -8 -27 -3Z','#b6e770');
  for(const [dx,dy] of [[-12,-4],[9,-9],[20,-2]])dot(c,dx,dy,1.9,'#ffec86');
  c.restore();
}
const flowers=[
  ['#e84159','#ff6d79','#ffa296','#b53250'],
  ['#f39c16','#ffcb32','#fff688','#bc7127'],
  ['#ed558b','#ff8bb0','#ffd9da','#b53765'],
  ['#f7d39b','#fff7d5','#fffef7','#c88559'],
  ['#dd5c47','#ff8353','#ffbd74','#bc473a']
];
function tulip(c,x,y,s,a,index){
  set(c,x,y,s,a);
  const [petal,light,rim,dark]=flowers[index];
  line(c,'M0 1Q-2 24 2 39',stem,3.7);
  for(const k of [-1,1]){
    set(c,1,38,1,k===1?.1:0);c.scale(k,1);
    shape(c,'M0 2Q2 -17 16 -24Q15 -6 0 2Z',k===1?'#69b748':'#82c943',stem,1.55);
    line(c,'M2 -2Q9 -12 12 -18','#cdf273',1.5);
    c.restore();
  }
  shape(c,'M-11 -11Q-10 -13 -5 -8L0 -14Q1 -15 6 -8Q13 -15 12 -8C16 15 -15 17 -11 -11Z',petal,dark,1.9);
  shape(c,'M-10 -9Q0 -3 4 7Q-10 8 -10 -9Z',light);
  shape(c,'M-3 7Q0 -3 10 -9Q13 6 -3 7Z',light);
  line(c,'M-7 -6Q-6 -2 -4 0',rim,2.5);
  c.restore();
}
function daisy(c,x,y,s){
  set(c,x,y,s);
  for(let j=0;j<5;j++){oval(c,0,3.4,2.1,3.1,'#fffdf1');c.rotate(TAU/5)}
  dot(c,0,0,2.4,'#ffa929');c.restore();
}
function flowerBeds(c,random){
  // Leaves and blossoms follow the curve of the open lawn, never the menu.
  for(const side of [0,1]){
    set(c,side*W,0);
    if(side)c.scale(-1,1);
    for(let j=0;j<4;j++)shrub(c,5+j*35,222-j*10,.95-j*.095);
    for(let i=0;i<8;i++){
      const x=i*15+3;
      tulip(c,x,227-i*4+random()*6,.72-i*.021,random()*.54-.26,(i+side*2)%5);
    }
    for(let i=0;i<6;i++)daisy(c,8+i*13,265-i*6+random()*8,.67);
    shape(c,'M-6 771Q31 793 64 817Q138 870 279 887V966H-6Z','#87bf54');
    // Whitewashed low timber fence, partly lost in the flowers.
    line(c,'M-8 805Q71 854 139 878','#a57043',9);
    line(c,'M-8 804Q71 853 139 877','#ffedc0',6.5);
    for(let i=0;i<8;i++){
      set(c,6+i*17,790+i*10.5-0.24*i*i,1,.12);
      shape(c,'M-6 56V-1L0 -8L6 -1V56Z',paper,'#a97448',1.5);
      line(c,'M4 2V37','#edc895',1.7);
      dot(c,0,20,1.5,'#b5835c');c.restore();
    }
    for(let row=0;row<5;row++){
      for(let j=0;j<13;j++){
        const x=j*22-3+random()*8;
        const y=807+row*33+95*(1-Math.pow(Math.max(0,1-x/210),2))+random()*12;
        if(y>979)continue;
        const size=.76+row*.075+random()*.19;
        if(row>0&&j%3===0)daisy(c,x-5,y-13,.96);
        tulip(c,x,y,size,random()*.57-.285,(j*3+row*2+side)%5);
      }
    }
    c.restore();
  }
}
function campus(c){
  const random=seeded(98011);
  c.fillStyle=grad(c,0,195,'#72c9f7','#a6e5fc','#fff9cc');c.fillRect(0,0,W,H);
  cloud(c,10,126,.77);cloud(c,128,141,.65);cloud(c,417,127,.8);cloud(c,530,108,.77);
  shape(c,'M0 193Q41 158 98 164Q172 154 227 181Q322 127 414 166Q477 137 540 163V242H0Z','#8ccfb2');
  shape(c,'M0 195Q50 168 124 184Q178 158 280 191Q365 187 407 168Q495 189 540 179V222H0Z','#79b98c');
  shape(c,'M0 198Q68 205 143 185T285 190Q393 173 540 202V960H0Z',grad(c,185,960,'#beee7d','#b0dc66','#c9eb80','#98d25d','#89c558'));
  for(let i=0;i<720;i++){
    const x=random()*W,y=210+random()*755;
    oval(c,x,y,1+random()*6,.65+random()*1.8,i%2?'#ffffa952':'#529e482e',random()*.8-.4);
    if(i%8===0){
      lineTuft(c,x,y,.5+random()*.65);
      if(i%16===0)daisy(c,x+3,y-7,.48+random()*.3);
    }
  }
  academy(c);mill(c);flowerBeds(c,random);bunting(c);
}
function lineTuft(c,x,y,s){
  set(c,x,y,s);
  line(c,'M-5 -3Q-2 -2 0 1Q0 -5 -1 -7M0 1Q1 -4 5 -5','#67ab48',1.6);
  c.restore();
}

function sailboat(c,x,y,s){
  set(c,x,y,s);
  oval(c,2,4,33,3.2,'#188baa68');
  line(c,'M0 0V-55','#764949',2.4);
  shape(c,'M-2 -49Q-14 -26 -24 -9H-2Z','#fffdf1','#607f87',1.4);
  shape(c,'M-2 -35Q-10 -23 -17 -20L-21 -14L-2 -22Z','#ff826c');
  shape(c,'M3 -43Q22 -27 24 -11L3 -8Z','#ffe36d','#997047',1.6);
  line(c,'M6 -34L6 -13','#fff5b7',2);
  shape(c,'M1 -55L17 -51L1 -46Z','#f86251','#a64547',1.2);
  shape(c,'M-29 -6H30L20 4H-19Z',paper,'#81594a',1.75);
  shape(c,'M-24 -2H25L20 3H-19Z','#f97258');
  line(c,'M-35 5Q-18 2 0 5T36 4M-19 9H2','#fffef0',2.6);c.restore();
}
function palm(c,x,y,s,reverse){
  set(c,x,y,s);
  if(reverse)c.scale(-1,1);
  oval(c,-4,3,30,5,'#b485573d',-.08);
  shape(c,'M-10 0Q-10 -62 25 -99L34 -94Q5 -51 9 1Q1 5 -10 0Z','#d6954e',ink,2.6);
  shape(c,'M-8 -1Q-6 -57 23 -92Q-2 -47 0 1Z','#ffcf7f');
  for(let i=0;i<7;i++){
    const u=i/7;
    set(c,-.8+26*u*u,-9-86*u,1,.08+u*.51);
    line(c,'M-6 0Q0 3 6 0','#9f5f37',1.8);c.restore();
  }
  // Notched palm leaflets, each with a distinct sunlit upper edge.
  set(c,28,-96);
  for(const [angle,flip,z,fill,gloss] of [
    [-.95,-1,.82,'#4cb483','#8cdb76'],[-.62,1,.85,'#43be85','#a2e66e'],
    [.08,-1,.98,'#239370','#72cf77'],[.06,1,1.03,'#3db574','#98de6d'],
    [.73,-1,.79,'#339a68','#a0dc5c'],[.72,1,.84,'#45a95e','#b0e05e']]){
    c.save();c.scale(flip*z,z);c.rotate(angle);
    shape(c,'M0 0Q31 -34 65 9Q48 3 43 5L42 0L38 6L30 6L29 1L25 7Q13 2 0 3Z',fill,'#227765',2.3);
    shape(c,'M4 -1Q29 -28 60 6Q32 -11 4 -1Z',gloss);
    line(c,'M3 0Q30 -10 56 4','#267e59',1.25);c.restore();
  }
  for(const [dx,dy,r] of [[7,3,6],[-7,5,6.3],[1,10,5.9]]){
    dot(c,dx,dy,r+1.2,ink);dot(c,dx,dy,r,'#bb6e37');dot(c,dx-1.5,dy-2,2,'#efae5a');
  }
  c.restore();c.restore();
}

function parasol(c){
  set(c,48,865,.86,-.09);
  oval(c,7,1,48,9,'#d59a5e66',.13);
  shape(c,'M-39 -20L19 -21L39 9H-19Z','#fff6da','#c58661',1.4);
  shape(c,'M-33 -19H-23L-4 8H-14ZM3 -20H13L32 8H22Z','#55cdc5');
  line(c,'M1 -4V-76',ink,6);line(c,'M0 -4V-76','#fff2c7',3.1);
  dot(c,0,-78,4,ink);dot(c,0,-78,2.5,'#ffdd77');
  shape(c,'M-53 -43Q-41 -74 0 -77Q40 -74 53 -43Q40 -31 29 -42Q15 -31 0 -42Q-15 -31 -29 -42Q-42 -32 -53 -43Z','#f86457','#9c4142',2.4);
  shape(c,'M-46 -42Q-27 -71 0 -76Q-19 -64 -23 -39Q-26 -40 -29 -43Q-38 -36 -46 -42Z','#fff5d8');
  shape(c,'M0 -76Q19 -65 23 -39Q27 -41 29 -43Q38 -36 45 -42Q28 -72 0 -76Z','#fff5d8');
  shape(c,'M0 -76Q8 -62 8 -39Q4 -40 0 -43Q-4 -40 -8 -39Q-8 -62 0 -76Z','#ffdd96');
  line(c,'M-49 -44Q-20 -51 1 -50Q30 -50 50 -44','#ffccb5b0',2);
  line(c,'M-20 -67Q-12 -71 -3 -72','#fffdf2',2.8);c.restore();
}
function shell(c,x,y,s,angle,coral=false){
  set(c,x,y,s,angle);
  oval(c,1,5,11,4,'#c687524a');
  shape(c,'M-4 8L-4 5Q-15 0 -11 -6Q-10 -9 -6 -8Q-3 -13 0 -10Q4 -13 7 -8Q11 -8 12 -4Q14 0 4 6L4 8Q0 10 -4 8Z',coral?'#ff9e8a':'#fff8de','#be7659',1.35);
  line(c,'M-2 4L-8 -4M0 4L-3 -7M1 4L3 -7M2 4L8 -4',coral?'#ffddbd':'#edb389',1.5);
  c.restore();
}
function starfish(c,x,y,s,angle){
  set(c,x,y,s,angle);
  oval(c,2,4,13,6,'#c87d5054');
  shape(c,'M-3 -5Q0 -22 3 -6Q4 -3 10 -4Q20 -4 8 3Q6 4 8 9Q12 19 2 10Q0 7 -4 11Q-14 18 -8 6Q-7 3 -11 1Q-23 -6 -7 -4Q-4 -3 -3 -5Z','#ff8661','#bf533d',1.75);
  for(let j=0;j<5;j++){dot(c,0,-5,1.2,'#ffdf9e');c.rotate(TAU/5)}
  dot(c,0,0,1.9,'#ffe99f');c.restore();
}
function beach(c){
  const random=seeded(18813);
  c.fillStyle=grad(c,0,153,'#49bdf4','#75ddfd','#d7f7fb');c.fillRect(0,0,W,H);
  dot(c,407,108,49,'#fff9c433');dot(c,407,108,38,'#fffacb80');dot(c,407,108,31,'#ffed91');
  cloud(c,58,102,.93);cloud(c,154,127,.86);cloud(c,360,138,.66);cloud(c,522,123,.87);
  shape(c,'M0 132Q51 136 72 146Q101 123 121 132Q150 115 210 155H0Z','#70bdba');
  shape(c,'M360 153Q403 134 429 139Q471 151 501 138Q519 130 540 133V160H360Z','#68b6b4');
  c.fillStyle=grad(c,151,302,'#229cd5','#37d2e1','#6fe8dd','#abf3d7');
  c.fillRect(0,151,W,809);
  line(c,'M0 151H540','#e0ffff',2);
  for(let i=0;i<220;i++){
    const x=random()*W,y=153+random()*157;
    oval(c,x,y,2+random()*11,.4+random()*1.1,i%3?'#edfffba9':'#00849b2e',-.03);
  }
  // Several translucent wave fronts leave a bright irregular foam line.
  const shore='M-8 278C38 275 36 246 96 241Q119 234 132 219Q192 192 234 209Q286 179 325 211Q383 202 397 221Q422 243 459 235Q509 240 551 290V968H-8Z';
  for(const [dy,color] of [[-24,'#c9fff673'],[-21,'#64e5e5'],[-11,'#bcf9ec'],[-6,'#f6fffb'],[0,'#f4c887'],[14,grad(c,230,950,'#ffe1a7','#ffefbd','#ffe0a4','#f8cc8c')]]){
    set(c,0,dy);shape(c,shore,color);c.restore();
  }
  line(c,'M-5 244Q18 239 37 220T88 206M433 204Q470 197 487 209T544 241','#e3fffb',3.5);
  for(let i=0;i<1400;i++){
    const x=random()*W,y=295+random()*667;
    oval(c,x,y,.35+random()*1.85,.35+random()*.77,i%2?'#a962253a':'#fffef3af',random()-.5);
  }
  for(let i=0;i<39;i++){
    const x=random()*W,y=270+random()*696;
    if(i%3===0)shell(c,x,y,.4+random()*.36,random()-.5,i%2);
    else oval(c,x,y,1+random()*3,1+random(),'#eaad6e77',-.23);
  }
  sailboat(c,482,189,1.14);
  palm(c,13,269,1.18,false);
  for(const [x,y,s] of [[9,269,.75],[19,278,.7],[4,284,.6]])shell(c,x,y,s,-.32,true);
  palm(c,527,879,.665,true);
  parasol(c);starfish(c,101,857,.91,.42);shell(c,82,875,.95,-.22);
  shell(c,459,851,.95,-.65,true);starfish(c,485,867,1.04,-.15);
  shell(c,76,942,.86,.3,true);shell(c,104,951,.63,-.52);starfish(c,437,945,.79,.43);
  // Broad leaves frame the two near corners like a bank of beach shrubs.
  for(const side of [0,1]){
    set(c,side*W,959);
    if(side)c.scale(-1,1);
    for(let i=0;i<7;i++){
      set(c,0,2,.78+.16*Math.cos(i*2),i*.32-.27);
      shape(c,'M0 5Q-19 -12 0 -69Q20 -24 0 5Z',i%2?'#5db974':'#389d73','#237e68',1.9);
      line(c,'M0 2L0 -57',i%2?'#c9e473':'#8cdc68',2);c.restore();
    }
    c.restore();
  }
}
function butterfly(c,x,y,t,s,fill){
  const a=t*1.75;
  set(c,x+11*Math.sin(a*.71),y+6*Math.sin(a),s,.34*Math.cos(a));
  for(const k of [-1,1]){
    c.save();c.scale(k*(.72+.25*Math.sin(t*10)),1);
    shape(c,'M0 2C-2 -9 13 -14 12 -6Q11 -1 7 1Q12 6 6 8Q2 9 0 2Z',fill,'#875147',1.5);
    dot(c,7,-5,2,'#fffadd');c.restore();
  }
  line(c,'M0 -3V4','#724436',2.8);
  line(c,'M-3 -7Q0 -6 0 -2Q0 -6 3 -7','#724436',1.2);
  c.restore();
}
// Fixed clear-water pockets keep the moving glints off the leaves and lanes.
const water=[[96,190],[74,198],[53,204],[61,217],[39,226],[43,239],
  [437,164],[531,169],[454,188],[486,205],[513,217],[500,230],[527,243]];
function seaMotion(c,t){
  for(let i=0;i<water.length;i++){
    const [x,y]=water[i],a=t*1.7+2.4*i;
    set(c,x+3*Math.sin(a*.65),y+2*Math.cos(a),.45+.42*Math.sin(a));
    shape(c,'M0 -8Q1 -1 9 0Q1 1 0 8Q-1 1 -9 0Q-1 -1 0 -8Z','#fffef2');
    c.restore();
  }
  set(c,0,2.7*Math.sin(t*1.5));
  line(c,'M29 231Q37 230 46 220T71 210M478 213Q501 213 516 227Q523 234 541 235','#f5ffffc9',2.1);
  c.restore();
  for(let j=0;j<3;j++){
    set(c,118+j*28+10*Math.sin(.4*t+j),125+j%2*10+3*Math.cos(t+j),.88-.14*j,-.16);
    c.scale(1,.8+.22*Math.sin(t*3+j));
    line(c,'M-10 0Q-4 -2 0 5Q3 -2 10 0','#497b91',2.8);
    line(c,'M-9 -1Q-4 -3 0 4Q3 -3 9 -1','#fffefa',1.8);c.restore();
  }
}

export function drawSummer(c,key){
  c.save();c.lineCap='round';c.lineJoin='round';
  if(key==='beach')beach(c);else campus(c);
  c.restore();
}
export function summerMotion(c,key,t){
  c.save();c.lineCap='round';c.lineJoin='round';
  if(key==='beach')seaMotion(c,t);
  else{
    blades(c,t);
    butterfly(c,30,778,t,.83,'#ffb63d');
    butterfly(c,507,780,t+2.3,.79,'#a4a1ff');
    butterfly(c,105,140,t+4.8,.67,'#ff91a5');
  }
  c.restore();
}
