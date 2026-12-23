import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as settle} from 'node:timers/promises';
import {createInteractions} from './events.mjs';
import {parseRow} from './panel-events.mjs';
import {Companion,validInput} from './companion.mjs';
import {Commentary} from './commentary.mjs';
import {approvedTalk} from './track-talk.mjs';
import {extras} from './track-questions.mjs';

function stage(t,mode='ai'){
  let ms=40000,seq=0,narrator;
  const requests=[],spoken=[],now=()=>ms;
  const api=new Companion({now,getKey:async()=>'offline-test',send:async(_,req)=>{
    requests.push(JSON.parse(req.body).messages);
    return {ok:false,status:503};
  }});
  const io=createInteractions(now,null,(...args)=>narrator.cue(...args),false),g=io.game;
  narrator=new Commentary({game:g,now,connected:()=>io.summary().source.connected,api,
    voice:{close(){},async render(_,text){spoken.push(text);return null;}}});
  t.after(()=>narrator.close());
  narrator.setMode(mode);
  io.heartbeatUpdate({connected:true});
  g.host.open();
  function send(text){
    const item=parseRow({area:'chat',structured:true,parts:['测试阿榛','：',text]},{conversation:true});
    assert.ok(item,text);
    const result=io.event({...item,id:String(++seq),uid:'demo-viewer'}).body;
    assert.equal(result.ok,true,text);
    return g.host.recent[0].text.split(' · ')[1];
  }
  async function wait(seconds=7){
    for(let i=0;i<seconds*4;i++){
      ms+=250;io.heartbeatUpdate({connected:true});g.tick(.25);narrator.tick();await settle();
    }
  }
  const go=()=>{g.dispatch({type:'gift',name:'试跑员',uid:'seed',gift:'小心心'});
    g.tick(g.lobby.remaining);assert.equal(g.phase,'race');};
  return {g,send,wait,go,narrator,requests,spoken};
}
test('本机回应区分被夸对象和下班、加班，重复话题轮换，保留身份与进度边界',async t=>{
  const {g,send,wait,go,requests,spoken}=stage(t,'local');
  go();
  const responses=[];
  for(const msg of ['布布好萌','一二好可爱','小熊真可爱','小熊好可爱','刚下班好累','我今天加班了','我下班啦','打工人来啦','冲呀','加油呀','好棒','加油加油']){
    responses.push(send(msg));
    await wait();
  }
  assert.match(responses[0],/布布/);assert.match(responses[1],/一二/);
  assert.match(responses[4],/下班/);assert.match(responses[5],/加班/);
  assert.equal(new Set(responses).size,12);
  assert.deepEqual(spoken,responses.map(line=>'测试阿榛，'+line));
  assert.equal(requests.length,0);
  assert.equal(g.players.length,1);
  assert.match(send('小熊跑多久了'),/已跑84秒/);
  assert.match(send('怎么跑这么久'),/还剩516秒/);
});
test('新增话题和起跑前聊天只用本机，错配的话题和原始文本不能进入接口',async t=>{
  const {g,send,wait,go,narrator,requests,spoken}=stage(t);
  for(const [,,lines] of extras)for(const line of lines)assert.ok(approvedTalk(line),line);
  assert.equal(narrator.cue({trackLine:'一整行任意的弹幕'}),false);
  assert.equal(narrator.cue(null),false);
  assert.equal(narrator.cue({trackLine:'小旗子一挥，咱们跟上！'}),false);
  assert.match(send('布布好萌'),/布布/);await wait();
  go();
  assert.match(send('你们认识多久了'),/认识/);await wait();
  assert.match(send('那你吃什么馅的'),/馅/);await wait();
  assert.match(send('今天是我的生日'),/生日/);await wait();
  assert.equal(spoken.length,4);assert.deepEqual(requests,[]);assert.equal(g.players.length,1);
  const v={topic:'cute',phase:'start',weather:'sun',speaker:'布布'};
  for(const focus of ['afterWork','__proto__','测试阿榛',{},null])assert.ok(!validInput({...v,focus}));
  assert.ok(validInput({...v,focus:'yiCute'}));
});
test('预设话题的模型回复在本机点名，不把昵称放进请求或无关旁白',async t=>{
  const {go,send,narrator,spoken}=stage(t);
  go();
  narrator.api.reply=async input=>{
    assert.ok(validInput(input));
    assert.doesNotMatch(JSON.stringify(input),/测试阿榛|demo-viewer/);
    return {source:'deepseek',text:input.topic==='scene'?'小熊沿着跑道出发啦！':'辛苦啦，快歇歇脚吧！'};
  };
  send('我刚跑完三公里');await settle();
  assert.equal(spoken[0],'测试阿榛，辛苦啦，快歇歇脚吧！');
  assert.equal(narrator.frame().text,spoken[0]);
  narrator.clear();narrator.cue({topic:'scene'});await settle();
  assert.equal(spoken[1],'小熊沿着跑道出发啦！');
});
test('可选模型只收到预设细分话题，失败时回到本地同一条回复',async t=>{
  const {send,wait,go,requests,spoken}=stage(t);
  go();
  for(const [msg,detail] of [['布布好萌','夸布布'],['一二好可爱','夸一二'],['今天又加班了','提到加班'],['我刚跑完三公里','刚跑完步']]){
    const line=send(msg);await wait();
    assert.ok(requests.at(-1)[1].content.includes(detail));
    assert.equal(spoken.at(-1),'测试阿榛，'+line);
  }
  assert.equal(requests.length,4);
  assert.doesNotMatch(JSON.stringify(requests),/测试阿榛|demo-viewer|好萌|今天又加班了|三公里|一二好可爱/);
});
