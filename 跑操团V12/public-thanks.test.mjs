import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {setImmediate as settle} from 'node:timers/promises';
import {createInteractions} from './events.mjs';
import {createDirector} from './director.mjs';
import {connectReader} from './start.mjs';
import {thanksLine} from './public-thanks.mjs';
import {WARMUP,ROUND} from './gameplay/game.mjs';
import {gifts} from './gameplay/gifts.mjs';

function scene(t,{preview=false,external=false,pipe=false,adapter}={}){
  let time=1000,panel,video=true,seq=0;
  const calls=[],clock=()=>time,interactions=createInteractions(clock,null,()=>{},preview),g=interactions.game;
  const reader=Object.assign(new EventEmitter(),{stdout:new PassThrough(),kill(){this.stdout.end()}});
  const director=createDirector({interactions,clock,localPanel:!external&&!preview,preview,clear(){},output:()=>video,
    readerFactory(rx){panel=rx;return pipe?connectReader(rx,()=>reader):()=>{};},
    thanksAdapter(req,signal){
      calls.push({...req,signal});
      return adapter?adapter(req,signal):{ok:true,target:'764.2468.822'};
    }});
  t.after(()=>director.close());
  const cmd=(action,value)=>director.command({action,value,name:'小叶',round:g.round,phase:g.phase});
  const rows=(n,panelPid=764)=>reader.stdout.write(JSON.stringify({connected:true,panelPid,
    rows:[{area:'gift',structured:true,parts:['小叶','送出','小心心','x'+n]}]})+'\n');
  if(!preview && !external){
    assert.ok(cmd('input','panel').ok);
    if(pipe)rows(1);
    else panel.bindPanel(764);
  }
  const beat=()=>director.heartbeatUpdate({connected:true});
  if(!pipe)beat();
  assert.ok(cmd('open').ok);
  if(!preview)assert.ok(cmd('gifts',true).ok);
  return {g,cmd,panel,calls,director,rows,beat,stats:()=>director.status().thanks,
    drop:()=>reader.stdout.write(JSON.stringify({connected:false,reason:'read_error'})+'\n'),
    hearts:()=>interactions.summary().hearts.received,
    videoOff(){video=false;director.guard();},
    advance(ms){while(ms>0){const step=Math.min(3000,ms);ms-=step;time+=step;beat();}},
    gift(name='小叶',gift='小心心',more={}){return panel.event({type:'gift',name,uid:'panel:'+name,id:'row:'+(++seq),gift,...more}).body;},
    async enable(){
      const r=await cmd('probeThanks');
      assert.ok(r.ok&&r.ticket);
      assert.ok(cmd('thanks',r.ticket).ok);
      return r.ticket;
    }};
}

test('固定短句仅使用已知礼物和安全昵称，拒绝把未知名称和指令带到公屏',()=>{
  for(const {gift} of gifts)assert.equal(thanksLine('一只小贝壳',gift),'谢谢一只小贝壳送的'+gift+'！');
  for(const name of ['a@b','12345678901','布布加油','💛','主播','加微信','http://abc.cn'])
    assert.equal(thanksLine(name,'可疑推广'),'谢谢你送的礼物！');
  assert.equal(thanksLine('小叶','thug life'),'谢谢小叶送的墨镜！');
  assert.equal(thanksLine('🐚一只小贝壳💗','小心心'),'谢谢一只小贝壳送的小心心！');
});

test('试玩只返回本地预览，外部来源和手工拼接的请求无法启用或发送',async t=>{
  for(const opts of [{preview:true},{external:true}]){
    const x=scene(t,opts);
    assert.ok(!(await x.cmd('probeThanks')).ok);
    assert.ok(!x.cmd('thanks',true).ok);
    if(opts.preview)assert.equal(x.cmd('trialHeart').thanksPreview,'谢谢小叶送的小心心！');
    assert.deepEqual(x.calls,[]);
  }
  const x=scene(t);
  x.gift();
  assert.ok(!x.cmd('thanks','谢谢小叶送的小心心！').ok);
  assert.deepEqual(x.calls,[]);
  const ticket=await x.enable();
  assert.ok(!x.cmd('thanks',ticket).ok);
  x.director.event({type:'gift',name:'小叶',gift:'小心心',uid:'panel:12',id:'row:999'});
  x.panel.event({type:'chat',name:'小兔',text:'我送了小心心',id:'chat'});
  assert.deepEqual(x.calls.map(c=>c.op),['probe']);
});

test('模拟原生读取器和公屏，忽略历史记录、重扫、重复连击及自己的回显',async t=>{
  const x=scene(t,{pipe:true});
  const ticket=await x.enable();
  x.rows(1);x.rows(2);x.rows(2);
  await settle();
  assert.equal(x.calls.length,2);
  const [probe,send]=x.calls;
  assert.equal(probe.text,'');assert.equal(probe.target,'');
  assert.equal(send.pid,764);assert.equal(send.target,'764.2468.822');
  assert.equal(send.text,'谢谢小叶送的小心心！');
  assert.ok(send.expiresAt>Date.now());
  assert.equal(x.stats().submitted,1);
  assert.equal(x.panel.event({type:'chat',name:'自己',text:'谢谢小叶送的小心心!',id:'echo'}).body.ignored,'self');
  const status=JSON.stringify(x.director.status());
  for(const secret of [send.target,send.text,'小叶',ticket,'panelPid'])assert.ok(!status.includes(secret));
  x.rows(3);x.rows(4);
  assert.equal(x.stats().skipped,2);
  assert.equal(x.calls.length,2);
  x.rows(5,801);
  assert.equal(x.stats().enabled,false);
});

test('按游戏确认的事件致谢，10 秒全局限频、同一人 30 秒，不积压、不补发',async t=>{
  const x=scene(t);
  await x.enable();
  x.gift('小叶','小心心',{id:'once'});
  await settle();
  assert.equal(x.gift('小叶','小心心',{id:'once'}).ignored,'duplicate');
  x.gift('小熊');x.advance(10000);x.gift('小叶');x.gift('小熊','新礼物');
  await settle();
  x.advance(20000);x.gift();
  await settle();
  assert.deepEqual(x.calls.slice(1).map(c=>c.text),['谢谢小叶送的小心心！','谢谢小熊送的礼物！','谢谢小叶送的小心心！']);
  assert.equal(x.stats().skipped,2);
  x.advance(30000);
  x.g.tick(WARMUP);x.g.tick(ROUND-2);
  assert.equal(x.gift('明明').action.queued,true);
  x.g.tick(12);
  assert.equal(x.calls.length,4);
});

test('关闭、失联、画面中断、需核对、换窗口或超时后旧确认失效',async t=>{
  for(const change of [x=>x.cmd('pause'),x=>x.cmd('gifts',false),x=>x.cmd('thanks',false),
    x=>x.panel.reviewGifts(1),x=>x.videoOff(),x=>x.panel.bindPanel(0),x=>x.advance(30001),x=>x.g.tick(WARMUP+1)]){
    const x=scene(t);
    const {ticket}=await x.cmd('probeThanks');
    change(x);
    assert.equal(x.cmd('thanks',ticket).ok,false);
    assert.equal(x.stats().enabled,false);
  }
});

test('模拟完整面板反复断线，跨场后首笔新礼物只入队、感谢一次，关闭功能不被重开',async t=>{
  for(const cancel of [null,'thanks','gifts']){
    const x=scene(t,{pipe:true});
    await x.enable();
    x.drop();x.rows(2);x.drop();
    assert.ok(x.stats().suspended && !x.stats().enabled);
    assert.ok(x.director.status().giftPending);
    if(cancel)assert.ok(x.cmd(cancel,false).ok);
    x.g.tick(WARMUP);x.g.tick(ROUND);x.g.tick(8);
    assert.equal(x.g.round,2);
    x.rows(4);await settle();
    assert.equal(x.hearts(),0);
    assert.equal(x.calls.length,1);
    x.rows(5);x.rows(5);await settle();
    assert.equal(x.hearts(),cancel==='gifts'?0:1);
    assert.equal(x.g.host.gifts,cancel!=='gifts');
    assert.equal(x.stats().enabled,!cancel);
    assert.equal(x.stats().suspended,false);
    assert.deepEqual(x.calls.map(r=>r.op),cancel?['probe']:['probe','probe','send']);
    if(!cancel)assert.equal(x.calls[2].text,'谢谢小叶送的小心心！');
  }
});

test('重连时有未读清记录，后续礼物能入场，公屏致谢保持关闭',async t=>{
  const x=scene(t,{pipe:true});
  await x.enable();
  x.drop();x.rows(1);
  x.panel.reviewGifts(1);
  x.rows(1);x.rows(2);x.rows(2);
  await settle();
  assert.equal(x.hearts(),1);
  assert.equal(x.g.host.gifts,true);
  assert.equal(x.stats().enabled,false);
  assert.equal(x.stats().suspended,false);
  assert.deepEqual(x.calls.map(r=>r.op),['probe']);
});

test('发送中掉线立即取消，核验后只感谢新礼物，不补发旧消息',async t=>{
  let finish;
  const x=scene(t,{adapter:req=>req.op==='probe'?{ok:true,target:'1.2.3'}:new Promise(resolve=>finish=resolve)});
  await x.enable();x.gift();x.gift('小熊');
  assert.equal(x.stats().sending,true);assert.equal(x.calls.length,2);
  x.panel.heartbeatUpdate({connected:false,reason:'window'});
  assert.equal(x.calls[1].signal.aborted,true);
  x.beat();x.beat();
  assert.ok(x.g.host.ready&&x.g.host.gifts);
  finish({ok:true});await settle();
  assert.equal(x.stats().submitted,0);
  assert.deepEqual(x.calls.map(c=>c.op),['probe','send','probe']);
  assert.equal(x.stats().enabled,true);
  x.advance(31000);x.gift();
  assert.equal(x.calls.length,4);
  finish({ok:true});await settle();
  assert.equal(x.stats().submitted,1);
});

test('探测失败、歧义目标、草稿、超时和未知错误均中止，不重试不泄露原始错误',async t=>{
  for(const response of [{ok:false,reason:'busy'},{ok:true,target:'bad window'},{ok:true}]){
    const x=scene(t,{adapter:()=>response});
    assert.ok(!(await x.cmd('probeThanks')).ok);
    assert.equal(x.stats().enabled,false);
  }
  for(const reason of ['busy','expired','layout','changed','未知内容']){
    const x=scene(t,{adapter:req=>req.op==='probe'?{ok:true,target:'1.2.3'}:{ok:false,reason}});
    await x.enable();x.gift();await settle();
    assert.equal(x.stats().reason,reason==='未知内容'?'failed':reason);
    assert.equal(x.stats().enabled,false);
    x.advance(31000);x.gift();
    assert.equal(x.calls.length,2);
  }
});
