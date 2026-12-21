import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LobbyGame,WARMUP} from './lobby.mjs';
import {ROUND,PHOTO} from './gameplay/game.mjs';
import {createInteractions} from './events.mjs';
import {createDirector,unattendedMs} from './director.mjs';

test('精确热身一分钟，未主持或暂停不走秒，恢复后只走剩余时间',()=>{
  const g=new LobbyGame();
  assert.equal(WARMUP,60);
  g.tick(3600);
  assert.equal(g.host.ready,false);
  assert.deepEqual(g.snapshot().lobby,{time:0,remaining:60,hop:null});
  assert.equal(g.host.control('depart').ok,false);
  g.host.open();
  for(const invalid of [NaN,Infinity,-1,0])g.tick(invalid);
  g.tick(59.875);
  const waiting=g.snapshot().lobby;
  assert.deepEqual(waiting,{time:59.875,remaining:.125,hop:null});
  g.host.pause();g.tick(3600);
  assert.deepEqual(g.snapshot().lobby,waiting);
  assert.equal(g.host.control('depart').ok,false);
  g.host.open();g.tick(.125);
  assert.equal(g.phase,'race');
  assert.equal(g.snapshot().lobby,null);
  assert.equal(g.elapsed,0);
  assert.equal(g.host.control('depart').ok,false);
  assert.equal(g.feed.filter(e=>e.sound==='whistle').length,1);
});

test('两轮各自倒计时，手动提前发令不留下旧定时器，合影满八秒才重新计时',()=>{
  const g=new LobbyGame({preview:true});
  g.tick(53);
  assert.ok(g.host.control('depart').ok);
  g.tick(7);assert.equal(g.elapsed,7);
  g.tick(ROUND-7);
  assert.equal(g.phase,'photo');
  assert.equal(g.snapshot().lobby,null);
  g.tick(PHOTO-.125);assert.equal(g.phase,'photo');
  g.tick(.125);assert.equal(g.round,2);
  assert.deepEqual(g.snapshot().lobby,{time:0,remaining:WARMUP,hop:null});
  for(let i=0;i<599;i++)g.tick(.1);
  assert.ok(Math.abs(g.snapshot().lobby.remaining-.1)<1e-8);
  g.tick(.1);
  assert.equal(g.phase,'race');
  assert.equal(g.elapsed,0);
});

test('长时间跳帧停在发令或下一场起跑线，最后一刻生效的礼物仍完整保留',()=>{
  const g=new LobbyGame({preview:true});
  g.tick(WARMUP-.01);
  assert.ok(g.dispatch({type:'gift',gift:'闪耀星辰',name:'队员'}).ok);
  g.tick(3600);
  assert.equal(g.phase,'race');
  assert.equal(g.now,0);
  assert.equal(g.distance,0);
  assert.equal(g.effects.find(e=>e.kind==='tycoon').until-g.now,60);
  g.tick(3600);
  assert.equal(g.round,2);
  assert.equal(g.phase,'lobby');
  assert.equal(g.lobby.remaining,WARMUP);
  assert.equal(g.players.length,0);
});

function liveFixture(t){
  let now=0;
  const clock=()=>now,interactions=createInteractions(clock);
  const g=interactions.game;
  const director=createDirector({interactions,clock,output:()=>true,clear(){}});
  t.after(()=>director.close());
  const command=action=>director.command({action,phase:g.phase,round:g.round});
  const signal=connected=>director.heartbeatUpdate({connected});
  const step=seconds=>{
    now+=seconds*1000;
    signal(true);
    g.tick(seconds);
  };
  signal(true);
  assert.ok(command('open').ok);
  return {g,director,command,signal,step};
}

test('断线和关闭主持冻结倒计时，面板恢复不自动授权',t=>{
  const {g,signal,step,command}=liveFixture(t);
  for(let i=0;i<59;i++)step(1);
  signal(false);
  assert.equal(g.host.reason,'offline');
  step(1);
  assert.equal(g.host.ready,false);
  assert.equal(g.lobby.remaining,1);
  assert.ok(command('open').ok);
  step(.5);assert.equal(g.lobby.remaining,.5);
  assert.ok(command('close').ok);
  step(1);assert.equal(g.lobby.remaining,.5);
  assert.equal(command('open').reason,'closed');
});

test('倒计时开跑不续期，面板心跳不断也必须按原主持期限暂停',t=>{
  const {g,director,step}=liveFixture(t);
  const before=director.status().manualActions;
  for(let i=0;i<WARMUP;i++)step(1);
  assert.equal(g.phase,'race');
  assert.equal(director.status().untilPauseMs,unattendedMs-WARMUP*1000);
  for(let i=WARMUP;i<unattendedMs/1000;i++)step(1);
  assert.equal(director.status().manualActions,before);
  assert.equal(g.host.reason,'unattended');
  assert.equal(g.paused,true);
  const elapsed=g.elapsed;
  step(1);
  assert.equal(g.elapsed,elapsed);
});
