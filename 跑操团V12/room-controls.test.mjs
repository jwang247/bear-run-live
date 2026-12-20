import test from 'node:test';
import assert from 'node:assert/strict';
import {createStage} from './stage-feed.mjs';
import {RunAudio} from './gameplay/sound.mjs';
import {LobbyGame} from './lobby.mjs';

for(const preview of [true,false])test('Activity controls are local, versioned and preview-only · '+preview,async()=>{
  const stage=createStage({preview});
  await new Promise(done=>stage.server.listen(0,'127.0.0.1',done));
  try{
    const uri='http://127.0.0.1:'+stage.server.address().port,g=stage.interactions.game;
    const send=async(kind,value,serial=g.lobby.activity.serial,origin=uri)=>{
      const r=await fetch(uri+'/room',{method:'POST',headers:{origin,'content-type':'application/json'},
        body:JSON.stringify({round:g.round,phase:g.phase,kind,value,serial})});
      return {status:r.status,data:await r.json()};
    };
    const old=g.lobby.activity.serial;
    assert.equal((await send('switch','balloon',old,'https://example.com')).status,403);
    assert.equal((await send('switch','__proto__')).status,409);
    if(!preview){
      for(const k of ['hide','pillow','balloon'])assert.equal((await send('switch',k)).status,409);
      assert.equal((await send('play','yi')).status,409);
      assert.equal(g.lobby.activity.serial,old);
      return;
    }
    await send('like');
    await send('beach');
    assert.equal((await send('switch','balloon')).status,200);
    assert.equal((await send('play','rescue',old)).status,409);
    assert.equal((await send('play','__proto__')).status,409);
    assert.equal((await send('play','constructor')).status,409);
    assert.equal((await send('play','higher')).status,200);
    assert.equal(g.lobby.activity.balloons,6);
    for(let i=0;i<6;i++)await send('play','rescue');
    assert.equal(g.lobby.activity.done,true);
    await send('switch','hide');
    const s=g.lobby.activity.spot;
    await send('play',s);
    const first=g.lobby.activity.winner;
    assert.ok(first);
    assert.equal((await send('play',s)).data.ignored,'activity_finished');
    assert.equal(g.lobby.activity.winner,first);
    await send('switch','pillow');
    await Promise.all([send('play','yi'),send('play','bu'),send('play','yi')]);
    assert.deepEqual(g.lobby.activity.score,{yi:1,bu:1});
    assert.equal(g.players.length,0);
    await send('heart');
    assert.equal(g.players.length,1);
    assert.equal(g.lobby.riderTimes[g.players[0].id],0);
    assert.equal(g.lobby.likes,500);assert.equal(g.lobby.venueVotes.beach,1);
    const status=await (await fetch(uri+'/status')).json();
    assert.equal(status.commentary.used,0);assert.equal(status.encoder,null);
    assert.doesNotMatch(JSON.stringify(status.room),/试玩队员|probe|winner|spot/);
    for(const name of ['activities','room-play','room-hide','room-rides']){
      const res=await fetch(uri+'/'+name+'.mjs');
      assert.equal(res.status,200);await res.text();
    }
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