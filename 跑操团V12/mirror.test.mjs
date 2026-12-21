import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {setImmediate as settle} from 'node:timers/promises';
import {createStage,releaseId} from './stage-feed.mjs';
import {launchMode} from './start.mjs';
import {createMirror} from './mirror.mjs';

// Never contact a live room. The original encoder intentionally has no
// remaining FLV viewers, as is normal after Studio switches to the mirror.
function fixture(){
  const status={app:'yierbubu-message-stage',release:releaseId,director:{ready:true},preview:false,ready:true,encoder:700,
    activeClients:0,clients:0,ageMs:5,source:{connected:true},fps:45,accepted:22,
    room:{phase:'lobby',round:3},hearts:{received:4},reader:{goodReads:850},
    commentary:{mode:'ai',used:2},waiting:2,privateData:'must not be exposed'};
  const frame={hosted:true,host:{ready:true},round:3,now:20,phase:'lobby',demo:false,
    lobby:{activity:{kind:'balloon',serial:4},likeSource:'studio',time:4,likes:45},
    players:[{id:1,name:'测试名字'}],source:{connected:true,ageMs:7},
    waiting:2,commentary:{room:true,seq:123,hasAudio:true,text:'欢迎测试队员'}};
  const audio=Buffer.alloc(90);audio.write('RIFF');audio.write('WAVE',8);
  const calls=[];
  let stream;
  function publish(f){
    const data=Buffer.from('data: '+JSON.stringify(f)+'\n\n');
    // Split a UTF-8 character and the event delimiter across packets.
    const cut=Math.max(1,data.indexOf('测')+1);
    stream.enqueue(data.subarray(0,cut));
    stream.enqueue(data.subarray(cut,-1));
    stream.enqueue(data.subarray(-1));
  }
  const request=async(url,{method,redirect,signal})=>{
    calls.push({url,method,redirect});
    if(url==='http://127.0.0.1:8799/status')return Response.json(status);
    if(url==='http://127.0.0.1:8799/events'){
      const body=new ReadableStream({start(controller){
        stream=controller;
        signal.addEventListener('abort',()=>controller.error(Error('cancelled')),{once:true});
        publish(frame);
      }});
      return new Response(body,{headers:{'content-type':'text/event-stream; charset=utf-8'}});
    }
    if(url==='http://127.0.0.1:8799/commentary.wav?seq=123')
      return new Response(audio,{headers:{'content-type':'audio/wav'}});
    throw Error('unexpected request');
  };
  return {request,status,frame,publish,calls,audio};
}

test('独立试玩、正式启动、镜像使用不同端口和互斥的数据来源',()=>{
  assert.equal(releaseId,'interaction-20261221-13.1');
  assert.deepEqual(launchMode([]),{port:8799,mirror:false,preview:false,localPanel:true});
  assert.deepEqual(launchMode(['--mirror']),{port:8810,mirror:true,preview:false,localPanel:false});
  for(const args of [['--preview'],['--preview','--open']])
    assert.deepEqual(launchMode(args),{port:8912,mirror:false,preview:true,localPanel:false});
  assert.throws(()=>launchMode(['--mirror','--preview']));
  for(const options of [{preview:true},{localPanel:true},{upstream:()=>({})}])
    assert.throws(()=>createStage({mirror:true,...options}));
});

test('镜像只读同步原场次和当前配音，媒体状态属于新编码器，跨场与断连不重播',async()=>{
  let now=100;
  const f=fixture(),stage=createStage({mirror:true,mirrorFetch:f.request,clock:()=>now});
  assert.equal(stage.interactions,null);
  const ready=once(stage.server,'listening');
  stage.server.listen(0,'127.0.0.1');
  await ready;
  const uri='http://127.0.0.1:'+stage.server.address().port;
  const get=path=>fetch(uri+path,{signal:AbortSignal.timeout(2500)});
  const status=async()=>await (await get('/status')).json();
  const snapshot=async()=>{
    const response=await get('/events');
    const reader=response.body.getReader();
    const {value}=await reader.read();
    await reader.cancel();
    return JSON.parse(new TextDecoder().decode(value).split('\n\n')[0].slice(6));
  };
  try{
    assert.deepEqual(await snapshot(),f.frame);
    const s=await status();
    assert.equal(s.mirror,true);assert.equal(s.upstreamReady,true);
    assert.equal(s.ready,false);assert.equal(s.encoder,null);
    assert.equal(s.fps,undefined);assert.equal(s.accepted,undefined);
    assert.equal(s.privateData,undefined);assert.equal(s.ageMs,null);
    for(const key of ['hearts','room','reader','waiting','commentary'])
      assert.deepEqual(s[key],f.status[key]);
    const clip=await get('/commentary.wav?seq=123');
    assert.equal(clip.status,200);assert.deepEqual(Buffer.from(await clip.arrayBuffer()),f.audio);
    const forged=await get('/commentary.wav?seq=123%26extra');
    assert.equal(forged.status,404);
    const asset=await get('/phone-stage.mjs');
    assert.equal(asset.status,200);await asset.text();
    for(const url of ['/event','/source','/room','/scene']){
      const response=await fetch(uri+url,{method:'POST',headers:{origin:uri},body:'{}'});
      assert.equal(response.status,403);
      assert.equal((await response.json()).error,'mirror_read_only');
    }
    const stop=await fetch(uri+'/stop?id=00000000-0000-0000-0000-000000000000',
      {method:'POST',headers:{origin:uri}});
    assert.equal(stop.status,204);assert.equal((await status()).upstreamReady,true);
    const race={...f.frame,phase:'race',lobby:null,trackShape:'square',venue:'xmas',
      effects:[{kind:'emperor',until:72}],commentary:null};
    f.publish(race);await settle();
    assert.deepEqual(await snapshot(),race);
    assert.equal((await get('/commentary.wav?seq=123')).status,404);
    now+=1400;
    const stale=await snapshot();
    assert.equal(stale.source.connected,false);assert.deepEqual(stale.players,race.players);
    assert.equal(stale.commentary,null);assert.equal((await status()).upstreamReady,false);
    f.publish(race);await settle();
    assert.equal((await status()).upstreamReady,true);
    assert.ok(f.calls.every(c=>c.method==='GET' && c.redirect==='error' &&
      /^http:\/\/127\.0\.0\.1:8799\/(?:status|events|commentary\.wav\?seq=123)$/.test(c.url)));
    assert.equal(f.calls.filter(c=>c.url.includes('.wav')).length,1);
    assert.equal(f.calls.filter(c=>c.url.endsWith('/events')).length,1);
  }finally{await stage.stop();}
});

test('试玩、失效编码器、模拟画面及镜像链不能冒充真实数据源',async()=>{
  for(const change of [{release:'interaction-20261220-12.1'},{director:null},{preview:true},{ready:false},{encoder:null},{ageMs:5000},{mirror:true},{app:'another-app'}]){
    const f=fixture();Object.assign(f.status,change);
    const mirror=createMirror(f.request);
    try{
      await mirror.start();
      assert.equal(f.calls.length,1);assert.equal(mirror.frame(),null);
      assert.equal(mirror.status().upstreamReady,false);
    }finally{mirror.close();}
  }
  for(const change of [{demo:true},{source:{connected:true,preview:true}},{lobby:{activity:{},likeSource:'preview'}}]){
    const f=fixture();Object.assign(f.frame,change);
    const mirror=createMirror(f.request);
    try{
      await mirror.start();await settle();
      assert.equal(mirror.frame(),null);assert.equal(mirror.status().source.connected,false);
    }finally{mirror.close();}
  }
});
