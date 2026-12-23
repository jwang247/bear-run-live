import test from 'node:test';
import assert from 'node:assert/strict';
import {LobbyGame,WARMUP} from './lobby.mjs';
import {LAP,RACE_LAPS} from './gameplay/game.mjs';
import {runningOrder} from './gameplay/field.mjs';
import {teamScene,raceFrame} from './gameplay/paint.mjs';
import {drawRaceLanes,drawNitro,drawPeels} from './gameplay/race-effects.mjs';
import {laneStatus} from './gameplay/track-hud.mjs';

// Record geometric operations, including all control points in a curve.
// Invalid coordinates on the old banana path were silent on real canvases.
function pen(){
  const calls=[],paints=new Set();
  let depth=0;
  return new Proxy({
    calls,paints,get depth(){return depth;},globalAlpha:1,
    save(){depth++;},restore(){assert.ok(--depth>=0);},
    stroke(){paints.add(this.strokeStyle);},fill(){paints.add(this.fillStyle);},
  },{get(target,key){
    return target[key]??((...args)=>{
      for(const n of args)if(typeof n==='number')assert.ok(Number.isFinite(n),String(key));
      calls.push(key);
    });
  }});
}
function match(shape){
  const g=new LobbyGame({preview:true,runningOrder});
  g.trackShape=shape;
  for(const gift of ['墨镜','闪耀星辰','玫瑰','抖音','鲜花']){
    assert.ok(g.dispatch({type:'gift',uid:gift,name:gift,gift}).ok);
  }
  return g;
}
for(const shape of ['oval','square']){
  test(shape+' 两队特效分道绘制，热身不播放，追踪受击目标，恢复常速后不再绘制',()=>{
    const g=match(shape);
    const frame=()=>({...g.snapshot(),source:{connected:true}});
    const before=pen();
    drawRaceLanes(before,frame(),0);
    assert.equal(before.calls.length,0);
    g.tick(WARMUP);
    g.tick(.14);
    const s=raceFrame(frame(),g.now+.06);
    const {group,jets}=teamScene(s,s.now,s.front,new Map());
    assert.equal(jets.length,1);
    assert.ok(jets[0].targets.length>0&&jets[0].targets.every(q=>q.p.camp==='yi'));
    const c=pen();
    drawRaceLanes(c,s,s.now);
    assert.equal(c.calls.filter(k=>k==='clip').length,4);
    assert.ok(c.paints.has('#e79421')&&c.paints.has('#653be8'));
    assert.ok(c.paints.has('#39c7f4bd')&&c.paints.has('#ffed77'));
    assert.equal(c.depth,0);
    for(const a of group)drawNitro(c,a,s.now);
    assert.ok(c.paints.has('#46cef6'));
    const draw=[];
    drawPeels(c,s,group,s.now,(_,kind,x,y,size)=>draw.push({kind,x,y,size}));
    assert.equal(draw.length,1);
    assert.equal(draw[0].kind,'banana');
    assert.ok(draw[0].size>24);
    assert.equal(c.depth,0);
    g.tick(61);
    const after=pen();
    drawRaceLanes(after,frame(),g.now);
    assert.equal(after.calls.length,0);
    g.tick((RACE_LAPS-5)*LAP-g.elapsed);
    drawRaceLanes(after,frame(),g.now);
    assert.ok(after.calls.length>0);
    assert.equal(after.depth,0);
    assert.equal(after.paints.has('#653be8'),false);
  });
}

test('灯带使用队伍而非个人的时钟，短时标记优先于长时间状态',()=>{
  const a={theme:'emperor',ride:59.6};
  assert.equal(laneStatus(a,1),'龙轿↑60秒');
  a.theme='tycoon';
  assert.equal(laneStatus(a,1),'跑车↑60秒');
  a.banana=2;a.water=4.1;
  assert.equal(laneStatus(a,1),'水枪↓5秒');
  a.water=0;
  assert.equal(laneStatus(a,1),'香蕉↓2秒');
  a.nitro=3.1;
  assert.equal(laneStatus(a,1),'香蕉↓2秒');
  assert.equal(laneStatus(a,1.3),'氮气↑4秒');
  assert.equal(laneStatus({},20),'');
});
