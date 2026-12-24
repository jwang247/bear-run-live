import test from 'node:test';
import assert from 'node:assert/strict';
import {createStage} from './stage-feed.mjs';
import {JUMP_SECONDS,teamRules} from './gameplay/game.mjs';
import {BANANA_FLIGHT} from './gameplay/race-course.mjs';
import {LobbyGame} from './lobby.mjs';

const raceGifts={glasses:'墨镜',tycoon:'闪耀星辰',rose:'玫瑰',water:'抖音',popper:'鲜花',magic:'爱你呦'};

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
    if(!preview){
      for(const kind of Object.keys(raceGifts))assert.equal((await send(kind)).status,409);
      assert.equal(g.players.length,0);
    }
    assert.doesNotMatch(JSON.stringify(status.room),/balloon|pillow|riderTimes|likes|venueVotes/);
  }finally{await stage.stop();}
});

test('试玩竞速礼物走正常事件链，六人分队且不赠票，续送不换人',async t=>{
  const stage=createStage({preview:true});
  t.after(()=>stage.stop());
  await new Promise(done=>stage.server.listen(0,'127.0.0.1',done));
  const origin='http://127.0.0.1:'+stage.server.address().port,g=stage.interactions.game;
  const send=async(kind,patch={})=>{
    const r=await fetch(origin+'/room',{method:'POST',headers:{origin,'content-type':'application/json'},
      body:JSON.stringify({kind,phase:g.phase,round:g.round,...patch})});
    return r.json();
  };
  const page=await (await fetch(origin)).text();
  assert.match(page,/id="raceTrials"[^>]* hidden>/);
  const viewers=[];
  for(const [kind,gift] of Object.entries(raceGifts)){
    assert.match(page,new RegExp('data-room="'+kind+'"[^>]* hidden>模拟'+gift+'<'));
    const result=await send(kind,{gift:'小心心',name:'不应替换',count:20});
    assert.deepEqual(result.action,{type:'gift',action:gift,count:1,queued:false});
    const {name,camp}=result.trialRunner;
    assert.notEqual(name,'不应替换');
    assert.equal(g.players.find(p=>p.name===name).camp,camp);
    viewers.push(result.trialRunner);
  }
  assert.equal(new Set(viewers.map(v=>v.name)).size,6);
  assert.deepEqual(viewers.map(v=>v.camp),['yi','bu','yi','bu','yi','bu']);
  assert.equal(stage.interactions.summary().interaction.gifts,6);
  const {yi,bu}=g.camps.snapshot();
  assert.equal(yi.votes+bu.votes,0);
  assert.equal(yi.theme,'emperor');assert.equal(bu.theme,'tycoon');
  assert.equal(yi.water,teamRules.water.seconds);assert.equal(bu.banana,0);
  assert.deepEqual(bu.bananaHits,[BANANA_FLIGHT]);
  assert.equal(yi.nitro,teamRules.popper.seconds);assert.equal(bu.nitro,0);
  g.tick(g.lobby.remaining);g.tick(1);
  assert.ok(Math.abs(g.course.bu.banana-(teamRules.rose.seconds+BANANA_FLIGHT-1))<1e-8);
  assert.equal((await send('rose',{phase:'lobby'})).reason,'stale');
  assert.deepEqual((await send('popper')).trialRunner,viewers[4]);
  assert.equal(g.players.length,6);
  const charmed=teamRules.magic.seconds+teamRules.magic.windup-1;
  assert.equal(g.course.yi.magic,charmed);
  assert.equal(g.course.yi.nitro,2*teamRules.popper.seconds-teamRules.magic.windup);
  g.tick(charmed+1);
  assert.equal(g.course.yi.magic,0);
  assert.equal(g.course.yi.nitro,2*teamRules.popper.seconds-teamRules.magic.windup-1);
  g.host.gifts=false;
  assert.equal((await send('popper')).ok,false);
  g.host.gifts=true;
  g.tick(g.remaining-1);
  assert.equal((await send('glasses')).action.queued,true);
  assert.equal(g.waitingList().size,1);
  g.tick(g.remaining);
  assert.equal(g.phase,'photo');
  assert.equal((await send('water')).ok,false);
  assert.equal(g.waitingList().size,1);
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
