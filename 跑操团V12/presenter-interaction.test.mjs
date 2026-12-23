import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as settle} from 'node:timers/promises';
import {once} from 'node:events';
import {Companion} from './companion.mjs';
import {Commentary} from './commentary.mjs';
import {SpeechBalance} from './speech-balance.mjs';
import {createInteractions} from './events.mjs';
import {createStage} from './stage-feed.mjs';
import {previewPresenter} from '../tools/host-voice/presenter.mjs';

const clip=seconds=>Buffer.alloc(44+Math.round(seconds*48000)).toString('base64');
const voiceData=clip(1);
function scene(t,{mode='local',render=async()=>voiceData,send}={}){
  let ms=50000,serial=0,n;
  const now=()=>ms;
  const api=new Companion({now,getKey:async()=>'offline-test',send:send??(async()=>{throw Error('unexpected request')})});
  const io=createInteractions(now,null,(...a)=>n.cue(...a),true,(...a)=>n.single(...a));
  const g=io.game,spoken=[],presenter=previewPresenter('demo');
  const voice={async render(role,line,options){spoken.push([role,line]);return render(role,line,options)},close(){}};
  n=new Commentary({game:g,voice,presenter,api,now,connected:()=>io.summary().source.connected});
  t.after(()=>n.close());
  n.setMode(mode);
  const beat=()=>io.heartbeatUpdate({connected:true});
  beat();
  function event(item,name='云朵'){
    return io.event({...item,name,id:++serial}).body;
  }
  const chat=(text,name)=>event({type:'chat',text},name);
  const gift=(gift,name)=>event({type:'gift',gift},name);
  async function step(seconds){
    await settle();
    ms+=seconds*1000;beat();g.tick(seconds);n.tick();await settle();
    return n.frame();
  }
  return {g,n,chat,gift,step,spoken,presenter};
}

test('统计只认播放器的累计反馈，去重、乱序、静音、延迟及十分钟过期',()=>{
  let now=0;
  const b=new SpeechBalance(()=>now);
  b.offer({seq:1,speaker:'主持人',seconds:5,hasAudio:true});
  b.offer({seq:2,speaker:'布布',seconds:4,hasAudio:false});
  assert.equal(b.share(),null);
  assert.equal(b.progress(2,3),false);
  assert.equal(b.progress(3,.5),false);
  assert.equal(b.progress(1,30),false);
  now=1000;
  assert.ok(b.progress(1,1));
  assert.equal(b.progress(1,.4),false);
  assert.equal(b.progress(1,1),false);
  now=2000;
  assert.ok(b.progress(1,2));
  b.offer({seq:3,speaker:'一二',seconds:2,hasAudio:true});
  now=4000;
  b.progress(3,2);
  assert.deepEqual(b.share(),{'主持人':.5,'一二':.5,'布布':0});
  now=12000;
  assert.equal(b.progress(1,4),false);
  now=601500;
  assert.deepEqual(b.totals(),{'主持人':.5,'一二':2,'布布':0});
  now=604000;
  assert.equal(b.share(),null);
});

test('句长不等时按已播秒数分工，连续二百次选择保持三人比例',()=>{
  let now=0;
  const b=new SpeechBalance(()=>now);
  for(let seq=1;seq<=200;seq++){
    const speaker=b.pick({bias:seq%3===0?1:0});
    const seconds=[1.2,4.3,2.4,5.1,1.8][seq%5];
    b.offer({seq,speaker,seconds,hasAudio:true});
    now+=seconds*1000;
    b.progress(seq,seconds);
  }
  const s=b.share();
  for(const name of Object.keys(s))assert.ok(Math.abs(s[name]-(name==='主持人'?.5:.25))<.02,JSON.stringify(s));
});

test('点名、应援规则、个人查队先在本机处理，不把称呼后的文本当作动作',async t=>{
  const {chat,n,step,g,spoken}=scene(t,{mode:'chat'});
  for(const [message,role] of [['主持人，怎么加速','主持人'],['主持人，我在哪','主持人'],['布布你好','布布'],['一二你好','一二']]){
    assert.ok(chat(message,role+'小乐').ok);
    const line=await step(1);
    assert.equal(line?.speaker,role,message);
    assert.ok(line?.text.startsWith(role+'小乐，'));
    assert.equal(line.dynamicPresenter,role==='主持人'?true:undefined);
    n.progress(line.seq,1);
    await step(10);
  }
  assert.equal(spoken.length,4);
  assert.equal(n.info().used,0);
  chat('主持人，小熊跳一下');
  assert.equal(g.jumpsThisRound,0);
  assert.equal(g.players.length,0);
});

test('DeepSeek 只接收单句，主持人读本机处理的昵称，观众弹幕不排长队',async t=>{
  const requests=[];
  const {n,chat,step,spoken}=scene(t,{mode:'chat',send:async(_,req)=>{
    requests.push(JSON.parse(req.body).messages);
    return {ok:true,json:async()=>({choices:[{finish_reason:'stop',message:{content:'主持人：桂花香都飘到跑道上啦！'}}]})};
  }});
  assert.equal(chat('今天路上闻到桂花香','Lily').intent,'singleChat');
  assert.equal(chat('今天我买了一个小风车','观众丙').ignored,'chat_busy');
  const l=await step(.1);
  assert.equal(l.kind,'ai');assert.equal(l.dynamicPresenter,true);
  assert.equal(l.text,'Lily，桂花香都飘到跑道上啦！');
  assert.deepEqual(spoken,[['主持人','莉莉，桂花香都飘到跑道上啦！']]);
  assert.equal(requests.length,1);
  assert.match(requests[0][0].content,/主持人/);
  assert.equal(requests[0][1].content,'今天路上闻到桂花香');
  assert.doesNotMatch(JSON.stringify(requests),/Lily|莉莉|小风车/);
  await step(3);assert.equal(n.busy,false);
});

test('有效礼物由主持人点名，忙时不漏游戏动作，牵手和排队遵守原规则',async t=>{
  const {n,g,gift,step,spoken}=scene(t);
  await step(30);
  assert.ok(gift('墨镜','小舟').ok);
  const l=await step(.1);
  assert.equal(l.speaker,'主持人');assert.equal(l.thanks,true);
  assert.match(l.text,/^小舟，.*谢谢.*墨镜/);
  assert.ok(gift('小心心','白云').ok);
  assert.equal(g.players.length,2);
  assert.equal(n.frame().seq,l.seq);
  await step(3);
  gift('天鹅之梦','小月');
  assert.equal((await step(.1)).speaker,'一二');
  await step(3);
  gift('送你花花','小雪');
  assert.equal((await step(.1)).speaker,'布布');
  await step(g.remaining-1);
  assert.equal(gift('小心心','小蓝').action.queued,true);
  await step(.1);
  assert.equal(spoken.length,3);
});

test('多人同问只读一次，昵称合并后交给主持人',async t=>{
  const {chat,n,step,spoken}=scene(t);
  for(const name of ['小禾','小松','小团子'])chat('怎么进队',name);
  const line=await step(1);
  assert.equal(line.speaker,'主持人');
  assert.match(line.text,/^小禾、小松、小团子，/);
  assert.equal(spoken.length,1);
  assert.equal(n.info().groupViewers,3);
});

test('合成失败由一只熊接替，断开后迟到的主持人语音不重播',async t=>{
  const first=scene(t,{render:async who=>who==='主持人'?null:voiceData});
  first.chat('主持人你好');
  const backup=await first.step(.1);
  assert.match(backup.speaker,/^(一二|布布)$/);
  assert.equal(backup.seq,1);
  assert.equal(first.n.info().share,null);
  let finish;
  const second=scene(t,{render:()=>new Promise(resolve=>{finish=resolve})});
  second.chat('主持人你好');
  await settle();
  second.n.setMode('off');finish(voiceData);await settle();
  assert.equal(second.n.frame(),null);
  assert.equal(second.n.info().voiced,0);
});

test('观众插话只取消后续闲聊，首句自然结束后只播放一条新回复',async t=>{
  const {g,n,chat,step,spoken}=scene(t);
  g.activities.duet={speaker:'主持人',text:'布布，看看你的鞋带。',topic:{phase:g.phase,round:g.round},index:1};
  n.guide();
  const first=await step(.1);
  assert.equal(first.speaker,'主持人');assert.equal(first.duet,true);
  assert.equal(g.activities.duet.published,false);
  n.progress(first.seq,.1);
  assert.equal(g.activities.duet.published,true);
  chat('一二你好','小枣');
  assert.equal(g.activities.duet,null);
  assert.equal((await step(.6)).seq,first.seq);
  const after=await step(1.4);
  assert.equal(after.speaker,'一二');assert.ok(after.text.startsWith('小枣，'));
  assert.equal(spoken.length,2);
});

test('时长回报只接受同源播放器及数字，不开放任何语音或昵称注入',async t=>{
  const stage=createStage({preview:true,commentaryOptions:{presenter:previewPresenter('demo')}});
  t.after(()=>stage.stop());
  stage.server.listen(0,'127.0.0.1');await once(stage.server,'listening');
  const origin='http://127.0.0.1:'+stage.server.address().port;
  const send=(record,source=origin)=>fetch(origin+'/speech-progress',{method:'POST',
    headers:{origin:source,'content-type':'application/json'},body:JSON.stringify(record)}).then(r=>r.status);
  assert.equal(await send({seq:1,seconds:.5},'https://example.org'),403);
  assert.equal(await send({seq:1,seconds:.5,text:'伪造'}),400);
  assert.equal(await send({seq:1,seconds:-1}),400);
  assert.equal(await send({seq:1,seconds:.5}),204);
  const {commentary}=await (await fetch(origin+'/status')).json();
  assert.equal(commentary.share,null);
  assert.equal(commentary.dynamicPresenter,true);
});
