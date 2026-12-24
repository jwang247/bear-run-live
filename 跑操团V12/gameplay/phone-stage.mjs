// The app sends 9:16, but Douyin centre-crops that picture on tall phones.
// All coordinates below are in the 540 x 960 logical stage. Scenery bleeds
// to the four edges. Physics, name tags, props and runners share one camera.
import {oval,grad,layer,seeded} from './field.mjs';

export const photoCam=Object.freeze({x:64.8,y:116,scale:.76});
// Leave the bottom 81 logical pixels clear for phone controls.
const lowerEdge=879;
export const giftPanel=Object.freeze({x:272,y:lowerEdge-226,width:206,height:226});
export const pawWindow=Object.freeze({deskX:68,deskWidth:116,y:784,height:69,radius:13});
export function playSpace(c,f){
  c.translate(f.x,f.y);
  c.scale(f.scale,f.scale);
}
export function phoneCrop(w,h){
  const width=Math.min(540,960*w/h);
  return {left:(540-width)/2,right:(540+width)/2};
}
const palettes={
  snow:['#102649','#274679'],xmas:['#080f29','#0b3437'],beach:['#033750','#13546b'],
  tulip:['#153a54','#174a35'],photo:['#194963','#2d5244']
};
const masks=new Map();
function shade(key){
  if(!masks.has(key)){
    const [night,earth]=palettes[key]??palettes.tulip;
    // One vertical ramp. Keep the play area clear and give the phone's
    // white status icons and lower-left chat a surface to sit on.
    const q=document.createElement('canvas');q.width=4;q.height=1920;
    const b=q.getContext('2d'),g=b.createLinearGradient(0,0,0,1920);
    for(const [p,color] of [[0,night+'ce'],[.075,night+'87'],[.13,night+'52'],[.185,night+'00'],
      [.678,earth+'00'],[.753,earth+'16'],[.835,earth+'65'],[.929,earth+'ab'],[1,earth+'e7']])
      g.addColorStop(p,color);
    b.fillStyle=g;b.fillRect(0,0,4,1920);
    masks.set(key,q);
  }
  return masks.get(key);
}
export function paintShade(c,key){
  c.drawImage(shade(key),0,0,540,960);
}

// A quiet full-width sky behind the portrait rather than a second inset video.
let albumBackdrop;
export function paintAlbum(c,card){
  if(!albumBackdrop){
    const g=layer(),r=seeded(8321);
    g.fillStyle=grad(g,0,960,'#64bde3','#f4fbef','#fbf4ce','#90c858');g.fillRect(0,0,540,960);
    for(let i=0;i<90;i++)oval(g,r()*540,r()*960,2+r()*3,5+r()*4,['#ffdc83','#f58d6c','#fcfaf1','#76baab'][i%4],6*r());
    albumBackdrop=g.canvas;
  }
  c.drawImage(albumBackdrop,0,0,540,960);
  c.save();playSpace(c,photoCam);
  c.beginPath();c.roundRect(23,52,494,826,30);c.clip();
  c.drawImage(card,0,0,540,960);c.restore();
}

