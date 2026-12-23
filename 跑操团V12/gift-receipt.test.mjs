import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createInteractions} from './events.mjs';
import {ROUND,PHOTO,LIMIT,gifts} from './gameplay/game.mjs';

function desk(){
  const api=createInteractions(()=>0,null,undefined,true);
  api.heartbeatUpdate({connected:true});
  const g=api.game;
  function give(gift,name='小雨',count=1){
    const before=g.host.seq;
    const result=api.event({type:'gift',name,gift,count});
    assert.equal(result.status,200);
    return g.host.seq===before?null:g.host.recent[0].text;
  }
  return {g,give};
}

test('候跑时登记动作，后续互斥动作替换前一个，不承诺起跑时都会播放',()=>{
  const {g,give}=desk();
  assert.match(give('墨镜'),/已入队，皇帝驾到已登记，本队加速/);
  assert.match(give('闪耀星辰'),/豪华跑车已登记，本队加速/);
  assert.doesNotMatch(g.host.current.text,/起跑时|出发时|秒/);
  g.tick(g.lobby.remaining);
  assert.deepEqual(g.effects.map(e=>e.kind),['tycoon']);
  assert.equal(g.players.length,1);
});

test('距终点超过两秒时团队效果立即生效，不排到下一场',()=>{
  for(const gift of ['墨镜','闪耀星辰','鲜花','抖音','玫瑰']){
    const {g,give}=desk();
    g.tick(g.lobby.remaining);g.tick(ROUND-2.5);
    const text=give(gift);
    assert.match(text,['抖音','玫瑰'].includes(gift)?/对方减速/:/本队加速/);
    assert.equal(g.pending.length,0);
    assert.equal(g.players.length,1);
  }
});

test('下场同一人只有一个排位，两份动作分别登记，重放按顺序替换',()=>{
  const {g,give}=desk();
  g.tick(g.lobby.remaining);g.tick(ROUND-2);
  for(const gift of ['墨镜','闪耀星辰']){
    const text=give(gift);
    assert.equal(text,null);
  }
  assert.equal(g.nextInfo().nextSeats,1);
  g.tick(2+PHOTO);g.tick(g.lobby.remaining);
  assert.deepEqual(g.effects.map(e=>e.kind),['tycoon']);
});

test('领队、牵手都是可接替的位置，连送数只表示收到的数量',()=>{
  for(const [gift,key] of [['加油鸭','leader'],['天鹅之梦','yiMate'],['送你花花','buMate']]){
    const {g,give}=desk();
    assert.match(give(gift),/已登记，位置可被接替/);
    g.tick(g.lobby.remaining);
    const first=give(gift,'小雨',5);
    assert.ok(first.includes('收到'+gift+' ×5'));
    assert.match(first,/位置可被接替/);
    give(gift,'小雪');
    assert.equal(g[key],g.players[1].id);
    assert.match(g.host.current.text,/位置可被接替/);
    g.tick(ROUND);
    assert.equal(give(gift),null);
  }
});

test('公主抱没有同派空闲观众时使用临时搭档，不占队长牵手位置',()=>{
  const {g,give}=desk();
  g.tick(g.lobby.remaining);
  give('爱你呦');
  const partner=-1000-g.players[0].id;
  assert.equal(g.effects[0].partner,partner);
  give('小心心','小风');
  give('爱你呦');
  assert.equal(g.effects[0].partner,partner);
  give('天鹅之梦','小雪');
  assert.equal(g.effects[0].partner,partner);
  assert.equal(g.yiMate,g.players[2].id);
  assert.match(g.host.current.text,/公主抱，冲突时后者优先/);
});

test('满额边界的重复礼物保留一个席位，不出现昵称、排位或自动回执',()=>{
  const {g,give}=desk();
  g.tick(g.lobby.remaining);g.tick(ROUND);
  for(let n=1;n<LIMIT;n++)give('小心心','小熊'+n);
  for(const {gift} of gifts){
    const text=give(gift,'小🌦️雨天的跑步爱好者');
    assert.equal(text,null);
    assert.equal(g.nextInfo().nextSeats,LIMIT);
    assert.equal(g.host.current,null);
  }
});
