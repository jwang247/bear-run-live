import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter,once} from 'node:events';
import {PassThrough} from 'node:stream';
import {createInteractions} from './events.mjs';
import {createDirector} from './director.mjs';
import {WARMUP} from './lobby.mjs';
import {createStage} from './stage-feed.mjs';
import {connectReader} from './start.mjs';
import {giftsActive,signUp} from './gameplay/host-display.mjs';
import {LIMIT,ROUND,PHOTO} from './gameplay/game.mjs';

function setup(t,pipe=false){
  let now=0, output=true, starts=0, cleared=0, link;
  const rx=createInteractions(()=>now,null,()=>{},false);
  const g=rx.game;
  const reader=Object.assign(new EventEmitter(),{stdout:new PassThrough(),kill(){this.stdout.end()}});
  const stage=createDirector({interactions:rx,localPanel:true,preview:false,clock:()=>now,output:()=>output,clear(){cleared++;},
    readerFactory(receiver){
      starts++;link=receiver;
      return pipe?connectReader(receiver,()=>reader):()=>{};
    }});
  t.after(()=>stage.close());
  const command=(action,value,name='小乐')=>stage.command({action,value,name,round:g.round,phase:g.phase});
  const send=(rows,connected=true)=>reader.stdout.write(JSON.stringify({connected,rows})+'\n');
  return {g,rx,stage,command,send,output:v=>output=v,advance:n=>now+=n,started:()=>starts,flush:()=>cleared,reader:()=>link};
}

test('正式场未就绪不收消息，代录不能给礼物，结束不可逆，回执不含原评论',t=>{
  const {g,stage,output,command,started}=setup(t);
  assert.equal(stage.status().input,'manual');
  assert.equal(command('record','报名').reason,'paused');
  output(false);
  assert.equal(command('open').reason,'output');
  output(true);
  assert.ok(command('open').ok);
  assert.equal(g.players.length,0);
  assert.equal(command('input','panel').reason,'pause_first');
  assert.equal(command('testSignal',true).ok,false);
  assert.equal(command('gifts',true).ok,false);
  assert.equal(command('record','送出小心心').ok,false);
  assert.equal(command('record','报名',{}).ok,false);
  assert.ok(command('record','报名').ok);
  assert.equal(command('record','报名').ok,true);
  assert.equal(g.players.length,0);
  assert.equal(started(),0);
  assert.match(command('log').items[0].text,/手动模式|未开启/);
  assert.doesNotMatch(JSON.stringify(command('log')),/送出小心心|observer:/);
  assert.equal(command('close').ok,true);
  assert.equal(command('open').reason,'closed');
  assert.deepEqual(command('log').items,[]);
});

test('未开启主持和无人暂停时等 8 小时也不开跑，开启后教练可提前发令',t=>{
  const {g,stage,command,advance}=setup(t);
  for(let i=0;i<28800;i++)g.tick(1);
  assert.deepEqual(g.snapshot().lobby,{time:0,hop:null,remaining:WARMUP});
  assert.ok(command('open').ok);
  assert.equal(command('activity','pillow').ok,false);
  const venue=g.venue,shape=g.trackShape;
  assert.ok(venue && ['oval','square'].includes(shape));
  assert.equal(g.depart('likes').reason,'host_required');
  g.tick(WARMUP-1);
  assert.deepEqual(g.snapshot().lobby,{time:WARMUP-1,hop:null,remaining:1});
  assert.equal(g.elapsed,0);assert.equal(g.distance,0);
  assert.equal(g.venue,venue);assert.equal(g.trackShape,shape);
  assert.equal(g.round,1);assert.equal(g.phase,'lobby');
  assert.equal(stage.status().seq,0);
  assert.ok(command('record','报名').ok);
  assert.ok(command('record','海边').ok);
  assert.equal(g.host.queue.length,1);
  assert.ok(command('depart').ok);
  assert.equal(g.host.current,null);assert.equal(g.host.queue.length,0);
  assert.equal(g.venue,venue);assert.equal(g.trackShape,shape);
  assert.equal(stage.command({action:'depart',round:1,phase:'lobby'}).reason,'stale');
  assert.ok(command('pace','fast').ok);
  assert.equal(g.snapshot().host.paceFactor,1.24);
  g.tick(ROUND-1);assert.equal(g.phase,'race');
  command('record','我在');
  g.tick(1);assert.equal(g.phase,'photo');assert.equal(g.host.current,null);
  assert.ok(command('record','报名','下场队员').ok);
  g.tick(PHOTO);
  assert.equal(g.players.length,0);
  assert.equal(g.snapshot().host.paceFactor,1);
  advance(28800000);stage.refresh();
  assert.equal(g.host.reason,'unattended');
  g.tick(28800);
  assert.equal(g.phase,'lobby');assert.equal(g.round,2);
  assert.equal(g.lobby.remaining,WARMUP);
  assert.equal(g.host.current,null);
  assert.ok(command('log').items.length>=4);
});

test('专用面板的普通礼物也需要开启礼物反馈，不追补关闭期间的事件',t=>{
  const {g,command,send,rx}=setup(t,true);
  const row=(name,n=1)=>({area:'gift',structured:true,parts:[name,'送出','纸飞机','×'+n]});
  command('input','panel');send([]);
  assert.ok(command('open').ok);
  send([row('小树')]);
  assert.equal(g.players.length,0);
  assert.ok(command('gifts',true).ok);
  send([row('小树'),row('小麦')]);send([row('小树'),row('小麦',2)]);
  assert.deepEqual(g.players.map(p=>p.name),['小麦']);
  assert.equal(rx.summary().lastAction.action,'纸飞机');
  assert.equal(rx.summary().hearts.received,0);
  assert.ok(command('gifts',false).ok);
  send([row('小树'),row('小麦',2),row('小鱼')]);
  assert.equal(g.players.length,1);
});

test('明确菜单礼物数量异常时不加人，暂勿赠送并核对，仍接收可读事件',t=>{
  const {g,command,stage,send,rx}=setup(t,true);
  const row=(n,gift='小心心')=>({area:'gift',structured:true,parts:['小花','送出',gift,'x'+n]});
  const snap=()=>({...g.snapshot(),source:rx.summary().source});
  command('input','panel');send([row('?')]);
  command('open');command('gifts',true);
  send([row('?'),row('?','陌生礼物'),{area:'chat',parts:['小花','我送出小心心']}]);
  assert.equal(stage.status().notices.unclear,0);
  assert.ok(giftsActive(snap()));
  const bad=row('未知');
  send([bad]);send([bad]);
  const n=stage.status().notices;
  assert.equal(n.unclear,1);
  assert.equal(g.players.length,0);
  assert.equal(rx.summary().hearts.received,0);
  assert.equal(giftsActive(snap()),false);
  assert.match(signUp(snap()),/核对中/);
  send([bad,row(1),{area:'chat',parts:['小雨','小熊跳一下']}]);
  assert.equal(rx.summary().hearts.received,1);
  assert.equal(g.players.length,1);
  assert.ok(g.lobby.hop);
  assert.equal(command('gifts',false).ok,true);
  assert.equal(command('gifts',true).reason,'review');
  assert.ok(command('dismiss',n.version).ok);
  assert.ok(command('gifts',true).ok);
  send([bad,row(1)]);
  assert.ok(giftsActive(snap()));
  assert.equal(rx.summary().hearts.received,1);
  assert.doesNotMatch(JSON.stringify(rx.summary().reader),/小花|未知/);
});

test('切换让声不会延长主持时间，话筒开关无法说明是否在现场回应',t=>{
  const {command,advance,stage}=setup(t);
  command('open');advance(139000);stage.refresh();
  command('mic',true);command('mic',false);
  assert.equal(stage.status().untilPauseMs,41000);
  advance(41000);stage.refresh();
  assert.equal(stage.status().reason,'unattended');
});

test('面板完整链路，历史基线、连送增量、暂停与掉线、重新授权，均不补打旧礼物',t=>{
  const {g,command,stage,send,rx,started}=setup(t,true);
  const heart=n=>({area:'gift',structured:true,parts:['小花','送出','小心心','x'+n]});
  const hearts=()=>rx.summary().hearts.received;
  assert.ok(command('input','panel').ok);
  assert.equal(started(),1);
  assert.equal(command('open').reason,'offline');
  send([heart(1)]);
  assert.ok(command('open').ok);
  assert.equal(command('record','报名').reason,'panel_active');
  send([heart(2)]);assert.equal(hearts(),0);
  assert.equal(stage.status().unopenedGifts,1);
  assert.ok(command('gifts',true).ok);
  send([heart(3)]);send([heart(6)]);send([heart(6)]);
  assert.equal(hearts(),4);
  assert.ok(command('depart').ok);
  g.tick(8);const at=g.now;
  send([],false);
  assert.equal(stage.status().reason,'offline');
  assert.equal(g.host.gifts,false);
  g.tick(42);assert.equal(g.now,at);
  send([heart(6)]);send([heart(7)]);
  assert.equal(stage.status().ready,false);
  assert.equal(command('input','manual').reason,'roster');
  assert.equal(stage.status().rejectedWhilePaused,1);
  assert.ok(command('open').ok);
  send([heart(8)]);assert.equal(hearts(),4);
  assert.equal(stage.status().unopenedGifts,2);
  assert.ok(command('gifts',true).ok);
  send([heart(9)]);assert.equal(hearts(),5);
  assert.equal(g.players.length,1);assert.equal(stage.status().disconnects,1);
  assert.equal(command('close').ok,true);
});

test('观众提到刚才的赠礼只通知主持核对，文字不能变成入队或礼物',t=>{
  const {command,send,rx,g,stage}=setup(t,true);
  command('input','panel');
  send([]);
  command('open');
  command('gifts',true);
  const comment=(...parts)=>({area:'chat',structured:true,parts});
  const rows=[comment('小花','送了','小心心'),comment('小雪','我送出小心心')];
  send(rows);
  assert.equal(stage.status().notices.check,0);
  send([...rows,comment('小雨','刚才送了小心心')]);
  assert.equal(stage.status().notices.check,1);
  assert.match(g.host.recent[0].text,/核实/);
  assert.equal(g.players.length,0);
  assert.equal(rx.summary().hearts.received,0);
});

test('开关与主持台一致，临近合影只可关闭礼物，回到起跑线后再确认',t=>{
  const {command,reader,g}=setup(t);
  command('input','panel');
  reader().heartbeatUpdate({connected:true});
  assert.ok(command('open').ok);
  assert.ok(command('gifts',true).ok);
  reader().event({type:'gift',name:'小雨',gift:'小心心',id:'a1'});
  assert.ok(command('depart').ok);
  g.tick(ROUND-1);
  assert.ok(command('gifts',false).ok);
  assert.equal(command('gifts',true).reason,'capacity');
  g.tick(1);
  assert.equal(command('gifts',true).reason,'capacity');
  g.tick(PHOTO);
  assert.ok(command('gifts',true).ok);
});

test('本场满员后关闭礼物，候跑和跑动期间都不能再开启，有空位的新一场可重新确认',t=>{
  const {command,reader,g}=setup(t);
  command('input','panel');
  reader().heartbeatUpdate({connected:true});
  assert.ok(command('open').ok);
  assert.ok(command('gifts',true).ok);
  const heart=i=>reader().event({type:'gift',name:'队员'+i,gift:'小心心',id:'seat'+i});
  for(let i=1;i<LIMIT;i++)assert.equal(heart(i).status,200);
  assert.ok(command('gifts',false).ok);
  assert.ok(command('gifts',true).ok);
  assert.equal(heart(LIMIT).status,200);
  assert.equal(g.nextInfo().nextFull,false);
  assert.ok(command('gifts',false).ok);
  assert.equal(command('gifts',true).reason,'capacity');
  assert.ok(command('depart').ok);
  assert.equal(command('gifts',true).reason,'capacity');
  assert.equal(g.host.gifts,false);
  g.tick(ROUND+PHOTO);
  assert.equal(g.phase,'lobby');
  assert.ok(command('gifts',true).ok);
});

test('本场满员不丢已开启的礼物回执，老队员打卡、收尾和合影排队仍按原规则处理',t=>{
  const {command,reader,g,rx}=setup(t);
  command('input','panel');
  reader().heartbeatUpdate({connected:true});
  command('open');command('gifts',true);command('depart');
  let id=0;
  const heart=name=>reader().event({type:'gift',name,gift:'小心心',id:++id}).body;
  for(let i=1;i<=LIMIT;i++)assert.ok(heart('队员'+i).ok);
  assert.ok(heart('队员1').ok);
  assert.equal(rx.summary().hearts.checkins,1);
  assert.equal(heart('后来者').error,'action_rejected');
  assert.match(g.host.recent[0].text,/本场已满.*核实/);
  g.tick(ROUND-2);
  assert.equal(heart('收尾队员').action.queued,true);
  g.tick(2);
  assert.equal(heart('合影队员').action.queued,true);
  assert.ok(command('gifts',false).ok);
  assert.equal(command('gifts',true).reason,'capacity');
  g.tick(PHOTO);
  assert.deepEqual(g.players.map(p=>p.name),['收尾队员','合影队员']);
  assert.ok(command('gifts',true).ok);
});

test('心跳过期、画面中断及讲话释放均清空声音，恢复必须主动确认',t=>{
  const {advance,reader,command,stage,flush,output}=setup(t);
  command('input','panel');
  const beat=()=>reader().heartbeatUpdate({connected:true});
  beat();command('open');command('gifts',true);
  command('mic',true);command('mic',false);
  assert.equal(flush(),2);
  advance(10001);beat();
  assert.equal(stage.status().reason,'offline');
  assert.equal(stage.status().gifts,false);
  assert.ok(command('open').ok);
  output(false);stage.guard();output(true);
  assert.equal(stage.status().reason,'output');
  assert.equal(stage.status().ready,false);
  assert.equal(flush(),4);
});

test('主持端保留最近 60 条，观众端排队有上限，暂停后不会重播积压提示',t=>{
  const {g,stage,command}=setup(t);
  command('open');
  for(let n=0;n<90;n++)assert.ok(command('record','怎么加入','测试'+n).ok);
  assert.equal(g.host.queue.length,1);
  assert.equal(g.host.batch.count,88);
  g.tick(4);
  assert.match(g.host.current.text,/合并 88 条回执/);
  assert.equal(stage.status().grouped,88);
  assert.equal(command('log').items.length,60);
  command('pause');command('open');g.tick(5);
  assert.equal(g.host.current,null);assert.equal(stage.status().overflow,1);
  assert.equal(command('log').items[0].seq,90);
});

test('本机正式 HTTP 默认只允许同源主持控制，不接受试玩或自行拼接的礼物',async t=>{
  const s=createStage({localPanel:true});
  t.after(()=>s.stop());
  s.server.listen(0,'127.0.0.1');await once(s.server,'listening');
  const base='http://127.0.0.1:'+s.server.address().port;
  const post=(body,path='/host',origin=base)=>fetch(base+path,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)});
  const body={phase:'lobby',round:1,action:'open'};
  assert.equal((await post(body,'/host','https://example.invalid')).status,403);
  assert.equal((await post(body)).status,409);
  assert.equal((await post({type:'gift',gift:'小心心'},'/event')).status,403);
  assert.equal((await post({...body,action:'testSignal',value:true})).status,409);
  assert.equal((await post({...body,kind:'heart'},'/room')).status,409);
  assert.equal(s.interactions.game.players.length,0);
});

test('零票不编造观众选择，教练收票不清除礼物回执',t=>{
  const {g,command}=setup(t);
  command('open');command('depart');command('poll');
  g.host.say('小心心 · 入队',{kind:'gift'});
  g.host.say('棒棒糖 · 变大',{kind:'gift'});
  command('pace','slow');
  assert.match(g.host.recent[0].text,/本轮无人投票 · 教练选慢走/);
  assert.equal(g.host.current.kind,'gift');
  assert.ok(g.host.queue.some(x=>x.kind==='gift'));
  assert.equal(g.host.skipped,0);
  assert.equal(g.players.length,0);
});

test('步速投票明示开启，同一人可改票，只有主持人能改变实际跑速',t=>{
  const {g,command}=setup(t);
  command('open');
  command('record','报名');
  assert.equal(command('poll').ok,false);
  command('depart');
  command('record','慢走');
  assert.equal(g.snapshot().host.poll,null);
  assert.ok(command('poll').ok);
  assert.equal(command('poll').ok,false);
  for(const text of ['慢走','慢走','加速'])command('record',text);
  command('record','快一点','第二位');
  command('record','常速','第三位');
  assert.deepEqual(g.snapshot().host.poll,{slow:0,normal:1,fast:2});
  assert.equal(g.host.recent[0].kind,'vote');
  assert.equal(g.snapshot().host.paceFactor,1);
  assert.ok(command('pace','fast').ok);
  assert.match(g.host.current.text,/收到 3 票 · 慢0 常1 快2 · 教练选加速/);
  assert.equal(g.players.length,0);
  assert.equal(g.snapshot().host.poll,null);
  assert.equal(g.snapshot().host.paceFactor,1.24);
  command('poll');command('pause');command('open');
  assert.equal(g.snapshot().host.poll,null);
  command('poll');g.tick(ROUND);
  assert.equal(g.snapshot().host.poll,null);
});

test('代录旧口令和身份问句不回复、不提醒、不续期，礼物疑问仍交主持核实',t=>{
  const {g,command,stage}=setup(t);
  command('open');
  const before=g.roomInfo();
  for(const text of ['不报名','别人说报名','我要加入吗','怎么才能上跑道','我不选海边','别送东西'])command('record',text);
  assert.equal(g.players.length,0);assert.deepEqual(g.roomInfo(),before);
  const {notices:prior,manualActions,seq}=stage.status();
  for(const text of ['你是真人吗','主播能听见我吗','贴贴 @小雨','同意','取消贴贴']){
    assert.equal(command('record',text).ignored,'silent');
  }
  assert.equal(stage.status().manualActions,manualActions);
  assert.equal(g.host.seq,seq);
  assert.deepEqual(stage.status().notices,prior);
  assert.equal(Object.hasOwn(prior,'host'),false);
  command('record','收到我的礼物了吗');
  assert.equal(stage.status().notices.check,1);
  assert.equal(command('dismiss',prior.version).reason,'stale');
  assert.ok(command('dismiss',stage.status().notices.version).ok);
  assert.equal(stage.status().notices.check,0);
  assert.match(g.host.recent[0].text,/核实/);
});

test('无人操作时，面板心跳、真实观众动作、拉取记录、重复打开不会续期；恢复后礼物默认关闭',t=>{
  const {g,command,stage,advance,reader,rx}=setup(t);
  command('input','panel');
  const beat=()=>reader().heartbeatUpdate({connected:true});
  beat();command('open');command('gifts',true);
  for(let i=1;i<=36;i++){
    advance(5000);beat();
    if(i===26)assert.equal(g.host.caution,false);
    if(i===27)assert.equal(g.host.caution,true);
    if(i<36){
      assert.equal(command('open').ok,true);
      command('log');
      assert.ok(reader().event({type:'chat',name:'来宾'+i,text:'我在',id:'q'+i}).body.ok);
      if(i===30)assert.equal(command('gifts',true).reason,'inactive');
    }
  }
  assert.equal(stage.status().reason,'unattended');
  assert.equal(stage.status().manualActions,1);
  assert.equal(stage.status().unattendedPauses,1);
  assert.equal(g.paused,true);
  assert.equal(g.host.current,null);
  assert.equal(g.host.gifts,false);
  const gift=id=>reader().event({id,type:'gift',name:'来宾',gift:'小心心'});
  assert.equal(gift('g1').status,409);
  assert.equal(rx.summary().hearts.received,0);
  assert.equal(stage.status().rejectedWhilePaused,1);
  beat();
  assert.ok(command('open').ok);
  assert.equal(stage.status().untilPauseMs,180000);
  assert.equal(gift('g2').body.reason,'gifts_off');
  assert.equal(stage.status().unopenedGifts,1);
});

test('无人控制的单场跑步到期冻结，真实发令续期，挂机不消耗特效',t=>{
  const {g,command,advance,stage}=setup(t);
  command('open');command('record','报名');command('depart');
  advance(140000);stage.refresh();assert.equal(g.host.caution,true);
  command('poll');assert.equal(g.host.caution,false);
  advance(120000);stage.refresh();command('pace','fast');
  assert.equal(stage.status().untilPauseMs,180000);
  advance(145000);stage.refresh();command('pace','fast');
  assert.equal(stage.status().untilPauseMs,35000);
  advance(35000);stage.refresh();
  assert.equal(g.host.reason,'unattended');
  const pos=g.distance;g.tick(300);assert.equal(g.distance,pos);
  command('open');g.tick(1);assert.ok(g.distance>pos);
});

test('离线试玩保持独立，公开主持默认长时间不操作会暂停',t=>{
  const rx=createInteractions(()=>0,null,()=>{},true);
  rx.heartbeatUpdate({connected:true});
  let now=0;
  const d=createDirector({interactions:rx,preview:true,output:()=>false,clock:()=>now,clear(){}});
  t.after(()=>d.close());
  d.refresh();now+=3600000;d.refresh();
  assert.equal(d.status().ready,true);
  assert.equal(d.status().untilPauseMs,null);
});
