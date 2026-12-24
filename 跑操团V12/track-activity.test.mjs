import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as flush} from 'node:timers/promises';
import {createInteractions} from './events.mjs';
import {Commentary} from './commentary.mjs';
import {createDirector} from './director.mjs';
import {speechText} from './companion.mjs';
import {tracker,parseRow} from './panel-events.mjs';
import {seeded} from './gameplay/field.mjs';
import {ROUND,PHOTO} from './gameplay/game.mjs';
import {WARMUP} from './lobby.mjs';

function setup(t,{preview=true,seed=412,render}={}){
  let ms=0,id=0,model=0;
  const now=()=>ms,lines=[];
  const io=createInteractions(now,null,(...a)=>speaker.cue(...a),preview,(...a)=>speaker.single(...a));
  const g=io.game,host=g.host;
  g.activities.random=seeded(seed);
  g.activities.reset();
  const api={chat(){model++;return {reason:'unavailable'}},reply(){model++;return {reason:'unavailable'}}};
  const speaker=new Commentary({game:g,connected:()=>host.ready,now,api,voice:{
    render:render??(async(s,text)=>{lines.push(text);return Buffer.alloc(48044).toString('base64');}),close(){}}});
  const director=createDirector({interactions:io,clock:now,output:()=>true,preview,clear:()=>speaker.clear()});
  speaker.setMode('local');
  t.after(()=>{director.close();speaker.close()});
  const beat=()=>director.heartbeatUpdate({connected:true});
  io.heartbeatUpdate({connected:true});
  const command=(action,value)=>director.command({action,value,round:g.round,phase:g.phase});
  const send=(text,name='小松')=>{
    const item=parseRow({area:'chat',parts:[name,'：',text],structured:true},{conversation:true,singleChat:true});
    assert.ok(item,text);
    return director.event({...item,id:++id}).body;
  };
  const wait=async (seconds,online=true)=>{
    for(let n=0;n<seconds*4;n++){
      ms+=250;if(online)beat();director.guard();g.tick(.25);speaker.tick();
      g.activities.advance(g,.25,!speaker.info().busy);
      speaker.guide();await flush();
    }
  };
  return {io,g,host,speaker,lines,send,wait,command,director,calls:()=>model};
}

test('无人输入连续三轮，双熊闲聊按场景轮换，不虚构观众、回执、投票或模型调用',async t=>{
  const {io,g,host,wait,lines,calls,speaker}=setup(t);
  speaker.setMode('chat');
  await wait(3*(WARMUP+ROUND+PHOTO));
  assert.equal(g.round,4);
  t.diagnostic('三轮零输入闲聊 '+lines.length+' 条，不同用语 '+new Set(lines).size+' 条');
  assert.ok(lines.length>=60);
  assert.equal(new Set(lines).size,lines.length);
  for(let i=0;i<lines.length;i++){
    assert.ok(speechText(lines[i]),lines[i]);
    assert.doesNotMatch(lines[i],/谢谢|收到|送礼|送出|入队|欢迎|刚刚有|已经投/);
    assert.notEqual(lines[i],lines[i-1]);
  }
  assert.equal(calls(),0);
  assert.equal(io.summary().interaction.comments+io.summary().interaction.gifts,0);
  assert.equal(io.summary().interaction.lastHandledMs,null);
  assert.equal(g.players.length+g.pending.length,0);
  assert.equal(host.seq,0);
  assert.deepEqual(host.recent,[]);
  assert.equal(g.jumpsThisRound,0);
  assert.ok(!Object.hasOwn(g.snapshot().host,'poll'));
});

test('寻物结算只回应真实评论，未揭晓时加油不抢走图标，超时自行揭晓，无人也可补水',async t=>{
  const {g,host,send,wait,io,calls}=setup(t);
  assert.equal(send('找找').intent,'play');
  const clue=g.snapshot().activity;
  assert.equal(clue.kind,'seek');
  assert.ok(['star','heart','sun','flower'].includes(clue.mark));
  await wait(3.5);
  send('布布加油','豆豆');
  assert.equal(g.snapshot().activity.target,clue.target);
  await wait(3);
  assert.equal(send(clue.target===-1?'一二':'布布').intent,'play');
  assert.match(host.recent[0].text,/找到了/);
  assert.ok(g.activities.active.reveal);
  await wait(5);
  send('一二加油');
  assert.equal(g.snapshot().activity.target,-1);
  assert.equal(g.snapshot().activity.mark,'heart');
  await wait(5);
  await wait(WARMUP-g.lobby.time);
  assert.equal(send('找找').intent,'play');
  const total=host.seq;
  await wait(12);
  assert.ok(g.activities.active.reveal);
  assert.equal(host.seq,total);
  await wait(4);
  assert.equal(g.snapshot().activity,null);
  send('累了');
  assert.ok(g.snapshot().coachDrinkUntil>g.now);
  assert.equal(io.summary().count+io.summary().total,0);
  assert.equal(calls(),0);
});

test('开跑一分钟后仍可寻物和应援，暂停、未读清的礼物、合影、掉线优先',async t=>{
  const {g,host,command,wait,director,lines,send}=setup(t,{preview:false});
  assert.ok(command('open').ok);
  assert.ok(command('guide',false).ok);
  await wait(20);assert.equal(lines.length,0);
  assert.ok(command('guide',true).ok);
  host.attention('check');
  await wait(70);assert.ok(lines.length>=2);
  assert.equal(g.elapsed,60);
  assert.equal(g.snapshot().activity,null);
  assert.equal(send('找找').intent,'play');
  const target=g.snapshot().activity.target;
  assert.ok(send('一二加油').ok);
  assert.equal(g.snapshot().activity.target,target);
  await wait(16);
  assert.equal(g.camps.snapshot().yi.votes,1);
  assert.equal(g.snapshot().activity,null);
  assert.ok(host.recent.every(item=>!item.decision));
  const paused=lines.length;
  assert.ok(command('pause').ok);
  await wait(40);assert.equal(lines.length,paused);
  assert.ok(command('open').ok);
  host.attention('unclear');await wait(20);
  assert.equal(lines.length,paused);
  command('dismiss',host.notices.version);
  g.dispatch({type:'event',value:'photo'});
  assert.equal(g.phase,'photo');
  await wait(6);assert.equal(g.snapshot().activity,null);
  director.heartbeatUpdate({connected:false});
  assert.equal(g.snapshot().activity,null);
});

test('观众来信后，未播闲聊作废，合成器空闲后只念观众回复',async t=>{
  const held=Promise.withResolvers();
  let first=true;
  const {g,send,wait,speaker}=setup(t,{render:async()=>{
    if(first){first=false;return held.promise;}
    return Buffer.alloc(48044).toString('base64');
  }});
  g.activities.delay=0;
  await wait(.5);
  assert.ok(speaker.job?.duet);
  assert.ok(send('喜欢吃西瓜吗').ok);
  await wait(.25);
  assert.equal(speaker.frame(),null);
  held.resolve(Buffer.alloc(48044).toString('base64'));
  await wait(.25);
  assert.match(speaker.frame().text,/^小松，.*(西瓜|勺)/);
  assert.ok(speaker.frame().hasAudio);
  assert.equal(speaker.frame().seq,1);
  await wait(2);
  assert.equal(speaker.frame(),null);
  assert.equal(speaker.busy,false);
  assert.match(g.host.recent[0].text,/西瓜|勺/);
});

test('礼物表外的名称不读出，仍有本机入队欢迎且不调用模型',async t=>{
  const {director,wait,lines,g,calls,speaker}=setup(t);
  speaker.setMode('chat');
  const event={type:'gift',name:'小松',gift:'纸飞机',id:'p'};
  assert.equal(director.event(event).body.ok,true);await wait(.5);
  assert.equal(lines.length,1);
  assert.doesNotMatch(lines[0],/纸飞机|小心心/);
  assert.equal(g.players.length,1);assert.equal(calls(),0);
});

test('直接招呼小熊会得到本机回执和欢迎语音，普通赞美仍按原话题处理',async t=>{
  const {send,wait,lines,calls,host}=setup(t);
  for(const text of ['小熊们好呀','一二布布，晚上好！','布布好','小白熊你好啊']){
    assert.equal(send(text,'小松'+lines.length).intent,'greet');
    await wait(4);
  }
  assert.equal(host.seq,4);
  assert.equal(lines.length,4);
  assert.equal(calls(),0);
  assert.notEqual(send('一二好可爱').intent,'greet');
});

test('可见时分秒区分同一人重复口令，旧记录与无时间礼物不重播',()=>{
  const s=tracker({conversation:true,seed:'clock'});
  const item=(stamp,area='chat')=>({area,structured:true,parts:[stamp,'小松',...(area==='chat'?['：','找找']:['送出','小心心'])]});
  s.tick([],0);
  for(let i=0;i<5;i++){
    const stamp='15:04:1'+i;
    const input=[item(stamp),item(stamp,'gift')];
    const events=s.tick(input,i*1000+1);
    assert.equal(events.filter(x=>x.type==='chat').length,1);
    assert.equal(events.filter(x=>x.type==='gift').length,i?0:1);
    assert.equal(s.tick(input,i*1000+2).length,0);s.tick([],i*1000+3);
  }
});

test('闲聊库按场地和阶段选用，完整对话由两只熊轮流讲，不主动带操',async t=>{
  const {lifeDuets}=await import('./duet-life.mjs');
  const {placeDuets}=await import('./duet-places.mjs');
  const all=[...lifeDuets,...Object.values(placeDuets).flat()];
  const text=new Set();
  assert.equal(all.length,144);
  for(const [who,...lines] of all){
    assert.ok(['布布','一二'].includes(who));
    assert.ok(lines.length===3||lines.length===4);
    for(const line of lines){
      assert.ok(speechText(line),line);
      assert.ok(!text.has(line),line);
      text.add(line);
      assert.doesNotMatch(line,/送礼|加入跑操|发「|点亮|一起做|跟我做/);
    }
  }
  const {g,wait,speaker}=setup(t);
  g.activities.random=()=>0;
  g.activities.delay=0;
  for(const [i,line] of lifeDuets[0].slice(1).entries()){
    await wait(i?2:.25);
    const current=speaker.frame();
    assert.equal(current.text,line);
    assert.equal(current.speaker,i%2?'布布':'一二');
    assert.ok(current.duet && current.room);
    assert.equal(g.snapshot().activity,null);
  }
  await wait(3);
  assert.equal(speaker.frame(),null);
  assert.equal(g.activities.duet,null);
  g.activities.random=()=>.99999;
  g.activities.beginDuet(g);
  assert.ok(placeDuets.warm.includes(g.activities.duet.script));
  g.tick(g.lobby.remaining);
  g.activities.beginDuet(g);
  assert.ok(placeDuets.race.includes(g.activities.duet.script));
});

test('长时间收不到面板心跳，照常开跑、闲聊，不制造互动，也不调用模型',async t=>{
  const {g,wait,speaker,director,command,lines,calls}=setup(t,{preview:false});
  command('open');command('gifts',true);
  speaker.setMode('chat');
  director.heartbeatUpdate({connected:false,reason:'panel'});
  await wait(90,false);
  assert.equal(g.phase,'race');
  assert.equal(g.elapsed,90-WARMUP);
  assert.ok(lines.length>2);
  assert.equal(calls(),0);
  assert.equal(g.players.length,0);
  assert.ok(director.status().reconnecting && director.status().giftPending);
  await wait(1);
  assert.ok(director.status().available && director.status().gifts);
});

test('互动断线时接话继续，切场或关闭解说仍取消待播语音',async t=>{
  for(const action of ['offline','phase','off']){
    const {g,send,wait,speaker,director,command}=setup(t,{preview:false});
    command('open');
    speaker.setMode('chat');
    g.activities.delay=0;
    await wait(.25);
    const first=speaker.frame();
    assert.ok(first.duet);
    assert.equal(send('我在公园看到一只小松鼠').intent,'singleChat');
    await wait(.25);
    assert.equal(speaker.info().chatWaiting,1);
    if(action==='offline')director.heartbeatUpdate({connected:false});
    if(action==='phase')g.tick(g.lobby.remaining);
    if(action==='off')speaker.setMode('off');
    await wait(2.5,action!=='offline');
    if(action==='offline'){
      assert.match(speaker.frame().text,/^小松，/);
      assert.equal(speaker.seq,first.seq+1);
      assert.ok(director.status().reconnecting);
      assert.equal(send('一二加油').reason,'not_live');
      continue;
    }
    assert.equal(speaker.frame(),null,action);
    assert.equal(speaker.info().chatWaiting,0);
    assert.equal(speaker.info().chats,0);
    assert.equal(speaker.seq,first.seq);
  }
});

test('闲聊说完当句再点名答首条问题，其他口播不排队，礼物和动作照常生效',async t=>{
  const {director,g,send,wait,speaker,lines,calls}=setup(t);
  speaker.setMode('chat');
  g.activities.delay=0;
  await wait(.25);
  const first=speaker.frame();
  assert.ok(first.duet);
  const audio=speaker.audio(String(first.seq));
  assert.equal(send('我在公园看到一只小松鼠').intent,'singleChat');
  assert.equal(send('今晚的月亮真圆','小禾').ignored,'chat_busy');
  assert.ok(director.event({type:'gift',name:'栗子',gift:'小心心',id:'heart'}).body.ok);
  assert.equal(g.players.length,1);
  assert.ok(send('小熊跳一下').ok);
  assert.ok(g.lobby.hop);
  assert.equal(g.activities.duet,null);
  await wait(.75);
  assert.equal(speaker.frame(),first);
  assert.equal(speaker.audio(String(first.seq)),audio);
  assert.equal(speaker.info().chatWaiting,1);
  assert.equal(speaker.info().chatWithdrawn,0);
  await wait(1.25);
  assert.match(speaker.frame().text,/^小松，/);
  assert.equal(speaker.frame().seq,first.seq+1);
  assert.equal(speaker.info().chatWaiting,0);
  await wait(2);
  assert.equal(speaker.frame(),null);
  assert.equal(speaker.busy,false);
  assert.equal(lines.length,2);
  assert.equal(calls(),1);
  assert.equal(send('我喜欢刚出炉的面包').intent,'singleChat');
  await wait(.25);
  assert.equal(calls(),2);
  assert.equal(lines.length,3);
});
