import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as settle} from 'node:timers/promises';
import {createPublicThanks} from './public-thanks.mjs';

const target='813.400.1';
const same={ok:true,target};
async function fixture(confirm=true){
  let time=0,online=true,seq=0;
  const calls=[],answers=[];
  const client=createPublicThanks({
    clock:()=>time,allowed:()=>online,
    invoke(req,signal){calls.push({...req,signal});return answers.shift()??same;}
  });
  client.bindPanel(813);
  const {ticket}=await client.probe(1,'race');
  if(confirm)assert.ok(client.confirm(ticket,1,'race').ok);
  return {client,answers,calls,ticket,
    online(value){online=value;},
    async advance(ms){time+=ms;client.guard();await settle();},
    gift(name='新队员'){return client.receipt({name,uid:name,type:'gift',id:++seq},{type:'gift',action:'小心心'});}
  };
}

test('长时间断开仍保留确认意愿，恢复后重新验证同一个窗口并保留发送限频',async()=>{
  const {client,calls,online,advance,gift}=await fixture();
  await gift('甲');
  client.suspend();online(false);
  client.guard();client.suspend();
  assert.equal(client.status().enabled,false);
  assert.equal(client.status().suspended,true);
  assert.equal(client.status().available,false);
  await gift('乙');
  online(true);
  client.guard();
  assert.equal(calls.length,2);
  await client.resume();
  assert.equal(client.status().enabled,true);
  assert.equal(client.status().suspended,false);
  await gift('乙');
  await advance(10000);await gift('甲');await gift('丙');
  assert.equal(client.status().skipped,2);
  client.suspend();online(false);
  await advance(3600000);
  online(true);await client.resume();
  await gift('甲');
  assert.deepEqual(calls.map(c=>c.op),['probe','send','probe','send','probe','send']);
  for(const call of calls){
    assert.equal(call.target,call.op==='send'?target:'');
    if(call.op==='probe')assert.equal(call.text,'');
  }
  assert.ok(!JSON.stringify(client.status()).includes(target));
});

test('只有已确认的授权能恢复，手动关闭、更改进程、换公屏或发送失败都不自动重开',async()=>{
  const pending=await fixture(false);
  pending.client.suspend();await pending.client.resume();
  assert.equal(pending.client.confirm(pending.ticket,1,'race').ok,false);
  assert.equal(pending.calls.length,1);
  for(const kind of ['off','pid','target','sendFailure','offline','permission','unsupported','changed']){
    const {client,answers,calls,gift,advance}=await fixture();
    if(kind==='sendFailure'){
      answers.push({ok:false,reason:'busy'});await gift();
    }
    client.suspend();
    if(kind==='off')client.stop();
    else if(kind==='pid')client.bindPanel(818);
    else if(kind==='target')answers.push({ok:true,target:'813.400.9'});
    else answers.push({ok:false,reason:kind});
    await client.resume();
    const count=calls.length;
    await advance(90000);await client.resume();await gift('乙');
    assert.equal(calls.length,count,kind);
    assert.equal(client.status().suspended,false,kind);
    assert.equal(client.status().enabled,false,kind);
  }
});

test('遮挡与草稿只重试检查，指数退避封顶，不补发等待中的礼物',async()=>{
  const {client,answers,calls,gift,advance}=await fixture();
  answers.push(...['window','busy','expired','layout','window','window'].map(reason=>({ok:false,reason})));
  client.suspend();await client.resume();
  for(const delay of [2000,4000,8000,16000,30000,30000]){
    const n=calls.length;
    assert.equal(client.status().suspended,true);
    assert.equal((await client.probe(1,'race')).ok,false);
    await advance(delay-1);await gift();await client.resume();
    assert.equal(calls.length,n);
    await advance(1);
    assert.equal(calls.length,n+1);
  }
  assert.ok(calls.every(c=>c.op==='probe'));
  assert.equal(client.status().enabled,true);
  await gift('新礼物');
  assert.equal(client.status().submitted,1);
});

test('稳定重连当帧只允许一笔新礼物等待本次检查，取消和过期结果不产生后续发送',async()=>{
  for(const kind of ['ok','cancel','disconnect','changed','busy']){
    const {client,answers,calls,gift,advance}=await fixture();
    const check=Promise.withResolvers();
    answers.push(check.promise);
    client.suspend();
    const recovery=client.resume();
    const first=gift('甲');
    await gift('乙');
    assert.equal(calls.length,2);
    assert.equal(client.status().checking,true);
    if(kind==='cancel')client.stop();
    if(kind==='disconnect')client.suspend();
    if(kind==='changed')client.bindPanel(10);
    if(['cancel','disconnect','changed'].includes(kind))assert.equal(calls[1].signal.aborted,true);
    check.resolve(kind==='busy'?{ok:false,reason:'busy'}:same);
    await Promise.all([first,recovery]);
    await advance(10000);
    await client.resume();
    assert.deepEqual(calls.filter(c=>c.op==='send').map(c=>c.text),kind==='ok'?['谢谢甲送的小心心！']:[]);
  }
});

test('发送中断立即作废，旧发送返回不影响新授权，不重发这一笔',async()=>{
  const {client,answers,calls,gift,advance}=await fixture();
  const sending=Promise.withResolvers();
  answers.push(sending.promise);
  const old=gift();
  client.suspend();
  assert.equal(calls[1].signal.aborted,true);
  await client.resume();
  sending.resolve({ok:false,reason:'changed'});
  await old;
  assert.equal(client.status().enabled,true);
  assert.equal(client.status().skipped,1);
  assert.equal(client.status().submitted,0);
  await advance(30000);await gift();
  assert.equal(client.status().submitted,1);
  assert.deepEqual(calls.map(c=>c.op),['probe','send','probe','send']);
});
