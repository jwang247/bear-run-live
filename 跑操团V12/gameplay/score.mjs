// One column per footfall. Each phrase lasts four bars in 4/4.
const chords={
  C:[48,55,60,64,67], G:[43,50,59,62,67], Am:[45,52,60,64,69], Em:[40,47,59,64,67],
  F:[41,48,60,65,69], Dm:[50,45,62,65,69], G7:[43,50,59,62,65]
};
const tune=[
  ['C', '3-5-653-'],['G', '2-5-2--3'],['Am','6-568-65'],['Em','3---3-23'],
  ['F', '4-6-868-'],['C', '5-3-1--3'],['Dm','246-4-32'],['G7','5---2---'],
  ['C', '3-5-6-58'],['G', '7-5-2-35'],['Am','6-8-9-86'],['Em','5---323-'],
  ['F', '4-6-868-'],['G', '9-7-5-67'],['C', '8---853-'],['C', '1-----35'],
  ['Am','6--58--6'],['Em','5--35---'],['F', '4--36-54'],['C', '3---1-23'],
  ['Dm','4--26--4'],['Am','3--15-6-'],['Dm','4-2-4246'],['G7','5-----23'],
  ['F', '4-6-8-68'],['G', '9-7-5--7'],['Em','a-9-757-'],['Am','8---6-56'],
  ['Dm','4-6-8-64'],['G7','5-7-9-75'],['C', '8---5-3-'],['G7','2-----12']
];
const degrees=[0,60,62,64,65,67,69,71,72,74,76];
export const pitch=(note,root=60)=>2**((note-root)/12);

export function march(step,play) {
  const bar=Math.floor(step/8)%tune.length, pos=step%8;
  const [harmony,line]=tune[bar], [root,fifth,...triad]=chords[harmony];
  const bridge=bar>=16 && bar<24;
  if (pos===0) triad.forEach(note=>play('keys',bridge ? .084 : .067,pitch(note)));
  if (pos===0 || pos===4) {
    play('bass',.34,pitch(pos===0 ? root : fifth,48));
    play('kick',bridge ? .12 : .22);
  }
  if (pos===2 || pos===6) {
    triad.forEach((note,i)=>play('pluck',.102,pitch(note),i*.012));
    play('clap',bridge ? .09 : .16);
  }
  if (pos%2) play('shaker',pos===7 ? .105 : .07,1+pos*.01);
  const note=degrees[parseInt(line[pos],16)];
  if (note) {
    play(bridge ? 'pluck' : 'mallet',pos%2 ? .22 : .27,pitch(note));
    if (!bridge && (bar<8 || bar>=24 || pos%2===0)) play('flute',bar<8 ? .108 : .132,pitch(note),.012);
    if (bar>=8 && bar<16) play('pluck',.073,pitch(note+12),.14);
  } else if (pos%2 && bar%4!==3) {
    play('pluck',.078,pitch(triad[(pos>>1)%3]+12),.012);
  }
  if (bar%8===7 && pos>=6) play('clap',.093,1.17,.145);
}

// Short reusable samples. Noise and harmonics are generated locally once per audio context.
export function instruments(ctx) {
  const rate=24000, tau=2*Math.PI, {sin,exp}=Math;
  const bank={};
  function make(name,length,sample,attack=.003) {
    const buffer=bank[name]=ctx.createBuffer(1,Math.ceil(rate*length),rate);
    const data=buffer.getChannelData(0);
    let low=0,mid=0;
    for (let i=0;i<data.length;i++) {
      const t=i/rate, noise=Math.random()*2-1;
      mid+=.42*(noise-mid);
      low+=.08*(noise-low);
      data[i]=sample(t,t*tau,noise,mid,low)*Math.min(1,t/attack,(length-t)/.018);
    }
  }
  make('mallet',.93,(t,x,n)=>{
    const p=x*261.626;
    return (.78*sin(p+.16*sin(2*p))+.16*sin(2.002*p))*exp(-4.8*t)
      +(.32*sin(3.98*p)+.12*sin(6.12*p)+n*.08)*exp(-26*t);
  });
  make('flute',.76,(t,x,n)=>{
    const p=x*523.25+.36*sin(x*5.5)*Math.min(1,t*6)-1.4*(1-exp(-32*t));
    return (.74*sin(p)+.115*sin(2*p)+.065*sin(3*p)+.028*n)*exp(-2.7*t);
  },.028);
  make('keys',2.36,(t,x)=>{
    const p=x*261.626;
    return (.53*sin(p)+.37*sin(p*1.003)+.14*sin(p*2)*exp(-2*t))*exp(-1.6*t);
  },.024);
  make('pluck',.68,(t,x,n)=>{
    const p=x*261.626;
    return (.58*sin(p)+.26*sin(p*1.006)+.20*sin(p*2)*exp(-5*t)
      +.11*sin(p*3.002)*exp(-9*t)+.21*n*exp(-150*t))*exp(-7*t);
  });
  make('bass',.53,(t,x)=>{
    const p=x*130.813;
    return (.68*sin(p)+.27*sin(2*p)+.09*sin(3*p)*exp(-9*t))*exp(-5.2*t);
  },.009);
  make('kick',.24,(t,x)=>sin(69*x+10*(1-exp(-60*t)))*exp(-18*t));
  make('shaker',.106,(t,x,n,m)=>(n-m)*exp(-34*t),.009);
  make('clap',.18,(t,x,n,m,l)=>{
    const flutter=t<.028 ? .4+.4*sin(x*83) : exp(-26*(t-.028));
    return (.36*(n-m)+1.2*(m-l))*flutter;
  });
  // A soft shoe strike followed by the rest of the pack a few milliseconds later.
  for (const key of ['left','right']) make(key,.175,(t,x,n,m,l)=>{
    const scuff=exp(-43*t)+.51*exp(-64*Math.abs(t-.029))+.38*exp(-50*Math.abs(t-.061));
    return .53*sin(141*x+3*(1-exp(-70*t)))*exp(-34*t)+(1.6*l+.56*(m-l)+.08*n)*scuff;
  });
  make('whistle',.27,(t,x,n)=>(sin(x*1480+2*sin(14*x)-.92*exp(-62*t))+.09*n)*(.68+.22*sin(27*x)),.015);
  make('skid',.35,(t,x,n,m)=>.72*sin(x*(510-540*t)+4*sin(5*x))*(1-t/.35)+.22*m*exp(-8*t));
  make('bonk',.31,(t,x,n,m,l)=>(.83*sin(92*x+8*(1-exp(-33*t)))+1.6*l)*exp(-15*t));
  make('shutter',.23,(t,x,n,m,l)=>(n*.34+m*.62+sin(520*x)*.1)*(exp(-63*t)+.82*exp(-86*Math.abs(t-.114))));
  // Small plastic switch, with a quieter release after the paw lifts.
  make('mouse',.066,(t,x,n,m)=>{
    const down=(.38*sin(x*980)+.28*sin(x*2170)+.35*m)*exp(-125*t);
    return down+(.19*sin(x*1560)+.12*n)*exp(-180*Math.abs(t-.036));
  },.0008);
  // A rounded keycap knock. The wider return key gets a lower pitch at playback.
  make('keycap',.108,(t,x,n,m,l)=>
    (.52*sin(x*420)+.24*sin(x*695)+.4*l)*exp(-49*t)+(.17*sin(x*1570)+.42*m)*exp(-106*t),.0014);
  // A short breath of filtered air with three rising liquid bubbles.
  function bubble(t,hz){
    return t<0?0:sin(tau*t*(hz+1280*t))*(1-exp(-380*t))*exp(-28*t);
  }
  make('straw',.56,(t,x,n,m,l)=>sin(Math.PI*t/.56)*(
    (m-l)*(.36+.11*sin(x*19)+.07*sin(x*32))+.26*l+
    .35*bubble(t-.115,560)+.42*bubble(t-.248,680)+.32*bubble(t-.358,515)
  ),.016);
  return bank;
}
