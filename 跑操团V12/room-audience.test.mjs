import test from 'node:test';
import assert from 'node:assert/strict';
import {createInteractions} from './events.mjs';
import {Commentary} from './commentary.mjs';
import {parseRow} from './panel-events.mjs';
import {PHOTO,gifts} from './gameplay/game.mjs';
import {Dialogue} from './dialogue.mjs';

const settle=()=>new Promise(resolve=>setImmediate(resolve));
const clip=Buffer.alloc(48000+44).toString('base64');
function boot(t,render){
  let now=0,n,id=0;
  const voices=[],apiCalls=[];
  const api=createInteractions(()=>now,undefined,(v,w)=>n.cue(v,w),true);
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
test('客厅互动才骑车，发言去重，转正式队员不重复，不带进下一轮',t=>{
  const {g,chat,pay,api,step}=boot(t);
  g.activities.start(g.lobby,0,'pillow');
  const names=()=>g.snapshot().lobby.riders.map(r=>r.name);
  for(const text of ['加我','找我','🙂','加入','点赞','救布布'])chat('空白测试',text);
  assert.deepEqual(names(),[]);
  chat('小软糖','你好','fixed-uid');chat('小软糖','布布','fixed-uid');
  chat('桃桃','海边');chat('果冻','小熊跳一下');chat('布丁','一二');chat('芝士','太可爱啦');
  assert.deepEqual(names(),['小软糖','桃桃','果冻','布丁','芝士']);
  assert.equal(g.players.length,0);
  pay('小软糖','小心心','fixed-uid');
  assert.equal(g.players.length,1);
  assert.equal(names().filter(n=>n==='小软糖').length,1);
  assert.doesNotMatch(JSON.stringify(g.snapshot()),/private-user|fixed-uid|observer:/);
  assert.doesNotMatch(JSON.stringify(api.summary()),/小软糖|桃桃|芝士/);
  g.depart('time');
  assert.equal(g.riders,null);assert.equal(g.players.length,1);
  g.event('photo');step(PHOTO);
  assert.deepEqual(names(),[]);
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
  assert.equal(line.text,g.lobby.hello.text);
  step(2);send(greet,'same');assert.equal(await frame(),null);assert.equal(g.lobby.hello.at,0);
  const first={...gift,id:'unique-heart'};
  send(first,'same');assert.equal(send(first,'same').ignored,'duplicate');
  line=await frame();
  assert.ok(line.thanks && line.room);assert.match(line.text,/芝士团子/);assert.match(line.text,/欢迎.*入队/);
  assert.equal(line.text,g.lobby.receipt.text);assert.match(g.lobby.receipt.text,/芝士团子/);assert.equal(g.players.length,1);
  step(5);send(gift,'same');line=await frame();
  assert.match(line.text,/打卡/);
  assert.equal(voices.length,3);assert.ok(voices.every(v=>v.includes(nick)));
  assert.deepEqual(apiCalls,[]);
  assert.doesNotMatch(JSON.stringify([api.summary(),n.info()]),/芝士团子|unique-heart/);
});
for(const room of [true,false])test((room?'客厅':'跑操')+'的十二种礼物都在本机读出昵称和礼物名',async t=>{
  const {g,pay,step,frame,voices,apiCalls}=boot(t);
  if(!room)g.depart('time');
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
test('正在合成的客厅致谢不串场，跑操问候带名字，合影时登记的礼物在新客厅播报',async t=>{
  const p=Promise.withResolvers();let first=true;
  const {g,pay,chat,step,frame,n,apiCalls}=boot(t,()=>{if(first){first=false;return p.promise;}return clip;});
  pay('糖果','小心心');g.depart('time');n.tick();p.resolve(clip);
  assert.equal(await frame(),null);
  chat('小南瓜','大家好');let line=await frame();assert.ok(line.welcome && !line.room);
  assert.match(line.text,/小南瓜/);assert.doesNotMatch(line.text,/客厅|入队/);
  g.event('photo');n.tick();assert.equal(n.frame(),null);
  assert.ok(pay('菠萝包','小心心').action.queued);assert.equal(await frame(),null);
  step(PHOTO);line=await frame();assert.ok(line?.room&&line.thanks);assert.match(line.text,/菠萝包/);
  assert.equal(g.players.length,1);assert.deepEqual(apiCalls,[]);
});
test('语音窗口只接收同场景的一句本机话，开口压低背景，转场立即停止',()=>{
  const gains=[],plays=[],stops=[];
  const ctx={currentTime:10,state:'running',createGain:()=>({connect(){},gain:{value:1,setTargetAtTime(){}}}),
    createBufferSource:()=>({connect(){},start(t){plays.push(t);},stop(t){stops.push(t);}})};
  const audio={mode:'lobby',ctx,channels:{voice:{}},voiceUntil:0,bed:{gain:{cancelScheduledValues(){},setTargetAtTime(x){gains.push(x);}}}};
  const d=new Dialogue(audio,null);
  d.update({source:{connected:true},lobby:{}},10.02,{});
  const line={speaker:'布布',kind:'local',text:'欢迎软糖来客厅！',buffer:{duration:2.5},room:true};
  assert.ok(d.voiceGap>15);
  assert.equal(d.offerLive({...line,room:false}),false);assert.equal(d.offerLive({...line,kind:'ai'}),false);
  assert.equal(d.offerLive(line),true);assert.equal(d.offerLive(line),false);
  assert.equal(plays.length,1);assert.deepEqual(gains,[.32,1]);
  d.reset();assert.equal(stops.length,1);assert.equal(d.voiceGap,0);
});
test('合影期间按下一场名册欢迎，不和上一场混淆',async t=>{
  const {g,pay,step,frame}=boot(t);
  g.depart('time');pay('小团子','小心心','old');await frame();step(2);
  g.event('photo');
  pay('小团子','小心心','old');pay('新糖果','棒棒糖','new');pay('新糖果','小心心','new');
  step(PHOTO);
  const first=await frame();assert.match(first.text,/小团子/);assert.match(first.text,/欢迎.*入队/);
  step(2);const second=await frame();assert.match(second.text,/新糖果/);assert.match(second.text,/欢迎.*入队/);
  step(2);const third=await frame();assert.match(third.text,/新糖果/);assert.match(third.text,/打卡/);
  assert.equal(g.players.length,2);
});
