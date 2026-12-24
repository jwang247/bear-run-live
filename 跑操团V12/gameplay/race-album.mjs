// The final photograph uses the frozen roster, never live votes, companions
// or gifts arriving during the eight seconds before the next race.
import {box,grad,layer,oval,text,TAU} from './field.mjs';
import {drawBear} from './bears.mjs';
import {campStyle,drawName,fitName} from './nametags.mjs';
import {wholeMeters} from './host-display.mjs';
import {venueFor} from './venues.mjs';

const green='#1b4c39',paper='#fffdf5';
const captains={yi:'一二',bu:'布布'};
const firstY=177,photoBottom=729,gutter=12;
const wide=456,margin=42;

function crown(c,x,y,size){
  c.save();c.translate(x,y);c.rotate(-.11);c.scale(size/32,size/32);
  c.lineJoin='round';
  c.beginPath();
  c.moveTo(-12,0);c.lineTo(-16,-15);c.lineTo(-6,-9);c.lineTo(0,-19);
  c.lineTo(6,-9);c.lineTo(16,-15);c.lineTo(12,0);c.closePath();
  c.fillStyle='#ffdd36';c.fill();c.lineWidth=2.5;c.strokeStyle='#94490b';c.stroke();
  for(const [u,v] of [[-16,-15],[0,-19],[16,-15]]){
    oval(c,u,v,2.4,2.4,'#fff598');c.lineWidth=1.3;c.stroke();
  }
  box(c,-13,-4,26,5,2,'#ffb323','#94490b',1.6);
  oval(c,0,-6,2.6,3.2,'#ed4068');
  c.restore();
}

function spark(c,x,y,r,fill){
  c.beginPath();
  for(let i=0;i<8;i++){
    const a=i*TAU/8,d=i%2?r*.35:r;
    c.lineTo(x+d*Math.cos(a),y+d*Math.sin(a));
  }
  c.closePath();c.fillStyle=fill;c.fill();
}

// Reserve two headers, then share the remaining height by roster size.
// A team with no viewers keeps its captain but lends space to a crowded team.
export function albumTeams(album){
  const winner=album.camps?.finished?album.camps.winner:null;
  const sides=(winner==='bu'?['bu','yi']:['yi','bu']).map(key=>({
    key,won:key===winner,
    players:album.players.filter(p=>(p.camp??(p.white?'yi':'bu'))===key)
  }));
  const space=photoBottom-firstY-gutter;
  const weight=team=>Math.sqrt(team.players.length+1); // include the captain in the layout only
  const firstHeight=60+Math.round((space-120)*weight(sides[0])/(weight(sides[0])+weight(sides[1])));
  return [
    {...sides[0],y:firstY,height:firstHeight},
    {...sides[1],y:firstY+firstHeight+gutter,height:space-firstHeight},
  ];
}

function teamPicture(c,team,rank){
  const {key,won,players,y,height}=team;
  const {ink,rim,tint}=campStyle[key];
  const count=players.length;
  box(c,margin,y,wide,height,21,grad(c,y,y+height,tint,'#fffef9'),won?'#f9b023':rim,won?4:2);
  box(c,margin+2,y+2,wide-4,43,[19,19,3,3],rim);
  const headerY=y+23;
  const faceY=headerY+(won?3:0);
  oval(c,70,faceY,17,17,'#fff9ed');
  drawBear(c,70,faceY,30,{white:key==='yi',pose:'photo'});
  if(won)crown(c,70,faceY-11,21);
  text(c,captains[key]+'队',135,headerY,24,80,'white',900);
  text(c,count?'跟跑 '+count+' 人':'队长留影',246,headerY,18,112,'white',800);
  if(rank){
    box(c,385,y+8,99,30,15,won?'#fff3a6':'#ffffffed');
    if(won)crown(c,406,y+30,22);
    text(c,rank,won?447:434,headerY,20,won?55:87,won?'#884109':ink,900);
  }

  const top=y+51,bottom=y+height-7;
  if(!count){
    const size=Math.min(164,(bottom-top)/(won?1.37:1.1));
    const mid=(top+bottom)/2+size*(won?.115:0);
    for(const sign of [-1,1]){
      spark(c,270+sign*size*.67,mid-size*.18,size*.063,won?'#f5b21c':rim);
      spark(c,270+sign*size*.81,mid+size*.07,size*.037,rim);
    }
    runner(c,key,270,mid,size,won,1);
    return;
  }

  // The snapshot contains viewers only. The captain poses beside them,
  // without ever becoming a viewer in the attendance or next-round roster.
  const roster=['队长·'+captains[key],...players.map(p=>p.name)];
  const available=bottom-top;
  // Keep four viewers and their captain on one line. In larger groups
  // balance the rows so adding the captain doesn't strand one viewer.
  const target=roster.length<=5?roster.length:Math.min(9,Math.ceil(Math.sqrt(roster.length*(wide-16)*1.22/available)));
  const rows=Math.ceil(roster.length/target),cols=Math.ceil(roster.length/rows);
  const cw=(wide-16)/cols,rh=available/rows;
  const font=Math.min(22,Math.max(14,cw*.18));
  const names=roster.map(name=>fitName(c,name,cw-5,font,3,Math.min(60,rh*.45)));
  const labelH=Math.max(...names.map(n=>n.height));
  const size=Math.min(156,cw*.9,(rh-labelH-6)/(won?1.37:1.1));
  const pitch=Math.min(cw,Math.max(size*1.3+38,...names.map(n=>n.width+5)));
  for(const [i,name] of names.entries()){
    const row=Math.floor(i/cols),n=Math.min(cols,roster.length-row*cols);
    const x=270+(i%cols-(n-1)/2)*pitch;
    const mid=top+rh*(row+.5)-(labelH+3)/2+(won?size*.115:0);
    runner(c,key,x,mid,size,won,i);
    drawName(c,name,x,mid+size*.54+3+labelH/2,ink);
  }
}

function runner(c,key,x,y,size,won,i){
  oval(c,x,y+size*.47,size*.37,size*.063,'#50392022');
  drawBear(c,x,y,size,{camp:key,white:key==='yi',pose:'photo',time:i*.82,dir:x>270?-1:1});
  if(won)crown(c,x,y-size*.455,Math.min(58,size*.44));
}

export function drawAlbum(album){
  const c=layer(),{camps,players,round,laps,jumps}=album;
  const winner=camps?.finished?camps.winner:null;
  const accent=campStyle[winner]?.ink??green;
  // Centre-crop safe card. Dynamic captions start at y=749.
  box(c,23,52,494,826,30,paper,'#fff',4);
  const place=album.venue?venueFor(album.venue).name:'一二布布';
  text(c,place+' · 第 '+round+' 场 · 毕业合照',270,76,17,397,'#627661',800);
  const title=winner?captains[winner]+'队获胜！':camps?.finished?'同时冲线 · 平局':'一起看镜头！';
  text(c,title,270,114,36,300,accent,900);
  for(const sign of [-1,1]){
    spark(c,270+sign*174,109,12,'#ffc335');
    spark(c,270+sign*193,124,6,'#f9a12d');
  }
  const stats=[];
  if(winner){
    const gap=wholeMeters(camps.gap);
    stats.push('领先 '+(gap||'不足 1')+' 米');
  }
  if(Number.isInteger(laps))stats.push('跑完 '+laps+' 圈');
  stats.push('观众入队 '+players.length+' 人');
  if(Number.isInteger(jumps)&&jumps>0)stats.push('跳跃 '+jumps+' 次');
  text(c,stats.join('  ·  '),270,152,17,446,green,800);
  for(const team of albumTeams(album)){
    const rank=winner?(team.won?'冠军':'亚军'):camps?.finished?'并列':'';
    teamPicture(c,team,rank);
  }
  return c.canvas;
}
