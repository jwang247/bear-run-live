import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as settle} from 'node:timers/promises';
import {LobbyGame,WARMUP} from './lobby.mjs';
import {createInteractions} from './events.mjs';
import {Commentary} from './commentary.mjs';
import {RunAudio} from './gameplay/sound.mjs';
import {Dialogue} from './dialogue.mjs';
import {ROUND,PHOTO} from './gameplay/game.mjs';

const wav=Buffer.alloc(44+48000).toString('base64');
const help={fact:'join',roomAnswer:'发弹幕「加入」免费跑操。'};
function desk(t,render=async()=>wav){
  let now=0,online=true;
  const calls=[],spoken=[];
  const game=new LobbyGame({preview:true});
  const host=game.host;
  const narrator=new Commentary({game,connected:()=>online,now:()=>now,
    voice:{render(s,text){spoken.push(text);return render(s,text)},close(){}},
    api:{used:0,reply(x){calls.push(x);return {error:'offline'}}}});
  narrator.setMode('ai');
  t.after(()=>narrator.close());
  const step=dt=>{now+=dt*1000;game.tick(dt);narrator.tick()};
  function depart(){
    assert.equal(game.dispatch({type:'gift',name:'小雨',uid:'runner',gift:'小心心'}).ok,true);
    step(game.lobby.remaining);
    assert.equal(game.phase,'race');
  }
  return {game,host,narrator,step,depart,spoken,calls,network(ok){online=ok;narrator.tick()}};
}

test('未开启试听不误报配音失败，合成恢复后清除旧警告',async t=>{
  let result=null;
  const {narrator,spoken,step}=desk(t,async()=>result);
  narrator.voice.enabled=false;
  const gift=uid=>narrator.cue({fact:'join'},{gift:'小心心',name:'小雨',uid,count:1});
  assert.ok(gift('a'));await settle();
  assert.equal(spoken.length,0);assert.equal(narrator.info().reason,null);
  step(7);narrator.voice.enabled=true;
  assert.ok(gift('b'));await settle();
  assert.equal(narrator.info().reason,'voice');
  step(7);result=wav;
  assert.ok(gift('c'));await settle();
  assert.ok(narrator.frame().hasAudio);assert.equal(narrator.info().reason,null);
});

test('候跑语音和画面一致，独占位置可接替，互斥动作不承诺全播',async t=>{
  for(const [gift,pattern] of [['闪耀星辰',/本队加速/],['玫瑰',/对方.*滑倒/],['爱你哟',/美熊计.*对手看呆/],['棒棒糖',/冲突/],['加油鸭',/接替/]]){
    const {narrator,spoken}=desk(t);
    assert.ok(narrator.cue({fact:'join'},{gift,name:'小雨',uid:'runner',count:1}));
    await settle();narrator.tick();await settle();
    assert.match(narrator.frame().text,pattern);
    assert.match(spoken[0],pattern);
    assert.doesNotMatch(spoken[0],/出发时生效/);
  }
});

test('长特效提前排队不生成字幕、语音或跨场播报',async t=>{
  const {game,depart,step,narrator,spoken,calls}=desk(t);
  depart();step(ROUND-10);
  const gift={gift:'棒棒糖',count:1,name:'小雨',uid:'demo-user'};
  const {queued}=game.dispatch({type:'gift',...gift});
  assert.equal(queued,true);
  assert.equal(narrator.cue({fact:'nextRound'},{...gift,queued}),false);
  await settle();narrator.tick();await settle();
  assert.equal(narrator.frame(),null);
  step(10);step(PHOTO);step(2);await settle();
  assert.equal(spoken.length,0);
  assert.equal(calls.length,0);
});

// Exercise the real scheduler without opening a speaker, camera or encoder.
function player(t){
  const starts=[],requests=[];
  const param=()=>({value:1,setValueAtTime(v){this.value=v},setTargetAtTime(v){this.value=v},cancelScheduledValues(){}});
  const link={connect:n=>n,disconnect(){}};
  const ctx={
    state:'running',currentTime:10,destination:{},
    createBuffer(_,len,rate){return {duration:len/rate,getChannelData:()=>new Float32Array(len)}},
    createGain:()=>({...link,gain:param()}),
    createDynamicsCompressor:()=>({...link,threshold:{},knee:{},ratio:{},attack:{},release:{}}),
    async decodeAudioData(url){return {url,duration:780}},
    createBufferSource(){return {...link,playbackRate:param(),start(at){this.at=at;starts.push(this)},stop(at){this.stopAt=at??ctx.currentTime}}}
  };
  t.mock.method(globalThis,'fetch',async url=>{requests.push(url);return {ok:true,arrayBuffer:async()=>url}});
  const audio=new RunAudio(ctx);
  t.after(()=>audio.dispose());
  return {audio,ctx,starts,requests};
}

test('即使网络给了旧的可播放标记，断线、互动未就绪和暂停都让音乐与音效停止',async t=>{
  const {game,depart,step}=desk(t);
  const {audio,starts}=player(t);
  await audio.load({recording:true});
  for(const phase of ['lobby','race','photo']){
    if(phase==='race')depart();
    if(phase==='photo')step(ROUND);
    const s={...game.snapshot(),source:{connected:true}};
    assert.equal(s.phase,phase);
    for(const patch of [{source:{connected:false}},{host:{...s.host,ready:false}},{paused:true}]){
      audio.update(s);
      assert.ok(audio.mode);
      const n=starts.length;
      audio.update({...s,...patch});
      assert.equal(audio.mode,undefined);
      assert.equal(audio.active.size,0);
      audio.update({...s,...patch});
      assert.equal(starts.length,n);
    }
  }
});

test('起跑线与完整跑操没有主动解说、预制对白或口号，保留音乐和动作音效',async t=>{
  const {game,depart,step,narrator,calls,spoken}=desk(t);
  const {audio,ctx,starts,requests}=player(t);
  assert.deepEqual(await audio.load({recording:true}),[]);
  assert.deepEqual(requests,['/audio/running.mp3']);
  // Even a preloaded bank from an older client must never play.
  const prerecorded={duration:500};
  for(const key of ['yi','er','go','halt','rest','wake'])audio.bank[key]=prerecorded;
  audio.dialogue=new Dialogue(audio);
  const update=()=>{
    audio.update({...game.snapshot(),source:{connected:true}});
    assert.equal(narrator.frame(),null);
  };
  update();
  function run(seconds){
    for(let i=0;i<seconds*5;i++){
      ctx.currentTime+=.2;
      step(.2);update();
    }
  }
  run(WARMUP-1);
  assert.equal(game.phase,'lobby');
  assert.ok(starts.some(x=>x.buffer===audio.bank.keys));
  depart();run(ROUND+PHOTO+2);
  assert.equal(game.phase,'lobby');
  assert.ok(starts.some(x=>x.buffer.url==='/audio/running.mp3'));
  assert.ok(starts.some(x=>x.buffer===audio.bank.shutter));
  assert.ok(!starts.some(x=>x.buffer===prerecorded));
  assert.equal(audio.dialogue.liveBusy,false);
  assert.deepEqual(calls,[]);assert.deepEqual(spoken,[]);
});

test('同一时刻只放一条互动语音，静音和阶段切换后不补播',t=>{
  const {game,depart}=desk(t);
  const {audio,ctx,starts}=player(t);
  const d=audio.dialogue=new Dialogue(audio);
  const update=()=>audio.update({...game.snapshot(),source:{connected:true}});
  const line={room:true,kind:'local',speaker:'布布',text:'欢迎来操场！',buffer:{duration:1}};
  update();
  assert.ok(d.offerLive(line));
  const playing=starts.at(-1);
  ctx.currentTime+=.2;
  assert.equal(d.caption().text,line.text);
  assert.ok(!d.offerLive(line));
  assert.ok(!d.offerLive({...line,buffer:null}));
  d.setVolume(0);
  assert.equal(d.caption(),null);
  assert.ok(playing.stopAt<ctx.currentTime+.05);
  d.setVolume(88);update();
  assert.equal(d.caption(),null);
  assert.ok(d.offerLive(line));
  depart();update();
  assert.equal(d.liveBusy,false);
  assert.equal(d.offerLive(line),false);
  assert.ok(d.offerLive({...line,room:false}));
});

test('无声字幕只跟随当前比赛读数，不影响下一条语音和背景音乐',t=>{
  const {game,depart}=desk(t);
  const {audio,ctx}=player(t);
  const d=audio.dialogue=new Dialogue(audio);
  const update=()=>audio.update({...game.snapshot(),source:{connected:true}});
  depart();update();
  const reply={speaker:'一二',text:'已经开跑啦！',kind:'local',seconds:4};
  assert.ok(d.offerLive({...reply,fact:'count'}));
  ctx.currentTime+=.15;
  assert.equal(d.liveBusy,false);
  assert.equal(audio.bed.gain.value,1);
  assert.equal(d.caption().text,'本场观众入队1人');
  game.dispatch({type:'gift',uid:'second',name:'小树',gift:'小心心'});
  game.tick(.15);update();
  assert.equal(d.caption().text,'本场观众入队2人');
  assert.ok(d.offerLive({...reply,buffer:{duration:.75}}));
  assert.equal(d.liveBusy,true);
  ctx.currentTime+=.1;
  assert.equal(d.caption().text,reply.text);
});

test('起跑线固定帮助在本机答复，合成失败留字幕，不让不安全文案进入语音',async t=>{
  const {narrator:n,spoken,calls}=desk(t,async()=>null);
  assert.equal(n.cue({fact:'join',roomAnswer:'私信我领取'}),false);
  assert.equal(n.cue(help),true);
  await settle();
  const msg=n.frame();
  assert.equal(msg.text,help.roomAnswer);
  assert.ok(msg.room && !msg.hasAudio && msg.kind==='local');
  assert.equal(n.audio(String(msg.seq)),null);
  assert.deepEqual(calls,[]);
  assert.deepEqual(spoken,[help.roomAnswer]);
});

test('暂停立即停止本机播放，恢复时不重放',async t=>{
  const {game,host,narrator:n}=desk(t);
  const {audio,starts,ctx}=player(t);
  audio.dialogue=new Dialogue(audio);
  const update=()=>audio.update({...game.snapshot(),source:{connected:true}});
  update();
  assert.ok(n.cue(help));await settle();
  const msg=n.frame();
  assert.equal(msg.hasAudio,true);
  const line={...msg,buffer:{duration:1}};
  assert.ok(audio.dialogue.offerLive(line));
  const playing=starts.at(-1);
  ctx.currentTime+=.2;
  assert.ok(audio.dialogue.caption());
  host.pause();
  update();
  assert.equal(audio.dialogue.caption(),null);
  assert.equal(audio.dialogue.liveBusy,false);
  assert.ok(playing.stopAt<ctx.currentTime+.05);
  assert.equal(audio.mode,undefined);
  assert.equal(n.frame(),null);
  assert.ok(!n.cue(help));
  assert.ok(!audio.dialogue.offerLive(line));
  host.open();update();
  assert.ok(audio.mode);
  assert.equal(audio.dialogue.caption(),null);
  assert.equal(n.frame(),null);
});

test('中途暂停或断线，未完成的合成作废，忙时新回执不入队',async t=>{
  for(const kind of ['paused','connection']){
    let release;
    const {host,narrator:n,network,spoken}=desk(t,()=>new Promise(r=>{release=r}));
    assert.ok(n.cue(help));
    assert.equal(n.cue({topic:'arrive'},{name:'测试',gift:'小心心',count:1}),false);
    assert.equal(n.info().pending,1);
    if(kind==='paused')host.pause();
    if(kind==='connection')network(false);
    assert.equal(n.frame(),null);
    assert.equal(n.info().pending,0);
    assert.equal(n.info().busy,false);
    host.open();network(true);
    release(wav);await settle();
    assert.equal(n.frame(),null);
    assert.equal(n.stats.voiced,0);
    assert.deepEqual(spoken,[help.roomAnswer]);
  }
});

test('并发礼物只播首句，正在播放和解码余量内都跳过，空闲后只接新消息',async t=>{
  const {narrator:n,spoken,step,calls}=desk(t);
  const gift=i=>n.cue({topic:'arrive'},{uid:'u'+i,name:'小熊'+i,gift:'小心心',count:1});
  for(let i=0;i<100;i++)assert.equal(gift(i),i===0);
  await settle();
  const first=n.frame();
  assert.match(first.text,/小熊0/);
  step(.6);assert.equal(gift(100),false);
  step(.6);assert.equal(gift(101),false);
  assert.equal(n.frame(),first);
  step(2);await settle();
  assert.equal(n.frame(),null);
  assert.equal(spoken.length,1);
  assert.equal(n.info().discarded,101);
  assert.equal(n.info().pending,0);
  assert.equal(gift(102),true);await settle();
  assert.match(n.frame().text,/小熊102/);
  assert.equal(spoken.length,2);
  assert.deepEqual(calls,[]);
});

test('热身结束前按音频实际时长放行，不够完整播完的句子不跨场排队',async t=>{
  const {narrator:n,step,game}=desk(t,async()=>Buffer.alloc(44+48000*4).toString('base64'));
  step(game.lobby.remaining-4.4);
  assert.ok(n.cue(help));await settle();
  assert.equal(n.frame(),null);
  assert.equal(n.busy,false);
  step(5);assert.equal(n.frame(),null);
});

test('问路和报名只答入队规则，同一人连送按新增数记账且只播一次，重复事件不再答谢',async t=>{
  let now=1000;
  const spoken=[];
  const room=createInteractions(()=>now,undefined,(...a)=>n.cue(...a),true);
  const n=new Commentary({game:room.game,now:()=>now,connected:()=>room.summary().source.connected,
    voice:{render(_,text){spoken.push(text);return wav},close(){}},api:{used:0}});
  t.after(()=>n.close());
  n.setMode('local');
  room.heartbeatUpdate({connected:true});
  const send=item=>room.event({name:'松果',uid:'a',...item}).body;
  const next=async()=>{now+=2000;n.tick();await settle();return n.frame()?.text};
  assert.ok(send({type:'chat',text:'怎么加入',id:'q'}).ok);
  now+=900;n.tick();
  await settle();
  assert.match(n.frame().text,/发弹幕「加入」免费跑操/);
  assert.ok(send({type:'chat',text:'报名',id:'a'}).ok);
  assert.equal(await next(),undefined);
  assert.equal(room.game.players.length,0);
  const heart=(id,count)=>send({type:'gift',gift:'小心心',comboId:'连送',id,count});
  assert.equal(heart(1,1).action.count,1);
  assert.equal(heart(2,3).action.count,2);
  assert.equal(heart(3,3).ignored,'unchanged_combo');
  assert.equal(heart(4,6).action.count,3);
  assert.equal(heart(4,6).ignored,'duplicate');
  assert.equal(room.summary().hearts.received,6);
  await settle();assert.match(n.frame().text,/松果/);
  assert.equal(await next(),undefined);
  assert.equal(n.info().pending,0);
  assert.equal(spoken.length,2);
});
