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
  const io=createInteractions(now,null,(q,gift)=>speaker.cue(q,gift),preview,(...a)=>speaker.single(...a));
  const g=io.game,host=g.host;
  g.activities.random=seeded(seed);
  g.activities.reset();
  const api={chat(){model++;return {reason:'unavailable'}},reply(){model++;return {reason:'unavailable'}}};
  const speaker=new Commentary({game:g,connected:()=>io.summary().source.connected,now,api,voice:{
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
  const wait=async seconds=>{
    for(let n=0;n<seconds*4;n++){
      ms+=250;beat();director.guard();g.tick(.25);speaker.tick();
      g.activities.advance(g,.25,!speaker.info().busy);
      speaker.guide();await flush();
    }
  };
  return {io,g,host,speaker,lines,send,wait,command,director,calls:()=>model};
}

test('无人输入连续三轮，带操音频按场景轮换，不虚构观众、回执、投票或模型调用',async t=>{
  const {io,g,host,wait,lines,calls,speaker}=setup(t);
  speaker.setMode('chat');
  await wait(3*(WARMUP+ROUND+PHOTO));
  assert.equal(g.round,4);
  t.diagnostic('三轮零输入带操 '+lines.length+' 条，不同用语 '+new Set(lines).size+' 条');
  assert.ok(lines.length>=18); // At least six prompts per round on average, including a 15s voting window.
  assert.equal(new Set(lines.slice(0,12)).size,12);
  for(let i=0;i<lines.length;i++){
    assert.ok(speechText(lines[i]),lines[i]);
    assert.doesNotMatch(lines[i],/谢谢|收到|送礼|送出|入队|欢迎|刚刚有|已经投/);
    assert.notEqual(lines[i],lines[i-1]);
  }
  assert.equal(calls(),0);
  assert.equal(io.summary().interaction.comments+io.summary().interaction.gifts,0);
  assert.equal(io.summary().interaction.lastHandledMs,null);
  assert.equal(g.players.length+g.pending.length,0);
  assert.equal(host.seq,3);
  assert.ok(host.recent.every(item=>item.kind==='coach' && item.decision.total===0));
  assert.equal(g.jumpsThisRound+g.weatherPicks,0);
  assert.deepEqual(io.votes(),{sun:0,snow:0,rain:0});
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

test('安静时带操可关，投票、暂停、未读清的礼物、合影、掉线优先',async t=>{
  const {g,host,command,wait,director,lines}=setup(t,{preview:false});
  assert.ok(command('open').ok);
  assert.ok(command('guide',false).ok);
  await wait(20);assert.equal(lines.length,0);
  assert.ok(command('guide',true).ok);
  host.attention('check');
  await wait(70);assert.ok(lines.length>=2);
  assert.ok(host.poll);
  assert.equal(g.snapshot().activity,null);
  const paused=lines.length;
  await wait(15);assert.equal(host.poll,null);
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

test('真实聊天插队，尚未合成完的带操不能迟到补播',async t=>{
  const held=Promise.withResolvers();
  let first=true;
  const {g,send,wait,speaker}=setup(t,{render:async()=>{
    if(first){first=false;return held.promise;}
    return Buffer.alloc(48044).toString('base64');
  }});
  g.activities.delay=0;
  await wait(.5);
  assert.ok(speaker.job?.guide);
  assert.ok(send('喜欢吃西瓜吗').ok);
  held.resolve(Buffer.alloc(48044).toString('base64'));
  await wait(.25);
  assert.doesNotMatch(speaker.frame()?.text??'',/跟着谁|旁边|带着/);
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
