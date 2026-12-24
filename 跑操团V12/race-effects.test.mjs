import test from 'node:test';
import assert from 'node:assert/strict';
import {LobbyGame,WARMUP} from './lobby.mjs';
import {LAP,RACE_LAPS} from './gameplay/game.mjs';
import {BANANA_FLIGHT,teamRules} from './gameplay/race-course.mjs';
import {runningOrder,isOnCampTrack} from './gameplay/field.mjs';
import {teamScene,raceFrame} from './gameplay/paint.mjs';
import {drawRaceLanes,drawNitro,drawPeels,drawPowerTrails} from './gameplay/race-effects.mjs';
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
  test(shape+' 美熊计前摇保持原样，定身时爱心只在受击道原地跳动，滑倒时暂停',()=>{
    for(const camp of ['yi','bu']){
      const s={trackShape:shape,camps:{yi:{},bu:{}}};
      const side=s.camps[camp];
      const {seconds,windup}=teamRules.magic;
      Object.assign(side,{magic:seconds,magicWindup:windup,meters:100});
      const frame=t=>{
        const c=pen(),points=[],scales=[];
        c.translate=(x,y)=>points.push({x,y});
        c.scale=(x,y)=>scales.push({x,y});
        drawRaceLanes(c,s,t);
        assert.equal(c.depth,0);
        return {c,points,scales};
      };
      assert.equal(frame(0).c.calls.length,0);
      side.magicWindup=0;
      const start=frame(windup),next=frame(windup+.2);
      assert.equal(start.c.calls.filter(op=>op==='clip').length,2);
      assert.ok(start.c.paints.has('#ff396f'));
      assert.ok(start.points.length>0);
      assert.deepEqual(next.points,start.points);
      assert.notDeepEqual(next.scales,start.scales);
      for(const {x,y} of start.points)assert.ok(isOnCampTrack(x,y,shape,camp));
      Object.assign(side,{nitro:5,water:3,ride:20,theme:'tycoon'});
      const charmed=frame(1).c;
      assert.ok(!charmed.paints.has('#653be8')&&!charmed.paints.has('#15ecd9')&&!charmed.paints.has('#39c7f4bd'));
      side.banana=1;
      const down=frame(1).c;
      assert.ok(down.paints.has('#ffed77')&&!down.paints.has('#ff396f'));
      side.banana=0;side.magic=0;
      const after=frame(2).c;
      assert.ok(after.paints.has('#653be8')&&after.paints.has('#15ecd9')&&!after.paints.has('#ff396f'));
    }
  });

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
    assert.ok(c.paints.has('#39c7f4bd')&&!c.paints.has('#ffed77'));
    assert.equal(c.depth,0);
    for(const a of group)drawNitro(c,a,s.now);
    assert.ok(c.paints.has('#46cef6'));
    const draw=[];
    drawPeels(c,s,group,s.now,(_,kind,x,y,size)=>draw.push({kind,x,y,size}));
    assert.equal(draw.length,1);
    assert.equal(draw[0].kind,'banana');
    assert.ok(draw[0].size>24);
    assert.equal(c.depth,0);
    const hit=raceFrame(frame(),BANANA_FLIGHT),road=pen();
    drawRaceLanes(road,hit,hit.now);
    assert.ok(road.paints.has('#39c7f4bd')&&road.paints.has('#ffed77'));
    assert.equal(road.depth,0);
    g.tick(teamRules.tycoon.seconds+teamRules.rose.seconds+.1);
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

test('美熊计前摇保留氮气和车尾喷焰，看呆时收起，恢复前进立即重新显示',()=>{
  const {seconds,windup}=teamRules.magic;
  const s={trackShape:'oval',camps:{bu:{nitro:5,magic:seconds,magicWindup:windup}}};
  const a={charmed:false,p:{camp:'bu',lane:1.75,row:0,nitroUntil:5},pose:'run',x:270,y:180,size:35};
  const draw=()=>{
    const c=pen();
    drawPowerTrails(c,s,[a],0,1);
    drawNitro(c,a,1);
    assert.equal(c.depth,0);
    return c;
  };
  const before=draw();
  assert.ok(before.paints.has('#46cef6')&&before.paints.has('#97fff5'));
  a.charmed=true;s.camps.bu.magicWindup=0;
  assert.equal(draw().calls.length,0);
  a.charmed=false;s.camps.bu.magic=0;
  const after=draw();
  assert.ok(after.paints.has('#46cef6')&&after.paints.has('#97fff5'));
});

test('香蕉命中才滑倒，全队停步同时保留牵手和两种坐骑，站起后恢复氮气',()=>{
  const g=new LobbyGame({preview:true,runningOrder});
  g.tick(WARMUP);
  const send=(uid,gift,camp)=>{
    g.camps.pick(uid,camp);
    assert.ok(g.dispatch({type:'gift',uid,name:uid,gift}).ok);
  };
  for(const gift of ['送你花花','闪耀星辰','鲜花','墨镜'])send(gift,gift,'bu');
  for(let i=0;i<7;i++)send('观众'+i,'小心心','bu');
  g.tick(2);
  send('投手','玫瑰','yi');
  const start={...g.snapshot(),source:{connected:true}},slots=new Map();
  const frame=dt=>{
    const s=raceFrame(start,start.now+dt);
    const {group}=teamScene(s,s.now,s.front,slots);
    const team=group.filter(a=>a.p.camp==='bu');
    assert.ok(group.filter(a=>a.p.camp==='yi').every(a=>a.pose==='run'));
    const wake=pen(),icons=[];
    drawPowerTrails(wake,s,group,s.front,s.now);
    for(const a of team)drawNitro(wake,a,s.now);
    drawPeels(pen(),s,group,s.now,(_,kind)=>icons.push(kind));
    return {team,wake,icons};
  };
  const before=frame(BANANA_FLIGHT-.01);
  assert.ok(before.team.every(a=>a.pose==='run'));
  assert.ok(before.wake.paints.has('#46cef6'));
  const hit=BANANA_FLIGHT,stand=hit+teamRules.rose.seconds;
  const landed=frame(hit);
  assert.equal(landed.team.filter(a=>a.pose==='slip').length,5);
  for(const dt of [hit+.55,stand-.05]){
    const {team,wake,icons}=frame(dt);
    assert.deepEqual(icons,['banana']);
    assert.equal(wake.calls.length,0);
    assert.equal(team.filter(a=>a.p.mate && a.pose==='stand').length,2);
    assert.deepEqual(team.filter(a=>a.feature).map(a=>a.feature).sort(),['emperor','tycoon']);
    for(const [i,a] of team.entries()){
      assert.ok(['slip','stand'].includes(a.pose) && a.boostAngle==null && a.strideTime==null);
      assert.ok(Math.abs(a.stoppedAt-(start.now+hit))<1e-8);
      assert.ok(Math.abs(a.progress-(dt-hit)/teamRules.rose.seconds)<1e-8);
      assert.ok(Math.hypot(a.x-landed.team[i].x,a.y-landed.team[i].y)<1e-6);
    }
  }
  const after=frame(stand+.01);
  assert.deepEqual(after.icons,[]);
  assert.ok(after.team.every(a=>a.pose==='run' && a.stoppedAt==null));
  assert.ok(after.wake.paints.has('#46cef6'));
});

test('座驾只剩一帧时被绊倒，下一份快照前不会闪退或反复挤开邻座',()=>{
  const g=new LobbyGame({preview:true,runningOrder});
  g.tick(WARMUP);
  g.camps.pick('b','bu');
  g.dispatch({type:'gift',uid:'b',name:'小熊',gift:'墨镜'});
  g.tick(teamRules.emperor.seconds-BANANA_FLIGHT-.01);
  g.camps.pick('a','yi');
  g.dispatch({type:'gift',uid:'a',name:'小鹿',gift:'玫瑰'});
  g.tick(BANANA_FLIGHT+.06);
  const start={...g.snapshot(),source:{connected:true}};
  const until=start.effects.find(e=>e.kind==='emperor').until;
  for(const dt of [0,.04,.08]){
    const s=raceFrame(start,start.now+dt);
    const {group}=teamScene(s,s.now,s.front,new Map());
    assert.equal(group.find(a=>a.p.name==='小熊').feature,'emperor');
    assert.ok(Math.abs(s.entrances[0].until-s.now-s.camps.bu.ride)<1e-8);
  }
  assert.equal(start.effects.find(e=>e.kind==='emperor').until,until);
});

test('灯带使用队伍而非个人的时钟，短时标记优先于长时间状态',()=>{
  const a={theme:'emperor',ride:59.6};
  assert.equal(laneStatus(a,1),'龙轿↑60秒');
  a.theme='tycoon';
  assert.equal(laneStatus(a,1),'跑车↑60秒');
  a.water=4.1;
  assert.equal(laneStatus(a,1),'水枪↓5秒');
  a.banana=teamRules.rose.seconds;
  assert.equal(laneStatus(a,1),'滑倒停步');
  a.water=0;
  a.nitro=3.1;
  assert.equal(laneStatus(a,1.3),'滑倒停步');
  a.banana=0;
  assert.equal(laneStatus(a,1.3),'氮气↑4秒');
  assert.equal(laneStatus({},20),'');
});
