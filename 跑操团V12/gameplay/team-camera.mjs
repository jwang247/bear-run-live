import {trackCenterY,W} from './field.mjs';
import {infieldY} from './phone-stage.mjs';

// The oval and the rounded rectangle share one projection, including
// warm-up and the finish. Neither team position nor gifts affect it.
// Keep name tags and both track shapes in the same space as the infield.
export const teamFrame=Object.freeze({left:58,right:482,top:infieldY-302,bottom:infieldY+299});
const {left,right,top,bottom}=teamFrame;
const scale=.475;
const wholeTrack=Object.freeze({x:W/2*(1-scale),y:infieldY-trackCenterY*scale,scale});
export function teamCamera(){return wholeTrack;}

export function visibleTeamArea(camera){
  const {x,y,scale}=camera;
  return {left:(left-x)/scale,right:(right-x)/scale,top:(top-y)/scale,bottom:(bottom-y)/scale};
}
