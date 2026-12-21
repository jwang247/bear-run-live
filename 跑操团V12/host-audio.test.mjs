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
const help={fact:'join',roomAnswer:'弹幕不入队，仅支持已绑定礼物。'};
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
    assert.equal(host.control('depart').ok,true);
  }
  return {game,host,narrator,step,depart,spoken,calls,network(ok){online=ok;narrator.tick()}};
}

test('候跑语音和画面一致，独占位置可接替，互斥动作不承诺全播',async t=>{
  for(const [gift,pattern] of [['闪耀星辰',/冲突/],['加油鸭',/接替/]]){
    const {narrator,spoken}=desk(t);
    assert.ok(narrator.cue({fact:'join'},{gift,name:'小雨',uid:'runner',count:1}));
    await settle();narrator.tick();await settle();
    assert.match(narrator.frame().text,pattern);
    assert.match(spoken[0],pattern);
    assert.doesNotMatch(spoken[0],/出发时生效/);
  }
});

test('长特效提前排队时说明下场执行，合影后不再重复播报',async t=>{
  const {depart,step,narrator,spoken,calls}=desk(t);
  depart();step(ROUND-45);
  assert.equal(narrator.cue({fact:'nextRound'},
    {gift:'闪耀星辰',count:1,queued:true,name:'小雨',uid:'demo-user'}),true);
  await settle();narrator.tick();await settle();
  assert.match(narrator.frame().text,/闪耀星辰已排到下一场/);
  assert.match(spoken[0],/下一场/);
  step(45);step(PHOTO);step(2);await settle();
  assert.equal(spoken.length,1);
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

test('即使网络给了旧的可播放标记，断线、主持中断和暂停都让音乐与音效停止',async t=>{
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

test('主持场起跑线与完整跑操没有主动解说、预制对白或口号，保留音乐和动作音效',async t=>{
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

test('主持人接管立即停止本机播放，压低音乐，恢复时不重放',async t=>{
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
  host.control('mic',true);
  update();
  assert.equal(audio.dialogue.caption(),null);
  assert.equal(audio.dialogue.liveBusy,false);
  assert.ok(playing.stopAt<ctx.currentTime+.05);
  assert.ok(audio.hostMusic.gain.value<.3);
  assert.equal(n.frame(),null);
  assert.ok(!n.cue(help));
  assert.ok(!audio.dialogue.offerLive(line));
  host.control('mic',false);update();
  assert.equal(audio.hostMusic.gain.value,1);
  assert.equal(audio.dialogue.caption(),null);
  assert.equal(n.frame(),null);
});

test('中途接管、暂停或断线，未完成的合成与等待回执不再播出',async t=>{
  for(const kind of ['mic','paused','connection']){
    let release;
    const {host,narrator:n,network,spoken}=desk(t,()=>new Promise(r=>{release=r}));
    assert.ok(n.cue(help));
    assert.ok(n.cue({topic:'arrive'},{name:'测试',gift:'小心心',count:1}));
    assert.equal(n.pending.length,1);
    if(kind==='mic')host.control('mic',true);
    if(kind==='paused')host.pause();
    if(kind==='connection')network(false);
    assert.equal(n.frame(),null);
    assert.equal(n.info().pending,0);
    assert.equal(n.info().busy,false);
    host.open();host.control('mic',false);network(true);
    release(wav);await settle();
    assert.equal(n.frame(),null);
    assert.equal(n.stats.voiced,0);
    assert.deepEqual(spoken,[help.roomAnswer]);
  }
});

test('十位观众的同类反馈按实际数量合并，另一种礼物单独处理',async t=>{
  const {narrator:n,spoken,step,calls}=desk(t);
  for(let i=0;i<10;i++){
    assert.ok(n.cue({topic:'arrive'},{uid:'u'+i,name:'小熊'+i,gift:'小心心',count:1}));
  }
  assert.ok(n.cue({topic:'arrive'},{uid:'u10',name:'松果',gift:'玫瑰',count:1}));
  await settle();
  assert.match(n.frame().text,/小熊0/);
  step(2);await settle();
  assert.match(n.frame().text,/9颗小心心/);
  step(2);await settle();
  assert.match(n.frame().text,/玫瑰/);
  assert.equal(spoken.length,3);
  assert.equal(n.info().merged,8);
  assert.equal(n.info().discarded,0);
  assert.deepEqual(calls,[]);
});

test('问路和报名只答入队规则，同一人连送只合并新增数，重复事件不再答谢',async t=>{
  let now=1000;
  const spoken=[];
  const room=createInteractions(()=>now,undefined,(...a)=>n.cue(...a),true);
  const n=new Commentary({game:room.game,now:()=>now,connected:()=>room.summary().source.connected,
    voice:{render(_,text){spoken.push(text);return wav},close(){}},api:{used:0}});
  t.after(()=>n.close());
  n.setMode('local');
  room.heartbeatUpdate({connected:true});
  const send=item=>room.event({name:'松果',uid:'a',...item}).body;
  const next=async()=>{now+=1800;n.tick();await settle();return n.frame()?.text};
  assert.ok(send({type:'chat',text:'怎么加入',id:'q'}).ok);
  await settle();
  assert.match(n.frame().text,/弹幕不能入队/);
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
  assert.match(await next(),/松果/);
  assert.match(await next(),/5颗小心心/);
  assert.equal(await next(),undefined);
  assert.equal(n.info().merged,1);
  assert.equal(spoken.length,3);
});
