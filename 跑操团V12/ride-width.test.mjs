import test from 'node:test';
import assert from 'node:assert/strict';
import {LAP,LIMIT,campLane} from './gameplay/game.mjs';
import {isOnCampTrack,track} from './gameplay/field.mjs';
import {teamScene} from './gameplay/paint.mjs';
import {arrangeEffects} from './gameplay/effects.mjs';

const frames=LAP*45;
function ride(id,kind){
  return {id,kind,at:0,until:60};
}

// Probe the entire rendered rectangle, including the middle of each edge.
function checkBounds(a,shape){
  for(let i=-1;i<=1;i+=.25)for(const side of [-1,1]){
    assert.ok(isOnCampTrack(a.x+i*a.half,a.y+side*a.h,shape,a.p.camp,3.9));
    assert.ok(isOnCampTrack(a.x+side*a.half,a.y+i*a.h,shape,a.p.camp,3.9));
  }
}

for(const shape of ['oval','square']){
  test(shape+' · 龙轿、跑车分道并行一整圈，弯道不压白线，直道保持清晰',()=>{
    for(const kind of ['emperor','tycoon']){
      const state={trackShape:shape,effects:[ride(1,kind),ride(2,kind)]};
      const previous=new Map();
      for(let i=0;i<=frames;i++){
        const front=i/frames;
        const group=['yi','bu'].map((camp,index)=>{
          const p={id:index+1,camp,lane:campLane(camp),row:0};
          return {p,...track(front,0,p.lane,shape),size:35};
        });
        arrangeEffects(group,state,1+i/45,front);
        for(const a of group){
          assert.equal(a.feature,kind);
          checkBounds(a,shape);
          const width=2*a.half;
          assert.ok(width>60);
          if(i===Math.round(frames*.25))assert.ok(width>98 && width<=100);
          if(i>0)assert.ok(Math.abs(width-previous.get(a.p.id))<1.2);
          previous.set(a.p.id,width);
        }
      }
    }
  });

  test(shape+' · 同派龙轿和跑车相邻时共享空间，满员也不互相遮挡',()=>{
    for(const camp of ['yi','bu'])for(const count of [2,8,LIMIT]){
      const players=Array.from({length:count},(_,i)=>({id:i+1,camp,joined:0}));
      const s={players,source:{connected:true},effects:[ride(1,'emperor'),ride(2,'tycoon')],
        trackShape:shape,weather:'sun',now:10,elapsed:10};
      for(let i=0;i<240;i++){
        const {group}=teamScene(s,s.now,i/240,new Map());
        const [a,b]=group.filter(x=>x.feature);
        checkBounds(a,shape);
        checkBounds(b,shape);
        assert.ok(a.half>30 && b.half>30);
        const gapX=Math.abs(a.x-b.x)-a.half-b.half;
        const gapY=Math.abs(a.y-b.y)-a.h-b.h;
        assert.ok(Math.max(gapX,gapY)>2.99);
      }
    }
  });
}
