import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createInteractions} from './events.mjs';
import {WARMUP} from './lobby.mjs';
import {createStage} from './stage-feed.mjs';
import {parseRow,tracker} from './panel-events.mjs';
import {ROUND,PHOTO,JUMP_SECONDS} from './gameplay/game.mjs';
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';

const row=(name,text,key)=>({area:'chat',structured:true,key,parts:['等级 8',name,'：',...text]});
function boot(offerChat){
  const api=createInteractions(()=>0,null,()=>{},true,offerChat),g=api.game;
  api.heartbeatUpdate({connected:true});
  let seq=0;
  const chat=(name,text,id=++seq)=>api.event({...parseRow(row(name,text),{conversation:true,singleChat:true}),id}).body;
  const gift=(name,gift,id=++seq)=>api.event({type:'gift',name,gift,id}).body;
  return {api,g,chat,gift};
}
test('Timed starts keep the chosen track through the photo. Reservations cross rounds.',()=>{
  const {g,api,gift,chat}=boot();
  const {venue,trackShape}=g;
  assert.equal(chat('小熊','海边').intent,'venueHelp');
  assert.equal(chat('小熊','我选圣诞').intent,'venueHelp');
  assert.equal(g.depart,undefined);
  g.tick(WARMUP-1);
  assert.deepEqual(api.summary().room,{phase:'lobby',round:1,trackOnly:true,venue,trackShape});
  assert.equal(g.now,0);
  g.tick(g.lobby.remaining);
  assert.equal(g.phase,'race');
  assert.equal(g.venue,venue);
  assert.equal(g.trackShape,trackShape);
  assert.equal(gift('小熊丁','小心心').action.queued,false);
  g.tick(ROUND);
  assert.equal(g.phase,'photo');
  assert.equal(g.album.venue,venue);
  assert.equal(g.album.trackShape,trackShape);
  assert.equal(gift('小熊戊','小心心').action.queued,true);
  g.tick(PHOTO+999);
  assert.equal(g.phase,'lobby');
  assert.equal(g.lobby.time,0);
  assert.notEqual(g.venue,venue);
  assert.equal(api.summary().waiting,0);
  assert.deepEqual(g.players.map(p=>p.name),['小熊戊']);
  g.tick(WARMUP);
  assert.equal(g.phase,'race');
  assert.equal(g.round,2);
});
test('Timed gifts last for their full duration after a long wait at the start line.',()=>{
  const {g,gift}=boot();
  gift('乐乐','墨镜','sx');g.tick(WARMUP-.25);gift('团团','闪耀星辰');
  g.host.pause();g.tick(1800);
  assert.equal(g.now,0);assert.equal(g.phase,'lobby');
  assert.equal(g.lobby.remaining,.25);
  g.host.open();g.tick(.25);
  assert.equal(g.phase,'race');assert.equal(g.players.length,2);
  assert.equal(g.effects.find(e=>e.kind==='emperor').until-g.now,60);
  assert.equal(g.effects.find(e=>e.kind==='tycoon').until-g.now,60);
  assert.equal(gift('乐乐','墨镜','sx').ignored,'duplicate');
  g.tick(60);assert.equal(g.effects.filter(e=>['tycoon','emperor'].includes(e.kind)).length,0);
});
test('Busy jumps do not queue, replay after landing or run when disconnected.',()=>{
  const {chat,g,api}=boot();
  chat('小白','小熊跳一下');const hop=g.lobby.hop;assert.ok(hop);
  for(let id=10;id<45;id++)assert.equal(chat('小黑','一二一',id).ignored,'jump_busy');
  assert.equal(g.lobby.hop,hop);
  g.tick(JUMP_SECONDS);assert.equal(g.lobby.hop,null);
  assert.equal(chat('小黑','一二一',10).ignored,'duplicate');
  api.heartbeatUpdate({connected:false});assert.equal(chat('小白','一二一').error,'source_offline');
  assert.equal(g.lobby.hop,null);
});
test('A panel rescan or reconnect cannot replay a previous warm-up jump.',()=>{
  const {g,api}=boot(),scan=tracker({seed:'offline-fixture',conversation:true});
  const old=row('旧消息','一二一','time:10:05:00:1');
  const input=row('小叶','小熊跳一下','time:10:05:01:2');
  assert.deepEqual(scan.tick([old],10),[]);
  const events=scan.tick([old,input],20);
  assert.equal(events.length,1);
  assert.ok(api.event(events[0]).body.ok);assert.ok(g.lobby.hop);
  g.tick(JUMP_SECONDS);
  assert.deepEqual(scan.tick([{...input,key:'time:10:05:01:1'}],30),[]);
  scan.reset();
  assert.deepEqual(scan.tick([old,input],40),[]);
  assert.equal(g.lobby.hop,null);
});
test('Retired commands stay local in both warm-up and race, even with single-message chat enabled.',()=>{
  let offered=0;
  const {g,chat}=boot(()=>{offered++;return true;});
  for(const phase of ['lobby','race']){
    if(phase==='race')g.tick(g.lobby.remaining);
    for(const word of ['救布布','再飞高点','窗帘','沙发','纸箱','一二','布布']){
      assert.equal(chat('小叶',word,phase+word).ignored,'retired_command',word);
      assert.equal(chat('小叶',word,phase+word).ignored,'duplicate');
    }
    assert.equal(g.phase,phase);
    assert.equal(g.players.length,0);
    assert.equal(offered,0);
  }
  assert.equal(chat('小叶','今天路上看到小猫了').intent,'singleChat');
  assert.equal(offered,1);
});
test('No simulation on the live desk or streaming on the preview. Exercise both routes.',async()=>{
  for(const preview of [true,false]){
    const stage=createStage({preview,localPanel:!preview});
    await new Promise(r=>stage.server.listen(0,'127.0.0.1',r));
    try{
      const origin='http://127.0.0.1:'+stage.server.address().port;
      const cmd=(kind,phase='lobby',round=1,from=origin)=>fetch(origin+'/room',{method:'POST',headers:{origin:from,'content-type':'application/json'},body:JSON.stringify({kind,phase,round})});
      assert.equal((await cmd('call','lobby',1,'https://example.com')).status,403);
      assert.equal((await cmd('start','lobby',6)).status,409);
      const status=await (await fetch(origin+'/status')).json();
      assert.equal(status.preview,preview);assert.equal(status.encoder,null);
      if(preview){
        assert.equal((await fetch(origin+'/stage.flv')).status,403);
        assert.equal((await cmd('start')).status,409);
        assert.equal((await cmd('signup')).status,409);
        assert.equal((await cmd('sameQuestion')).status,200);
        assert.equal(stage.interactions.summary().interaction.comments,3);
        assert.equal(stage.interactions.game.players.length,0);
        for(const k of ['heart','jump','hello','heart'])assert.equal((await cmd(k)).status,200);
        assert.equal(stage.interactions.game.players.length,2);
        assert.equal(stage.interactions.game.lobby.time,0);
        assert.equal((await cmd('like')).status,409);
        assert.equal(stage.interactions.game.phase,'lobby');
        stage.interactions.game.tick(stage.interactions.game.lobby.remaining);
        assert.equal(stage.interactions.game.phase,'race');
        assert.equal((await cmd('photo','race')).status,200);
        assert.equal((await cmd('sameQuestion','photo')).status,409);
        stage.interactions.game.tick(8);
        assert.equal(stage.interactions.game.lobby.activity,undefined);
        assert.equal((await cmd('like','lobby',2)).status,409);
        assert.equal((await cmd('signup','lobby',2)).status,409);
        assert.equal((await cmd('heart','lobby',2)).status,200);
        assert.equal(stage.interactions.game.players.length,1);
      }else{
        stage.interactions.heartbeatUpdate({connected:true});
        for(const k of ['signup','hello','heart','jump','call','start','photo','like','total','sameQuestion','campPair'])assert.equal((await cmd(k)).status,409);
        assert.equal(stage.interactions.game.players.length,0);
      }
      for(const url of ['/','/host-display.mjs','/venues.mjs','/paint.mjs','/sound.mjs','/gifts/heart.svg']){
        const resp=await fetch(origin+url);assert.equal(resp.status,200,url);await resp.arrayBuffer();
      }
      for(const url of ['/room.mjs','/room-art.mjs','/activities.mjs']){
        const resp=await fetch(origin+url);assert.equal(resp.status,404,url);await resp.arrayBuffer();
      }
    }finally{await stage.stop();}
  }
});
test('Desk script parses and all referenced UI elements exist',()=>{
  const html=readFileSync(new URL('./stage-feed.html',import.meta.url),'utf8');
  const inline=html.split('<script type="module">')[1].split('</script>')[0].replace(/^import .*/gm,'');
  new Script(inline);
  assert.doesNotMatch(html,/3\s*分钟|三分钟|180\s*秒|发「出发」|立即开跑|出发倒计时|20 秒倒计时/);
  assert.doesNotMatch(html,/客厅|捉迷藏|枕头|气球吊布布|data-switch|点赞|弹幕选场/);
  assert.doesNotMatch(html,/主持人|提前开跑|代录|开麦|data-pick|coach-pointer|pointermove|现场主持/);
  const desk=readFileSync(new URL('./host-desk.mjs',import.meta.url),'utf8');
  for(const [,id] of (inline+desk).matchAll(/(?:el\('|querySelector\('#)(\w+)'\)/g))assert.ok(html.includes('id="'+id+'"'),id);
});
