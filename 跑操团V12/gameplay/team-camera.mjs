import {clamp,mix,trackCenterY,W} from './field.mjs';

// Screen coordinates. The narrowest supported centre crop is 432 × 960.
// Keep the speech row above and the race gap above the vote panel clear.
export const teamFrame=Object.freeze({left:62,right:478,top:187,bottom:556});
const {left,right,top,bottom}=teamFrame;
const inset=28,maxZoom=1.04;
const halfWidth=33,halfHeight=28,labelHeight=27;
const midX=(left+right)/2,midY=(top+bottom)/2;

// On a straight the far side of the infield is often off-screen. Use
// spare space to show more of the inside, preserving the full tail inset.
function aimAtInfield(lo,hi,centre,extent,scale,pad=inset){
  const mid=(lo+hi)/2;
  const spare=Math.max(0,((extent-2*pad)/scale-(hi-lo))/2);
  // Limit the shift in screen pixels, independently of the track radius.
  const bias=Math.min(spare,25/scale);
  return mid+clamp((centre-mid)*.1,-bias,bias);
}

// Work in world space until the final projection. In particular, never
// average lap fractions: the front and tail frequently straddle the finish.
export function teamCamera(group,previous,dt=0) {
  let l=Infinity,r=-Infinity,u=Infinity,b=-Infinity;
  for(const a of group){
    // Include both visible pose and take-off point during jumps and sprays.
    const {x,y}=a;
    const half=Math.max(halfWidth,a.half??a.size*.64),h=Math.max(halfHeight,a.h??a.size*.69);
    const feetX=a.shadow?.[0]??x,feetY=a.shadow?.[1]??y;
    l=Math.min(l,x-half,feetX-19);
    r=Math.max(r,x+half,feetX+19);
    u=Math.min(u,y-h-labelHeight);
    b=Math.max(b,y+h,feetY+20);
  }
  // There are always two pacers in a real race. A partial preview snapshot
  // can still arrive before its first roster.
  if(!group.length)return previous??{x:135,y:142.5,scale:.5};
  // A new tail should ease the camera out, never yank it sideways. Only
  // real bodies and props constrain the current frame during that move.
  let aimL=l,aimR=r,aimT=u,aimB=b;
  for(const {trail} of group){
    if(!trail)continue;
    aimL=Math.min(aimL,trail.x-halfWidth);
    aimR=Math.max(aimR,trail.x+halfWidth);
    aimT=Math.min(aimT,trail.y-halfHeight-labelHeight);
    aimB=Math.max(aimB,trail.y+halfHeight);
  }
  // Use the spare margin for the standings strip with a small pack.
  // At wide zoom, keep a full screen-space margin beyond the last file.
  const maxScale=Math.min(maxZoom,(right-left-2*inset)/(aimR-aimL));
  const wideScale=Math.min(maxScale,(bottom-top-2*inset)/(aimB-aimT));
  const verticalPad=clamp(32-22*wideScale,12.5,inset);
  const target=Math.min(maxScale,(bottom-top-2*verticalPad)/(aimB-aimT));
  let scale=target;
  let x=aimAtInfield(aimL,aimR,W/2,right-left,target);
  let y=aimAtInfield(aimT,aimB,trackCenterY,bottom-top,target,verticalPad);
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
