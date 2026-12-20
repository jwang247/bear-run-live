import {pitch} from './score.mjs';

// Render short mono samples once. The caller's existing music bus handles
// volume, voice ducking, pause and teardown just as it does for score.mjs.
export function addAmbience(ctx,bank) {
  const sr=24000, tau=2*Math.PI, {sin,cos,exp}=Math;
  function make(name,length,rise,release,fn){
    if(bank[name])return;
    const buf=bank[name]=ctx.createBuffer(1,Math.ceil(sr*length),sr);
    const a=buf.getChannelData(0),end=a.length-1;
    for(let i=0;i<=end;i++){
      const t=i/sr,fade=Math.min(1,t/rise,(end-i)/(sr*release));
      a[i]=Math.max(-.95,Math.min(.95,fn(t,t*tau)*fade*fade*(3-2*fade)));
    }
  }
  let seed=517067;
  function noise(){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/2147483648-1;
  }
  // Subtract the slowest band to avoid a bass rumble beneath the voice.
  let low=0,mid=0,high=0;
  make('vSurf',5.3,.82,2.3,(t,x)=>{
    const n=noise();
    high+=.52*(n-high);mid+=.085*(n-mid);low+=.022*(n-low);
    const foam=.28+.68*exp(-2.6*(t-1.64)**2)+.07*sin(2.4*x);
    return (.91+.09*sin(x*.54))*(1.54*(mid-low)+.39*foam*(high-mid)+.062*foam*(n-high));
  });
  low=mid=high=0;
  make('vWind',6.8,1.65,2.7,(t,x)=>{
    const n=noise();
    high+=.135*(n-high);mid+=.051*(n-mid);low+=.02*(n-low);
    return (2.04*(mid-low)+.42*(high-mid))*(.78+.12*sin(.72*x)+.095*cos(.36*x));
  });
  // A pair of ascending whistle notes with separate, click-free breaths.
  make('vBird',.79,.02,.07,t=>{
    const u=t<.35?t:t-.39;
    if(u<0||u>=.24)return 0;
    const phase=tau*((t<.35?1460:1770)*u+1120*u*u-.41*sin(44*u));
    return (.7*sin(phase)+.085*sin(2*phase))*sin(PI*u/.24)**2;
  });
  make('vSleigh',.41,.013,.105,(t,x)=>{
    const shake=exp(-14*t)+.63*exp(-20*Math.abs(t-.123));
    return shake*(.24*sin(1781*x)+.15*sin(2257*x)+.18*sin(2941*x)+.13*sin(3263*x)+.17*noise());
  });
  make('vPan',1.09,.009,.1,(t,x)=>{
    const p=261.6256*x;
    return (.66*sin(p+.28*sin(p*1.99)*exp(-8*t))+.13*sin(2.008*p))*exp(-4.3*t)
         + (.115*sin(3.98*p)+.085*sin(p*5.02))*exp(-16*t);
  });
  make('vBell',1.72,.011,.21,(t,x)=>{
    const p=261.6256*x;
    return .56*sin(p)*exp(-3.54*t)+.24*sin(2.003*p)*exp(-4.9*t)
         + (.12*sin(3.006*p)+.09*sin(5.22*p))*exp(-10*t);
  });
  make('vGlass',2.96,.066,.42,(t,x)=>{
    const p=261.6256*x+.047*sin(4.6*x);
    return ((.49*sin(p)+.28*sin(p*1.002))+.1*sin(2*p)*exp(-2*t))*exp(-1.54*t);
  });
  return bank;
}

const PI=Math.PI;
const major=[0,2,4,5,7,9,11],minor=[0,2,3,5,7,8,10];
// Each row has a diatonic chord followed by eight footfalls. Dashes are
// breaths, not extra steps. Each setting has its own two eight-bar phrases.
const pieces={
  tulip:{tonic:62,scale:major,lead:'mallet',color:'flute',phrase:[
    '135--6-53','22-4-6--4','55-2-7-59','18---5-3-',
    '64-3-1-36','42-4-6--8','57-5--2-7','18----53-',
    '36-7-5-3-','61--3-568','49-86-4--','15--3-21-',
    '26-4-2-34','56-7-9-75','18--56-53','11-------'
  ]},
  beach:{tonic:55,scale:major,lead:'vPan',color:'pluck',phrase:[
    '15--3-6-5','45-4--6-8','2-6-4--2-','55--2-57-',
    '18-5--3-5','69-8--6-3','42--4-64-','55----23-',
    '46-8--9-8','35--7-53-','6-3-6--8-','29-6--4-2',
    '48--6-4-3','52-5--7-9','18--3-5-3','11----2--'
  ]},
  xmas:{tonic:60,scale:major,lead:'vBell',color:'mallet',phrase:[
    '13-5-8--5','37--5-3-2','63-6-8-65','44---6-4-',
    '26--49--6','57-97-5-2','13-5-8-53','12---1---',
    '46-68-4--','18-85-3--','26-46-92-','57-5-2--5',
    '68-a-6-3-','49-8-6-4-','57-5-927-','18-------'
  ]},
  snow:{tonic:57,scale:minor,lead:'vGlass',color:'keys',phrase:[
    '15---3--2','61--35---','36--5--3-','72---4-2-',
    '14--3--1-','46---8--6','55--2--3-','11-------',
    '31--35--7','79---7--5','68--65--3','15---3---',
    '44--6--8-','39---5--3','72---7--2','11-------'
  ]}
};
const form=[0,1,0,1,1,0,1,0];
function tone(p,d) {
  return p.tonic+p.scale[(d-1)%7]+12*Math.floor((d-1)/7);
}
const wrap=(n,low)=>low+((n-low)%12+12)%12;
function bed(key,k,play){
  switch(key){
    case 'beach':
      if(k%12===0)play('vSurf',.098,[1,.94,1.04,.96][k/12%4]);
      break;
    case 'snow':
      if(k%16===0)play('vWind',.078,[.91,1.02,.97,.89][k/16%4]);
      break;
    case 'xmas':
      if(k%16===6||k%32===15)play('vSleigh',.086,k%2 ? .96 : 1.035);
      break;
    default:
      if(k%64===13||k%96===59)play('vBird',.036,k%64===13 ? .95 : 1.06,.085);
  }
}

// This function is stateless: the same bar can be resumed directly after a
// pause or a reconnect without starting a second clock or duplicating a loop.
export function venueStep(key,k,play) {
  if(!Number.isSafeInteger(k)||k<0)return;
  const piece=Object.hasOwn(pieces,key)?pieces[key]:pieces.tulip;
  const bar=Math.floor(k/8),pos=k%8,section=Math.floor(bar/8)%8;
  const bridge=section===4||section===5;
  const gentle=bridge||bar%8===7;
  const row=piece.phrase[form[section]*8+bar%8];
  const degree=Number(row[0]),root=tone(piece,degree);
  const beach=key==='beach',snow=key==='snow',xmas=key==='xmas';
  const chord=j=>wrap(tone(piece,degree+2*j),55);
  const gain=gentle ? .81 : 1;
  const note=(sample,level,midi,delay=0)=>play(sample,level*gain,pitch(midi),delay);
  bed(key,k,play);
  if(pos===0){
    for(let i=0;i<3;i++)note('keys',snow ? .078 : beach ? .041 : .055,chord(i),i*(snow ? .055 : .016));
  }
  if(pos===0 || (pos===4 && !gentle) || (beach && pos===3 && !bridge)){
    const bass=wrap(pos===0?root:tone(piece,degree+4),40);
    play('bass',(snow ? .123 : .172)*gain,pitch(bass,48));
    if(!snow && pos!==3)play('kick',(beach ? .118 : .093)*gain,.96);
  }
  if(beach){
    if(pos===1||pos===4||pos===7){
      for(let j=0;j<3;j++)note('pluck',pos===7 ? .052 : .069,chord((j+bar)%3),j*.019);
    }
    if(!gentle&&pos%2)play('shaker',pos===5 ? .064 : .042,.88+pos*.02);
  }else if(snow){
    if(pos===3||pos===6)note('vBell',.046,chord((bar+pos)%3)+12,.045);
  }else if(pos===2||pos===6){
    note('pluck',.08,chord(1));
    note('pluck',.063,chord(2),.035);
    if(!gentle)play(xmas?'shaker':'clap',xmas ? .047 : .045,.93);
  }
  const d=parseInt(row[pos+1],16);
  if(d){
    const m=tone(piece,d);
    const lead=bridge?piece.color:piece.lead;
    const velocity=(pos%2 ? .84 : 1)*(bridge ? .156 : snow ? .149 : beach ? .222 : .194);
    // The flute sample's recorded fundamental is an octave above the others.
    note(lead,velocity,m-(lead==='flute'?12:0));
    if(!bridge && pos%2===0 && (section===1||section===3||section===6)){
      note(piece.color,snow ? .057 : .072,m+(piece.color==='flute'?0:12),.028);
    }else if(xmas && !gentle && pos===0){
      note('vBell',.054,m+12,.074);
    }
  }else if((section===2||section===6) && pos===5 && bar%4!==3){
    note(snow?'vGlass':'pluck',.068,chord((bar+1)%3)+12,.05);
  }
}
