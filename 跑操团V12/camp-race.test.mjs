import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {LobbyGame} from './lobby.mjs';
import {teamRules,LIMIT,LAP,PHOTO,ROUND,WARMUP,CAMP_GOAL,CAMP_SECONDS,LAP_METERS,RACE_METERS,RACE_LAPS,CAMP_EXTRA_METERS,raceRemaining} from './gameplay/game.mjs';
import {createStage} from './stage-feed.mjs';
import {createInteractions} from './events.mjs';
import {createDirector} from './director.mjs';

const round=()=>new LobbyGame({preview:true});
const counts=g=>{const {yi,bu}=g.snapshot().camps;return [yi.members,bu.members];};
const gift=(g,uid,name='小心心')=>g.dispatch({type:'gift',name:'测试'+uid,gift:name,uid});

const votes=g=>{const {yi,bu}=g.snapshot().camps;return [yi.votes,bu.votes];};
function cheer(g,camp,n=CAMP_GOAL,uid='茶茶'){
  let result;
  for(let i=0;i<n;i++)result=g.camps.pick(uid,camp);
  return result;
}

test('同人九票不提前加速，热身第十票蓄力，开跑后才计时，暂停不耗时',()=>{
  const g=round();
  assert.equal(CAMP_GOAL,10);
  assert.equal(CAMP_SECONDS,8);
  assert.equal(cheer(g,'yi',9).triggered,false);
  assert.equal(g.camps.snapshot().yi.boost,0);
  assert.equal(cheer(g,'yi',1).triggered,true);
  assert.deepEqual(counts(g),[1,0]);
  assert.deepEqual(votes(g),[10,0]);
  g.tick(WARMUP);
  assert.equal(g.camps.snapshot().yi.boost,8);
  assert.equal(g.camps.snapshot().gap,0);
  g.tick(.1);
  const early=g.camps.snapshot();
  assert.ok(early.gap===.2);
  g.host.pause('offline');
  assert.equal(g.camps.pick('b','bu').ok,false);
  g.tick(6);
  assert.deepEqual(g.camps.snapshot(),early);
  g.host.open();
  g.tick(3.9);
  assert.equal(g.camps.snapshot().gap,8);
  assert.equal(g.camps.snapshot().yi.boost,4);
  g.tick(7);
  assert.equal(g.camps.snapshot().gap,16);
  assert.equal(g.camps.snapshot().yi.boost,0);
  assert.ok(Math.abs(g.distance-g.elapsed/LAP-CAMP_EXTRA_METERS/LAP_METERS)<1e-9);
  assert.equal(g.players.length,0);
});

test('换派保留历史票，双方独立累计，可再次满十延时，同速期间保留领先，合影按冲线先后',()=>{
  const g=round();
  g.tick(WARMUP);
  cheer(g,'yi',9);
  g.tick(3);
  assert.equal(g.camps.snapshot().gap,0);
  cheer(g,'yi',1);
  g.tick(3);
  cheer(g,'yi',12);
  assert.equal(g.camps.snapshot().yi.boost,13);
  cheer(g,'bu',10);
  assert.deepEqual(counts(g),[0,1]);
  assert.deepEqual(votes(g),[22,10]);
  g.tick(4);
  assert.equal(g.camps.snapshot().gap,6);
  assert.equal(g.camps.snapshot().bu.boost,4);
  g.tick(7);
  assert.equal(g.camps.snapshot().gap,12);
  g.tick(g.remaining);
  assert.equal(g.album.camps.gap,16);
  assert.equal(g.album.camps.winner,'yi');
  assert.equal(g.album.camps.yi.boost,0);
  g.tick(PHOTO);
  assert.deepEqual(votes(g),[0,0]);
  assert.equal(g.camps.snapshot().gap,0);
});

test('错峰加速时跨越到期点，单次推进与逐帧计算一致',()=>{
  const a=round(),b=round();
  for(const g of [a,b]){
    g.tick(WARMUP);
    cheer(g,'yi');
    g.tick(4.5);
    cheer(g,'bu');
  }
  a.tick(4);
  for(let i=0;i<180;i++)b.tick(1/45);
  assert.equal(a.camps.snapshot().gap,8);
  assert.equal(a.camps.snapshot().lead,"yi");
  for(const key of ['yi','bu'])assert.ok(Math.abs(a.course[key].meters-b.course[key].meters)<1e-8);
  a.tick(5);
  for(let i=0;i<225;i++)b.tick(1/45);
  for(const g of [a,b])assert.equal(g.camps.snapshot().lead,null);
  for(const key of ['yi','bu'])assert.ok(Math.abs(a.course[key].meters-b.course[key].meters)<1e-8);
});

test('加速一次，余下十九圈不回退，冲线时失败方不再前进，下场路程清零',()=>{
  for(const key of ['yi','bu']){
    const other=key==='yi'?'bu':'yi';
    const g=round();
    g.tick(WARMUP);
    cheer(g,key);
    assert.equal(g.camps.snapshot().lead,null);
    assert.ok(Math.abs(raceRemaining(g.snapshot())-718.56)<1e-8);
    g.tick(CAMP_SECONDS);
    for(let lap=1;lap<RACE_LAPS;lap++){
      g.tick(LAP);
      assert.equal(g.camps.snapshot().gap,CAMP_EXTRA_METERS);
      assert.equal(g.camps.snapshot().lead,key);
      assert.equal(g.camps.snapshot().winner,null);
    }
    g.tick(g.remaining-.01);
    assert.equal(g.phase,'race');
    g.tick(.51);
    assert.equal(g.phase,'photo');
    assert.equal(g.album.laps,RACE_LAPS);
    assert.ok(Math.abs(g.album.at-718.56)<1e-8);
    const result=g.album.camps;
    assert.equal(result.winner,key);
    assert.equal(result[key].meters,RACE_METERS);
    assert.ok(Math.abs(result[other].meters-7984)<1e-7);
    assert.deepEqual(result,g.camps.snapshot());
    g.tick(PHOTO);
    assert.equal(g.camps.snapshot().lead,null);
    assert.equal(g.distance,0);
    assert.equal(g.course[key].meters,0);
  }
});

test('后发加速可以追平和反超，最后一次加速跨线只计有效路程',()=>{
  const g=round();
  g.tick(WARMUP);
  cheer(g,'yi');g.tick(12);
  cheer(g,'bu',20);g.tick(8);
  assert.equal(g.camps.snapshot().lead,null);
  g.tick(20);
  assert.equal(g.camps.snapshot().lead,'bu');
  assert.equal(g.camps.snapshot().gap,16);
  g.tick(g.remaining-1);
  cheer(g,'yi',30);
  g.tick(1.5);
  assert.equal(g.album.camps.winner,'bu');
  assert.equal(g.album.camps.gap,14);
  assert.equal(g.album.camps.yi.meters,7986);
  assert.equal(g.album.camps.bu.meters,8000);
  assert.ok(g.album.camps.yi.votes>g.album.camps.bu.votes);
});

test('最后一秒起冲按实际到达时间截断，礼物跨场与预计冲线使用同一时钟',()=>{
  const g=round();
  g.tick(WARMUP);g.tick(ROUND-1);
  cheer(g,'yi');
  const eta=g.remaining;
  assert.ok(Math.abs(eta-50/59)<1e-8);
  g.tick(1);
  assert.ok(Math.abs(g.album.camps.gap-2*eta)<1e-7);
  assert.ok(Math.abs(g.elapsed-(ROUND-1+eta))<1e-8);
  g.tick(PHOTO);
  g.tick(WARMUP);g.tick(ROUND-4);
  cheer(g,'bu',10);
  g.tick(1.5);
  assert.equal(g.nextInfo().giftWindow,'next');
  assert.equal(gift(g,'y').queued,true);
  g.tick(g.remaining+PHOTO);
  assert.equal(g.phase,'lobby');
  assert.equal(g.players.length,1);
});

test('热身蓄力、跨圈超越和大啤酒换道都不丢路程',()=>{
  const g=round();
  cheer(g,'yi',280);
  gift(g,'茶茶');
  g.tick(WARMUP);
  g.tick(240);
  assert.equal(g.camps.snapshot().gap,448);
  const laps=g.players[0].stats.laps;
  g.camps.pick('茶茶','bu');
  assert.equal(g.players[0].camp,'yi');
  gift(g,'茶茶','大啤酒');
  assert.equal(g.players[0].camp,'bu');
  g.tick(.01);
  assert.equal(g.players[0].stats.laps,laps);
  assert.equal(g.camps.snapshot().gap,448);
  g.tick(g.remaining);
  assert.equal(g.album.camps.gap,448);
  assert.equal(g.album.camps.winner,'yi');
  assert.ok(g.elapsed<ROUND);
});

test('应援独立于席位，礼物连送和未选派的自动跟队不产生额外票数',()=>{
  const g=round();
  for(let i=0;i<LIMIT;i++)assert.equal(gift(g,'p'+i).ok,true);
  assert.deepEqual(counts(g),[0,0]);
  assert.equal(g.players.filter(p=>p.camp==='yi').length,Math.ceil(LIMIT/2));
  const first=g.players[0];
  for(let i=0;i<100;i++)g.camps.pick('viewer'+i,'yi');
  g.camps.pick('p0','bu');
  for(const name of ['纸飞机','小心心','大啤酒','加油鸭','天鹅之梦'])gift(g,'p0',name);
  assert.equal(g.yiMate,first.id);
  assert.equal(first.camp,'yi');
  assert.equal(first.white,true);
  assert.equal(g.camps.choice('p0'),'bu');
  assert.deepEqual(counts(g),[100,1]);
  assert.equal(g.players.length,LIMIT);
  assert.equal(g.pending.length,0);
  g.tick(WARMUP);g.tick(10);
  assert.equal(g.snapshot().camps.gap,20);
  assert.doesNotMatch(JSON.stringify(g.snapshot().camps),/viewer|p0/);
});

test('应援选初始队，之后只投票不会松手换道。牵手和啤酒仍可换熊，不改应援记录',()=>{
  const g=round();
  const beer=count=>g.dispatch({type:'gift',uid:'v',name:'小鹿',gift:'大啤酒',count});
  g.camps.pick('v','bu');
  gift(g,'v');
  const p=g.ids.get('v');
  const check=camp=>assert.deepEqual([p.camp,p.white,p.lane],[camp,camp==='yi',camp==='yi' ? .25 : 1.75]);
  check('bu');
  gift(g,'v','天鹅之梦');
  check('yi');
  beer(2);
  check('yi');
  assert.equal(g.yiMate,p.id);
  beer(3);
  check('bu');
  assert.equal(g.yiMate,0);
  gift(g,'v','天鹅之梦');
  assert.deepEqual(votes(g),[0,1]);
  assert.equal(g.camps.choice('v'),'bu');
  assert.equal(g.camps.pick('v','bu').status,'same');
  check('yi');
  assert.equal(g.yiMate,p.id);
  gift(g,'v','送你花花');
  g.camps.pick('v','bu');
  assert.equal(g.buMate,p.id);
  g.camps.pick('v','yi');
  check('bu');
  assert.equal(g.buMate,p.id);
  assert.deepEqual(votes(g),[1,3]);
  g.tick(WARMUP);g.tick(ROUND);
  assert.equal(g.album.players[0].white,false);
  assert.equal(g.album.players[0].camp,'bu');
});

test('换道保留领队和载具，美熊计只按发动时的对手跑道结算',()=>{
  for(const switcher of ['a','b']){
    const g=round();
    for(const uid of ['a','b','c']){
      g.camps.pick(uid,uid==='c'?'bu':'yi');
      gift(g,uid);
    }
    g.tick(WARMUP);
    gift(g,'a','爱你呦');
    assert.equal(g.course.bu.magic,teamRules.magic.seconds);
    assert.equal(g.course.yi.magic,0);
    g.tick(teamRules.magic.windup+.5);
    g.camps.pick(switcher,'bu');
    gift(g,switcher,'大啤酒');
    assert.equal(g.course.bu.magic,teamRules.magic.seconds-.5);
    assert.equal(g.course.yi.magic,0);
    assert.equal(g.ids.get(switcher).camp,'bu');
    assert.equal(g.players.length,3);
    gift(g,'c','加油鸭');
    g.camps.pick('c','yi');
    assert.equal(g.ids.get('c').camp,'bu');
    gift(g,'c','大啤酒');
    assert.equal(g.ids.get('c').camp,'yi');
    assert.equal(g.leader,g.ids.get('c').id);
    for(const [label,kind] of [['闪耀星辰','tycoon'],['墨镜','emperor']]){
      gift(g,'c',label);
      gift(g,'c','大啤酒');
      assert.ok(g.effects.some(e=>e.kind===kind && e.id===g.ids.get('c').id));
    }
  }
});

test('香蕉和水枪都只选择对方队员，换道后不再被误伤，受击跑道锁定',()=>{
  for(const name of ['玫瑰','抖音']){
    const g=round();
    for(let i=1;i<=5;i++)gift(g,String(i));
    gift(g,'4','加油鸭');
    gift(g,'1',name);
    const targets=()=>g.effects.filter(e=>e.kind==='trip').map(e=>e.id)
      .concat(g.effects.find(e=>e.kind==='water')?.targets??[]);
    assert.deepEqual(targets(),[2]);
    g.camps.pick('2','yi');
    g.camps.pick('1','bu');
    assert.deepEqual(targets(),[2]);
    gift(g,'2','大啤酒');
    assert.deepEqual(targets(),[]);
    gift(g,'1','大啤酒');
    g.tick(WARMUP);g.tick(6);
    assert.equal(g.camps.snapshot().lead,'yi');
    assert.equal(g.camps.snapshot().gap,20);
    assert.equal(g.ids.get('2').stats.falls,0);
  }
});

test('散票不分胜负，合影锁定人数和成绩，排下场的礼物沿用站位但不自动投票',()=>{
  const g=round();
  g.camps.pick('v','bu');
  g.tick(WARMUP);g.tick(ROUND-1);
  assert.equal(gift(g,'v').queued,true);
  g.tick(1);
  assert.equal(g.album.camps.winner,null);
  assert.equal(g.album.camps.finished,true);
  assert.equal(g.album.camps.bu.votes,1);
  const finish=structuredClone(g.album.camps);
  assert.equal(g.camps.pick('v','yi').reason,'photo');
  assert.deepEqual(g.album.camps,finish);
  assert.equal(g.album.players.length,0);
  g.tick(PHOTO);
  assert.equal(g.phase,'lobby');
  assert.equal(g.players[0].camp,'bu');
  assert.equal(g.players[0].white,false);
  assert.deepEqual(counts(g),[0,0]);
  assert.equal(g.camps.choice('v'),undefined);
  assert.equal(g.snapshot().camps.winner,null);
  g.tick(WARMUP);g.tick(ROUND);
  assert.equal(g.album.camps.winner,null);
});

test('高并发只保留有限身份，满员时已有用户仍可换派，独立于昵称',()=>{
  const g=round();
  for(let i=0;i<5000;i++)g.camps.pick('user'+i,i%2?'yi':'bu');
  assert.equal(g.camps.pick('new','bu').reason,'full');
  assert.equal(g.camps.pick('user1','bu').status,'switched');
  assert.deepEqual(counts(g),[2499,2501]);
  g.camps.pick('user0','yi');
  g.tick(WARMUP);g.tick(g.remaining);
  assert.equal(g.album.camps.winner,null);
  g.tick(PHOTO);
  assert.equal(g.camps.pick('new','bu').ok,true);
});

test('试玩支持带表情的加油，入场后改投只记票不换道，拒绝正式台模拟',async t=>{
  const preview=createStage({preview:true});
  t.after(()=>preview.stop());
  preview.server.listen(0,'127.0.0.1');
  await once(preview.server,'listening');
  const base='http://127.0.0.1:'+preview.server.address().port;
  const send=(api,data)=>fetch(base+'/'+api,{method:'POST',
    headers:{origin:base,'content-type':'application/json'},
    body:JSON.stringify({round:1,phase:'lobby',name:'小西',...data})}).then(r=>r.json());
  const g=preview.interactions.game;
  assert.equal((await send('room',{kind:'campPair'})).ok,true);
  assert.deepEqual(g.players.map(p=>p.camp),['yi','bu']);
  assert.deepEqual(counts(g),[1,1]);
  assert.equal((await send('host',{action:'record',value:'布布  加油❤️'})).intent,'campBu');
  assert.equal(g.players.length,2);
  assert.equal((await send('host',{action:'trialHeart'})).ok,true);
  assert.equal(g.players[2].camp,'bu');
  assert.equal((await send('host',{action:'record',value:'[比心]一二队 加油！'})).intent,'campYi');
  assert.equal(g.players[2].camp,'bu');
  assert.deepEqual(counts(g),[2,1]);
  assert.equal(preview.interactions.summary().hearts.joined,3);
  assert.equal(preview.interactions.summary().interaction.comments,4);
  assert.deepEqual(votes(g),[2,2]);
  assert.equal((await send('host',{action:'trialCheer',value:'一二加油'})).ok,true);
  assert.deepEqual(votes(g),[12,2]);
  assert.deepEqual(counts(g),[2,1]);
  assert.equal(g.camps.snapshot().yi.boost,CAMP_SECONDS);
  assert.equal(g.players[2].camp,'bu');
  assert.equal(preview.interactions.summary().interaction.comments,14);
  assert.equal((await send('host',{action:'trialBeer'})).ok,true);
  assert.equal(g.players[2].camp,'yi');
  assert.deepEqual(votes(g),[12,2]);
  assert.equal((await send('host',{action:'trialCheer',value:'一二'})).ok,false);
  assert.equal(g.players.length,3);
  const io=createInteractions(()=>20);
  const director=createDirector({interactions:io,preview:false,output:()=>true,clear(){}});
  io.heartbeatUpdate({connected:true});
  io.game.host.open();
  const fail=director.command({round:1,phase:'lobby',action:'trialHeart',name:'小西'});
  assert.equal(fail.reason,'preview_only');
  assert.equal(director.command({round:1,phase:'lobby',action:'trialBeer',name:'小西'}).reason,'preview_only');
  const cheer=director.command({round:1,phase:'lobby',action:'trialCheer',name:'小西',value:'布布加油'});
  assert.equal(cheer.reason,'preview_only');
  assert.deepEqual(votes(io.game),[0,0]);
  assert.equal(io.game.players.length,0);
  director.close();
});

test('成串玫瑰只按获准的三次投掷落地，每次重新找人，快进和逐帧一致',()=>{
  for(const dt of [14,.05]){
    const g=round();
    gift(g,'1');gift(g,'2');
    g.tick(WARMUP);
    g.dispatch({type:'gift',uid:'1',name:'测试1',gift:'玫瑰',count:12});
    gift(g,'1','玫瑰');
    const effects=kind=>g.effects.filter(e=>e.kind===kind);
    assert.deepEqual(effects('peel').map(e=>e.at-g.now),[0,5,10]);
    assert.equal(effects('trip').length,1);
    g.tick(2.5);
    assert.equal(g.ids.get('2').stats.falls,1);
    assert.equal(effects('trip').length,0);
    gift(g,'2','大啤酒');
    g.camps.pick('3','bu');gift(g,'3');
    for(let i=0;i<Math.round(14/dt);i++)g.tick(dt);
    assert.equal(g.ids.get('2').stats.falls,1);
    assert.equal(g.ids.get('3').stats.falls,2);
    assert.equal(g.camps.snapshot().gap,60);
    assert.deepEqual(g.effects,[]);
  }
});

test('香蕉命中时，水枪、皇帝降临和特写等到重新开跑才消耗时长',()=>{
  const g=round();
  gift(g,'1','抖音');gift(g,'2','墨镜');gift(g,'1','玫瑰');
  g.tick(WARMUP);
  g.tick(1);
  const remaining=kind=>g.effects.find(e=>e.kind===kind).until-g.now;
  const check=()=>{
    assert.ok(Math.abs(g.course.bu.water-remaining('water'))<1e-8);
    const spray=g.effects.find(e=>e.kind==='water');
    assert.ok(Math.abs(spray.until-spray.at-5)<1e-8);
    assert.ok(Math.abs(g.course.bu.ride-remaining('emperor'))<1e-8);
    assert.ok(Math.abs(g.course.bu.ride-(g.entrances[0].until-g.now))<1e-8);
  };
  check();
  const {meters}=g.course.bu;
  g.tick(1);check();
  assert.equal(g.course.bu.meters,meters);
  g.tick(4);check();
  g.tick(.9);
  assert.equal(g.course.bu.water,0);
  assert.ok(!g.effects.some(e=>e.kind==='water'));
  g.tick(55);
  assert.equal(g.course.bu.ride,0);
  assert.deepEqual(g.entrances,[]);
  assert.deepEqual(g.effects,[]);
});
