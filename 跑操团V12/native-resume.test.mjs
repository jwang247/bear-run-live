// No browser, Studio, voice engine or account. Only this test's loopback
// server, with the same HTTP desk and private pipe as the Mac window.
import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter,once} from 'node:events';
import {PassThrough} from 'node:stream';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createStage} from './stage-feed.mjs';
import {connectReader} from './start.mjs';

const mac={skip:process.platform!=='darwin'};
async function setup(t,{direct=true,reader=false}={}){
  let now=0,panel,desk;
  const clock=()=>now;
  const helper=Object.assign(new EventEmitter(),{stdout:new PassThrough()});
  const sendPanel=frame=>helper.stdout.write(JSON.stringify({connected:true,panelPid:73,
    broadcastActive:true,...frame})+'\n');
  const readRows=(ids=[])=>sendPanel({rows:ids.map(id=>({area:'gift',structured:true,ref:'82.'+id,
    parts:['样本'+id,'送出','小心心','x1']}))});
  const stage=createStage({windowMode:true,localPanel:true,clock,outputClock:clock,
    readerFactory(r){panel=r;return reader?connectReader(r,()=>helper):()=>{};},
    commentaryOptions:{api:{used:0},voice:{enabled:false,close(){},warm(){},render:async()=>null}}});
  stage.server.listen(0,'127.0.0.1');
  await once(stage.server,'listening');
  t.after(()=>stage.stop());
  const origin='http://127.0.0.1:'+stage.server.address().port;
  const status=()=>fetch(origin+'/status').then(r=>r.json());
  const post=async(path,data)=>{
    const r=await fetch(origin+path,{method:'POST',body:JSON.stringify(data),
      headers:{origin,'content-type':'application/json','user-agent':path==='/host'?'Host':'BearStage/1'}});
    assert.equal(r.ok,true,await r.text());
  };
  const game=stage.interactions.game;
  const command=(action,value)=>post('/host',{round:game.round,phase:game.phase,action,value});
  async function connect(){
    // Wait for the server's close event before advancing the test clock.
    // A cancelled client body alone doesn't prove the server lost its desk.
    const request=once(stage.server,'request');
    const stream=await fetch(origin+'/events');
    const [,response]=await request;
    const closed=once(response,'close');
    desk=async()=>{await stream.body.cancel();await closed;};
  }
  await connect();
  const child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough()});
  const send=msg=>child.stdout.write(JSON.stringify(msg)+'\n');
  if(direct){
    child.stdin.resume();
    stage.attachWindow(child);
    send({type:'ready'});
  }else{
    const legacy=await fetch(origin+'/events',{headers:{'user-agent':'BearStage/1'}});
    t.after(()=>legacy.body.cancel());
  }
  const data={fps:45,peak:.4,gap:4,accepted:0,spoken:0};
  const meter=()=>direct?send({type:'meter',data}):post('/window-meter',data);
  const read=()=>reader?readRows():panel.heartbeatUpdate({connected:true});
  const advance=ms=>{now+=ms;};
  // Keep the renderer and the panel healthy while the desk is absent.
  function run(ms){
    assert.ok(direct);
    while(ms>0){
      const step=Math.min(ms,350);
      advance(step);meter();read();ms-=step;
    }
  }
  await command('input','panel');read();await meter();
  await command('open');await command('gifts',true);
  assert.equal((await status()).director.gifts,true);
  return {game,command,disconnect:()=>desk(),connect,run,advance,meter,read,readRows,sendPanel,panel,status,child};
}

function running(s){
  assert.equal(s.director.ready,true);
  assert.equal(s.director.breaks,0);
  assert.equal(s.commentary.mode,'chat');
}
function stopped(s){
  assert.equal(s.director.ready,false);
  assert.equal(s.director.gifts,false);
  assert.equal(s.director.breaks,1);
  assert.equal(s.commentary.mode,'off');
}

test('Mac 直连窗口正常时，唯一主持台短断或刷新后继续比赛和解说',mac,async t=>{
  const x=await setup(t);
  for(const gap of [400,14_999]){
    await x.disconnect();
    x.run(gap);
    running(await x.status());
    assert.equal(x.game.paused,false);
    await x.connect();
    x.run(700);
    const s=await x.status();
    running(s);
    assert.equal(s.director.gifts,true);
    assert.equal(s.director.healthLog.at(-1).kind,'desk_back');
    assert.equal(s.director.healthLog.at(-1).durationMs,gap);
  }
});

test('Mac 直连主持台离线超过 15 秒，重连不能自行开始或打开礼物',mac,async t=>{
  const x=await setup(t);
  await x.disconnect();
  x.run(15_001);
  const s=await x.status();
  assert.ok(s.windowReady && s.windowPipe);
  stopped(s);
  assert.equal(s.director.pauseReason,'desk');
  await x.connect();
  x.run(700);
  stopped(await x.status());
  await x.command('open');
  assert.equal((await x.status()).director.gifts,false);
});

test('Mac 主持台超时后先收到重新连接，仍保留暂停',mac,async t=>{
  const x=await setup(t);
  await x.disconnect();
  x.run(14_900);
  x.advance(200); // The returning connection beats the next meter/watchdog.
  await x.connect();
  x.run(700);
  stopped(await x.status());
});

test('Mac 手动暂停后，主持台重连和恢复上报都不能重新启动',mac,async t=>{
  const x=await setup(t);
  await x.command('pause');
  await x.disconnect();x.run(400);await x.connect();
  x.advance(6000);x.run(1050);
  const s=await x.status();
  stopped(s);
  assert.equal(s.director.reason,'paused');
});

test('Mac 直连窗口停更 6 秒保留比赛和解说，重新上报后两次读取才恢复互动',mac,async t=>{
  const x=await setup(t);
  x.advance(6000);
  x.read();x.read();
  const gap=await x.status();
  running(gap);
  assert.equal(x.game.paused,false);
  assert.ok(gap.windowPipe && !gap.windowReady);
  assert.ok(gap.director.reconnecting && !gap.director.available && !gap.director.gifts);
  const gift=id=>x.panel.event({type:'gift',id,name:'测试队员',gift:'小心心'});
  assert.equal(gift(1).status,409);
  x.meter();x.read();
  assert.equal((await x.status()).director.gifts,false);
  x.read();
  const back=await x.status();
  running(back);
  assert.ok(back.windowReady && back.director.available && back.director.gifts);
  assert.equal(gift(2).status,200);
  assert.equal((await x.status()).hearts.received,1);
});

test('Mac 直连窗口停更超过 15 秒，迟到的第一帧不能掩盖超时',mac,async t=>{
  const x=await setup(t);
  x.advance(8000);x.read();
  x.advance(6999);x.read();
  running(await x.status());
  x.advance(2);x.meter();x.read();x.read();
  const s=await x.status();
  assert.ok(s.windowReady && s.windowPipe);
  stopped(s);
  assert.equal(x.game.paused,true);
  assert.equal(s.director.pauseReason,'window_stale');
});

test('Mac 直连画面停更期间的带编号礼物依序暂存，恢复两读后只处理一次',mac,async t=>{
  const x=await setup(t,{reader:true});
  x.readRows([1]);
  x.advance(1200);
  x.readRows([1,2]);
  x.advance(4800);
  x.readRows([1,2,3]);
  const hold=await x.status();
  running(hold);
  assert.equal(hold.director.recoveryReason,'window_stale');
  assert.equal(hold.director.giftRecovery.pending,2);
  assert.equal(hold.hearts.received,1);
  x.meter();x.readRows([1,2,3,4]);
  assert.equal((await x.status()).hearts.received,1);
  x.advance(650);x.meter();x.readRows([1,2,3,4,5]);x.readRows([1,2,3,4,5]);
  const back=await x.status();
  running(back);
  assert.equal(back.hearts.received,5);
  assert.equal(back.director.gifts,true);
  assert.deepEqual(back.director.giftRecovery,{pending:0,recovered:3,missed:0});
});

test('Mac 原生读取器到主持台，整页更替只提示一次，后续新礼物和隐藏基线的连击增量不遗漏',mac,async t=>{
  const program=fileURLToPath(new URL('../.mac-runtime/StudioPanel',import.meta.url));
  const {gapFrames}=JSON.parse(execFileSync(program,['--gift-window-fixture'],{timeout:10000}));
  const x=await setup(t,{reader:true});
  const totals=[];
  for(const [i,frame] of gapFrames.entries()){
    if(i===2)x.sendPanel({connected:false,reason:'layout'});
    x.advance(650);x.meter();x.sendPanel(frame);
    const s=await x.status();
    running(s);
    assert.equal(s.director.notices.gap,i>=5?1:0);
    assert.equal(s.director.giftRecovery.missed,0);
    totals.push(s.hearts.received);
  }
  assert.deepEqual(totals,[0,1,1,1,1,1,2,2,3,5,5]);
  const {director,reader}=await x.status();
  assert.ok(director.available && director.gifts);
  assert.equal(director.giftRecovery.unverified,1);
  assert.equal(reader.gapRows,1);
  assert.equal(reader.dispatched,4);
  assert.doesNotMatch(JSON.stringify({reader,director}),/测试[甲乙丙]|小心心|panelPid/);
});

test('Mac 暂缓收礼期间主动关闭礼物，恢复后仍只接收评论',mac,async t=>{
  const x=await setup(t);
  x.advance(6000);
  assert.equal((await x.status()).director.giftPending,true);
  await x.command('gifts',false);
  x.meter();x.read();x.read();
  const s=await x.status();
  running(s);
  assert.equal(s.director.available,true);
  assert.equal(s.director.gifts,false);
  assert.equal(s.director.giftPending,false);
});

test('Mac 真实管道关闭立即暂停，不等待主持台或窗口超时',mac,async t=>{
  const x=await setup(t);
  const finished=once(x.child.stdin,'finish');
  x.child.stdout.end();
  await finished;
  const s=await x.status();
  assert.ok(!s.windowPipe && !s.windowReady);
  stopped(s);
  assert.equal(s.director.pauseReason,'window_closed');
});

test('Mac 旧版 HTTP 窗口仍按 5 秒保护，不套用直连宽限',mac,async t=>{
  const x=await setup(t,{direct:false});
  x.advance(4999);
  running(await x.status());
  x.advance(1);
  stopped(await x.status());
  await x.meter();x.read();x.read();
  stopped(await x.status());
});
