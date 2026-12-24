import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createInteractions} from './events.mjs';
import {BANANA_FLIGHT,teamRules} from './gameplay/race-course.mjs';
import {WARMUP} from './lobby.mjs';
import {tracker} from './panel-events.mjs';
import {ROUND,PHOTO,LIMIT,gifts} from './gameplay/game.mjs';

function fixture(){
  const api=createInteractions(()=>0,null,()=>{},true);
  api.heartbeatUpdate({connected:true});
  const g=api.game;
  let serial=0;
  const emit=cmd=>api.event({...cmd,id:++serial}).body;
  const chat=(text,name='星星',uid)=>emit({type:'chat',name,text,...(uid?{uid}:{})});
  const give=(gift,name='星星',count=1,uid)=>emit({type:'gift',name,gift,count,...(uid?{uid}:{})});
  give('小心心');
  g.tick(WARMUP);assert.equal(g.phase,'race');
  return {api,g,chat,give,last:()=>g.host.recent[0].text};
}

for(const [gift,seconds,kind] of [
  ['棒棒糖',12,'giant'],
]){
  test(gift+' · 刚好够时长立即执行，少 0.1 秒排到下场，起跑前等待不消耗时长',()=>{
    for(const deficit of [0,.1]){
      const {api,g,give,chat,last}=fixture();
      g.tick(ROUND-seconds+deficit);
      const before=g.host.seq;
      const decision=give(gift,'小树').action;
      assert.equal(decision.queued,deficit>0);
      if(deficit){
        assert.equal(g.host.seq,before);
        assert.equal(api.summary().waiting,1);
        assert.equal(g.snapshot().nextSeats,1);
        assert.equal(g.players.length,1);
        chat('我在','小树');assert.match(last(),/下一场/);
        g.tick(seconds-deficit+PHOTO);
        assert.equal(g.phase,'lobby');
        assert.deepEqual(g.players.map(p=>p.name),['小树']);
        g.tick(WARMUP);
        assert.equal(g.phase,'race');
      }
      const p=g.players.find(p=>p.name==='小树');
      const until=p[kind]??g.effects.find(e=>e.kind===kind&&e.id===p.id)?.until;
      assert.ok(Math.abs(until-g.now-seconds)<1e-8);
      assert.equal(api.summary().waiting,0);
    }
  });
}

test('礼物排期只决策一次，统计与回执采用同一次决策，重复事件不再计算',t=>{
  const {g,api}=fixture();
  const spy=t.mock.method(g,'queueForNext');
  const gift={type:'gift',name:'松果',gift:'小心心',id:'new-heart'};
  const result=api.event(gift).body;
  assert.equal(result.action.queued,false);
  assert.equal(spy.mock.callCount(),1);
  assert.equal(api.event(gift).body.ignored,'duplicate');
  assert.equal(spy.mock.callCount(),1);
  g.tick(ROUND-1);
  for(const id of ['reserve','repeat']){
    assert.ok(api.event({...gift,id}).body.action.queued);
  }
  assert.equal(spy.mock.callCount(),3);
  assert.equal(api.summary().hearts.queued,2);
  assert.equal(api.summary().waiting,1);
  assert.equal(g.nextInfo().nextSeats,1);
  g.tick(1+PHOTO);
  assert.equal(g.players.length,1);
  assert.equal(g.players[0].name,'松果');
  assert.equal(api.summary().waiting,0);
});

test('最后两秒所有礼物均排到下场，包含已有队员，合影仍只有老队员',()=>{
  for(const {gift} of gifts){
    const {g,api,give,chat,last}=fixture();
    g.tick(ROUND-60);
    assert.equal(g.snapshot().giftWindow,'now');
    g.tick(.1);
    assert.equal(g.snapshot().giftWindow,'mixed');
    g.tick(57.9);
    assert.equal(g.snapshot().giftWindow,'next');
    assert.equal(give(gift).action.queued,true);
    assert.equal(give(gift,'新来的').action.queued,true);
    assert.equal(api.summary().nextSeats,2);
    chat('报名','新来的');assert.match(last(),/下一场保留席位/);
    g.tick(2);
    assert.equal(g.snapshot().giftWindow,'next');
    assert.deepEqual(g.album.players.map(p=>p.name),['星星']);
    g.tick(PHOTO);
    assert.equal(g.snapshot().giftWindow,'now');
    assert.deepEqual(g.players.map(p=>p.name),['星星','新来的']);
  }
});

test('六种竞速效果临近终点仍可生效，冲线后不得把加减速带到下一场',()=>{
  for(const [gift,field] of [['鲜花','nitro'],['爱你呦','magic'],['抖音','water'],['玫瑰','banana'],['墨镜','ride'],['闪耀星辰','ride']]){
    const {g,give}=fixture();
    g.tick(ROUND-2.5);
    assert.equal(give(gift).action.queued,false);
    const camp=['water','banana','magic'].includes(field)?'bu':'yi';
    if(field==='banana')g.tick(BANANA_FLIGHT);
    assert.ok(g.course[camp][field]>0);
    g.tick(3);
    assert.equal(g.album.camps.winner,'yi');
    assert.ok(g.album.camps.gap>0);
    assert.equal(g.album.camps[camp][field],0);
    g.tick(PHOTO);
    assert.equal(g.course[camp][field],0);
    assert.equal(g.remaining,ROUND);
  }
});

test('个人动作连送时长放不下，仍仅顺延新增动作',()=>{
  const {g,give,chat,last}=fixture();
  g.tick(ROUND-18);
  assert.equal(give('棒棒糖').action.queued,false);
  assert.equal(give('棒棒糖').action.queued,true);
  assert.equal(give('爱你呦','新队员',2).action.queued,false);
  assert.equal(g.course.yi.magic,teamRules.magic.seconds);
  assert.equal(give('棒棒糖','新队员',2).action.queued,true);
  chat('我在');assert.match(last(),/点亮.*下一场/);
  assert.equal(g.snapshot().nextSeats,2);
  g.tick(18+PHOTO);
  assert.equal(g.players[0].giant-g.now,12);
  assert.equal(g.players[1].giant-g.now,24);
  assert.equal(g.course.yi.magic,0);
});

test('提前合影留下的轿子和排队占用同一名额表，席位已满便停止引导',()=>{
  const {g,give,chat,last,api}=fixture();
  give('墨镜');g.tick(4);g.event('photo');
  assert.equal(g.remainingRides().size,1);
  for(let i=0;i<LIMIT-1;i++)assert.equal(give('小心心','队员'+i).action.queued,true);
  assert.equal(api.summary().waiting,LIMIT-1);
  for(const state of [g.snapshot(),api.summary()]){
    assert.equal(state.nextSeats,LIMIT);
    assert.equal(state.nextFull,true);
  }
  for(const text of ['我在','报名','怎么加入','怎么参与','本轮口令','怎么玩','开跑','我想参加合影','墨镜']){
    chat(text,'后来者');assert.match(last(),/已满/,text);
  }
  assert.equal(give('墨镜','后来者').ok,false);
  assert.match(last(),/未生效.*重复送/);
  assert.equal(g.host.notices.check,1);
  g.tick(PHOTO);
  assert.equal(g.players.length,LIMIT);
  assert.equal(g.effects.find(e=>e.kind==='emperor').until-g.now,56);
  assert.equal(g.snapshot().nextFull,false);
});

test('已满时问礼物只提示暂勿送礼，礼物失败计入异常记录，口头查询不生成效果',()=>{
  const {g,give,chat,last,api}=fixture();
  for(let i=1;i<LIMIT;i++)give('小心心','队员'+i);
  for(const text of ['墨镜','加油鸭','抖音','爱你呦','礼物玩法','闪耀星辰']){
    chat(text,'后来者');assert.match(last(),/本场已满，暂勿送礼/);
  }
  assert.equal(api.summary().interaction.gifts,LIMIT);
  assert.equal(give('墨镜','后来者').ok,false);
  assert.match(last(),/未生效.*别重复送/);
  assert.equal(g.host.notices.check,1);
  assert.equal(g.effects.length,0);
});

test('同名，有来源标识时入队和排位分开；无来源标识只能按昵称去重',()=>{
  const {g,give,api}=fixture();
  give('小心心','小树',1,'test-1');give('小心心','小树',1,'test-2');
  give('小心心','无标识');give('小心心','无标识');
  assert.equal(g.players.length,4);
  g.tick(ROUND);
  give('小心心','小树',1,'test-1');give('小心心','小树',1,'test-2');
  assert.equal(api.summary().nextSeats,2);
  g.tick(PHOTO);
  assert.equal(g.players.length,2);
  assert.doesNotMatch(JSON.stringify(g.snapshot()),/test-1|test-2|observer:/);
});

test('礼物记录不清时，问答与画面一致，仍可参与免费互动',()=>{
  const {g,chat,last}=fixture();
  g.host.attention('unclear');
  for(const text of ['墨镜','礼物玩法','小心心','加油鸭']){
    chat(text,'小青');assert.match(last(),/礼物记录不清，暂勿送礼/);
  }
  chat('怎么玩','小青');assert.match(last(),/跳.*找找/);
});

const giftRow=count=>({area:'gift',structured:true,parts:['相同昵称','送出','小心心','×'+count]});
test('无行标识时滚动缩短列表不把同名第二行的余额再记一次',()=>{
  for(const [next,expected] of [[[2,1],[1]],[[1,2],[]],[[3],[1]]]){
    const read=tracker({seed:'fixture',conversation:true});
    const scan=counts=>read.tick(counts.map(giftRow)).map(e=>e.count);
    scan([]);
    assert.deepEqual(scan([1,2]),[1,2]);
    assert.deepEqual(scan([2]),[]);
    assert.deepEqual(scan(next),expected);
    assert.deepEqual(scan(next),[]);
  }
});

test('带稳定行标识的同名同礼物保留两条真实增量，复读不重复触发',()=>{
  const read=tracker({seed:'fixture',conversation:true});
  const a={...giftRow(1),ref:'123.1'},b={...giftRow(1),ref:'123.2'};
  read.tick([]);
  assert.deepEqual(read.tick([a,b]).map(e=>e.count),[1,1]);
  assert.deepEqual(read.tick([b]),[]);
  assert.deepEqual(read.tick([{...giftRow(3),ref:b.ref}]).map(e=>e.count),[2]);
});
