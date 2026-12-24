import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as settle} from 'node:timers/promises';
import {RaceCalls} from './race-calls.mjs';
import {Commentary} from './commentary.mjs';
import {Dialogue} from './dialogue.mjs';
import {LobbyGame,WARMUP} from './lobby.mjs';
import {LAP,PHOTO,ROUND,teamRules} from './gameplay/game.mjs';

// A silent duration stub exercises the same scheduling and progress protocol
// as the dynamic presenter without opening a model or an audio device.
const duration=s=>Buffer.alloc(44+s*48000).toString('base64');
function setup(t,{render=async()=>duration(1.5),silent=false}={}){
  const game=new LobbyGame({preview:true});
  let up=true;
  const voice={enabled:!silent,close(){},render};
  const presenter={dynamic:true,take(){},render:text=>render('主持人',text)};
  const n=new Commentary({game,voice,presenter,now:()=>game.now*1000,connected:()=>up});
  n.setMode('local');
  t.after(()=>n.close());
  const step=async seconds=>{
    game.tick(seconds);
    n.tick();
    game.activities.advance(game,Math.min(.2,seconds),!n.busy);
    n.guide();
    await settle();
    return n.frame();
  };
  function cheer(key,times=10){
    for(let i=0;i<times;i++)game.camps.pick('testing',key);
  }
  game.tick(WARMUP);
  return {game,step,n,cheer,online:value=>{up=value}};
}

test('主持人依次播首次领先、追平、反超，不重复报同一段，也不误报过弯瞬间的并排',async t=>{
  const {n,step,game:g,cheer}=setup(t);
  cheer('yi',9);
  assert.equal(await step(1),null);
  cheer('yi',1);
  assert.equal(await step(.1),null);
  const first=await step(.7);
  assert.equal(first.speaker,'主持人');
  assert.match(first.text,/一二队率先/);
  assert.equal(first.dynamicPresenter,true);
  assert.ok(n.audio(String(first.seq)));
  n.progress(first.seq,1.5);
  assert.equal(n.balance.share().主持人,1);
  assert.equal(await step(8),null);
  cheer('bu');
  assert.equal(await step(8),null);
  assert.match((await step(.7)).text,/布布队追平/);
  await step(7);
  cheer('bu');
  await step(.1);
  assert.match((await step(.7)).text,/布布队.*反超/);
  await step(8);
  cheer('yi',20);
  await step(8);
  assert.equal(g.camps.snapshot().lead,null);
  await step(.1);
  assert.match((await step(.7)).text,/一二队.*反超/);
  assert.equal(n.seq,4);
});

test('最后五圈和最后一圈按赛程触发，冲线按定格成绩，合影结束即失效',async t=>{
  const {game:g,step,n,cheer}=setup(t);
  cheer('yi');
  await step(.1);
  await step(.7);
  const left=g.remaining;
  await step(left-LAP*5);
  assert.match((await step(.7)).text,/最后五圈/);
  await step(g.remaining-LAP);
  assert.match((await step(.7)).text,/最后一圈/);
  await step(g.remaining);
  const finish=await step(.7);
  assert.match(finish.text,/一二队领先16米冲线/);
  assert.equal(finish.photo,true);
  assert.ok(n.audio(String(finish.seq)));
  await step(PHOTO-.7);
  assert.equal(g.round,2);
  assert.equal(n.frame(),null);
  assert.equal(n.audio(String(finish.seq)),null);
});

test('美熊计命中之前仍并排，等对手看呆拉开距离后才报领先',()=>{
  const g=new LobbyGame({preview:true}),calls=new RaceCalls();
  g.tick(WARMUP);g.tick(5);
  calls.reset(g);
  assert.ok(g.dispatch({type:'gift',name:'小鱼',gift:'爱你呦'}).ok);
  g.tick(teamRules.magic.windup);calls.observe(g);
  assert.equal(calls.pending,null);
  g.tick(.1);calls.observe(g);
  g.tick(.66);calls.observe(g);
  assert.match(calls.take(g).text,/一二队率先/);
  g.tick(teamRules.magic.seconds);calls.observe(g);
  assert.equal(g.course.bu.magic,0);
  assert.equal(calls.pending,null);
});

test('静音试玩保留主持字幕，正常平局可报，手动合影和关闭闲聊不发结果',async t=>{
  const {step}=setup(t,{silent:true});
  await step(ROUND);
  const tie=await step(.75);
  assert.match(tie.text,/打平/);
  assert.equal(tie.speaker,'主持人');
  assert.equal(tie.hasAudio,false);
  assert.equal(tie.photo,true);
  const skip=setup(t);
  skip.cheer('bu');
  await skip.step(12);
  skip.game.event('photo');
  assert.equal(await skip.step(1),null);
  assert.equal(await skip.step(1),null);
  const off=setup(t);
  off.game.activities.enabled=false;
  await off.step(ROUND);
  assert.equal(await off.step(1),null);
});

test('播出的赛况说完再接观众，合成中若已追平则丢掉陈旧的领先播报',async t=>{
  const {n,step,cheer}=setup(t);
  cheer('yi');
  await step(.1);
  const first=await step(.7);
  assert.equal(n.cue({fact:'viewerReply',roomAnswer:'这就来啦！',preferred:'布布'},undefined,'小松','p'),true);
  assert.equal((await step(1)).seq,first.seq);
  assert.match((await step(1.5)).text,/^小松，/);
  let finish;
  const slow=setup(t,{render:()=>new Promise(resolve=>{finish=resolve})});
  slow.cheer('bu');
  await slow.step(.1);
  await slow.step(.7);
  slow.cheer('yi');
  // Cancel the initial lead while the model is still preparing the line.
  slow.game.course.bu.boost=0;
  await slow.step(.8);
  finish(duration(1));
  await settle();
  assert.equal(slow.n.frame(),null);
});

test('断线期间不补播旧领先，剩余合影时间不够时放弃开口',async t=>{
  const {online,step,cheer}=setup(t);
  cheer('yi');
  await step(.1);
  online(false);
  await step(.2);
  online(true);
  assert.equal(await step(1),null);
  const long=setup(t,{render:async()=>duration(7)});
  await long.step(ROUND);
  assert.equal(await long.step(.7),null);
  assert.equal(long.n.seq,0);
});

test('合影音轨仅接受当前正常赛果的主持人，字幕和音频不得越过下场热身',async t=>{
  const {step,game:g}=setup(t);
  await step(ROUND);
  const line=await step(.7);
  const source={connected:true};
  const gain={setTargetAtTime(){},cancelScheduledValues(){}};
  const ctx={currentTime:15,createGain:()=>({gain,connect(){}}),
    createBufferSource:()=>({start(){},stop(){},connect(){}})};
  const d=new Dialogue({ctx,channels:{},bed:{gain},mode:'photo'});
  const offer=patch=>d.offerLive({...line,buffer:{duration:line.seconds},...patch});
  const state={...g.snapshot(),source};
  d.update({...state,album:{camps:{finished:false}}},ctx.currentTime);
  assert.equal(offer(),false);
  d.update(state,ctx.currentTime);
  for(const other of [{photo:false},{thanks:true},{kind:'ai'},{speaker:'布布'},{buffer:{duration:9}}])
    assert.equal(offer(other),false);
  assert.ok(offer());
  ctx.currentTime+=.25;
  assert.equal(d.caption().photo,true);
  const first=d.caption().text;
  ctx.currentTime+=1;
  assert.equal(first+d.caption().text,line.text);
  assert.equal(offer(),false);
  d.update({...state,paused:true},ctx.currentTime);
  assert.equal(d.caption(),null);
});
