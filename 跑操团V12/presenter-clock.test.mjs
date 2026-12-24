import assert from 'node:assert/strict';
import test from 'node:test';
import {setImmediate as settle} from 'node:timers/promises';
import {Commentary} from './commentary.mjs';
import {LobbyGame,WARMUP} from './lobby.mjs';
import {clockInBeijing,welcomeAt} from './gameplay/beijing-clock.mjs';
import {speechText} from './companion.mjs';

const evening=Date.UTC(2026,0,1,12,5,10);
const ending='，欢迎大家来到一二布布小操场！';
const silentBuffer=Buffer.alloc(44+48000*4).toString('base64');

test('主持人的北京时间与角标一致，读两点、整点、零几分，跨午夜切换到凌晨',()=>{
  const midnight=Date.UTC(2026,0,1,16);
  for(const [minutes,time] of [[-1,'晚上十一点五十九分'],[0,'凌晨零点整'],[121,'凌晨两点零一分'],
    [490,'早上八点十分'],[615,'上午十点十五分'],[720,'中午十二点整'],[864,'下午两点二十四分']]){
    assert.equal(welcomeAt(midnight+60000*minutes),'现在是'+time+ending);
  }
  for(let m=0;m<1440;m++){
    const now=midnight+m*60000;
    const [h,min]=clockInBeijing(now).split(':').map(Number);
    assert.equal(h*60+min,m);
    assert.ok(speechText(welcomeAt(now)));
  }
});

// Playback is simulated, with independent wall and race clocks.
function scene(t,{render=async()=>silentBuffer,muted=false}={}){
  let ms=evening,connected=true;
  const game=new LobbyGame({preview:true});
  const presenter={dynamic:true,take(){},render};
  const n=new Commentary({game,connected:()=>connected,now:()=>ms,presenter,
    voice:{enabled:!muted,render:async()=>silentBuffer,close(){}},api:{used:0}});
  n.setMode('local');
  t.after(()=>n.close());
  const tick=async(delta=0)=>{
    ms+=delta*1000;
    game.tick(delta);
    n.tick();
    game.activities.advance(game,Math.min(delta,2),!n.busy);
    n.guide();
    await settle();
    return n.frame();
  };
  return {n,game,tick,wall:time=>{ms=time;},online:v=>{connected=v;}};
}

test('首次开跑一分钟左右说欢迎词，按实际播放时长记入主持，间隔至少五分钟',async t=>{
  const {n,game:g,tick,wall}=scene(t);
  g.tick(WARMUP);
  assert.equal(await tick(59),null);
  wall(evening-1000);
  const line=await tick(1);
  assert.equal(line.text,'现在是晚上八点零五分'+ending);
  assert.equal(line.speaker,'主持人');
  assert.ok(line.duet&&line.dynamicPresenter&&line.hasAudio);
  assert.equal(n.info().used,0);
  assert.equal(n.balance.share(),null);
  n.progress(line.seq,4);
  assert.equal(n.balance.totals().主持人,4);
  g.activities.resetDuet();
  assert.equal(await tick(299),null);
  assert.equal((await tick(1)).text,'现在是晚上八点十分'+ending);
});

test('分钟快结束时等候，下一分钟取新时间，静音试玩只显示字幕',async t=>{
  const {n,game:g,tick,wall}=scene(t,{muted:true});
  g.tick(WARMUP);g.tick(60);
  wall(evening+46000);
  assert.equal(await tick(2),null);
  wall(evening+50000);
  const line=await tick();
  assert.equal(line.text,'现在是晚上八点零六分'+ending);
  assert.equal(line.speaker,'主持人');
  assert.equal(line.hasAudio,false);
  assert.equal(n.balance.share(),null);
});

test('主持人合成中校时或切换分钟，过期欢迎词不发布',async t=>{
  let finish;
  const {n,game:g,tick,wall}=scene(t,{render:()=>new Promise(resolve=>{finish=resolve;})});
  g.tick(WARMUP);g.tick(60);
  await tick(2);
  assert.equal(n.busy,true);
  wall(evening+60000);
  finish(silentBuffer);await settle();
  assert.equal(n.frame(),null);
  assert.equal(n.seq,0);
});

test('热身、暂停、断线、关闭闲聊、合影和冲线前不播报，领先解说优先',async t=>{
  const {n,game:g,tick,online}=scene(t);
  assert.equal(await tick(5),null);
  g.tick(WARMUP-5);g.tick(60);
  g.paused=true;assert.equal(await tick(2),null);
  g.paused=false;online(false);assert.equal(await tick(2),null);
  online(true);g.activities.enabled=false;assert.equal(await tick(2),null);
  g.activities.enabled=true;
  for(let i=0;i<10;i++)g.camps.pick('观众','yi');
  assert.equal(await tick(2),null);
  assert.match((await tick(.8)).text,/率先/);
  assert.equal(await tick(5),null);
  g.tick(g.remaining-40);
  n.calls.reset(g);
  g.activities.resetDuet();
  assert.equal(await tick(2),null);
  g.event('photo');assert.equal(await tick(2),null);
});

test('新观众回复抢在尚未播出的报时之前，已经开口的报时则完整播完',async t=>{
  for(const busy of [true,false]){
    let finish;
    const {n,game:g,tick}=scene(t,busy?{render:()=>new Promise(resolve=>{finish=resolve;})}:{});
    g.tick(WARMUP);g.tick(60);
    const welcome=await tick(2);
    assert.equal(!!welcome,!busy);
    assert.ok(n.cue({fact:'viewerReply',roomAnswer:'这就来啦！',preferred:'布布'},undefined,'小松','p'));
    if(busy)finish(silentBuffer);
    await settle();
    if(!busy)assert.equal((await tick(1)).seq,welcome.seq);
    assert.match((await tick(busy?0:4)).text,/^小松，/);
  }
});
