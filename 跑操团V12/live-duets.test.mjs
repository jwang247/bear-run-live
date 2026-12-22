import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as settle} from 'node:timers/promises';
import {createInteractions} from './events.mjs';
import {Commentary} from './commentary.mjs';
import {speechText} from './companion.mjs';
import {seeded,runningOrder} from './gameplay/field.mjs';
import {ROUND,WARMUP,PHOTO} from './gameplay/game.mjs';
import {venueFor} from './gameplay/venues.mjs';
import {trackDuets} from './duet-live.mjs';

function stage(){
  const io=createInteractions(()=>0,null,undefined,true);
  io.heartbeatUpdate({connected:true});
  const g=io.game,a=g.activities;
  a.random=seeded(437);
  let id=0;
  const send=(cmd,name='测试昵称',key=++id)=>io.event({...cmd,name,id:key}).body;
  const say=(text,...args)=>send({type:'chat',text},...args);
  const give=(gift,...args)=>send({type:'gift',gift},...args);
  const begin=()=>{
    a.beginDuet(g);
    const topic=a.duet.topic;
    for(const line of topic.script.slice(1)){
      assert.ok(speechText(line),line);
      assert.doesNotMatch(line,/测试昵称|真人|主播|发「|送礼|送出|给我加油|欢迎|跟我做/);
    }
    return topic;
  };
  return {a,g,io,say,give,begin};
}

test('每十段约五段赛场、三段刚发生的动作、两段日常。事件不足只用赛场补位',()=>{
  for(const events of [true,false]){
    const {g,a,say,begin,io}=stage();
    g.tick(WARMUP);
    const counts={track:0,event:0,life:0};
    for(let i=0;i<50;i++){
      if(events)assert.ok(say('跳').action);
      const topic=begin();
      counts[topic.kind]++;
      assert.equal(a.highlight,null);
      g.tick(1.1);
    }
    assert.deepEqual(counts,events?{track:25,event:15,life:10}:{track:40,event:0,life:10});
    assert.equal(io.summary().interaction.comments,events?50:0);
    assert.equal(g.players.length,0);
  }
});

test('动态人数只用本场队员，不把系统熊、姓名、打卡、预约和其他轮次计入',()=>{
  const {g,a,give,begin}=stage();
  const scripts=()=>trackDuets(g).map(({script})=>script.join('')).join('');
  assert.doesNotMatch(scripts(),/位队友|位观众|有几位跑搭子/);
  for(let n=1;n<=3;n++)assert.ok(give('小心心','测试昵称'+n).ok);
  assert.ok(give('小心心','测试昵称3').ok);
  assert.equal(g.players.length,3);
  assert.ok(runningOrder({...g.snapshot(),source:{connected:true}}).team.length>3);
  assert.match(scripts(),/3位队友都在/);
  assert.doesNotMatch(scripts(),/测试昵称/);
  a.random=()=>0;a.mix=['track'];
  begin();const first=a.duet;
  assert.ok(a.isCurrent(g,first));
  g.dispatch({type:'gift',name:'测试昵称4',gift:'小心心'});
  assert.ok(!a.isCurrent(g,first));
  g.tick(WARMUP);g.tick(ROUND-1);
  assert.ok(give('小心心','测试昵称5').action.queued);
  assert.equal(a.highlight,null);
  assert.match(scripts(),/4位队友都在/);
  g.tick(1+PHOTO);
  assert.match(scripts(),/1位队友都在/);
  assert.equal(a.highlight,null);
});

test('圈数、速度、时间、场地和前排职位均按实际赛况计算，步速结算只引用真实选票',()=>{
  for(const speed of ['慢走','常速','加速',null]){
    const {g,a,say,give,begin}=stage();
    g.tick(WARMUP);g.tick(60);
    if(speed)say(speed);
    a.advance(g,.1,true);
    g.tick(15);a.advance(g,.1,true);
    const topic=begin();
    if(speed){
      assert.equal(topic.kind,'event');
      assert.ok(topic.script[2].includes(speed));
    }else assert.notEqual(topic.kind,'event');
    g.tick(36);
    const lines=()=>trackDuets(g).flatMap(d=>d.script.slice(1));
    const text=lines().join('');
    assert.ok(text.includes(venueFor(g.venue).name));
    assert.match(text,/跑了111秒/);
    assert.ok(text.includes('离合影')&&text.includes((ROUND-111)+'秒'));
    assert.ok(text.includes('第'+(Math.floor(g.distance)+1)+'圈'));
    assert.ok(text.includes('现在什么步速？'+(speed??'常速')));
    assert.doesNotMatch(text,/领跑|带队的小熊|队友跟我牵/);
    give('加油鸭');give('天鹅之梦','青豆');
    assert.match(lines().join(''),/带队的小熊.*队友跟我牵/);
    assert.ok(lines().every(speechText));
  }
});

test('只接已生效动作，重复扫描、假通知、忙跳、已过期和切场不能补播',()=>{
  const {g,a,say,give,begin}=stage();
  assert.ok(give('小心心','测试昵称','a').ok);
  assert.equal(begin().kind,'event');
  assert.equal(give('小心心','测试昵称','a').ignored,'duplicate');
  say('墨镜');
  assert.equal(a.highlight,null);
  assert.notEqual(begin().kind,'event');
  g.tick(WARMUP);
  assert.ok(say('跳').action);
  assert.equal(begin().kind,'event');
  assert.equal(say('跳').ignored,'jump_busy');
  assert.equal(a.highlight,null);
  assert.ok(give('墨镜').ok);
  const ride=a.highlight;
  assert.ok(ride.valid(g));
  g.tick(16);
  assert.equal(ride.valid(g),false);
  assert.notEqual(begin().kind,'event');
  assert.ok(give('棒棒糖').ok);
  assert.ok(a.highlight.valid(g));
  g.tick(12);
  assert.ok(!a.highlight.valid(g));
  assert.ok(say('一二加油').ok);
  assert.ok(a.highlight);
  g.host.pause();g.host.open();
  assert.equal(a.highlight,null);
  say('找找');
  const correct=a.active.target===-1?'一二':'布布';
  say(correct);
  const found=a.highlight;
  assert.ok(found);
  say(correct);
  assert.equal(a.highlight,found);
  g.event('photo');
  assert.equal(a.highlight,null);
});

test('合成中的实时对白过期后不发布，模型与游戏反馈均不受影响',async t=>{
  const {g,a,give,begin}=stage();
  g.tick(WARMUP);
  give('纸飞机');
  g.tick(15.8);
  const held=Promise.withResolvers();
  const n=new Commentary({game:g,connected:()=>true,now:()=>0,api:{used:0},voice:{render:()=>held.promise,close(){}}});
  t.after(()=>n.close());
  n.setMode('local');
  assert.equal(begin().kind,'event');
  const seq=g.host.seq;
  n.guide();await settle();
  assert.ok(n.job?.duet);
  g.tick(.3);
  held.resolve(Buffer.alloc(48044).toString('base64'));
  await settle();
  assert.equal(n.frame(),null);
  assert.equal(n.seq,0);
  assert.equal(g.host.seq,seq);
  assert.equal(g.players.length,1);
});

test('直接回应结束后可接刚发生的动作，已播出的提问可以接完，不把旧事带到下场',()=>{
  const {g,a,say}=stage();
  g.tick(WARMUP);
  say('跳');
  a.advance(g,1.4,true);
  assert.equal(a.duet,null);
  a.advance(g,.2,true);
  assert.equal(a.duet.topic.kind,'event');
  a.duet.offered=a.duet.published=true;
  g.tick(13);
  a.advance(g,.1,true);
  assert.equal(a.duet.index,2);
  g.tick(4);
  assert.ok(a.isCurrent(g,a.duet));
  assert.equal(a.duet.topic.valid(g),false);
  g.tick(13);
  assert.equal(a.isCurrent(g,a.duet),false);
  a.advance(g,.1,true);
  assert.equal(a.duet,null);
});
