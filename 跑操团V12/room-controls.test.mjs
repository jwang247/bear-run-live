import test from 'node:test';
import assert from 'node:assert/strict';
import {createStage} from './stage-feed.mjs';
import {RunAudio} from './gameplay/sound.mjs';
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
    assert.equal(g.lobby.activity,null);
    assert.equal(g.riders,null);
    assert.equal((await send('switch','balloon',1,'https://example.com')).status,403);
    for(const [kind,value] of [['switch','balloon'],['switch','hide'],['switch','pillow'],['play','rescue'],['play','yi'],['total',7000],['like'],['beach']]){
      assert.equal((await send(kind,value)).status,409);
    }
    const status=await (await fetch(uri+'/status')).json();
    assert.equal(status.commentary.used,0);assert.equal(status.encoder,null);
    assert.equal(status.room.trackOnly,true);
    assert.equal(g.snapshot().lobby.activity,null);
    assert.equal(g.players.length,0);
    assert.equal((await send('signup')).status,409);
    assert.equal(g.players.length,0);
    assert.equal((await send('heart')).status,preview?200:409);
    assert.equal(g.players.length,preview?1:0);
    assert.doesNotMatch(JSON.stringify(status.room),/balloon|pillow|riderTimes|likes|venueVotes/);
  }finally{await stage.stop();}
});

test('Paused jump ignored. Sound effects cross each impact once and never replay on fresh snapshots.',()=>{
  const g=new LobbyGame({preview:true,demo:false});
  g.paused=true;assert.equal(g.jumpOnce().ignored,'jump_unavailable');g.paused=false;
  const r=g.lobby,calls=[];
  const audio={play(...args){calls.push(args);}};
  const step=()=>RunAudio.prototype.roomEffects.call(audio,r,r.time+.02);
  g.activities.start(r,0,'pillow');step();calls.length=0;g.tick(.05);
  g.dispatch({type:'chat',name:'小熊',text:'一二'});step();step();
  assert.equal(calls.filter(c=>c[1]==='shaker').length,1);
  g.tick(.45);step();step();
  assert.equal(calls.filter(c=>c[1]==='bonk').length,1);
  g.tick(.55);step();
  assert.equal(calls.filter(c=>c[1]==='bonk').length,1);
});