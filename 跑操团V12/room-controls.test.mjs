import test from 'node:test';
import assert from 'node:assert/strict';
import {createStage} from './stage-feed.mjs';
import {JUMP_SECONDS} from './gameplay/game.mjs';
import {LobbyGame} from './lobby.mjs';

for(const preview of [true,false])test('仅操场模式拒绝旧房间命令和模拟点赞 · '+preview,async()=>{
  const stage=createStage({preview});
  await new Promise(done=>stage.server.listen(0,'127.0.0.1',done));
  try{
    const uri='http://127.0.0.1:'+stage.server.address().port,g=stage.interactions.game;
    const send=async(kind,value,serial=1,origin=uri)=>{
      const r=await fetch(uri+'/room',{method:'POST',headers:{origin,'content-type':'application/json'},
        body:JSON.stringify({round:g.round,phase:g.phase,kind,value,serial})});
      return {status:r.status,data:await r.json()};
    };
    assert.equal(g.trackOnly,true);
    assert.equal(g.phase,'lobby');
    assert.equal((await send('switch','balloon',1,'https://example.com')).status,403);
    for(const [kind,value] of [['switch','balloon'],['switch','hide'],['switch','pillow'],['play','rescue'],['play','yi'],['total',7000],['like'],['beach']]){
      assert.equal((await send(kind,value)).status,409);
    }
    const status=await (await fetch(uri+'/status')).json();
    assert.equal(status.commentary.used,0);assert.equal(status.encoder,null);
    assert.equal(status.room.trackOnly,true);
    assert.deepEqual(Object.keys(g.snapshot().lobby).sort(),['hop','remaining','time']);
    assert.equal(g.players.length,0);
    assert.equal((await send('signup')).status,409);
    assert.equal(g.players.length,0);
    assert.equal((await send('heart')).status,preview?200:409);
    assert.equal(g.players.length,preview?1:0);
    assert.equal((await send('generic')).status,preview?200:409);
    assert.equal(g.players.length,preview?2:0);
    if(preview){
      assert.equal(stage.interactions.summary().lastAction.action,'纸飞机');
      assert.equal(stage.interactions.summary().hearts.received,1);
    }
    assert.doesNotMatch(JSON.stringify(status.room),/balloon|pillow|riderTimes|likes|venueVotes/);
  }finally{await stage.stop();}
});

test('暂停不响应热身跳，落地前不重复触发，热身不占跑操时间',()=>{
  const g=new LobbyGame({preview:true});
  g.host.control('pause');
  assert.equal(g.jumpOnce().ignored,'jump_unavailable');
  assert.equal(g.lobby.hop,null);
  g.host.open();
  assert.equal(g.jumpOnce().ok,true);
  const first=g.lobby.hop;
  g.tick(JUMP_SECONDS/2);
  assert.equal(g.jumpOnce().ignored,'jump_busy');
  assert.equal(g.lobby.hop,first);
  g.tick(JUMP_SECONDS/2);
  assert.equal(g.lobby.hop,null);
  assert.equal(g.elapsed,0);
  assert.equal(g.phase,'lobby');
});
