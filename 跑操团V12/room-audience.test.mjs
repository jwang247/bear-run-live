import test from 'node:test';
import assert from 'node:assert/strict';
import {createInteractions} from './events.mjs';
import {Commentary} from './commentary.mjs';
import {parseRow} from './panel-events.mjs';
import {PHOTO,gifts} from './gameplay/game.mjs';

const settle=()=>new Promise(resolve=>setImmediate(resolve));
const clip=Buffer.alloc(48000+44).toString('base64');
function boot(t,render){
  let now=0,n,id=0;
  const voices=[],apiCalls=[];
  const api=createInteractions(()=>now,undefined,(...a)=>n.cue(...a),true);
  const heartbeat=()=>api.heartbeatUpdate({connected:true});
  heartbeat();
  const g=api.game;
  n=new Commentary({game:g,connected:()=>api.summary().source.connected,now:()=>now,
    api:{used:0,reply(v){apiCalls.push(v);throw Error('unexpected remote request');}},
    voice:{async render(speaker,spoken){voices.push(spoken);return render?render():clip;},close(){}}});
  n.setMode('ai');
  t.after(()=>n.close());
  const send=(input,uid='private-user-'+(++id))=>api.event({uid,id:++id,...input}).body;
  const chat=(name,text,uid)=>send({type:'chat',name,text},uid);
  const pay=(name,gift,uid)=>send({type:'gift',gift,name},uid);
  const step=sec=>{now+=sec*1000;heartbeat();g.tick(sec);n.tick();};
  const frame=async()=>{await settle();return n.frame();};
  return {g,n,api,voices,apiCalls,send,chat,pay,step,frame};
}
test('候跑问候和跳跃不占席，真实礼物只加一名队员，下一场重新组队',t=>{
  const {g,chat,pay,api,step}=boot(t);
  chat('小软糖','你好','fixed-uid');
  chat('果冻','小熊跳一下');
  assert.equal(g.players.length,0);
  pay('小软糖','小心心','fixed-uid');
  assert.equal(g.players.length,1);
  assert.doesNotMatch(JSON.stringify(g.snapshot()),/private-user|fixed-uid|observer:/);
  assert.doesNotMatch(JSON.stringify(api.summary()),/小软糖|果冻/);
  g.tick(g.lobby.remaining);
  assert.equal(g.players.length,1);
  g.event('photo');step(PHOTO);
  assert.equal(g.phase,'lobby');
  assert.equal(g.players.length,0);
});
test('真实面板格式的欢迎只点名，收到小心心才报入队，老队员再来是打卡',async t=>{
  const {n,api,g,send,frame,voices,step,apiCalls}=boot(t);
  const row=(area,parts)=>parseRow({area,parts,structured:true},{conversation:true});
  const nick='芝士团子';
  const greet=row('chat',[nick,'：','你好']);
  const gift=row('gift',[nick,'送出了','小心心','×1']);
  send(greet,'same');
  let line=await frame();
  assert.ok(line.room && line.welcome && !line.thanks && line.hasAudio);
  assert.match(line.text,/芝士团子/);assert.doesNotMatch(line.text,/入队/);assert.equal(g.players.length,0);
  assert.equal(n.audio(String(line.seq)).length,48044);
  assert.doesNotMatch(line.text,/客厅/);
  step(2);send(greet,'same');assert.equal(await frame(),null);
  const first={...gift,id:'unique-heart'};
  send(first,'same');assert.equal(send(first,'same').ignored,'duplicate');
  line=await frame();
  assert.ok(line.thanks && line.room);assert.match(line.text,/芝士团子/);assert.match(line.text,/欢迎.*入队/);
  assert.match(g.host.recent[0].text,/芝士团子.*加入跑操/);assert.equal(g.players.length,1);
  step(5);send(gift,'same');line=await frame();
  assert.match(line.text,/打卡/);
  assert.equal(voices.length,3);assert.ok(voices.every(v=>v.includes(nick)));
  assert.deepEqual(apiCalls,[]);
  assert.doesNotMatch(JSON.stringify([api.summary(),n.info()]),/芝士团子|unique-heart/);
});
for(const room of [true,false])test((room?'候跑':'跑操')+'的十二种礼物都在本机读出昵称和礼物名',async t=>{
  const {g,pay,step,frame,voices,apiCalls}=boot(t);
  if(!room)g.tick(g.lobby.remaining);
  for(const {gift} of gifts){
    const name='薄荷拿铁';
    assert.equal(pay(name,gift,'guest').ok,true,gift);
    const line=await frame();
    assert.ok(line?.thanks && line.hasAudio,gift);assert.equal(!!line.room,room);
    for(const value of [line.text,voices.at(-1)])assert.ok(value.includes(name)&&value.includes(gift),value);
    step(2);
  }
  assert.deepEqual(apiCalls,[]);
});
test('正在合成的候跑致谢不串场，跑操问候带名字，合影时登记的礼物静默入队',async t=>{
  const p=Promise.withResolvers();let first=true;
  const {g,pay,chat,step,frame,n,apiCalls}=boot(t,()=>{if(first){first=false;return p.promise;}return clip;});
  pay('糖果','小心心');g.tick(g.lobby.remaining);n.tick();p.resolve(clip);
  assert.equal(await frame(),null);
  chat('小南瓜','大家好');let line=await frame();assert.ok(line.welcome && !line.room);
  assert.match(line.text,/小南瓜/);assert.doesNotMatch(line.text,/客厅|入队/);
  g.event('photo');n.tick();assert.equal(n.frame(),null);
  assert.ok(pay('菠萝包','小心心').action.queued);assert.equal(await frame(),null);
  step(PHOTO);assert.equal(await frame(),null);assert.equal(g.players[0].name,'菠萝包');
  assert.equal(g.players.length,1);assert.deepEqual(apiCalls,[]);
});
test('合影期间只更新下一场名册，下一场新收到的礼物仍可正常打卡',async t=>{
  const {g,pay,step,frame}=boot(t);
  g.tick(g.lobby.remaining);pay('小团子','小心心','old');await frame();step(2);
  g.event('photo');
  pay('小团子','小心心','old');pay('新糖果','棒棒糖','new');
  step(PHOTO);
  assert.equal(await frame(),null);
  assert.deepEqual(g.players.map(p=>p.name),['小团子','新糖果']);
  assert.ok(g.players[1].giant>g.now);
  step(2);pay('新糖果','小心心','new');
  const third=await frame();assert.match(third.text,/新糖果/);assert.match(third.text,/打卡/);
  assert.equal(g.players.length,2);
});
test('合影同时收到同类礼物不播报数量，相同用户只占一个名额',async t=>{
  const {g,pay,step,frame}=boot(t);
  g.tick(g.lobby.remaining);g.event('photo');
  pay('小团子','小心心','old');pay('新糖果','棒棒糖','new');pay('新糖果','小心心','new');
  assert.equal(g.nextInfo().nextSeats,2);
  assert.equal(await frame(),null);
  step(PHOTO);
  assert.equal(await frame(),null);
  step(2);
  assert.equal(await frame(),null);
  assert.deepEqual(g.players.map(p=>p.name),['小团子','新糖果']);
});
