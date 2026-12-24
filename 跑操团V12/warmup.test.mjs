import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LobbyGame,WARMUP} from './lobby.mjs';
import {ROUND,PHOTO} from './gameplay/game.mjs';
import {createInteractions} from './events.mjs';
import {createDirector} from './director.mjs';

test('精确热身三十秒，未启动或暂停不走秒，恢复后只走剩余时间',()=>{
  const g=new LobbyGame();
  assert.equal(WARMUP,30);
  g.tick(3600);
  assert.equal(g.host.ready,false);
  assert.deepEqual(g.snapshot().lobby,{time:0,remaining:30,hop:null});
  assert.equal(g.host.control('depart').ok,false);
  g.host.open();
  for(const invalid of [NaN,Infinity,-1,0])g.tick(invalid);
  g.tick(29.875);
  const waiting=g.snapshot().lobby;
  assert.deepEqual(waiting,{time:29.875,remaining:.125,hop:null});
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

test('无人加速每轮跑满十二分钟，合影满八秒后开始下一轮热身',()=>{
  const g=new LobbyGame({preview:true});
  assert.equal(ROUND,720);assert.equal(PHOTO,8);
  g.tick(WARMUP-1);
  assert.equal(g.host.control('depart').ok,false);
  g.tick(1);
  g.tick(7);assert.equal(g.elapsed,7);
  g.tick(ROUND-120-7);
  assert.equal(g.phase,'race');
  assert.equal(ROUND-g.elapsed,120);
  assert.equal(g.nextInfo().giftWindow,'now');
  g.tick(117.875);
  assert.equal(g.nextInfo().giftWindow,'mixed');
  g.tick(.125);
  assert.equal(g.nextInfo().giftWindow,'next');
  g.tick(1.875);
  assert.equal(g.phase,'race');
  g.tick(.125);
  assert.equal(g.phase,'photo');
  assert.equal(g.snapshot().lobby,null);
  g.tick(PHOTO-.125);assert.equal(g.phase,'photo');
  g.tick(.125);assert.equal(g.round,2);
  assert.deepEqual(g.snapshot().lobby,{time:0,remaining:WARMUP,hop:null});
  for(let i=0;i<299;i++)g.tick(.1);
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

test('断线时热身、比赛、合影和下一轮都继续，手动关闭冻结倒计时',t=>{
  const {g,director,signal,step,command}=liveFixture(t);
  for(let i=0;i<WARMUP-1;i++)step(1);
  signal(false);
  assert.ok(g.host.ready && director.status().reconnecting);
  g.tick(1);assert.equal(g.phase,'race');
  g.tick(ROUND);assert.equal(g.phase,'photo');
  g.tick(PHOTO);assert.equal(g.phase,'lobby');
  assert.equal(g.round,2);
  step(1);assert.ok(!director.status().available);
  step(1);assert.ok(director.status().available);
  assert.ok(command('close').ok);
  step(1);assert.equal(g.lobby.remaining,WARMUP-2);
  assert.equal(command('open').reason,'closed');
});

test('连续八小时没有人工操作也按场次循环，真实互动计数始终为零',t=>{
  const {g,director,step}=liveFixture(t);
  const period=WARMUP+ROUND+PHOTO;
  for(let i=1;i<=8*3600;i++){
    step(1);
    const second=i%period;
    assert.equal(g.round,1+Math.floor(i/period));
    assert.equal(g.phase,second<WARMUP?'lobby':second<WARMUP+ROUND?'race':'photo');
    assert.equal(g.host.ready,true);
    assert.equal(g.players.length+g.pending.length,0);
    assert.equal(g.host.gifts,false);
  }
  assert.equal(director.status().breaks,0);
});
