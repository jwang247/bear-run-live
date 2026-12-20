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

const mac=process.platform==='darwin';
async function setup(t){
  const stage=createStage({localPanel:true,readLikes:async()=>null});
  t.after(()=>stage.stop());
  stage.server.listen(0,'127.0.0.1');
  await once(stage.server,'listening');
  return {stage,origin:'http://127.0.0.1:'+stage.server.address().port};
}

test('Mac defaults to local speech. Preview controls and foreign writes cannot drive the stage',async t=>{
  const {origin}=await setup(t);
  const html=await fetch(origin).then(r=>r.text());
  assert.equal(html.includes('data-mac>'),mac);
  assert.equal(html.includes('value="local" selected'),mac);
  assert.match(html,/screenVideo.srcObject=recorder.stream/);
  for(const path of ['/event','/source','/frame','/room']){
    const res=await fetch(origin+path,{method:'POST',headers:{origin:'https://example.invalid'},body:'{}'});
    assert.equal(res.status,403);
  }
  assert.equal((await fetch(origin+'/.mac-runtime/python3')).status,404);
});

test('Reader drops old gifts, chat imitations, permissions loss and reconnect replay',async t=>{
  const {stage}=await setup(t);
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

test('Mac standby music does not unlock offline interaction effects',()=>{
  const calls=[];
  const audio={ctx:{currentTime:0},stop(){},play(group){calls.push(group)},roomEffects(){assert.fail()}};
  const state={source:{connected:false},lobby:{time:0,receipt:{at:0}},round:1};
  RunAudio.prototype.update.call(audio,state);
  assert.deepEqual(calls,[]);
  audio.standbyMusic=true;
  RunAudio.prototype.update.call(audio,state);
  assert.ok(calls.length>0 && calls.every(x=>x==='music'));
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

test('Mac studio window shares the real stage, no dual encoder, always local speech', {skip:!mac}, async t=>{
  const stage=createStage({localPanel:true,windowMode:true,readLikes:async()=>null,
    commentaryOptions:{voice:{warm(){},close(){}},api:{used:0,reply(){assert.fail()}}}});
  stage.server.listen(0,'127.0.0.1');
  await once(stage.server,'listening');
  const origin='http://127.0.0.1:'+stage.server.address().port;
  const headers={origin,'user-agent':'BearStage/1','Content-Type':'application/json'};
  const post=(obj,options=headers)=>fetch(origin+'/window-meter',{headers:options,method:'POST',body:JSON.stringify(obj)});
  const meter={fps:45,peak:.31,gap:9,accepted:0,spoken:0,reply:'ai'};
  const stream=await fetch(origin+'/events');
  t.after(async()=>{await stream.body.cancel();await stage.stop()});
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
  assert.equal(info.commentary.mode,'local');
  assert.equal(info.commentary.used,0);
  assert.equal(info.encoder,null);
  assert.equal(info.peak,.31);
  await new Promise(resolve=>setTimeout(resolve,1550));
  assert.equal((await fetch(origin+'/status').then(r=>r.json())).windowReady,false);
});

test('Mac receipts after image removal skip history, count new hearts once and only credit combo increments',async t=>{
  const {stage}=await setup(t);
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
