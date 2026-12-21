import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createStage} from './stage-feed.mjs';

// Bind only an ephemeral loopback port. No encoder, reader or live upstream.
async function fixture(t,options={preview:true}){
  const stage=createStage(options);
  stage.server.listen(0,'127.0.0.1');
  await once(stage.server,'listening');
  const origin='http://127.0.0.1:'+stage.server.address().port;
  let stream;
  t.after(async()=>{
    try{await stream?.cancel();}finally{await stage.stop();}
  });
  async function connect(){
    const response=await fetch(origin+'/events');
    assert.equal(response.status,200);
    assert.match(response.headers.get('content-type'),/^text\/event-stream/);
    stream=response.body;
  }
  const post=async (patch={},headers={})=>{
    const data={round:1,phase:'lobby',x:.2,y:.5,...patch};
    const response=await fetch(origin+'/coach-pointer',{method:'POST',
      headers:{origin,'content-type':'application/json',...headers},body:JSON.stringify(data)});
    const body=await response.text();
    if(response.status===204)assert.equal(body,'');
    return response.status;
  };
  const status=async()=> (await fetch(origin+'/status')).json();
  return {connect,post,status,game:stage.interactions?.game};
}

test('只有已连接的同源主持台可以移动熊爪，播放器和无连接请求不能操作',async t=>{
  const {connect,post,game}=await fixture(t);
  assert.equal(await post(),403);
  await connect();
  assert.equal(await post({},{origin:'https://example.invalid'}),403);
  assert.equal(await post({},{'user-agent':'Mozilla/5.0 BearStage/1'}),403);
  assert.equal(await post({},{'content-type':'text/plain'}),415);
  for(const patch of [{x:-.01},{y:1.01},{x:null},{x:'0.2'},{y:undefined},{y:false}]){
    assert.equal(await post(patch),400,JSON.stringify(patch));
  }
  assert.equal(game.snapshot().coach,null);
});

test('过期轮次或阶段静默忽略，正确坐标只改变虚拟教练，不算主持或观众互动',async t=>{
  const {connect,post,status,game}=await fixture(t);
  await connect();
  const before=await status();
  assert.equal(await post({round:2}),204);
  assert.equal(await post({phase:'race'}),204);
  assert.equal(game.snapshot().coach,null);
  assert.equal(await post(),204);
  const first=game.snapshot().coach;
  assert.equal(first.kind,'pointer');
  assert.deepEqual(first.pointer,{x:.2,y:.5});
  assert.equal(await post({x:0,y:1}),204);
  const next=game.snapshot().coach;
  assert.deepEqual(next.pointer,{x:0,y:1});
  assert.equal(next.seq,first.seq);
  const after=await status();
  assert.equal(after.director.manualActions,before.director.manualActions);
  assert.equal(after.director.seq,before.director.seq);
  assert.deepEqual(after.interaction,before.interaction);
  assert.equal(after.count,0);
  game.host.pause();
  assert.equal(await post(),204);
  assert.equal(game.snapshot().coach,null);
});

test('主持未开始时指针请求不激活本机舞台',async t=>{
  const {connect,post,game}=await fixture(t,{localPanel:true});
  await connect();
  assert.equal(await post(),204);
  assert.equal(game.host.ready,false);
  assert.equal(game.snapshot().coach,null);
});

test('镜像即使有画面连接也只读，指针请求不会转发',async t=>{
  const calls=[];
  const {connect,post}=await fixture(t,{mirror:true,mirrorFetch:async(url,{method})=>{
    calls.push([method,new URL(url).pathname]);
    return Response.json({});
  }});
  await connect();
  assert.equal(await post(),403);
  assert.ok(calls.length>0);
  assert.ok(calls.every(([method,path])=>method==='GET' && path==='/status'));
});
