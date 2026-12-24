// Offline Mac integration. Do not access a real panel, account, key or live server.
import test from 'node:test';
import assert from 'node:assert/strict';
import {once, EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {createStage} from '../跑操团V12/stage-feed.mjs';
import {connectReader} from '../跑操团V12/start.mjs';
import {RunAudio} from '../跑操团V12/gameplay/sound.mjs';
import {hostStatus,giftHeading,ready as running} from '../跑操团V12/gameplay/host-display.mjs';
import {motionClock} from '../跑操团V12/smooth-clock.mjs';

const mac=process.platform==='darwin';
async function setup(t,options={localPanel:true}){
  const stage=createStage(options);
  t.after(()=>stage.stop());
  stage.server.listen(0,'127.0.0.1');
  await once(stage.server,'listening');
  return {stage,origin:'http://127.0.0.1:'+stage.server.address().port};
}

test('正式台默认选择单句聊天，未连接不启用，外部写入不能控制舞台',async t=>{
  const {origin}=await setup(t);
  const html=await fetch(origin).then(r=>r.text());
  assert.equal(html.includes('data-mac>'),mac);
  assert.match(html,/value="chat" selected/);
  const info=await fetch(origin+'/status').then(r=>r.json());
  assert.equal(info.replyPreference,'chat');
  assert.equal(info.commentary.mode,'off');
  assert.equal(info.commentary.used,0);
  assert.match(html,/screenVideo.srcObject=recorder.stream/);
  for(const path of ['/event','/source','/frame','/room']){
    const res=await fetch(origin+path,{method:'POST',headers:{origin:'https://example.invalid'},body:'{}'});
    assert.equal(res.status,403);
  }
  assert.equal((await fetch(origin+'/.mac-runtime/python3')).status,404);
});

test('Mac 下播后面板明确空置，两场首礼同名同数量，重读不补发、连送只取增量',{skip:!mac},async t=>{
  const {stage}=await setup(t);
  const io=stage.interactions;
  io.game.host.open();
  io.game.host.gifts=true;
  const fake=Object.assign(new EventEmitter(),{stdout:new PassThrough(),kill(){this.stdout.end()}});
  const finish=connectReader(io,()=>fake);
  const send=(rows=[],extra={})=>fake.stdout.write(JSON.stringify({connected:true,panelPid:88,rows,...extra})+'\n');
  const row=(n,count=1)=>({area:'gift',structured:true,ref:'99.'+n,parts:['跑友','送出','小心心','x'+count]});
  const count=()=>io.summary().hearts.received;
  try {
    send([row(1)]); // old stream, observed before the game was running
    send([],{connected:false,reason:'panel'});
    send([]);send([],{emptyBeforeBroadcast:true,axGifts:0});
    send([row(2)]);send([row(2)]);
    assert.equal(count(),1);
    send([],{connected:false,reason:'panel'});
    send([]);send([row(2)]);send([row(2)]);
    assert.equal(count(),1);
    send([row(2,3)]);send([row(2,3)]);
    assert.equal(count(),3);
  }finally{finish()}
});

test('离线试玩只用本机解说',async t=>{
  const {origin}=await setup(t,{preview:true});
  const html=await fetch(origin).then(r=>r.text());
  assert.match(html,/value="local" selected/);
  const info=await fetch(origin+'/status').then(r=>r.json());
  assert.equal(info.commentary.mode,'local');
  assert.equal(info.commentary.used,0);
});

test('Reader drops old gifts, chat imitations, permissions loss and reconnect replay',async t=>{
  const {stage}=await setup(t);
  // Exercise the parser directly, with no real reader, desk or output.
  stage.interactions.game.host.open();
  stage.interactions.game.host.gifts=true;
  const fake=Object.assign(new EventEmitter(),{stdout:new PassThrough(),kill(){this.stdout.end()}});
  const finish=connectReader(stage.interactions,()=>fake);
  const send=(rows=[],connected=true)=>fake.stdout.write(JSON.stringify({connected,rows,reason:'permission'})+'\n');
  const status=()=>stage.interactions.summary();
  try{
    const old={area:'gift',structured:true,parts:['原有队员','送出','小心心']};
    const spoof={area:'chat',structured:true,parts:['测试：送出墨镜']};
    const gift={area:'gift',structured:true,parts:['跑友','送出','Thuglife']};
    send([old]);send([old,spoof]);
    assert.equal(status().count,0);
    send([old,gift,spoof]);send([old,gift]);
    assert.equal(status().count,1);
    assert.equal(status().glasses.received,1);
    send([],false);
    assert.equal(status().source.connected,false);
    assert.equal(status().reader.lastIssue,'permission');
    send([old,gift]);
    assert.equal(status().glasses.received,1);
    assert.doesNotMatch(JSON.stringify(status()),/跑友|原有队员/);
  }finally{finish()}
});

test('Mac 三行无时间评论窗连续同名加油可过第十票，重扫、回滚、重建和重连不补票',{skip:!mac},async t=>{
  const program=fileURLToPath(new URL('../.mac-runtime/StudioPanel',import.meta.url));
  const {stdout}=await promisify(execFile)(program,['--cheer-fixture'],{timeout:5000});
  const {frames,baseline,history,jump,other}=JSON.parse(stdout);
  const {tracker}=await import('../跑操团V12/panel-events.mjs');
  const scan=tracker({conversation:true});
  assert.deepEqual(history.slice(1),baseline.slice(0,2));
  assert.deepEqual(scan.tick(baseline),[]);
  assert.deepEqual(scan.tick(history),[]);
  assert.equal(frames.length,64);
  for(const row of [...jump,...other])assert.equal(row.key,undefined);
  const {stage}=await setup(t);
  const io=stage.interactions;
  io.game.host.open();
  const fake=Object.assign(new EventEmitter(),{stdout:new PassThrough(),kill(){this.stdout.end()}});
  const finish=connectReader(io,()=>fake);
  const send=(rows,connected=true)=>fake.stdout.write(JSON.stringify({connected,rows})+'\n');
  try{
    send([]);
    for(const [offset,side] of [[0,'yi'],[16,'bu'],[32,'yi'],[48,'bu']]){
      const before=io.game.snapshot().camps[side].votes;
      for(let i=0;i<16;i++){
        const rows=frames[offset+i];
        assert.equal(rows.length,Math.min(3,i+1));
        send(rows);
        send(rows);
        const tally=io.game.snapshot().camps[side];
        assert.equal(tally.votes,before+(i===15?14:Math.min(12,i+1)));
        assert.equal(tally.boost,8*Math.floor(tally.votes/10));
      }
    }
    send([],false);
    send(frames[63]);send(frames[63]);
    assert.equal(io.summary().interaction.comments,56);
    assert.equal(io.summary().interaction.gifts,0);
  }finally{finish()}
});

test('Mac 起跑线在连接和本机场次都就绪后才播放伴奏，断线不会播放互动音效',()=>{
  const calls=[];
  const audio=Object.assign(Object.create(RunAudio.prototype),{
    ctx:{currentTime:0},stop(){},play(group){calls.push(group)}
  });
  const state={source:{connected:false},host:{ready:true},lobby:{time:0,hop:null},round:1};
  RunAudio.prototype.update.call(audio,state);
  assert.deepEqual(calls,[]);
  state.source.connected=true;
  RunAudio.prototype.update.call(audio,state);
  assert.ok(calls.length>0 && calls.every(x=>x==='music'));
  calls.length=0;
  state.source.connected=false;
  state.lobby.hop={at:0};
  RunAudio.prototype.update.call(audio,state);
  assert.deepEqual(calls,[]);
});

test('Mac encoder muxes video and sound into a decodable loopback FLV',{skip:!mac,timeout:30000},async t=>{
  const binary=fileURLToPath(new URL('../.mac-runtime/ffmpeg',import.meta.url));
  const {stdout:webm}=await promisify(execFile)(binary,['-v','error','-f','lavfi','-i','testsrc2=size=320x180:rate=45',
    '-f','lavfi','-i','sine=frequency=440:sample_rate=48000','-t','2.5','-c:v','libvpx','-deadline','realtime',
    '-c:a','libopus','-f','webm','pipe:1'],{encoding:'buffer',timeout:15000});
  const {origin}=await setup(t);
  const media=await fetch(origin+'/stage.flv',{signal:AbortSignal.timeout(10000)});
  const reader=media.body.getReader();
  try{
    const upload=await fetch(origin+'/frame?id='+randomUUID(),{method:'POST',headers:{origin},body:webm});
    assert.equal(upload.status,204);
    let buffer=Buffer.alloc(0), offset=13, video=0, audio=0;
    while(video<45||audio<30){
      const {value,done}=await reader.read();
      assert.equal(done,false);
      buffer=Buffer.concat([buffer,value]);
      while(offset+15<=buffer.length){
        const size=buffer.readUIntBE(offset+1,3), end=offset+15+size;
        if(end>buffer.length)break;
        if(buffer[offset]===9 && (buffer[offset+11]&15)===7 && buffer[offset+12]===1)video++;
        if(buffer[offset]===8 && (buffer[offset+11]>>4)===10 && buffer[offset+12]===1)audio++;
        offset=end;
      }
    }
    assert.equal(buffer.subarray(0,3).toString(),'FLV');
    const info=await fetch(origin+'/status').then(r=>r.json());
    assert.equal(info.ready,true);
    assert.equal(info.source.connected,false);
    assert.equal(info.commentary.used,0);
  }finally{await reader.cancel()}
});

test('Native window requires the local reader and excludes previews and mirror sessions',()=>{
  for(const mode of [{},{preview:true},{mirror:true},{localPanel:true,preview:true},{localPanel:true,mirror:true}])
    assert.throws(()=>createStage({...mode,windowMode:true}));
});

test('Mac 短时上报延迟只暂停收礼，两次新读取后恢复，持续停更仍需手动确认', {skip:!mac}, async t=>{
  let now=0,panel;
  const stage=createStage({localPanel:true,windowMode:true,outputClock:()=>now,
    readerFactory(r){panel=r;return ()=>{};},
    commentaryOptions:{voice:{close(){},warm(){},render:async()=>null},api:{used:0}}});
  stage.server.listen(0,'127.0.0.1');await once(stage.server,'listening');
  const origin='http://127.0.0.1:'+stage.server.address().port;
  const studio=await fetch(origin+'/events');
  const player=await fetch(origin+'/events',{headers:{'user-agent':'BearStage/1'}});
  t.after(async()=>{await Promise.all([studio.body.cancel(),player.body.cancel()]);await stage.stop();});
  const post=(path,obj)=>fetch(origin+path,{method:'POST',headers:{origin,'content-type':'application/json',
    'user-agent':path==='/window-meter'?'BearStage/1':'Host'},body:JSON.stringify(obj)});
  const meter=async()=>assert.equal((await post('/window-meter',{fps:45,peak:.3,gap:3,accepted:0,spoken:0})).status,204);
  const command=async(action,value)=>assert.equal((await post('/host',{action,value,phase:'lobby',round:1})).status,200,action);
  const status=()=>fetch(origin+'/status').then(r=>r.json());
  await command('input','panel');panel.heartbeatUpdate({connected:true});
  await meter();await command('open');await command('gifts',true);
  now=1199;
  assert.equal((await status()).director.gifts,true);
  assert.equal((await status()).commentary.mode,'chat');
  now=1200;
  const stale=await status();
  assert.equal(stale.windowReady,false);
  assert.equal(stale.director.reason,'ready');
  assert.equal(stale.director.reconnecting,true);
  assert.equal(stale.director.giftPending,true);
  assert.equal(stale.director.available,false);
  assert.equal(stale.director.gifts,false);
  assert.equal(stale.commentary.mode,'chat');
  assert.equal(stage.interactions.game.snapshot().paused,false);
  const read=()=>panel.heartbeatUpdate({connected:true});
  read();read();
  assert.equal((await status()).director.gifts,false);
  now=4999;
  await meter();
  assert.equal((await status()).director.ready,true);
  read();
  assert.equal((await status()).director.gifts,false);
  read();
  const live=await status();
  assert.equal(live.director.gifts,true);
  assert.equal(live.director.breaks,0);
  now+=5000;
  const stopped=await status();
  assert.equal(stopped.director.reason,'output');
  assert.equal(stopped.commentary.mode,'off');
  assert.equal(stage.interactions.game.snapshot().paused,true);
  await meter();
  assert.equal((await status()).director.ready,false);
  assert.equal((await status()).commentary.mode,'off');
  await command('open');
  assert.equal((await status()).director.gifts,false);
  await command('gifts',true);
  // No status query in the gap. The first returning packet must check it.
  now+=5000;
  await meter();
  const recovered=await status();
  assert.equal(recovered.windowReady,true);
  assert.equal(recovered.director.ready,false);
  assert.equal(recovered.director.gifts,false);
  assert.equal(recovered.director.reason,'output');
  assert.equal(panel.event({type:'gift',name:'小雨',gift:'小心心',id:1}).status,409);
  assert.equal(stage.interactions.summary().hearts.received,0);
});

test('Mac 竖屏窗口默认单句聊天，只有控制页能切换，重载保留关闭选择', {skip:!mac}, async t=>{
  let panel,warms=0;
  const requests=[],clips=[];
  const {origin}=await setup(t,{localPanel:true,windowMode:true,
    readerFactory(r){panel=r;return ()=>{};},
    commentaryOptions:{
      voice:{close(){},warm(){warms++;},async render(speaker,text){
        clips.push([speaker,text]);
        return Buffer.alloc(44+48000*2).toString('base64');
      }},
      api:{get used(){return requests.length;},async chat(message){
        requests.push(message);
        return {source:'deepseek',text:'像一只红色小熊掌！'};
      }}
    }});
  const headers={origin,'user-agent':'BearStage/1','Content-Type':'application/json'};
  const post=(obj,options=headers)=>fetch(origin+'/window-meter',{headers:options,method:'POST',body:JSON.stringify(obj)});
  const meter={fps:45,peak:.31,gap:9,accepted:0,spoken:0,reply:'ai'};
  const output=await fetch(origin+'/events',{headers});
  assert.equal(warms,0);
  let stream=await fetch(origin+'/events');
  assert.equal(warms,1);
  assert.deepEqual(requests,[]);
  assert.deepEqual(clips,[]);
  t.after(()=>Promise.all([stream.body.cancel(),output.body.cancel()]));
  const player=await fetch(origin+'/window.html',{headers}).then(r=>r.text());
  assert.match(player,/<html lang="zh" data-mac data-window>/);
  assert.equal((await fetch(origin+'/window.html')).status,404);
  assert.doesNotMatch(await fetch(origin).then(r=>r.text()),/<html lang="zh" data-mac data-window>/);
  for(const path of ['frame','stop','stage.flv','scene','source','event'])
    assert.equal((await fetch(origin+'/'+path,{headers,method:'POST'})).status,403);
  assert.equal((await post(meter,{...headers,origin:'https://example.invalid'})).status,403);
  assert.equal((await post({...meter,fps:-1})).status,400);
  assert.equal((await post(meter)).status,204);
  const info=await fetch(origin+'/status').then(r=>r.json());
  assert.equal(info.windowReady,true);
  assert.equal(info.source.connected,false);
  assert.equal(info.replyPreference,'chat');
  assert.equal(info.commentary.mode,'off');
  assert.equal(info.commentary.used,0);
  assert.equal(info.encoder,null);
  assert.equal(info.peak,.31);
  const choose=(mode,extra={})=>fetch(origin+'/window-reply',{method:'POST',
    headers:{origin,'Content-Type':'application/json',...extra},body:JSON.stringify({mode})});
  assert.equal((await choose('chat',{'user-agent':'BearStage/1'})).status,403);
  assert.equal((await choose('chat',{origin:'https://example.invalid'})).status,403);
  assert.equal((await choose('ai')).status,400);
  const status=()=>fetch(origin+'/status').then(r=>r.json());
  const command=async(action,value)=>assert.equal((await fetch(origin+'/host',{method:'POST',
    headers:{origin,'content-type':'application/json'},body:JSON.stringify({action,value,phase:'lobby',round:1})})).status,200);
  await command('input','panel');
  panel.heartbeatUpdate({connected:true});
  assert.equal((await status()).commentary.mode,'off');
  await command('open');
  assert.equal((await post({...meter,reply:'local'})).status,204);
  const opted=await status();
  assert.equal(opted.commentary.mode,'chat');
  assert.equal(opted.commentary.used,0);
  await command('gifts',true);
  panel.heartbeatUpdate({connected:false,reason:'read_error'});
  const lost=await status();
  assert.equal(lost.commentary.mode,'chat');
  assert.ok(lost.director.ready && lost.director.reconnecting && !lost.source.connected);
  // A native player receives a fresh, running frame even if chat is down.
  const frames=await fetch(origin+'/events',{headers});
  const reader=frames.body.getReader();
  let data='';
  const decoder=new TextDecoder();
  while(!data.includes('\n\n'))data+=decoder.decode((await reader.read()).value,{stream:true});
  const frame=JSON.parse(data.split('\n\n')[0].slice(6));
  await reader.cancel();
  assert.equal(frame.source.connected,false);
  assert.ok(frame.source.reconnecting && running(frame) && frame.liveReplies);
  assert.equal(hostStatus(frame),'互动重连中');
  assert.match(giftHeading(frame),/暂勿送礼/);
  assert.ok(motionClock()(frame,0,80)>frame.lobby.time);
  assert.equal(panel.event({id:50,type:'chat',name:'测试小熊',text:'布布加油'}).status,409);
  panel.heartbeatUpdate({connected:true});
  const baseline=await status();
  assert.ok(baseline.director.ready && !baseline.director.available);
  panel.heartbeatUpdate({connected:true});
  const recovered=await status();
  assert.ok(recovered.director.ready && recovered.director.gifts);
  assert.equal(recovered.commentary.mode,'chat');
  assert.equal(recovered.commentary.used,0);
  const incoming=(id,text)=>panel.event({id,type:'chat',name:'测试小熊',text}).body;
  assert.equal(incoming(1,'布布今天我捡到一片枫叶').intent,'singleChat');
  assert.equal(incoming(2,'我们一起去看大海吧').ignored,'chat_busy');
  const started=await status();
  assert.equal(started.commentary.voiced,1);
  assert.ok(started.commentary.lastChatTiming.modelMs>=0 && started.commentary.lastChatTiming.voiceMs>=0);
  assert.equal(started.commentary.pending,0);
  assert.equal(incoming(3,'我家小猫还在睡觉').ignored,'chat_busy');
  assert.ok(panel.event({type:'gift',name:'测试小熊',gift:'小心心',id:4}).body.ok);
  assert.equal((await status()).hearts.received,1);
  assert.deepEqual(requests,['布布今天我捡到一片枫叶']);
  assert.deepEqual(clips,[['布布','测试小熊，像一只红色小熊掌！']]);
  assert.deepEqual(await (await choose('local')).json(),{ok:true,mode:'local'});
  assert.equal((await status()).commentary.mode,'local');
  assert.deepEqual(await (await choose('chat')).json(),{ok:true,mode:'chat'});
  assert.equal((await status()).commentary.mode,'chat');
  assert.deepEqual(await (await choose('off')).json(),{ok:true,mode:'off'});
  const before=warms;
  panel.heartbeatUpdate({connected:false,reason:'slow'});
  panel.heartbeatUpdate({connected:true});panel.heartbeatUpdate({connected:true});
  assert.equal((await status()).commentary.mode,'off');
  await stream.body.cancel();
  await new Promise(resolve=>setTimeout(resolve,50));
  stream=await fetch(origin+'/events');
  assert.equal(warms,before);
  assert.match(await fetch(origin).then(r=>r.text()),/value="off" selected/);
  assert.equal((await post(meter)).status,204);
  await command('open');
  const reloaded=await status();
  assert.equal(reloaded.replyPreference,'off');
  assert.equal(reloaded.commentary.mode,'off');
  assert.equal(reloaded.commentary.used,1);
  await new Promise(resolve=>setTimeout(resolve,1550));
  assert.equal((await fetch(origin+'/status').then(r=>r.json())).windowReady,false);
});

test('Mac receipts after image removal skip history, count new hearts once and only credit combo increments',async t=>{
  const {stage}=await setup(t);
  stage.interactions.game.host.open();
  stage.interactions.game.host.gifts=true;
  const fake=Object.assign(new EventEmitter(),{stdout:new PassThrough(),kill(){this.stdout.end()}});
  const finish=connectReader(stage.interactions,()=>fake);
  const send=rows=>fake.stdout.write(JSON.stringify({connected:true,rows})+'\n');
  const status=()=>stage.interactions.summary();
  const heart=(name,n=1)=>({area:'gift',structured:true,images:[],parts:[name,'送出','小心心','x'+n]});
  try{
    const history=[heart('甲'),heart('乙')];
    send(history);
    send([...history,{...heart('丙'),area:'chat'}]);
    assert.equal(status().reader.readable,2);
    assert.equal(status().reader.dispatched,0);
    assert.equal(status().hearts.received,0);
    send([...history,heart('丙')]);
    send([...history,heart('丙')]);
    assert.equal(status().hearts.received,1);
    assert.equal(status().hearts.joined,1);
    send([history[1],heart('丙',3)]);
    send([history[1],heart('丙',3)]);
    assert.equal(status().hearts.received,3);
    assert.equal(status().reader.dispatched,2);
    assert.equal(status().count,1);
    assert.equal(status().commentary?.used??0,0);
  }finally{finish()}
});

test('Mac 礼物区跨轮回滚、快速翻页和缺行恢复不重放，随后同款新行和连送能正常触发',{skip:!mac},async t=>{
  const program=fileURLToPath(new URL('../.mac-runtime/StudioPanel',import.meta.url));
  const {stdout}=await promisify(execFile)(program,['--gift-window-fixture'],{timeout:10000});
  const {normal,jump,back}=JSON.parse(stdout);
  const {tracker}=await import('../跑操团V12/panel-events.mjs');
  function read(frames){
    const scan=tracker({seed:'offline-pane',conversation:true,singleChat:true});
    return frames.map((rows,i)=>{
      for(const row of rows)assert.match(row.ref,/^\d+\.\d+$/);
      return scan.tick(rows,i*850+(i>=7?600000:0)).map(e=>e.gift+'×'+e.count);
    });
  }
  const one='小心心×1', extra='小心心×2';
  assert.deepEqual(read(normal),[
    [],[one,'大啤酒×1',one],['抖音×1'],[one,one],['玫瑰×1'],[extra],['鲜花×2'],
    [],[],[],[],[],[],[one],[],[extra],[]
  ]);
  assert.deepEqual(read(jump),[[],[],[],[],[],[],[one],[extra]]);
  assert.deepEqual(read(back),[[],[],[],[],[],[],[one],[]]);

  // Switching an existing, unnumbered reader to numbered receipts: no
  // catch-up on reconnect, even when the first screen is scrolled twice.
  const {stage}=await setup(t);
  const io=stage.interactions,game=io.game;
  game.host.open();game.host.gifts=true;
  const fake=Object.assign(new EventEmitter(),{stdout:new PassThrough(),kill(){this.stdout.end()}});
  const finish=connectReader(io,()=>fake);
  const send=rows=>fake.stdout.write(JSON.stringify({connected:true,rows})+'\n');
  try{
    send(jump[0].map(({ref,...row})=>row));
    fake.stdout.write('{"connected":false,"reason":"read_error"}\n');
    for(const rows of jump.slice(0,6))send(rows);
    assert.equal(io.summary().reader.dispatched,0);
    assert.equal(game.players.length,0);
    assert.equal(game.course.yi.water+game.course.bu.water,0);
    send(jump[6]);send(jump[6]);send(jump[7]);send(jump[7]);
    assert.equal(io.summary().hearts.received,3);
    assert.equal(io.summary().reader.dispatched,2);
    assert.equal(game.players.length,1);
    assert.equal(game.course.yi.water+game.course.bu.water,0);
  }finally{finish()}
});

test('Mac Vision reads a wrapped heart count, skips history and never replays a reconnect', {skip:!mac}, async t=>{
  const program=fileURLToPath(new URL('../.mac-runtime/StudioPanel',import.meta.url));
  const {stdout}=await promisify(execFile)(program,['--vision-fixture'],{timeout:15000});
  const {initial,rows}=JSON.parse(stdout);
  assert.deepEqual(initial,[]);
  assert.equal(rows.length,3);
  for(const row of rows){
    assert.equal(row.area,'gift');
    assert.deepEqual(row.parts.slice(1),['送出','小心心','x1']);
  }
  const {stage}=await setup(t);
  stage.interactions.game.host.open();
  stage.interactions.game.host.gifts=true;
  const fake=Object.assign(new EventEmitter(),{stdout:new PassThrough(),kill(){this.stdout.end()}});
  const finish=connectReader(stage.interactions,()=>fake);
  const send=rows=>fake.stdout.write(JSON.stringify({connected:true,rows})+'\n');
  const status=()=>stage.interactions.summary();
  try{
    send([rows[0]]);
    assert.equal(status().hearts.received,0);
    send(rows);
    send(rows);
    assert.equal(status().hearts.received,2);
    assert.equal(status().hearts.joined,2);
    fake.stdout.write('{"connected":false,"reason":"window"}\n');
    send([...rows,{...rows[1],parts:['断线期间','送出','小心心','x1']}]);
    send(rows);
    assert.equal(status().hearts.received,2);
    assert.equal(status().reader.dispatched,2);
  }finally{finish()}
});

test('主持人四个时段均保持原音高 1.25 倍，原速缓存重算，已加速的原样复用', {skip:!mac}, async t=>{
  const {mkdtempSync,rmSync,mkdirSync,readFileSync,writeFileSync}=await import('node:fs');
  const {join}=await import('node:path');
  const {tmpdir}=await import('node:os');
  const {createHash}=await import('node:crypto');
  const {readClips}=await import('./host-voice/presenter.mjs');
  const lines=JSON.parse(readFileSync(new URL('./host-voice/presenter-lines.json',import.meta.url)));
  const dir=mkdtempSync(join(tmpdir(),'presenter-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const source=join(dir,'presenter-original-100'),cache=join(dir,'presenter-v1');
  mkdirSync(source);mkdirSync(cache);
  function tone(seconds){
    const n=24000*seconds,b=Buffer.alloc(44+2*n);
    b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);
    b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(24000,24);b.writeUInt32LE(48000,28);
    b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(2*n,40);
    for(let i=0;i<n;i++)b.writeInt16LE(Math.round(12000*Math.sin(2*Math.PI*440*i/24000)),44+2*i);
    return b;
  }
  const normal=tone(5),fast=tone(4);
  function name(text){return createHash('sha256').update(text).digest('hex')+'.wav'}
  for(const [phase,[text]] of Object.entries(lines)){
    writeFileSync(join(source,name(text)),normal);
    if(phase!=='finish')writeFileSync(join(cache,name(text)),phase==='start'?fast:phase==='run'?Buffer.alloc(60):normal);
  }
  writeFileSync(join(cache,name(lines.run[1])),normal); // no source available to prove the tempo
  const bank=readClips(cache);
  assert.equal(Object.keys(bank).length,4);
  for(const [phase,clips] of Object.entries(bank)){
    assert.equal(clips.length,1);
    const [{seconds,bytes}]=clips;
    assert.ok(Math.abs(seconds-4)<.04);
    assert.equal(seconds,(bytes.length-44)/48000);
    assert.equal(bytes.readUInt32LE(4)+8,bytes.length);
    assert.equal(bytes.readUInt32LE(40)+44,bytes.length);
    if(phase==='start')assert.deepEqual(bytes,fast);
    let crossings=0;
    for(let i=46;i<bytes.length;i+=2)if(bytes.readInt16LE(i-2)<=0 && bytes.readInt16LE(i)>0)crossings++;
    assert.ok(Math.abs(crossings/seconds-440)<2);
    assert.deepEqual(readFileSync(join(source,name(clips[0].text))),normal);
  }
});

test('Mac 竖屏管道独立于 HTTP 传输，数据须来自实际窗口，真实断开仍停止', {skip:!mac},async t=>{
  let now=0,panel;
  const {stage,origin}=await setup(t,{localPanel:true,windowMode:true,outputClock:()=>now,
    readerFactory(r){panel=r;return ()=>{};},
    commentaryOptions:{voice:{close(){},warm(){},render:async()=>null},api:{used:0}}});
  const child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough()});
  stage.attachWindow(child);
  assert.throws(()=>stage.attachWindow(child));
  const send=msg=>child.stdout.write(JSON.stringify(msg)+'\n');
  const meter={fps:45,peak:.51,gap:4,accepted:0,spoken:0};
  const snap=()=>fetch(origin+'/status').then(r=>r.json());
  const desk=await fetch(origin+'/events');
  t.after(()=>desk.body.cancel());
  const post=(path,obj)=>fetch(origin+path,{method:'POST',headers:{origin,'content-type':'application/json',
    'user-agent':path==='/window-meter'?'BearStage/1':'Host'},body:JSON.stringify(obj)});
  const command=async(action,value)=>assert.equal((await post('/host',{action,value,phase:'lobby',round:1})).status,200);
  send({type:'meter',data:meter});
  assert.equal((await snap()).windowReady,false);
  const first=once(child.stdin,'data');
  send({type:'ready'});
  assert.equal(JSON.parse(String((await first)[0])).round,1);
  assert.equal((await post('/window-meter',meter)).status,400);
  send({type:'meter',data:{...meter,peak:-1}});
  assert.equal((await snap()).windowReady,false);
  send({type:'meter',data:meter});
  await command('input','panel');panel.heartbeatUpdate({connected:true});
  await command('open');await command('gifts',true);
  for(let i=0;i<32;i++){
    now+=330;
    send({type:'meter',data:meter});
    if(i%2===0)panel.heartbeatUpdate({connected:true});
  }
  const x=await snap();
  assert.ok(x.windowPipe && x.windowReady && x.director.ready && x.director.gifts);
  assert.equal(x.director.breaks,0);
  assert.equal(x.peak,.51);
  child.stdout.end();
  await once(child.stdin,'finish');
  const off=await snap();
  assert.ok(!off.windowPipe && !off.windowReady && !off.director.ready && !off.director.gifts);
  assert.equal(off.director.reason,'output');
});
