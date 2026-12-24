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
import {LIMIT,ROUND,PHOTO,LAP} from './gameplay/game.mjs';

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
  const send=(rows,connected=true,reason,panelPid,extra)=>reader.stdout.write(JSON.stringify({connected,rows,reason,panelPid,...extra})+'\n');
  return {g,rx,stage,command,send,output:v=>output=v,advance:n=>now+=n,started:()=>starts,flush:()=>cleared,reader:()=>link};
}

function connected(t){
  const ctx=setup(t);
  assert.ok(ctx.command('input','panel').ok);
  const panel=ctx.reader();
  panel.heartbeatUpdate({connected:true});
  assert.ok(ctx.command('open').ok);
  let next=0;
  const chat=(text,name='小乐')=>panel.event({type:'chat',name,text,id:'msg'+(++next)}).body;
  return {...ctx,chat};
}

test('正式场默认不读屏，连接需要明确选择，禁止手动代录、开麦和模拟输入',t=>{
  const {g,stage,output,command,started,reader}=setup(t);
  assert.equal(stage.status().input,'idle');
  assert.equal(command('record','报名').reason,'paused');
  output(false);assert.equal(command('open').reason,'output');
  output(true);assert.equal(command('open').reason,'offline');
  assert.equal(command('input','manual').ok,false);
  assert.equal(started(),0);
  assert.ok(command('input','panel').ok);
  assert.ok(command('input','panel').ok);
  assert.equal(started(),1);
  reader().heartbeatUpdate({connected:true});
  assert.ok(command('open').ok);
  for(const action of ['testSignal','mic','seek','depart','poll','pace']){
    assert.equal(command(action,true).ok,false);
  }
  assert.equal(command('record','送出小心心').reason,'preview_only');
  assert.equal(command('record','报名').ok,false);
  assert.equal(g.players.length,0);
  assert.deepEqual(command('log').items,[]);
  for(const field of ['mic','manual','caution','untilPauseMs','manualActions','unattendedPauses']){
    assert.equal(Object.hasOwn(stage.status(),field),false);
    assert.equal(Object.hasOwn(g.snapshot().host,field),false);
  }
  assert.equal(command('close').ok,true);
  assert.equal(command('open').reason,'closed');
  assert.deepEqual(command('log').items,[]);
});

test('启动前等待不走秒，热身结束自动开跑，暂停不消耗比赛时长',t=>{
  const {g,stage,command,reader}=setup(t);
  g.tick(28800);
  assert.deepEqual(g.snapshot().lobby,{time:0,hop:null,remaining:WARMUP});
  command('input','panel');reader().heartbeatUpdate({connected:true});
  assert.ok(command('open').ok);
  const venue=g.venue,shape=g.trackShape;
  g.tick(WARMUP-1);
  assert.deepEqual(g.snapshot().lobby,{time:WARMUP-1,hop:null,remaining:1});
  assert.equal(g.elapsed,0);assert.equal(g.distance,0);
  g.tick(1);
  assert.equal(g.phase,'race');
  assert.equal(g.venue,venue);assert.equal(g.trackShape,shape);
  assert.equal(stage.command({action:'guide',round:1,phase:'lobby'}).reason,'stale');
  g.tick(ROUND-1);command('pause');g.tick(30);
  assert.equal(g.phase,'race');
  assert.ok(command('open').ok);
  g.tick(1);assert.equal(g.phase,'photo');assert.equal(g.host.current,null);
  g.tick(PHOTO);
  assert.ok(!('paceFactor' in g.snapshot().host));
  assert.equal(g.phase,'lobby');assert.equal(g.round,2);
  assert.equal(g.lobby.remaining,WARMUP);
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
  assert.match(signUp(snap()),/礼物记录不清，暂勿送礼/);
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

test('面板完整链路，历史基线、连送增量、掉线不停跑、重连自动恢复，均不补打旧礼物',t=>{
  const {g,command,stage,send,rx,started}=setup(t,true);
  const heart=n=>({area:'gift',structured:true,parts:['小花','送出','小心心','x'+n]});
  const hearts=()=>rx.summary().hearts.received;
  assert.ok(command('input','panel').ok);
  assert.equal(started(),1);
  assert.equal(command('open').reason,'offline');
  send([heart(1)]);
  assert.ok(command('open').ok);
  assert.equal(command('record','报名').reason,'preview_only');
  send([heart(2)]);assert.equal(hearts(),0);
  assert.equal(stage.status().unopenedGifts,1);
  assert.ok(command('gifts',true).ok);
  send([heart(3)]);send([heart(6)]);send([heart(6)]);
  assert.equal(hearts(),4);
  g.tick(WARMUP);
  g.tick(8);const at=g.now;
  send([],false);
  assert.ok(stage.status().reconnecting && stage.status().giftPending);
  assert.equal(g.host.gifts,false);
  g.tick(42);assert.equal(g.now,at+42);
  send([heart(6)]);
  assert.ok(g.host.ready && !stage.status().available);
  send([heart(7)]);assert.equal(hearts(),5);
  assert.ok(stage.status().available && stage.status().gifts);
  assert.equal(command('input','manual').reason,'unknown');
  assert.equal(stage.status().rejectedWhilePaused,0);
  send([heart(8)]);assert.equal(hearts(),6);
  assert.equal(stage.status().unopenedGifts,1);
  send([heart(9)]);assert.equal(hearts(),7);
  assert.equal(g.players.length,1);assert.equal(stage.status().disconnects,1);
  assert.equal(command('close').ok,true);
});

test('观众提到刚才的赠礼只提示核对，文字不能变成入队或礼物',t=>{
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

test('开关与控制台一致，临近合影只可关闭礼物，回到起跑线后再确认',t=>{
  const {command,reader,g}=setup(t);
  command('input','panel');
  reader().heartbeatUpdate({connected:true});
  assert.ok(command('open').ok);
  assert.ok(command('gifts',true).ok);
  reader().event({type:'gift',name:'小雨',gift:'小心心',id:'a1'});
  g.tick(WARMUP);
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
  g.tick(WARMUP);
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
  command('open');command('gifts',true);g.tick(WARMUP);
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

test('心跳过期后不切断语音，画面输出中断仍须主动确认',t=>{
  const {advance,reader,command,stage,flush,output}=setup(t);
  command('input','panel');
  const beat=()=>reader().heartbeatUpdate({connected:true});
  beat();command('open');command('gifts',true);
  assert.equal(flush(),0);
  advance(10001);beat();
  assert.ok(stage.status().ready && stage.status().reconnecting);
  assert.equal(stage.status().gifts,false);
  beat();
  assert.ok(stage.status().gifts);
  assert.equal(flush(),0);
  output(false);stage.guard();output(true);
  assert.equal(stage.status().reason,'output');
  assert.equal(stage.status().ready,false);
  assert.equal(flush(),1);
});

test('面板反复故障不冻结游戏，两次读通后仅处理新增礼物和连送增量',t=>{
  const {g,stage,command,send,rx,advance,flush}=setup(t,true);
  const rows=n=>[{area:'gift',structured:true,parts:['小花','送出','小心心','x'+n]}];
  command('input','panel');send(rows(1));command('open');command('gifts',true);
  send(rows(2));
  const at=g.lobby.time;
  send([],false,'read_error');
  assert.ok(stage.status().reconnecting);
  assert.equal(g.host.gifts,false);
  advance(800);g.tick(1);assert.equal(g.lobby.time,at+1);
  send(rows(5));
  assert.ok(g.host.ready && !g.host.gifts);
  send([],false,'layout');
  send(rows(6));
  assert.ok(g.host.ready && !g.host.gifts);
  send(rows(8));send(rows(8));
  assert.ok(g.host.ready && g.host.gifts);
  assert.equal(rx.summary().hearts.received,3);
  assert.equal(stage.status().reconnects,1);
  assert.equal(flush(),0);
  send([],false,'window');
  assert.ok(command('gifts',false).ok);
  send(rows(8));send(rows(9));
  assert.ok(g.host.ready && !g.host.gifts);
  send([],false,'window');send(rows(9));send(rows(10));
  assert.ok(g.host.ready && !g.host.gifts);
  assert.equal(rx.summary().hearts.received,3);
});

test('Mac 直播结束后再回到空面板，新一场不会继承旧场礼物开关',{skip:process.platform!=='darwin'},t=>{
  const {g,command,stage,send}=setup(t,true);
  command('input','panel');
  const before={emptyBeforeBroadcast:true,axGifts:0};
  // The initial empty calibration is not itself evidence of a room change.
  const frame=extra=>send([],true,undefined,81,extra);
  frame();command('open');command('gifts',true);
  frame(before);assert.equal(g.host.gifts,true);
  frame({broadcastActive:true});
  frame({connected:false,reason:'panel'});
  frame();frame(before);
  assert.ok(g.host.ready && stage.status().available && !g.host.gifts);
});

test('重连不会跨越直播伴侣进程、等待复核的礼物或未启动的场次',t=>{
  const {g,stage,command,send,rx}=setup(t,true);
  command('input','panel');
  const frame=pid=>send([],true,undefined,pid);
  send([],false,'panel');frame(21);frame(21);
  assert.equal(g.host.ready,false);
  command('open');command('gifts',true);
  g.host.attention('unclear');
  send([],false,'slow');frame(21);frame(21);
  assert.ok(g.host.ready && !g.host.gifts);
  send([],false,'window');frame(22);frame(22);
  assert.equal(stage.status().reconnecting,false);
  assert.ok(g.host.ready && !g.host.gifts);
  assert.equal(rx.summary().reader.lastIssue,'app_changed');
  assert.doesNotMatch(JSON.stringify(rx.summary().reader),/panelPid/);
});

for(const stop of ['pause','close','permission','login','app_changed','broadcast_ended','invalid','output','timeout','expiry','round']){
  test('互动掉线独立于手动和输出暂停，身份失效不重开礼物 '+stop,t=>{
    const {g,stage,command,advance,output,reader}=connected(t);
    command('gifts',true);
    const drop=reason=>reader().heartbeatUpdate({connected:false,reason});
    const beat=()=>reader().heartbeatUpdate({connected:true});
    if(stop==='expiry')advance(8500);
    drop('exited');beat();
    assert.equal(stage.status().reconnecting,true);
    if(['pause','close'].includes(stop))command(stop);
    else if(stop==='output'){output(false);stage.guard();output(true);}
    else if(stop==='timeout'){advance(5000);drop('slow');advance(1000);}
    else if(stop==='expiry')advance(1500);
    else if(stop==='round')g.round++;
    else drop(stop);
    beat();beat();
    const paused=['pause','close','output'].includes(stop);
    const changed=['permission','login','app_changed','broadcast_ended'].includes(stop);
    assert.equal(g.host.ready,!paused);
    assert.equal(g.host.gifts,!paused && !changed);
    assert.equal(stage.status().reconnecting,false);
    assert.equal(stage.status().reconnects,paused?0:1);
  });
}

test('控制端保留最近 60 条，观众端排队有上限，暂停后不会重播积压提示',t=>{
  const {g,stage,command,chat}=connected(t);
  for(let n=0;n<90;n++)assert.ok(chat('怎么加入','测试'+n).ok);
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

test('本机正式 HTTP 默认只允许同源控制，不接受试玩或自行拼接的礼物',async t=>{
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

test('原步速时间点不再插入结算，也不影响礼物回执',t=>{
  const {g}=connected(t);
  g.tick(WARMUP);g.tick(74.9);
  g.host.say('小心心 · 入队',{kind:'gift'});
  g.host.say('棒棒糖 · 变大',{kind:'gift'});
  g.tick(.1);
  assert.equal(g.host.current.kind,'gift');
  assert.deepEqual(g.host.queue.map(e=>e.kind),['gift']);
  assert.equal(g.host.skipped,0);
  assert.equal(g.host.seq,2);
});

test('每场60到75秒没有步速投票，旧指令无效，阵营应援和暂停仍可用',t=>{
  const {g,command,chat}=connected(t);
  for(let i=0;i<2;i++){
    g.tick(WARMUP);g.tick(60);
    for(const text of ['慢走','常速','加速'])chat(text);
    for(const field of ['poll','pace','pollSeconds','paceFactor'])assert.ok(!(field in g.snapshot().host));
    assert.equal(command('poll').ok,false);
    assert.equal(command('pace','slow').ok,false);
    command('pause');assert.equal(chat('一二加油').reason,'not_live');
    command('open');
    g.tick(15.25);assert.ok(Math.abs(g.distance-75.25/LAP)<1e-8);
    assert.equal(g.camps.snapshot().lead,null);
    for(let j=0;j<10;j++)chat('一二加油');
    g.tick(8);
    assert.equal(g.camps.snapshot().gap,16);
    assert.ok(!g.host.recent.some(x=>x.kind==='vote'||x.decision));
    g.tick(g.remaining+PHOTO);
    assert.equal(g.phase,'lobby');
  }
});

test('真实面板的旧口令和身份问句静默，礼物疑问有核对提示',t=>{
  const {g,command,stage,chat}=connected(t);
  const before=g.roomInfo();
  for(const text of ['不报名','别人说报名','我要加入吗','怎么才能上跑道','我不选海边','别送东西'])chat(text);
  assert.equal(g.players.length,0);assert.deepEqual(g.roomInfo(),before);
  const {notices:prior,seq}=stage.status();
  for(const text of ['你是真人吗','主播能听见我吗','贴贴 @小雨','同意','取消贴贴']){
    assert.equal(chat(text).ignored,'silent');
  }
  assert.equal(g.host.seq,seq);
  assert.deepEqual(stage.status().notices,prior);
  chat('收到我的礼物了吗');
  assert.equal(stage.status().notices.check,1);
  assert.equal(command('dismiss',prior.version).reason,'stale');
  assert.ok(command('dismiss',stage.status().notices.version).ok);
  assert.equal(stage.status().notices.check,0);
  assert.match(g.host.recent[0].text,/核实/);
});

test('电脑唤醒后试玩模拟心跳恢复，模拟掉线自行重连，手动暂停仍需确认',t=>{
  let now=0;
  const rx=createInteractions(()=>now,null,()=>{},true);
  const d=createDirector({interactions:rx,preview:true,output:()=>false,clear(){}});
  t.after(()=>d.close());
  const command=(action,value)=>d.command({action,value,round:1,phase:'lobby'});
  d.refresh();now=60000;d.guard();
  assert.ok(d.status().ready && d.status().available);
  command('testSignal',false);now+=60000;d.refresh();
  assert.ok(d.status().ready && !d.status().available);
  command('testSignal',true);d.refresh();
  assert.ok(d.status().ready && d.status().available);
  command('open');command('pause');now+=60000;d.refresh();
  assert.equal(d.status().reason,'paused');
});

test('试玩中只允许模拟评论，无法切换真实来源',t=>{
  const rx=createInteractions(()=>0,null,()=>{},true);
  rx.heartbeatUpdate({connected:true});
  const d=createDirector({interactions:rx,preview:true,output:()=>false,clear(){}});
  t.after(()=>d.close());
  const command=(action,value,name='测试')=>d.command({action,value,name,round:1,phase:'lobby'});
  assert.equal(command('input','panel').ok,false);
  assert.equal(command('record','报名',{}).ok,false);
  assert.equal(command('record','报名').ok,true);
  assert.equal(rx.game.players.length,0);
  assert.equal(command('record','跳').ok,true);
  assert.ok(rx.game.lobby.hop);
  assert.doesNotMatch(JSON.stringify(command('log')),/observer:/);
});
