import test from 'node:test';
import assert from 'node:assert/strict';
import {LobbyGame,WARMUP} from './lobby.mjs';
import {LAP,LIMIT} from './gameplay/game.mjs';
import {runningOrder} from './gameplay/field.mjs';
import {teamCamera,teamFrame,visibleTeamArea} from './gameplay/team-camera.mjs';
import {drawTeam,teamScene} from './gameplay/paint.mjs';

function game(trackShape,n,gifts=[]){
  const g=new LobbyGame({preview:true,random:()=>0,runningOrder});
  g.trackShape=trackShape;
  for(let i=0;i<n;i++){
    const result=g.dispatch({type:'gift',gift:gifts[i]??'小心心',name:'跑操小伙伴'+i,uid:'test-'+i});
    assert.ok(result.ok);
  }
  g.tick(WARMUP);
  return g;
}
const snapshot=g=>({...g.snapshot(),source:{connected:true,preview:true}});

function allInFrame(group,camera){
  const {left,right,top,bottom}=visibleTeamArea(camera);
  for(const a of group){
    const w=a.half??a.size*.54,h=a.h??a.size*.6;
    assert.ok(a.x-w>=left && a.x+w<=right && a.y-h>=top && a.y+h<=bottom,
      'runner '+a.p.id+' outside team frame');
  }
}

for(const shape of ['oval','square']){
  test(shape+' · 队首过线时队尾仍在画面中，人数增加时平滑拉远',()=>{
    const zoom=[];
    for(const n of [0,5,11,LIMIT]){
      const g=game(shape,n);
      g.tick(8);
      const s=snapshot(g),slots=new Map();
      let camera,sum=0;
      const frames=LAP*45;
      for(let i=0;i<frames+1;i++){
        const front=(s.front+i/frames)%1;
        const {group}=teamScene(s,s.now+i/45,front,slots);
        assert.equal(group.length,n+7);
        const next=teamCamera(group,camera,1/45);
        allInFrame(group,next);
        if(camera){
          assert.ok(Math.abs(next.scale-camera.scale)<.01);
          const a=group[0],ds=next.scale-camera.scale;
          assert.ok(Math.hypot(next.x-camera.x+a.x*ds,next.y-camera.y+a.y*ds)<4);
        }
        camera=next;sum+=next.scale;
      }
      zoom.push(sum/(frames+1));
    }
    assert.ok(zoom[0]>1 && zoom.every((z,i)=>!i||z<zoom[i-1]));
  });

  test(shape+' · 牵手、龙轿、跑车、起飞、变大及水枪按实际动作取景',()=>{
    const g=game(shape,9,['天鹅之梦','送你花花','墨镜','闪耀星辰','鲜花','棒棒糖','抖音','爱你呦']);
    const slots=new Map();
    let camera;
    const seen=new Set();
    for(let i=0;i<200;i++){
      g.tick(.04);
      const s=snapshot(g);
      const {group}=teamScene(s,s.now,s.front,slots);
      for(const a of group)if(a.feature)seen.add(a.feature);
      camera=teamCamera(group,camera,.04);
      allInFrame(group,camera);
    }
    assert.deepEqual(seen,new Set(['hug','emperor','tycoon']));
  });
}

test('全员长昵称沿弯道和直道移动，名牌不进入提示区、礼物板或手机裁切区',()=>{
  const {left,right,top,bottom}=teamFrame;
  const g=game('square',LIMIT);
  g.tick(8);
  const s=snapshot(g),slots=new Map();
  for(const front of [0,.08,.28,.53,.67,.94]){
    const scene=teamScene(s,s.now,front,slots);
    const camera=teamCamera(scene.group);
    let scale=camera.scale,count=0;
    const stack=[];
    const c=new Proxy({
      save(){stack.push(scale);},restore(){scale=stack.pop();},
      scale(n){scale*=n;},
      measureText(value){return {width:value.length*12};},
      roundRect(x,y,w,h){
        assert.ok(camera.x+x*scale>=left-1e-6 && camera.x+(x+w)*scale<=right+1e-6);
        assert.ok(camera.y+y*scale>=top-1e-6 && camera.y+(y+h)*scale<=bottom+1e-6);
        count++;
      }
    },{get:(o,k)=>o[k]??(()=>{})});
    drawTeam(c,s,s.now,scene,()=>{},camera);
    assert.equal(count,LIMIT+7);
    assert.equal(stack.length,0);
  }
});
