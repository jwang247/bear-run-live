import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {fileURLToPath} from 'node:url';
import {Presenter,previewPresenter} from '../tools/host-voice/presenter.mjs';
import {PersonalVoice} from '../tools/host-voice/personal-voice.mjs';

const text='小禾，跑操团欢迎你！';
const fixture=previewPresenter('demo').bank.warm[0].bytes.toString('base64');

test('通用试玩包启用独立主持人声线，导入成品包只允许固定串场',async()=>{
  const demo=previewPresenter('demo');
  const imported=previewPresenter(fileURLToPath(new URL('../tools/host-voice/preview-demo/',import.meta.url)));
  const calls=[], voice={render:async(...args)=>{calls.push(args);return fixture;}};
  assert.equal(imported.dynamic,false);
  assert.equal(await imported.render(text,voice),null);
  assert.equal(demo.dynamic,true);
  assert.equal(demo.ready,true);
  for(const line of ['','小熊\n跳一下','密钥','123456','欢迎12345','你好，/../','好'.repeat(49)])
    assert.equal(await demo.render(line,voice),null);
  assert.equal(await demo.render(text,{...voice,enabled:false}),null);
  assert.equal(await demo.render(text,voice,{signal:AbortSignal.abort()}),null);
  assert.equal(await demo.render(text,voice,{timeoutMs:900}),fixture);
  assert.deepEqual(calls,[['主持人',text,{timeoutMs:900}]]);
});

function fake(t){
  const children=[];
  const host=new Presenter({},new PersonalVoice(()=>{
    const child=Object.assign(new EventEmitter(),{
      stdin:new PassThrough(),stdout:new PassThrough(),pid:1,exitCode:null,
      kill(){this.killed=true;}
    });
    children.push(child);
    return child;
  },'20000101-0000'));
  t.after(()=>host.close());
  host.warm();
  return {host,children,child:children[0]};
}

test('家用配音只发给所选模型，预热和忙时不排队，分片返回不截断',async t=>{
  const {host,child,children}=fake(t);
  assert.equal(host.ready,false);
  assert.equal(await host.render(text),null);
  assert.equal(children.length,1);
  assert.equal(child.stdin.read().toString(),'20000101-0000\n');
  child.stdout.write('READY\n');
  assert.equal(host.ready,true);
  const waiting=host.render(text,undefined,{timeoutMs:1234});
  assert.equal(await host.render('队伍来了。'),null);
  assert.deepEqual(JSON.parse(child.stdin.read().toString()),{text,ms:1234});
  child.stdout.write(fixture.slice(0,32768));
  assert.equal(host.ready,false);
  child.stdout.write(fixture.slice(32768)+'\n');
  assert.equal(await waiting,fixture);
  assert.equal(host.ready,true);
  const next=host.render(text);
  host.close();
  assert.equal(await next,null);
  assert.equal(child.killed,true);
  host.warm();
  assert.equal(children.length,2);
  assert.equal(host.ready,false);
});

test('取消立即释放调度，旧音频排空后才能再合成，超时会退避',async t=>{
  const {host,child,children}=fake(t);
  child.stdout.write('READY\n');
  const cancel=new AbortController();
  const reading=host.render(text,undefined,{signal:cancel.signal});
  cancel.abort();
  assert.equal(await reading,null);
  assert.equal(host.ready,false);
  child.stdout.write(fixture+'\n');
  assert.equal(host.ready,true);
  assert.equal(await host.render(text,undefined,{timeoutMs:10}),null);
  child.stdout.write(fixture+'\n');
  assert.equal(host.ready,false);
  assert.equal(await host.render(text),null);
  host.warm();
  assert.equal(children.length,1);
});

test('无效音频或意外退出不会切换音色、泄露报错或无限重启', async t=>{
  for(const fault of ['bad audio','error','close']){
    const {host,child,children}=fake(t);
    child.stdout.write('READY\n');
    const reading=host.render(text,{render(){assert.fail('私人音色不能回退到通用主持人');}});
    if(fault==='bad audio')child.stdout.write('broken\n');
    else child.emit(fault,new Error('private'));
    assert.equal(await reading,null);
    assert.equal(host.ready,false);
    host.warm();
    assert.equal(children.length,1);
  }
});
