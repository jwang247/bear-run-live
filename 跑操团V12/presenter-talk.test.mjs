import test from 'node:test';
import assert from 'node:assert/strict';
import {LobbyGame,WARMUP} from './lobby.mjs';
import {ROUND,LAP,teamRules} from './gameplay/game.mjs';
import {seeded} from './gameplay/field.mjs';
import {venues} from './gameplay/venues.mjs';
import {speechText} from './companion.mjs';
import {presenterTalks} from './presenter-talk.mjs';

function scene(share=.5){
  const g=new LobbyGame({preview:true}),a=g.activities;
  a.random=seeded(42);
  a.presenterShare=()=>share;
  const pick=kind=>{
    a.mix=[kind];
    a.beginDuet(g);
    return a.duet.topic;
  };
  return {a,g,pick};
}

test('主持人对白覆盖两人、三人和各场地，所有句子都能直接交给本机语音',()=>{
  const {g}=scene();
  const found=new Set();
  const check=cards=>{
    for(const {speakers,script} of cards){
      assert.equal(script[0],speakers[0]);
      assert.equal(script.length,speakers.length+1);
      assert.ok(speakers.includes('主持人'));
      assert.ok(speakers.every((who,i)=>['一二','布布','主持人'].includes(who)&&who!==speakers[i-1]));
      found.add([...new Set(speakers)].sort().join('/'));
      for(const text of script.slice(1)){
        assert.ok(speechText(text),text);
        assert.doesNotMatch(text,/真人|主播|发「|送礼|送出|跟我做|undefined|NaN/);
      }
    }
  };
  check(presenterTalks(g,'life'));
  for(const event of ['jump','join','found','cheerYi','cheerBu','emperor','tycoon','magic'])
    check(presenterTalks(g,'event',event));
  for(const phase of [WARMUP,ROUND-48,0]){
    for(const {key} of venues){
      g.venue=key;
      for(const shape of ['oval','square']){
        g.trackShape=shape;
        const cards=presenterTalks(g,'track');
        check(cards);
        const text=cards.flatMap(item=>item.script).join('');
        assert.doesNotMatch(text,/刚刚有|欢迎|入队|刚才的图标|刚才那声加油/);
        assert.equal(text.includes('最后一分钟'),!g.lobby&&ROUND-g.elapsed<=60);
      }
    }
    g.tick(phase);
  }
  assert.deepEqual(found,new Set([['一二','主持人'],['布布','主持人'],['一二','布布','主持人']].map(a=>a.sort().join('/'))));
});

test('美熊计只在真实礼物后回顾，对手恢复跑步后也能自然接完对话',()=>{
  const {g,a,pick}=scene();
  g.tick(WARMUP);g.tick(8);
  a.record(g,'magic');assert.ok(!a.highlight);
  g.dispatch({type:'gift',gift:'爱你呦',name:'小雨'});
  a.record(g,'magic');
  g.tick(teamRules.magic.windup+teamRules.magic.seconds);
  assert.equal(g.course.bu.magic,0);
  const topic=pick('event');
  assert.equal(topic.kind,'event');
  assert.match(topic.script.join(''),/摆造型.*美熊计.*看呆/);
  assert.ok(topic.valid(g));
  g.tick(14);assert.ok(!topic.valid(g));
});

test('主持人按真实赛程报领先距离，追赶后不复述旧差距',()=>{
  const {g}=scene();
  g.tick(WARMUP);
  for(let i=0;i<10;i++)g.camps.pick('viewer','yi');
  g.tick(5*LAP);
  const card=presenterTalks(g,'track').find(item=>item.script[1].includes('一二领先约16米'));
  assert.ok(card?.valid(g));
  assert.ok(card.script.slice(1).every(speechText));
  for(let i=0;i<10;i++)g.camps.pick('viewer','bu');
  g.tick(2);
  assert.ok(!card.valid(g));
  assert.ok(presenterTalks(g,'track').some(item=>item.script[1].includes('一二领先约12米')));
});

test('闲聊在第十六圈和决胜圈使用对应话题，旧阶段过期，观众回应可以取消未播部分',()=>{
  for(const share of [.5,.95]){
    const {g,a,pick}=scene(share);
    g.tick(WARMUP);
    g.tick(15*LAP-.1);
    assert.doesNotMatch(pick('track').script.join(''),/冲刺|最后一圈/);
    g.tick(.1);
    const sprint=pick('track');
    assert.match(sprint.script.join(''),/冲刺/);
    assert.ok(sprint.valid(g));
    assert.doesNotMatch(pick('track').script.join(''),/冲刺/);
    g.tick(4*LAP);
    assert.ok(!sprint.valid(g));
    assert.match(pick('track').script.join(''),/最后一圈/);
    a.heard();
    assert.equal(a.duet,null);
  }
});

test('按已播角色占比选完整剧本，接话中不换人，打断不补后半句',()=>{
  const {g,a,pick}=scene(.34);
  a.roleShares=()=>({'一二':.43,'布布':.23,'主持人':.34});
  g.tick(WARMUP);
  const topic=pick('track');
  assert.deepEqual(topic.speakers,['主持人','布布','主持人']);
  a.presenterShare=()=>.95;
  for(const name of topic.speakers){
    assert.equal(a.duet.speaker,name);
    a.duet.offered=a.duet.published=true;
    a.advance(g,.1,true);
  }
  assert.equal(a.duet,null);
  assert.equal(pick('track').speakers,undefined);
  a.presenterShare=()=>.5;
  a.roleShares=()=>null;
  pick('track');
  a.duet.offered=a.duet.published=true;
  a.heard();
  a.advance(g,.2,true);
  assert.equal(a.duet,null);
  pick('life');
  a.duet.offered=true;
  a.advance(g,.2,true);
  assert.equal(a.duet,null);
  a.presenterShare=()=>null;
  assert.equal(pick('life').speakers,undefined);
});

test('真实动作才会触发主持人接话，对话中动作失效或切场按原规则取消',()=>{
  const {g,a,pick}=scene();
  a.record(g,'jump');
  assert.equal(pick('event').kind,'track');
  g.jumpOnce();
  a.record(g,'jump');
  const event=pick('event');
  assert.equal(event.kind,'event');
  assert.ok(event.speakers.includes('主持人'));
  assert.ok(a.isCurrent(g,a.duet));
  g.tick(16);
  assert.equal(a.isCurrent(g,a.duet),false);
  pick('track');
  const prior=a.duet;
  g.tick(WARMUP);
  assert.equal(a.isCurrent(g,prior),false);
});

test('长时闲聊优先用新段子，全部用过后不再按同一个顺序循环',()=>{
  const {g,pick}=scene();
  g.tick(WARMUP);
  const n=presenterTalks(g,'track').length;
  const lines=Array.from({length:n*3},()=>pick('track').script[1]);
  assert.equal(new Set(lines.slice(0,n)).size,n);
  assert.notDeepEqual(lines.slice(n,2*n),lines.slice(2*n));
  for(let i=0;i<lines.length;i++)
    assert.ok(!lines.slice(Math.max(i-12,0),i).includes(lines[i]));
});
