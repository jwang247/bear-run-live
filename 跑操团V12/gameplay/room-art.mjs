// Background only. Render once at the stage's own pixel density.
export function drawRoom(c) {
  const ink='#70402d', wood='#ad6942', cream='#fff9df', green='#357d6e';
  c.save();
  c.lineCap='round'; c.lineJoin='round';
  function grad(y,h,a,b) {
    const g=c.createLinearGradient(0,y,0,y+h); g.addColorStop(0,a); g.addColorStop(1,b); return g;
  }
  function put(p,f,s,w=2.3) {
    if(f){c.fillStyle=f;c.fill(p)}
    if(s){c.lineWidth=w;c.strokeStyle=s;c.stroke(p)}
  }
  function shape(d,f,s=ink,w){const p=new Path2D(d);put(p,f,s,w);return p}
  function line(d,s=ink,w=2){shape(d,null,s,w)}
  function rect(x,y,b,h,r,f,s,w) {const p=new Path2D();p.roundRect(x,y,b,h,r);put(p,f,s,w);return p}
  function oval(x,y,a,b,f,s,w,rotation=0){const p=new Path2D();p.ellipse(x,y,a,b,rotation,0,Math.PI*2);put(p,f,s,w)}
  function at(x,y,angle,fn){c.save();c.translate(x,y);c.rotate(angle);fn();c.restore()}
  function star(x,y,scale,color,edge) {
    at(x,y,-.12,()=>{c.scale(scale,scale); shape('M0 -11 Q1 -11 4 -4 L11 -3 Q12 -2 6 3 L7 10 Q6 11 0 7 L-7 10 Q-8 9 -6 3 L-11 -2 Q-11 -3 -4 -4 Z',color,edge,1.5)});
  }
  function blossom(x,y,r,fill) {
    at(x,y,.4,()=>{
      for(let i=0;i<5;i++){oval(0,-r*.68,r*.39,r*.52,fill);c.rotate(Math.PI*2/5)}
      oval(0,0,r*.38,r*.38,'#eca844');
    });
  }
  // Buttercream wallpaper, painted wainscot and honey-coloured floorboards.
  rect(-120,-200,780,1360,0,grad(0,510,'#fff1cc','#ffd4a2'));
  for(let i=-102;i<640;i+=34)rect(i,-200,13,546,0,'#fff6d938');
  rect(-120,352,780,160,0,'#edb47e');
  for(let x=-117;x<640;x+=35)rect(x,352,33,155,5,'#f8d3a0','#c8855d',1.4);
  rect(-120,346,780,12,3,'#ffedc6',wood,2.2);
  rect(-120,491,780,18,3,'#e7a66d',wood);
  rect(-120,507,780,685,0,grad(507,456,'#edac71','#ffda9f'),wood,2);
  let row=0;
  for(let y=508;y<1160;row++) {
    const h=32+row*5;
    if(row%3===1)rect(-120,y,780,h,0,'#ffedbd48');
    line('M-120 '+y+'h780','#c68451',1.5);
    line('M-120 '+(y+2)+'h780','#ffe3ae',1.6);
    for(let x=-170+(row*93%200);x<665;x+=191+row*9){
      line('M'+x+' '+y+'l'+((x-270)*.053)+' '+h,'#cb8756',1.5);
      at(x+22,y+h*.55,0,()=>{line('M0 0q26 -4 44 -2m16 0q20 3 37 1','#cf89478a',1.2);line('M38 5h27','#ffebbd',1.4)});
    }
    y+=h;
  }
  // A tall arched window overlooking a little hillside park.
  shape('M28 342V225A119 119 0 0 1 266 225V342Z','#bd7e4d',ink,3);
  shape('M34 339V225A113 113 0 0 1 260 225V339Z','#ffe6ac',wood,2);
  const glass=shape('M45 334V225A102 102 0 0 1 249 225V334Z',grad(121,210,'#8edcff','#fff8d4'),wood,2);
  c.save(); c.clip(glass);
  oval(186,173,21,21,'#ffed93');oval(186,173,28,28,'#fff2bc5c');
  for (const [x,y,s] of [[85,179,.96],[202,212,.84],[53,229,.63]]) at(x,y,0,()=>{
    c.scale(s,s);shape('M-44 8Q-48 -4 -29 -5Q-25 -25 -4 -19Q16 -36 26 -10Q46 -10 46 8Z','#fffefe',null);
  });
  shape('M30 286Q88 217 163 268Q222 222 270 251V340H30Z','#96cfad',null);
  shape('M30 286Q100 249 173 288Q213 262 270 269V340H30Z','#72bea0',null);
  for(const [x,y] of [[67,244],[101,269],[222,255],[190,276]]) {
    oval(x,y,21,31,'#aadc76','#5f9e6a',1.7);
    oval(x-6,y-11,11,15,'#d7ed8b');
    line('M'+x+' '+y+'v55m0 -32l-10 -12m10 5l8 -10','#63905b',2.5);
  }
  shape('M34 315Q129 280 261 301V346H34Z','#c4e985',null);
  for(let i=0;i<14;i++)blossom(54+i*15,312+7*Math.cos(i*4),3.4,i%2?'#fffdf0':'#ffe891');
  shape('M95 112H123L47 310H21Z M132 112H142L53 328H45Z','#ffffff39',null);
  rect(141,116,12,220,1,cream,wood,1.8);
  rect(43,222,210,10,1,cream,wood,1.8);
  c.restore();
  rect(12,331,270,15,6,'#ffdd96',ink,2.7);
  line('M19 335H275','#fff4c9',3);
  // Soft cotton drapes gathered at each side.
  for(const side of [1,-1]){
    c.save();if(side<0){c.translate(294,0);c.scale(-1,1)}
    shape('M21 119Q50 116 86 121C80 191 55 223 44 249Q63 287 67 351Q56 361 43 354Q29 366 13 352Q21 286 24 247Q14 188 21 119Z','#ffffed','#ab7950',2.2);
    shape('M27 132Q33 191 27 247L19 350Q28 359 34 351L32 249Q51 210 56 133Z','#f3dfbb',null);
    line('M57 140Q54 204 35 244 M42 269Q51 307 48 349','#e3bf93',2.5);
    rect(18,241,33,13,6,'#75c7ac',ink,2);
    oval(48,249,6,6,'#ffcf5d',ink,1.8);
    c.restore();
  }
  line('M11 118H284',ink,6);line('M11 117H284','#cd8751',3);
  for(const x of [11,284])oval(x,118,6,6,'#eeb974',ink,2);
  // Pennants, a framed mountain print, books and a tournament cup.
  line('M283 119Q403 185 553 107','#945e3c',2.2);
  const colors=['#f18e73','#79c6ad','#ffca5c','#9ec9e1'];
  for(let i=0;i<7;i++){
    const t=.075+i*.135,x=283+240*t+30*t*t,y=119+132*t-144*t*t;
    at(x,y,Math.atan2(132-288*t,240+60*t),()=>shape('M-11 0H11L0 24Z',colors[i%4],ink,1.6));
  }
  rect(316,192,88,84,6,'#ce8e57',ink,2.7);rect(321,197,78,74,3,cream);
  rect(328,204,64,58,1,'#b7e6e5');
  oval(373,220,9,9,'#ffce5d');
  shape('M328 253L350 217L369 244L378 234L392 249V262H328Z','#609d89',null);
  shape('M341 232L350 217L359 230L354 228L349 232L346 229Z',cream,null);
  shape('M328 254Q364 236 392 253V262H328Z','#a8ce77',null);
  rect(305,311,204,13,4,'#e5a169',ink,2.6);
  rect(309,312,196,4,2,'#ffe2a6');
  for(const x of [320,480])shape('M'+x+' 324h13l-13 17Z','#ca8050',ink,2);
  for(let i=0;i<3;i++){
    const x=324+(i%2)*6, y=301-11*i;
    rect(x,y,63-i*3,10,3,colors[i],ink,1.8);
    rect(x+6,y+2,53-i*3,6,1,cream);
  }
  line('M430 239Q400 231 415 256Q421 265 440 267 M476 239Q507 231 490 256Q484 265 466 267',ink,8);
  line('M430 239Q400 231 415 256Q421 265 440 267 M476 239Q507 231 490 256Q484 265 466 267','#ffce53',4);
  shape('M425 230H480Q481 266 459 275V285L471 292H434L446 285V275Q425 267 425 230Z',grad(230,60,'#ffe587','#eda337'),ink,2.3);
  rect(422,226,61,8,4,'#ffdf72',ink,2.2);
  line('M431 240Q431 253 438 259','#fff5ba',4);
  star(453,251,1,'#fff4b6','#c17a37');
  rect(429,292,47,18,3,'#a35d43',ink,2.3);rect(439,296,27,9,2,'#ffdc8f');
  // Afternoon sun and a potted rubber plant.
  shape('M68 340H184L540 525V613Z M205 341H230L540 493V509Z','#fffbd334',null);
  shape('M15 545L255 520L540 707V852Z','#fff7d444',null);
  oval(494,557,55,12,'#8c4e3340');
  for(const [x,y,a] of [[463,404,-.88],[515,402,.8],[486,377,-.23],[523,453,1.05],[466,447,-1.03],[499,429,.18]]){
    line('M492 495Q488 452 '+x+' '+y,green,3.6);
    at(x,y,a,()=>{
      shape('M0 34C-29 23 -26 -18 0 -32C21 -24 26 16 0 34Z',y%2?'#6db896':'#9ed080','#467863',2);
      line('M0 29V-15M0 8L-10 -2M0 0L9 -11','#4d8769',1.9);
    });
  }
  shape('M455 483H533L522 548Q498 563 465 548Z','#ee9464',ink,2.6);
  rect(452,476,84,15,5,'#ffb67e',ink,2.5);
  line('M465 508Q491 517 526 508M467 516Q491 525 524 516','#ffe4b0',3);
  // Mint linen two-seater.
  oval(274,568,216,24,'#914d2e40');
  for(const x of [99,411])shape('M'+x+' 546h25l-4 31q-8 5 -16 0Z','#b27343',ink,2.6);
  rect(77,381,388,169,48,'#69ae96',ink,3.2);
  for(const x of [85,271]){
    rect(x,387,184,121,36,grad(387,115,'#b5e7c6','#77c8aa'),ink,2.4);
    line('M'+(x+12)+' 409q6 -15 28 -15h110','#e2f5d8',4.2);
    for (const xx of [x+50,x+133]){oval(xx,439,6,5.5,'#71b79c',green,1.4);oval(xx-1,437,3,2,'#bee8c9')}
  }
  rect(74,493,392,65,26,'#68b399',ink,3);
  for(const x of [86,270]){
    rect(x,478,184,53,18,grad(478,52,'#bdefcf','#7fc9a9'),ink,2.7);
    line('M'+(x+10)+' 491q4 -6 14 -6h134','#e2f6cb',3.3);
  }
  for (const x of [57,421]){
    rect(x,461,62,95,25,grad(461,95,'#a9dfbe','#72b79a'),ink,3);
    rect(x-3,451,68,44,21,'#a6e0bd',ink,2.6);
    line('M'+(x+5)+' 470q5 -14 22 -13h12','#e5f4ce',3.6);
  }
  function pillow(x,r,check){
    at(x,456,r,()=>{
      const d='M-40 -36Q-36 -44 -20 -38Q0 -41 25 -38Q45 -42 40 -27Q47 4 39 24Q44 42 27 38Q-2 42 -27 37Q-46 42 -39 23Q-45 -3 -38 -24Z';
      const p=shape(d,check?'#ffda76':'#ff9980',ink,3);
      c.save();c.clip(p);
      if(check)for(let i=-4;i<=4;i++){
        rect(i*16-3,-43,7,86,0,'#fff9dd80');rect(-44,i*16-3,88,7,0,'#fff9dd80');
      }else{
        for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++)oval(i*22+(j%2)*11,j*19,2.4,2.4,'#ffd2ac');
        blossom(0,0,18,cream);
      }
      shape('M-43 7Q-16 52 45 18V50H-45Z','#ae5c3533',null);c.restore();
      put(p,null,ink,2.6);
    });
  }
  pillow(155,-.22,true);pillow(387,.21,false);
  // Basketball and a sunlit woven cotton rug.
  oval(48,589,46,10,'#8b4b3142');
  at(43,554,.35,()=>{
    oval(0,0,36,36,grad(-34,70,'#ffbc6b','#e47342'),ink,2.7);
    line('M0 -36V36M-36 0H36 M-24 -26Q-3 -2 -24 26 M24 -26Q3 -2 24 26',ink,2.3);
    line('M-24 -16Q-20 -24 -13 -26','#ffe39d',4);
  });
  oval(275,696,254,134,'#8c4a303d');
  oval(270,688,253,132,'#d89155',ink,2.8);
  oval(270,681,253,131,'#fff0bc',ink,2.7);
  oval(270,681,243,123,'#ffcc82','#dd8454',1.8);
  c.save();c.setLineDash([6,7]);oval(270,681,236,116,null,cream,3.3);c.restore();
  oval(270,681,225,108,'#fff5d6','#dc8b56',1.8);
  oval(270,681,216,101,'#fff9e6','#f1d6a2',1.5);
  for(let i=0;i<10;i++){
    const a=(i+.5)*Math.PI/5;
    blossom(270+236*Math.cos(a),681+116*Math.sin(a),6.9,cream);
  }
  c.restore();
}
