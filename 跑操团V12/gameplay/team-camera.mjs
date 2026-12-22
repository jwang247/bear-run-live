import {clamp,mix} from './field.mjs';

// Screen coordinates. The narrowest supported centre crop is 432 × 960.
// Leave room for the speech / pace row above and the gift list below.
export const teamFrame=Object.freeze({left:62,right:478,top:194,bottom:607});
const {left,right,top,bottom}=teamFrame;
const midX=(left+right)/2,midY=(top+bottom)/2;

// Work in world space until the final projection. In particular, never
// average lap fractions: the front and tail frequently straddle the finish.
export function teamCamera(group,previous,dt=0) {
  let l=Infinity,r=-Infinity,u=Infinity,b=-Infinity;
  for(const a of group){
    // Follow the centre of a spiral rather than chasing each petal.
    // Retain the foot position on jumps so the ground doesn't jump too.
    const x=a.vortex?.cx??a.x, y=a.vortex?.cy??a.y;
    const half=a.vortex?61:Math.max(33,a.half??a.size*.64);
    const h=a.vortex?54:Math.max(28,a.h??a.size*.69);
    const feetX=a.vortex?.x??a.shadow?.[0]??x;
    const feetY=a.vortex?.y??a.shadow?.[1]??y;
    l=Math.min(l,x-half,feetX-19);
    r=Math.max(r,x+half,feetX+19);
    u=Math.min(u,y-h-27);
    b=Math.max(b,y+h,feetY+20);
  }
  // There are always two pacers in a real race. A partial preview snapshot
  // can still arrive before its first roster.
  if(!group.length)return previous??{x:135,y:142.5,scale:.5};
  const target=Math.min(1.58,(right-left-20)/(r-l),(bottom-top-20)/(b-u));
  let scale=target,x=(l+r)/2,y=(u+b)/2;
  if(previous && dt>=0 && dt<1){
    const pan=1-Math.exp(-dt/.18);
    x=mix((midX-previous.x)/previous.scale,x,pan);
    y=mix((midY-previous.y)/previous.scale,y,pan);
    // Pull back promptly for a new arrival, ease back in when a ride ends.
    const zoom=1-Math.exp(-dt/(target<previous.scale?.16:.55));
    scale=Math.min(mix(previous.scale,target,zoom),(right-left)/(r-l),(bottom-top)/(b-u));
  }
  return {
    x:clamp(midX-scale*x,left-l*scale,right-r*scale),
    y:clamp(midY-scale*y,top-u*scale,bottom-b*scale),
    scale
  };
}

export function visibleTeamArea(camera){
  const {x,y,scale}=camera;
  return {left:(left-x)/scale,right:(right-x)/scale,top:(top-y)/scale,bottom:(bottom-y)/scale};
}
