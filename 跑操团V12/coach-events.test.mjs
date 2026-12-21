import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as settle} from 'node:timers/promises';
import {createInteractions} from './events.mjs';
import {createDirector,unattendedMs} from './director.mjs';
import {Commentary} from './commentary.mjs';
import {ROUND,PHOTO,LIMIT} from './gameplay/game.mjs';
import {gifts} from './gameplay/gifts.mjs';

function fixture({preview=true,narrate=false}={}){
  let now=0,id=0,n;
  const clock=()=>now;
  const io=createInteractions(clock,null,narrate?(...args)=>n.cue(...args):undefined,preview,
    narrate?(...args)=>n.single(...args):undefined);
  const g=io.game;
  io.heartbeatUpdate({connected:true});
  const desk=createDirector({interactions:io,clock,preview,output:()=>true,clear:()=>n?.clear()});
  const command=(action,value)=>desk.command({phase:g.phase,round:g.round,action,value});
  const event=fields=>desk.event({name:'试验昵称',uid:'mock-viewer',id:++id,...fields}).body;
  const chat=(text,extra)=>event({type:'chat',text,...extra});
  const gift=(gift,extra)=>event({type:'gift',gift,...extra});
  return {io,g,desk,command,chat,gift,view:()=>g.snapshot().coach,advance(ms){now+=ms;},
    voice(api,mode='chat'){
      n=new Commentary({game:g,now:clock,connected:()=>true,api,voice:{async render(){return null;},close(){}}});
      n.setMode(mode);
      return n;
    }};
}

test('12 种礼物及别名只按已受理的动作显示，快照不带用户信息或原文',()=>{
  for(const label of [...gifts.map(v=>v.gift),'thug life','抖音音符','爱你哟']){
    const {g,gift,view}=fixture();
    const [kind,seconds]=label==='小心心'?['heart',.95]:
      ['墨镜','闪耀星辰','thug life'].includes(label)?['cheer',1.55]:['gift',.9];
    assert.ok(gift(label).ok,label);
    assert.deepEqual(view(),{kind,seq:1,age:0});
    g.tick(.4);
    assert.deepEqual(view(),{kind,seq:1,age:.4});
    g.tick(seconds-.4);
    assert.equal(view(),null);
  }
});

test('礼物名字弹幕只触发读评论，静默、错误、重复、满员和关闭礼物均无动作',()=>{
  const {g,view,chat,gift,command}=fixture();
  assert.ok(chat('小心心',{id:'question'}).ok);
  assert.deepEqual(view(),{kind:'chat',seq:1,age:0});
  g.tick(.78);
  assert.equal(chat('小心心',{id:'question'}).ignored,'duplicate');
  assert.equal(chat('你是真人吗').ignored,'silent');
  assert.equal(chat('救布布').ignored,'retired_command');
  assert.equal(gift('未知礼物').error,'unsupported_gift');
  assert.equal(gift('小心心',{count:-1}).error,'invalid_count');
  command('gifts',false);
  assert.equal(gift('墨镜').reason,'gifts_off');
  assert.equal(view(),null);
  assert.equal(g.players.length,0);
  command('gifts',true);
  const combo={comboId:'one',count:3};
  assert.ok(gift('小心心',combo).ok);
  assert.equal(gift('小心心',combo).ignored,'unchanged_combo');
  g.tick(.95);assert.equal(view(),null);
  for(let i=1;i<LIMIT;i++)assert.ok(gift('小心心',{uid:'seat'+i}).ok);
  g.tick(2);
  assert.equal(gift('墨镜',{uid:'full'}).error,'action_rejected');
  assert.equal(view(),null);
});

test('礼物优先，短时爆发最多等待一个动作，较低优先级不能重置动画',()=>{
  const {g,view,chat,gift}=fixture();
  chat('你好');gift('墨镜');g.tick(.2);
  const first=view();
  assert.deepEqual(first,{kind:'cheer',seq:2,age:.2});
  for(let i=0;i<100;i++){chat('我在');gift('小心心');}
  assert.equal(g.coach.point(.2,.4),false);
  assert.deepEqual(view(),first);
  g.tick(1.35);
  assert.deepEqual(view(),{kind:'heart',seq:3,age:0});
  g.tick(.95);
  assert.equal(view(),null);
});

test('指针仅记录有限、归一化且变化的坐标，移动时保留原序号和进度',()=>{
  const {g,view}=fixture();
  for(const [x,y] of [[-1,.2],[.25,1.1],[NaN,.4],[0,Infinity],['0',1],[{},null]])
    assert.equal(g.coach.point(x,y),false);
  assert.equal(view(),null);
  assert.ok(g.coach.point(0,1));
  g.tick(.3);
  assert.ok(g.coach.point(.3,.4));
  const frame=view();
  assert.deepEqual(frame,{kind:'pointer',seq:1,age:.3,pointer:{x:.3,y:.4}});
  frame.pointer.x=1;frame.age=0;
  assert.equal(view().pointer.x,.3);
  assert.equal(view().age,.3);
  assert.equal(g.coach.point(.3,.4),false);
  g.tick(.4);
  assert.equal(view(),null);
  assert.equal(g.coach.point(.3,.4),false);
});

test('喝奶茶只随空闲游戏时间触发，主持讲话立即收杯，暂停或未就绪不播放',()=>{
  const {g,io,view,command}=fixture({preview:false});
  g.tick(20);
  assert.equal(view(),null);
  assert.equal(g.coach.point(.5,.7),false);
  command('open');
  const before=io.summary().interaction;
  g.tick(19.99);assert.equal(view(),null);
  g.tick(.01);assert.equal(view().kind,'drink');
  g.tick(2.6);assert.equal(view(),null);
  g.tick(17.4);assert.equal(view().kind,'drink');
  command('mic',true);
  assert.equal(view(),null);
  g.tick(20);assert.equal(view(),null);
  command('mic',false);
  g.tick(15);g.coach.point(.1,.5);g.tick(5);assert.equal(view(),null);
  g.tick(15);assert.equal(view().kind,'drink');
  command('pause');g.tick(20);
  assert.equal(view(),null);
  assert.deepEqual(io.summary().interaction,before);
  assert.equal(g.players.length,0);
  assert.equal(g.host.seq,0);
});

test('发令、合影和回起跑线清空动作，合影礼物预约不补播手势，序号跨场递增',()=>{
  const {g,view,command,gift,chat}=fixture();
  gift('小心心');gift('玫瑰');
  const first=view();
  command('depart');assert.equal(view(),null);
  g.tick(2);assert.equal(view(),null);
  g.tick(ROUND-2.2);chat('我在');const last=view();
  assert.ok(last.seq>first.seq);
  g.tick(.2);assert.equal(g.phase,'photo');
  assert.equal(view(),null);
  assert.ok(gift('小心心',{uid:'next'}).action.queued);
  assert.equal(g.coach.point(.2,.4),false);
  assert.equal(view(),null);
  g.tick(PHOTO);assert.equal(view(),null);
  assert.equal(g.players.length,1);
  chat('我在');assert.ok(view().seq>last.seq);
});

test('断线或无人操作时清空手势，指针和观众事件都不能延长主持期限',()=>{
  const {g,view,desk,command,chat,advance}=fixture({preview:false});
  command('open');
  chat('我在');assert.equal(view().kind,'chat');
  desk.heartbeatUpdate({connected:false});
  assert.equal(view(),null);
  assert.equal(g.coach.point(.4,.4),false);
  desk.heartbeatUpdate({connected:true});
  command('open');assert.equal(view(),null);
  const before=desk.status().manualActions;
  for(let ms=0;ms<unattendedMs;ms+=2000){
    g.coach.point(ms/unattendedMs,.4);
    chat('我在');
    advance(2000);g.tick(2);desk.heartbeatUpdate({connected:true});
  }
  assert.equal(desk.status().manualActions,before);
  assert.equal(g.host.reason,'unattended');
  assert.equal(view(),null);
});

for(const fallback of [false,true])test('单句'+(fallback?'本地兜底':'模型')+'只有实际发布才打字，读取多帧不重播',async()=>{
  const {g,chat,voice,view}=fixture({narrate:true});
  let resolve;
  const n=voice({chat:()=>new Promise(done=>{resolve=done;})});
  assert.equal(chat('今天捡到一只小花猫').intent,'singleChat');
  assert.equal(view().kind,'chat');
  g.tick(.8);
  assert.equal(view(),null);
  resolve(fallback?{reason:'unavailable'}:{source:'deepseek',text:'小花猫好可爱呀！'});
  await settle();
  assert.equal(n.frame().kind,fallback?'local':'ai');
  assert.deepEqual(view(),{kind:'reply',seq:2,age:0});
  g.tick(.45);n.frame();n.info();
  assert.deepEqual(view(),{kind:'reply',seq:2,age:.45});
  g.tick(1.05);assert.equal(view(),null);
  n.close();
});

test('取消的单句、礼物答谢和场景旁白不会假装回复观众，已发布的主题回复正常触发',async()=>{
  const {g,chat,gift,voice,view,command}=fixture({narrate:true});
  let resolve;
  const n=voice({chat:()=>new Promise(done=>{resolve=done;}),
    reply:async({topic})=>({source:'deepseek',text:topic==='scene'?'脚步跟上节拍啦！':'辛苦了，早点休息吧！'})});
  chat('今天捡到一只小花猫');
  command('depart');assert.equal(view(),null);
  resolve({source:'deepseek',text:'小花猫好可爱呀！'});
  await settle();
  assert.equal(n.frame(),null);assert.equal(view(),null);
  n.setMode('ai');
  gift('小心心');
  await settle();assert.equal(n.frame().thanks,true);
  g.tick(.95);assert.equal(view(),null);
  n.clear();n.cue({topic:'scene'});
  await settle();assert.equal(n.frame().kind,'ai');assert.equal(view(),null);
  n.clear();chat('我今天刚下班');
  await settle();
  assert.equal(n.frame().kind,'ai');
  assert.equal(view().kind,'reply');
  n.close();
});
