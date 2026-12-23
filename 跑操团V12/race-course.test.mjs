import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LobbyGame} from './lobby.mjs';
import {WARMUP,ROUND,PHOTO} from './gameplay/game.mjs';
import {advanceCourse,laneSpeed,raceRemaining,standings,startCourse,teamGift} from './gameplay/race-course.mjs';

// These expectations come from the race rules, independently of the engine's rate table.
const base=400/36;
const powers=[
  // gift, timer, seconds, change in the affected lane's speed, visual theme
  ['鲜花','nitro',6,4,null],
  ['玫瑰','banana',3,-2,null],
  ['抖音','water',5,-4,null],
  ['墨镜','ride',60,1.6,'emperor'],
  ['闪耀星辰','ride',60,1.6,'tycoon'],
];
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-7,actual+' ≠ '+expected);
const other=camp=>camp==='yi'?'bu':'yi';
function race(){
  const game=new LobbyGame({preview:true});
  game.tick(WARMUP);
  return game;
}
function send(g,uid,gift,count=1){
  const result=g.dispatch({type:'gift',uid,name:'小熊'+uid,gift,count});
  assert.equal(result.ok,true,result.message);
  assert.equal(result.queued,false,gift);
}

test('没有观众和礼物时两派跑满二十圈，十二分钟同时冲线，合影后清空赛程',()=>{
  const g=race();
  assert.equal(g.players.length,0);
  assert.equal(g.remaining,720);
  g.tick(719.5);
  assert.equal(g.phase,'race');
  assert.equal(g.camps.snapshot().gap,0);
  g.tick(.5);
  assert.equal(g.phase,'photo');
  assert.equal(g.album.laps,20);
  assert.equal(g.album.at,720);
  assert.equal(g.album.camps.finished,true);
  assert.equal(g.album.camps.winner,null);
  for(const camp of ['yi','bu'])assert.equal(g.album.camps[camp].meters,8000);
  g.tick(PHOTO);
  assert.equal(g.phase,'lobby');
  assert.deepEqual(g.course,startCourse());
});

for(const [gift,timer,seconds,rate,theme] of powers){
  test(gift+'按送出时的派别生效，换道不转移效果，结束后保留'+Math.abs(rate*seconds)+'米差距',()=>{
    for(const camp of ['yi','bu']){
      const g=race(),target=rate>0?camp:other(camp);
      g.camps.pick('a',camp);
      send(g,'a',gift);
      assert.equal(g.players.length,1);
      assert.equal(g.course[target][timer],seconds);
      assert.equal(g.course[target].theme,theme);
      assert.equal(g.course[other(target)][timer],0);
      g.tick(.5);
      send(g,'a','大啤酒');
      assert.equal(g.ids.get('a').camp,other(camp));
      assert.equal(g.course[target][timer],seconds-.5);
      assert.equal(g.course[other(target)][timer],0);
      close(laneSpeed(g.course[target]),base+rate);
      g.tick(seconds-.5);
      assert.equal(g.course[target][timer],0);
      assert.equal(g.course[target].theme,null);
      close(g.course[target].meters,(base+rate)*seconds);
      close(g.course[other(target)].meters,base*seconds);
      g.tick(30);
      const result=g.camps.snapshot();
      assert.equal(result[camp].votes,1);
      assert.equal(result[other(camp)].votes,0);
      assert.equal(result.lead,camp);
      close(result.gap,Math.abs(rate*seconds));
    }
  });
}

test('热身不消耗礼物时长，掉线暂停时速度、抗性和里程全部冻结',()=>{
  const g=new LobbyGame({preview:true});
  send(g,'a','抖音',3);
  send(g,'a','鲜花');
  send(g,'a','闪耀星辰');
  const ready=structuredClone(g.course);
  g.tick(WARMUP-1);
  assert.deepEqual(g.course,ready);
  g.tick(1);
  assert.equal(g.phase,'race');
  assert.deepEqual(g.course,ready);
  g.tick(6);
  assert.equal(g.course.bu.resist,4);
  const frozen=structuredClone(g.course),eta=g.remaining;
  g.host.pause('offline');
  g.tick(180);
  assert.deepEqual(g.course,frozen);
  assert.equal(g.elapsed,6);
  assert.equal(g.remaining,eta);
  g.host.open();
  g.tick(1);
  assert.equal(g.course.bu.resist,3);
  close(g.course.bu.meters,base*7-26);
  close(g.course.yi.meters,base*7+24+1.6*7);
});

test('连送只延时，氮气和攻击最多三份，龙轿和跑车共用两份时长且后到的主题生效',()=>{
  for(const [gift,timer,seconds,rate,theme] of powers){
    const g=race(),target=rate>0?'yi':'bu';
    send(g,'a',gift);
    g.tick(1);
    send(g,'a',gift);
    assert.equal(g.course[target][timer],seconds*2-1);
    send(g,'a',gift,9999);
    assert.equal(g.course[target][timer],seconds*(theme?2:3));
    close(laneSpeed(g.course[target]),base+rate);
    if(theme){
      const next=theme==='emperor'?'tycoon':'emperor';
      send(g,'a',next==='emperor'?'墨镜':'闪耀星辰');
      assert.equal(g.course.yi.theme,next);
      assert.equal(g.course.yi.ride,120);
      close(laneSpeed(g.course.yi),base+1.6);
      g.tick(120);
      assert.equal(g.course.yi.theme,null);
      close(g.course.yi.meters,(base+1.6)*121);
    }
  }
});

test('同道受击取较强减速，连续六秒后四秒减半，打断后重新累计受击时长',()=>{
  const g=race();
  send(g,'a','玫瑰',3);
  send(g,'a','抖音');
  g.tick(5);
  close(g.course.bu.meters,base*5-20);
  assert.equal(g.course.bu.hits,5);
  close(laneSpeed(g.course.bu),base-2);
  g.tick(1);
  assert.equal(g.course.bu.resist,4);
  close(laneSpeed(g.course.bu),base-1);
  g.tick(3);
  close(g.course.bu.meters,base*9-25);
  assert.equal(g.course.bu.resist,1);
  send(g,'a','抖音');
  g.tick(1);
  close(g.course.bu.meters,base*10-27);
  assert.equal(g.course.bu.resist,0);
  close(laneSpeed(g.course.bu),base-4);
  g.tick(4.5);
  assert.equal(g.course.bu.hits,0);
  send(g,'a','抖音');
  g.tick(4);
  assert.equal(g.course.bu.hits,4);
  assert.equal(g.course.bu.resist,0);
  assert.equal(g.course.yi.hits,0);
});

test('两边互攻，应援和队伍增益可同时生效，中途追平后由先到八千米的一方获胜',()=>{
  const g=race();
  for(let i=0;i<10;i++)g.camps.pick('甲','yi');
  g.camps.pick('乙','bu');
  send(g,'甲','鲜花');
  send(g,'甲','抖音');
  send(g,'乙','墨镜');
  send(g,'乙','玫瑰');
  // 一二净增 16 + 24 - 6，布布净增 96 - 20。
  close(g.remaining,720-76/base);
  g.tick(8);
  assert.equal(g.camps.snapshot().lead,'yi');
  close(g.course.yi.meters,base*8+34);
  close(g.course.bu.meters,base*8+1.6*8-20);
  g.tick(25.75);
  assert.equal(g.camps.snapshot().lead,null);
  g.tick(26.25);
  assert.equal(g.camps.snapshot().lead,'bu');
  g.tick(g.remaining+.1);
  const result=g.album.camps;
  assert.equal(result.yi.votes,10);
  assert.equal(result.bu.votes,1);
  assert.equal(result.winner,'bu');
  close(result.gap,42);
  close(result.yi.meters,7958);
  assert.equal(result.bu.meters,8000);
  close(g.album.at,713.16);
});

test('终点前两派同时被水枪减速，十二分钟到了仍等真正冲线，合影后不续减速',()=>{
  const g=race();
  g.tick(ROUND-2.5);
  send(g,'甲','抖音');
  send(g,'乙','抖音');
  const left=2.5*base/(base-4);
  close(g.remaining,left);
  g.tick(2.5);
  assert.equal(g.phase,'race');
  close(g.remaining,left-2.5);
  g.tick(2);
  assert.equal(g.album.camps.winner,null);
  close(g.album.at,ROUND-2.5+left);
  g.tick(PHOTO);
  assert.deepEqual(g.course,startCourse());
});

test('预估时间和画面外推不改原始状态，混合效果跨多个到期点时单步与逐帧一致',()=>{
  const course=startCourse();
  teamGift(course,'yi','tycoon',1);
  teamGift(course,'bu','water',3);
  teamGift(course,'bu','rose',3);
  teamGift(course,'bu','popper',2);
  course.yi.boost=8;
  const original=structuredClone(course);
  // 水枪前六秒全额、四秒半额、最后五秒全额，共少跑 52 米。
  // 一二净增 96 + 16 - 52 = 60，布布净增 48。
  const eta=raceRemaining({course});
  close(eta,714.6);
  let frames=course,elapsed=0;
  for(const seconds of [6,4,5,45]){
    for(let i=0;i<seconds*60;i++)frames=advanceCourse(frames,1/60);
    elapsed+=seconds;
    const single=advanceCourse(course,elapsed);
    for(const camp of ['yi','bu']){
      for(const [key,value] of Object.entries(single[camp])){
        if(typeof value==='number')close(frames[camp][key],value);
        else assert.equal(frames[camp][key],value);
      }
    }
  }
  close(raceRemaining({course:frames}),eta-60);
  assert.deepEqual(course,original);
});

test('底层外推越过终点时双方在第一派到达的同一时刻停下，不能把领先跑成平局',()=>{
  for(const camp of ['yi','bu']){
    const course=startCourse();
    teamGift(course,camp,'popper',1);
    const result=advanceCourse(course,ROUND+20);
    assert.equal(standings(result).winner,camp);
    assert.equal(result[camp].meters,8000);
    close(result[other(camp)].meters,7976);
    assert.deepEqual(advanceCourse(result,10),result);
  }
});
