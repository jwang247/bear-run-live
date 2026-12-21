import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createInteractions} from './events.mjs';
import {createStage} from './stage-feed.mjs';
import {parseRow} from './panel-events.mjs';
import {ROUND,PHOTO} from './gameplay/game.mjs';
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
import {likeSampler} from './studio-likes.mjs';

function boot(){
  const api=createInteractions(()=>0,null,()=>{}),g=api.game;
  api.heartbeatUpdate({connected:true});
  let seq=0;
  const chat=(name,text,id=++seq)=>api.event({...parseRow({area:'chat',parts:[name+'：',text]},{conversation:true}),id}).body;
  const gift=(name,gift,id=++seq)=>api.event({type:'gift',name,gift,id}).body;
  return {api,g,chat,gift};
}
test('Likes count from the first exact total, not the live session history',()=>{
  const {g,chat}=boot();
  for(const msg of ['出发','跑操','去跑操','点赞','为主播点赞了','加入'])chat('小熊',msg);
  g.tick(21);assert.equal(g.phase,'lobby');assert.equal(g.lobby.likes,0);
  for(const bad of [null,NaN,-1,'3.9万','2000',0.5,Infinity])assert.equal(g.observeTotal(bad,1).ok,false);
  assert.equal(g.observeTotal(45000,1).likes,0);
  assert.equal(g.observeTotal(46999,1).likes,1999);
  assert.equal(g.observeTotal(46999,1).likes,1999);
  assert.equal(g.observeTotal(1200,1).ok,false);
  assert.equal(g.observeTotal(47000,1).started,true);assert.equal(g.phase,'race');
  assert.equal(g.observeTotal(55555,1).ok,false);
  g.tick(ROUND+PHOTO);assert.equal(g.phase,'lobby');assert.equal(g.lobby.likes,0);
  assert.equal(g.observeTotal(80000,1).ok,false);
  assert.equal(g.observeTotal(81000,2).likes,0);
  assert.equal(g.observeTotal(83125,2).started,true);assert.equal(g.round,2);
});
test('Timer is independent of reading and heartbeat. Photo admissions persist and old runners clear.',()=>{
  const {g,api,gift}=boot();
  api.heartbeatUpdate({connected:false});
  g.tick(179.99);assert.equal(g.phase,'lobby');assert.equal(g.now,0);
  g.tick(.01);assert.equal(g.phase,'race');assert.equal(g.elapsed,0);
  assert.equal(g.observeTotal(99999,1).ok,false);
  api.heartbeatUpdate({connected:true});
  gift('小熊丁','小心心');
  g.tick(299.99);assert.equal(g.phase,'race');
  g.tick(.01);assert.equal(g.phase,'photo');
  gift('小熊戊','小心心');
  g.tick(PHOTO);assert.equal(g.phase,'lobby');assert.equal(g.lobby.time,0);
  assert.deepEqual(g.players.map(p=>p.name),['小熊戊']);
  g.observeTotal(9000,2);g.observeTotal(10999,2);
  g.tick(179.99);assert.equal(g.phase,'lobby');
  g.tick(.01);assert.equal(g.phase,'race');assert.equal(g.round,2);
});
test('Sampling is independent, drops stale callbacks, and does not count periods with no output',async()=>{
  const {g}=boot();let finish;
  const poll=likeSampler(g,()=>new Promise(resolve=>{finish=resolve;}));
  async function sample(now,total){
    const work=poll.update(true,now);await Promise.resolve();finish(total);await work;
  }
  await sample(0,90000);await sample(2500,91001);assert.equal(g.lobby.likes,1001);
  const late=poll.update(true,5000);await Promise.resolve();poll.update(false,5010);
  finish(999999);await late;assert.equal(g.lobby.likes,1001);
  await sample(5011,120000);assert.equal(g.lobby.likes,1001);await sample(7511,120998);assert.equal(g.lobby.likes,1999);
  await sample(10000,120999);assert.equal(g.phase,'race');poll.close();
});
test('Timed gifts in the lobby are preserved, including after a long wait.',()=>{
  const {chat,g,gift}=boot();
  gift('乐乐','墨镜','sx');g.tick(153);gift('团团','闪耀星辰');g.tick(7);
  assert.equal(g.now,0);assert.equal(g.phase,'lobby');chat('小熊','去跑操');g.tick(20);
  assert.equal(g.phase,'race');assert.equal(g.players.length,2);
  assert.equal(g.effects.find(e=>e.kind==='emperor').until-g.now,60);
  assert.equal(g.effects.find(e=>e.kind==='tycoon').until-g.now,60);
  assert.equal(gift('乐乐','墨镜','sx').ignored,'duplicate');
  g.tick(60);assert.equal(g.effects.filter(e=>['tycoon','emperor'].includes(e.kind)).length,0);
});
test('Busy jumps do not queue. Disconnected commands cannot trigger a start.',()=>{
  const {chat,g,api}=boot();
  chat('小白','小熊跳一下');assert.ok(g.lobby.hop);
  assert.equal(chat('小黑','小熊跳一下').ignored,'jump_busy');g.tick(2);assert.equal(g.lobby.hop,null);
  api.heartbeatUpdate({connected:false});assert.equal(chat('小白','出发').ok,false);
  assert.equal(g.lobby.likes,0);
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
        for(const k of ['heart','jump','hello','heart'])assert.equal((await cmd(k)).status,200);
        assert.equal(stage.interactions.game.players.length,2);
        assert.equal(stage.interactions.game.lobby.time,0);
        assert.equal((await cmd('like')).status,409);
        assert.equal(stage.interactions.game.phase,'lobby');
        assert.equal(stage.interactions.game.host.control('depart').ok,true);
        assert.equal(stage.interactions.game.phase,'race');
        assert.equal((await cmd('photo','race')).status,200);
        stage.interactions.game.tick(8);
        assert.equal(stage.interactions.game.lobby.activity,null);
        assert.equal((await cmd('like','lobby',2)).status,409);
        assert.equal((await cmd('signup','lobby',2)).status,409);
        assert.equal((await cmd('heart','lobby',2)).status,200);
        assert.equal(stage.interactions.game.players.length,1);
      }else{
        stage.interactions.heartbeatUpdate({connected:true});
        for(const k of ['signup','hello','heart','jump','call','start','photo','like','total'])assert.equal((await cmd(k)).status,409);
        assert.equal(stage.interactions.game.players.length,0);
      }
      for(const url of ['/','/room-art.mjs','/room.mjs','/paint.mjs','/sound.mjs','/gifts/heart.svg']){
        const resp=await fetch(origin+url);assert.equal(resp.status,200,url);await resp.arrayBuffer();
      }
    }finally{await stage.stop();}
  }
});
test('Desk script parses and all referenced UI elements exist',()=>{
  const html=readFileSync(new URL('./stage-feed.html',import.meta.url),'utf8');
  const inline=html.split('<script type="module">')[1].split('</script>')[0].replace(/^import .*/gm,'');
  new Script(inline);
  assert.doesNotMatch(html,/[35]\s*分钟|[三五]分钟|(?:180|300)\s*秒|发「出发」|立即开跑|出发倒计时|20 秒倒计时/);
  assert.doesNotMatch(html,/客厅|捉迷藏|枕头|气球吊布布|data-switch|点赞|弹幕选场/);
  for(const [,id] of inline.matchAll(/(?:el\('|querySelector\('#)(\w+)'\)/g))assert.ok(html.includes('id="'+id+'"'),id);
});
