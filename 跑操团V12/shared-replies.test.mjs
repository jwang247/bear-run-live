import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as settle} from 'node:timers/promises';
import {createInteractions} from './events.mjs';
import {Commentary} from './commentary.mjs';
import {speechText} from './companion.mjs';
import {parseRow} from './panel-events.mjs';

const audio=Buffer.alloc(44+48000*2).toString('base64');
function setup(t,{render,race=true}={}){
  let now=10000,serial=0,n;
  const heard=[],published=[],requests=[];
  const io=createInteractions(()=>now,null,(...args)=>n.cue(...args),false,(...args)=>n.single(...args));
  const g=io.game;
  const heartbeat=connected=>io.heartbeatUpdate({connected});
  heartbeat(true);g.host.open();g.host.control('gifts',true);
  if(race)g.tick(g.lobby.remaining);
  n=new Commentary({game:g,now:()=>now,connected:()=>io.summary().source.connected,
    api:{used:0,async chat(text){requests.push(text);return {reason:'offline'};}},
    voice:{async render(_,text){heard.push(text);return render?render():audio;},close(){}}});
  n.setMode('chat');
  t.after(()=>n.close());
  const send=(name,text,uid=name)=>{
    const row=parseRow({area:'chat',structured:true,parts:[name,'：',text]},{conversation:true,singleChat:true});
    assert.ok(row,text);
    return io.event({...row,uid,id:++serial}).body;
  };
  const advance=async ms=>{
    for(let left=ms;left>0;left-=50){
      const dt=Math.min(50,left);
      now+=dt;
      g.tick(dt/1000);n.tick();await settle();
      const line=n.frame();
      if(line&&line.seq!==published.at(-1)?.seq)published.push(line);
    }
  };
  return {io,g,n,send,advance,heartbeat,heard,published,requests};
}

test('热身和跑操的相同问题只答一次，分别显示昵称、读音，同一人重复发送不多占位置',async t=>{
  for(const race of [false,true]){
    const {send,n,g,advance,requests,heard,published,io}=setup(t,{race});
    send('Momo🌈','怎么进入？','a');
    await advance(350);
    send('Momo🌈','怎么加入','a');
    send('小梨','加入！','b');
    await advance(400);
    send('栗子','怎么进入？','c');
    assert.equal(heard.length,0);
    assert.equal(g.host.recent.length,4);
    await advance(300);
    assert.equal(heard.length,1);
    assert.match(heard[0],/^莫莫、小梨、栗子，.*发弹幕「加入」免费跑操/);
    assert.match(published[0].text,/^Momo🌈、小梨、栗子，/);
    assert.equal(n.info().groupReplies,1);
    assert.equal(n.info().groupViewers,3);
    assert.doesNotMatch(JSON.stringify(n.info()),/Momo|小梨|栗子|observer:/);
    assert.equal(io.summary().interaction.comments,4);
    assert.equal(g.players.length+g.pending.length,0);
    assert.deepEqual(requests,[]);
  }
});

test('带外文后缀的中文昵称在合并解说中只念中文，不截成半个外文单词',async t=>{
  const {send,advance,heard,published}=setup(t);
  send('小云.Pandaснёж','怎么加入','a');
  send('小梨','怎么加入','b');
  await advance(2400);
  assert.match(heard[0],/^小云、小梨，/);
  assert.match(published[0].text,/^小云、小梨，/);
});

test('只留一个同问组，长昵称和批量弹幕不溢出、不重播、不跨题',async t=>{
  const {send,n,advance,heard,published}=setup(t);
  for(let i=0;i<10;i++)send('山茶小熊团团圆圆快乐每一天'+i,'加入～');
  send('小梨','什么礼物可以弄？');
  await advance(5000);
  assert.equal(heard.length,1);
  assert.ok(speechText(heard[0]));
  assert.ok(published[0].text.length<=48);
  assert.match(heard[0],/等10位，.*发弹幕「加入」免费跑操/);
  assert.doesNotMatch(published[0].text,/小梨/);
  assert.equal(n.info().groupViewers,10);
  assert.equal(n.busy,false);
});

test('一秒一人持续问入队，当前句不切断，仍有同问的人再合并，单条不补播',async t=>{
  const {send,n,advance,heard,published,requests}=setup(t);
  for(let i=0;i<10;i++){
    send('果子'+i,'怎么加入');
    await advance(1000);
  }
  await advance(5500);
  assert.equal(heard.length,published.length);
  assert.ok(heard.length>=2&&heard.length<=4,heard.length);
  assert.ok(n.info().groupViewers>=8);
  assert.ok(heard.every(s=>/发弹幕「加入」免费跑操/.test(s)));
  assert.deepEqual(requests,[]);
  assert.equal(n.busy,false);
});

test('个人查队、礼物和自由聊天不拼接，不容许昵称和问题串到另一个回复里',async t=>{
  const {send,n,io,g,advance,heard,published,requests}=setup(t);
  const pay=io.event({type:'gift',name:'栗子',uid:'paid',gift:'小心心'}).body;
  assert.ok(pay.ok);
  await advance(100);
  const first=n.frame();
  assert.ok(first.thanks);
  send('栗子','怎么加入','paid');
  send('小雨','我在');
  send('小桃','怎么加入');
  send('小松','怎么加入');
  assert.equal(send('小熊','我昨天去公园放风筝').ignored,'chat_busy');
  await advance(2200);
  assert.equal(n.frame(),first);
  await advance(1500);
  assert.equal(published.length,2);
  assert.match(heard[1],/^小桃、小松，/);
  assert.doesNotMatch(heard[1],/小雨|栗子|小熊|已在本场/);
  assert.equal(g.players.length,1);
  assert.deepEqual(requests,[]);
  send('路人','什么礼物可以弄？');
  await advance(5500);
  assert.equal(published.length,2);
});

test('暂停、掉线、切场、关闭礼物和过期撤销合并，合成中的答案也重新校验',async t=>{
  for(const change of ['pause','offline','photo','race','gifts','time','off']){
    let finish;
    const {n,g,send,heartbeat,advance,heard,published}=setup(t,{race:change!=='race',
      render:()=>new Promise(resolve=>{finish=resolve;})});
    send('甲甲','怎么加入');send('乙乙','怎么加入');
    await advance(950);assert.equal(heard.length,1);
    if(change==='pause')g.paused=true;
    if(change==='offline')heartbeat(false);
    if(change==='photo')g.event('photo');
    if(change==='race')g.tick(g.lobby.remaining);
    if(change==='gifts')g.host.control('gifts',false);
    if(change==='time')await advance(6700);
    if(change==='off')n.setMode('off');
    n.tick();finish(audio);
    await settle();
    assert.equal(n.frame(),null,change);
    assert.equal(n.info().groupReplies,0,change);
    assert.equal(published.length,0,change);
  }
});

test('第一条咨询后真的收到礼物，个人入队立即生效，不能再把已入队者合进说明',async t=>{
  const {n,io,send,advance,published}=setup(t);
  send('小禾','怎么加入');
  send('果果','怎么加入');
  send('花花','怎么加入');
  assert.ok(io.event({type:'gift',gift:'小心心',name:'小禾',uid:'小禾'}).body.ok);
  await advance(4200);
  assert.ok(published[0].thanks);
  assert.match(published[1].text,/^果果、花花，/);
  assert.equal(n.info().groupViewers,2);
});

test('同一玩法的不同问法可以一起答，问应援和问合影也各自合并',async t=>{
  for(const [first,second,expected] of [
    ['怎么玩呀','没送礼怎么玩',/跳.*找找/],
    ['怎么投票','投票怎么玩',/一二加油.*布布加油.*10票.*8秒/],
    ['怎么合影','怎么合影',/跑完一起合影/],
    ['合影多久','合影几秒',/合影有8秒/],
  ]){
    const {send,n,advance,published,requests}=setup(t);
    send('奶茶',first);send('果冻',second);
    await advance(1000);
    assert.equal(published.length,1,first);
    assert.match(published[0].text,/^奶茶、果冻，/);
    assert.match(published[0].text,expected);
    assert.equal(n.info().groupViewers,2);
    assert.deepEqual(requests,[]);
  }
});

test('收集同问时个人查队优先，落单的旧问题不补播，切场前太长的回答不合成',async t=>{
  const first=setup(t);
  first.send('果果','怎么加入');
  await first.advance(300);
  first.send('橙子','我在');
  await first.advance(5000);
  assert.equal(first.published.length,1);
  assert.match(first.published[0].text,/^橙子，未查到/);
  assert.equal(first.n.busy,false);
  const late=setup(t,{race:false});
  late.g.tick(late.g.lobby.remaining-3);
  late.send('梨梨','怎么加入');late.send('苹果','怎么加入');
  await late.advance(4000);
  assert.equal(late.heard.length,0);
  assert.equal(late.n.info().groupReplies,0);
});

test('长句播放时逐人过期，新到的同问可以提前合成，当前音频和字幕保留到自然结束',async t=>{
  const slow=Promise.withResolvers();
  let calls=0;
  const {send,n,advance,heartbeat,heard,published}=setup(t,{render:()=>++calls===1?slow.promise:audio});
  send('果果','怎么加入');
  await advance(1000);
  send('前面','怎么加入');
  await advance(2900);
  slow.resolve(Buffer.alloc(44+48000*6).toString('base64'));
  await settle();
  const first=n.frame();
  assert.equal(first.seconds,6);
  await advance(100);
  send('小梨','怎么加入');
  await advance(1500);
  send('小桃','怎么加入');
  await advance(1500);
  send('小麦','怎么进入');
  await advance(1000);
  heartbeat(true);
  assert.equal(heard.length,2);
  assert.match(heard[1],/^小梨、小桃、小麦，/);
  assert.equal(n.info().groupReplies,0);
  assert.ok(n.audio(String(first.seq)));
  await advance(2700);
  assert.equal(n.frame(),first);
  await advance(100);
  assert.equal(published.length,2);
  assert.equal(n.info().groupViewers,3);
  assert.equal(n.audio(String(first.seq)),null);
});
