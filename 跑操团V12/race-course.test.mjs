import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LobbyGame} from './lobby.mjs';
import {WARMUP,ROUND,PHOTO} from './gameplay/game.mjs';
import {advanceCourse,BANANA_FLIGHT,BANANA_INTERVAL,isCharmed,isShowingOff,laneSpeed,raceRemaining,standings,startCourse,teamGift} from './gameplay/race-course.mjs';

// These expectations come from the race rules, independently of the engine's rate table.
const base=400/36;
const powers=[
  // gift, timer, seconds, change in the affected lane's speed, visual theme
  ['鲜花','nitro',6,4,null],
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

test('连送只延时，氮气和水枪最多三份，龙轿和跑车共用两份时长且后到的主题生效',()=>{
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

test('水枪连续六秒后四秒减半，打断后重新累计受击时长',()=>{
  const g=race();
  send(g,'a','抖音',2);
  g.tick(5);
  close(g.course.bu.meters,base*5-20);
  assert.equal(g.course.bu.hits,5);
  close(laneSpeed(g.course.bu),base-4);
  g.tick(1);
  assert.equal(g.course.bu.resist,4);
  close(laneSpeed(g.course.bu),base-2);
  g.tick(3);
  close(g.course.bu.meters,base*9-30);
  assert.equal(g.course.bu.resist,1);
  send(g,'a','抖音');
  g.tick(1);
  close(g.course.bu.meters,base*10-32);
  assert.equal(g.course.bu.resist,0);
  close(laneSpeed(g.course.bu),base-4);
  g.tick(5.5);
  assert.equal(g.course.bu.hits,0);
  send(g,'a','抖音');
  g.tick(4);
  assert.equal(g.course.bu.hits,4);
  assert.equal(g.course.bu.resist,0);
  assert.equal(g.course.yi.hits,0);
});

test('美熊计展示五秒，亮相后 0.65 秒命中，定身足五秒后恢复，常速差约 55.56 米',()=>{
  const c=startCourse();
  teamGift(c,'yi','magic',1,71);
  assert.equal(c.bu.magicShow,5);
  assert.equal(isShowingOff(c.bu,71),true);
  assert.equal(isShowingOff(c.bu,72),false);
  const impact=advanceCourse(c,.65);
  close(impact.bu.magicShow,4.35);
  close(impact.bu.magic,5);
  close(impact.bu.meters,impact.yi.meters);
  const endShow=advanceCourse(impact,4.35);
  assert.equal(endShow.bu.magicShow,0);
  assert.equal(isShowingOff(endShow.bu,71),false);
  close(endShow.bu.magic,.65);
  assert.equal(endShow.bu.magicBy,71);
  assert.equal(endShow.bu.magicOrder,1);
  assert.equal(laneSpeed(endShow.bu),0);
  const end=advanceCourse(endShow,.65);
  close(end.bu.stopped,5);
  close(end.bu.meters,impact.bu.meters);
  close(laneSpeed(end.bu),base);
  close(standings(end).gap,5*base);
  close(standings(advanceCourse(c,10)).gap,5*base);
});

test('美熊计连送刷新展示和定身，不累加也不重启前摇',()=>{
  for(const camp of ['yi','bu']){
    const g=race(),target=other(camp);
    for(const uid of ['a','b'])g.camps.pick(uid,camp);
    send(g,'a','爱你呦',99);
    assert.equal(g.course[camp].magic,0);
    assert.equal(g.course[target].magicBy,g.ids.get('a').id);
    assert.equal(g.course[target].magicWindup,.65);
    assert.equal(g.course[target].magic,5);
    assert.equal(g.course[target].magicShow,5);
    assert.equal(isCharmed(g.course[target]),false);
    close(laneSpeed(g.course[target]),base);
    g.tick(.2);
    send(g,'b','爱你哟');
    assert.equal(g.course[target].magicBy,g.ids.get('b').id);
    assert.equal(g.course[target].magicShow,5);
    close(g.course[target].magicWindup,.45);
    g.tick(.45);
    close(g.course[target].meters,base*.65);
    assert.equal(isCharmed(g.course[target]),true);
    assert.equal(laneSpeed(g.course[target]),0);
    g.tick(.5);
    close(g.course[target].magic,4.5);
    close(g.course[target].magicShow,4.05);
    send(g,'a','爱你呦',9);
    send(g,'a','大啤酒');
    assert.equal(g.ids.get('a').camp,target);
    assert.equal(g.course[target].magicBy,g.ids.get('a').id);
    assert.equal(g.course[target].magic,5);
    assert.equal(g.course[target].magicShow,5);
    assert.equal(g.course[target].magicWindup,0);
    g.tick(5);
    close(g.course[target].meters,base*.65);
    close(g.course[camp].meters,base*6.15);
    assert.equal(g.course[target].magicBy,null);
    assert.equal(g.course[target].magic,0);
    assert.equal(g.course[target].magicShow,0);
    assert.equal(isCharmed(g.course[target]),false);
    close(laneSpeed(g.course[target]),base);
    g.tick(5);
    close(g.camps.snapshot().gap,base*5.5);
    send(g,'b','爱你呦');
    assert.equal(g.course[target].magicWindup,.65);
  }
});

test('双方同时施放美熊计时按最近的礼物排序，刷新与到期仅更新对应跑道',()=>{
  const c=startCourse();
  teamGift(c,'yi','magic',3,101);
  teamGift(c,'bu','magic',1,102);
  assert.equal(c.bu.magicOrder,1);
  assert.equal(c.yi.magicOrder,2);
  const next=advanceCourse(c,1);
  teamGift(next,'yi','magic',1,103);
  assert.equal(next.bu.magicOrder,3);
  assert.equal(next.bu.magicBy,103);
  const end=advanceCourse(next,4.65);
  assert.equal(end.yi.magicShow,0);
  close(end.bu.magicShow,.35);
  assert.equal(end.yi.magicOrder,0);
  assert.equal(end.yi.magicBy,null);
  assert.equal(end.bu.magicOrder,3);
  assert.equal(end.bu.magicBy,103);
  close(end.bu.magic,.35);
  assert.equal(advanceCourse(end,.35).bu.magicOrder,0);
});

test('热身先登记美熊计，开跑后才开始前摇，掉线时暂停展示和定身',()=>{
  const g=new LobbyGame({preview:true});
  send(g,'甲','爱你呦');
  g.tick(WARMUP);
  assert.equal(g.course.bu.magicWindup,.65);
  assert.equal(g.course.bu.magic,5);
  assert.equal(g.course.bu.magicShow,5);
  g.tick(1.65);
  close(g.course.bu.meters,.65*base);
  assert.equal(laneSpeed(g.course.bu),0);
  g.host.pause('offline');
  g.tick(8);
  close(g.course.bu.magic,4);
  close(g.course.bu.magicShow,3.35);
  g.host.open();
  g.tick(4.5);
  close(g.course.bu.meters,1.15*base);
  close(laneSpeed(g.course.bu),base);
  close(g.camps.snapshot().gap,base*5);
});

test('滑倒先于美熊计定身，前摇可完成，定身中被打断也保留剩余时长和增益',()=>{
  for(const first of ['slip','charm']){
    let c=startCourse();
    Object.assign(c.bu,{meters:400,boost:8,ride:20,theme:'tycoon',water:7,resist:2,nitro:3});
    teamGift(c,'yi','magic',1,31);
    const beforeThrow=first==='slip'?0:1;
    c=advanceCourse(c,beforeThrow);
    teamGift(c,'yi','rose');
    const hit=advanceCourse(c,.44);
    assert.equal(isCharmed(hit.bu),false);
    assert.equal(laneSpeed(hit.bu),0);
    const left=first==='slip'?5:5-(1.44-.65);
    close(hit.bu.magic,left);
    const resume=advanceCourse(hit,1.8);
    close(resume.bu.magic,left);
    close(resume.bu.magicShow,5-beforeThrow-.44-1.8);
    const endShow=advanceCourse(c,5-beforeThrow);
    assert.equal(endShow.bu.magicShow,0);
    assert.equal(isCharmed(endShow.bu),true);
    close(resume.bu.meters,hit.bu.meters);
    assert.equal(isCharmed(resume.bu),true);
    assert.equal(resume.bu.magicBy,31);
    assert.equal(laneSpeed(resume.bu),0);
    const after=advanceCourse(resume,left);
    for(const key of ['boost','ride','theme','water','resist','hits','meters'])
      assert.equal(after.bu[key],hit.bu[key]);
    assert.equal(after.bu.magicBy,null);
    close(after.bu.stopped,6.8);
    close(laneSpeed(after.bu),base+2+1.6+4-2);
    const elapsed=8.45-beforeThrow;
    const single=advanceCourse(c,elapsed);
    const moving=elapsed+beforeThrow-6.8;
    close(single.bu.meters,400+moving*laneSpeed(after.bu));
    close(single.bu.stopped,6.8);
    close(raceRemaining({course:c})-elapsed,raceRemaining({course:single}));
  }
});

test('美熊计只冻结定身时段的座驾和特写，提前合照清除前摇和施法者',()=>{
  for(const time of [.2,1.65]){
    const g=race();
    send(g,'甲','墨镜');
    send(g,'乙','爱你呦');
    g.tick(time);
    const left=60-Math.min(time,.65);
    close(g.course.yi.ride,left);
    close(g.entrances[0].until-g.now,left);
    close(g.effects.find(e=>e.kind==='emperor').until-g.now,left);
    g.event('photo');
    assert.equal(g.album.camps.yi.magic,0);
    assert.equal(g.album.camps.yi.magicShow,0);
    assert.equal(g.album.camps.yi.magicWindup,0);
    assert.equal(g.album.camps.yi.magicBy,null);
    assert.equal(g.album.camps.yi.magicOrder,0);
    g.tick(PHOTO);
    assert.deepEqual(g.course,startCourse());
  }
});

test('美熊计命中前冲线、定身中对手冲线和双方同时定身均按实际时刻结算，兼容旧快照',()=>{
  for(const camp of ['yi','bu']){
    const c=startCourse();
    for(const lane of [c.yi,c.bu]){
      delete lane.magic;
      delete lane.magicShow;
      delete lane.magicBy;
      delete lane.magicOrder;
      delete lane.magicWindup;
      lane.meters=8000-.4*base;
    }
    close(raceRemaining({course:c}),.4);
    teamGift(c,camp,'magic');
    close(raceRemaining({course:c}),.4);
    const before=standings(advanceCourse(c,30));
    assert.equal(before.finished,true);
    assert.equal(before.winner,null);
    c.yi.meters=c.bu.meters=8000-base;
    close(raceRemaining({course:c}),1);
    const result=advanceCourse(c,30);
    assert.equal(standings(result).winner,camp);
    close(result[other(camp)].meters,8000-base*.35);
    close(result[other(camp)].magic,4.65);
    close(result[other(camp)].magicShow,4);
    teamGift(c,other(camp),'magic');
    const original=structuredClone(c);
    close(raceRemaining({course:c}),6);
    const tie=standings(advanceCourse(c,30));
    assert.equal(tie.finished,true);
    assert.equal(tie.winner,null);
    assert.deepEqual(c,original);
  }
});

test('玫瑰飞行 0.44 秒后原目标整队停步 1.8 秒，换道不改变目标，常速差 20 米',()=>{
  assert.equal(BANANA_FLIGHT,.44);
  for(const camp of ['yi','bu']){
    const g=race(),target=other(camp);
    g.camps.pick('a',camp);
    send(g,'a','玫瑰');
    g.tick(.2);
    send(g,'a','大啤酒');
    assert.equal(g.ids.get('a').camp,target);
    assert.equal(g.course[target].banana,0);
    close(g.course[target].bananaHits[0],.24);
    close(g.camps.snapshot().gap,0);
    g.tick(.24);
    assert.equal(g.course[target].banana,1.8);
    assert.equal(laneSpeed(g.course[target]),0);
    close(g.course[target].meters,.44*base);
    g.tick(.7);
    close(g.course[target].banana,1.1);
    close(g.course[target].stopped,.7);
    close(g.course[target].meters,.44*base);
    g.tick(1.1);
    assert.equal(g.course[target].banana,0);
    close(laneSpeed(g.course[target]),base);
    close(g.course[target].stopped,1.8);
    g.tick(5);
    assert.equal(g.camps.snapshot().lead,camp);
    close(g.camps.snapshot().gap,20);
  }
});

test('同队合并投掷，正在滑倒的也占名额，满三次不再延时，每两次之间能跑 3.2 秒',()=>{
  assert.equal(BANANA_INTERVAL,5);
  let c=startCourse();
  assert.deepEqual(teamGift(c,'yi','rose'),[0]);
  const before=c.bu.bananaHits;
  assert.deepEqual(teamGift(c,'yi','rose',9999),[5,10]);
  assert.deepEqual(before,[.44]);
  assert.deepEqual(teamGift(c,'yi','rose'),[]);
  c=advanceCourse(c,1);
  assert.deepEqual(teamGift(c,'yi','rose'),[]);
  c=advanceCourse(c,1.24);
  const next=teamGift(c,'yi','rose',2);
  assert.equal(next.length,1);
  close(next[0],12.76);
  for(let i=1;i<4;i++){
    const start=c.bu.meters;
    c=advanceCourse(c,3.2);
    close(c.bu.meters-start,base*3.2);
    close(c.bu.banana,1.8);
    c=advanceCourse(c,1.8);
    close(c.bu.meters-start,base*3.2);
    close(c.bu.stopped,(i+1)*1.8);
  }
  assert.equal(c.bu.banana,0);
  assert.deepEqual(c.bu.bananaHits,[]);
  close(standings(c).gap,80);
  // Empty queue, but the last throw was still less than five seconds ago.
  close(teamGift(c,'yi','rose')[0],2.76);
  assert.deepEqual(teamGift(c,'bu','rose'),[0]);
});

test('停步时加速、水枪和水枪保护均冻结，恢复后继续消耗各自时间',()=>{
  let c=startCourse();
  teamGift(c,'bu','water',3);
  c=advanceCourse(c,6);
  assert.equal(c.yi.resist,4);
  teamGift(c,'bu','rose');
  teamGift(c,'yi','emperor');
  teamGift(c,'yi','popper');
  c.yi.boost=8;
  c=advanceCourse(c,.44);
  const stopped=c.yi;
  close(stopped.resist,3.56);
  close(stopped.water,8.56);
  close(laneSpeed(stopped),0);
  c=advanceCourse(c,1.8);
  for(const key of ['meters','boost','ride','nitro','water','resist','hits'])assert.equal(c.yi[key],stopped[key]);
  close(laneSpeed(c.yi),base+1.6+4+2-2);
  c=advanceCourse(c,60);
  close(c.yi.meters,base*66.44-52+96+24+16);
  close(c.yi.stopped,1.8);
  assert.equal(c.yi.ride,0);
  assert.equal(c.yi.theme,null);
});

test('同时滑倒仍能精确估算到达；冲线前、停步中、恢复后以最先到达时刻结算',()=>{
  for(const side of ['yi','bu']){
    const c=startCourse();
    teamGift(c,side,'rose');
    c.yi.meters=c.bu.meters=8000-.25*base;
    close(raceRemaining({course:c}),.25);
    assert.equal(standings(advanceCourse(c,100)).winner,null);
    c.yi.meters=c.bu.meters=8000-base;
    const result=advanceCourse(c,100);
    assert.equal(standings(result).winner,side);
    close(result[other(side)].stopped,.56);
    close(standings(result).gap,.56*base);
    teamGift(c,other(side),'rose');
    close(raceRemaining({course:c}),2.8);
    const bothStopped=advanceCourse(c,1);
    close(raceRemaining({course:bothStopped}),1.8);
    const tie=advanceCourse(bothStopped,10);
    assert.equal(tie.yi.meters,8000);
    assert.equal(tie.bu.meters,8000);
    assert.equal(standings(tie).winner,null);
  }
});

test('两边互攻，应援和队伍增益可同时生效，中途追平后由先到八千米的一方获胜',()=>{
  const g=race();
  for(let i=0;i<10;i++)g.camps.pick('甲','yi');
  g.camps.pick('乙','bu');
  send(g,'甲','鲜花');
  send(g,'甲','抖音');
  send(g,'乙','墨镜');
  send(g,'乙','玫瑰');
  // 一二净增 16 + 24 - 20，布布净增 96 - 20。
  close(g.remaining,720-76/base);
  g.tick(9.8); // 停步 1.8 秒后，8 秒应援刚好消耗完。
  assert.equal(g.camps.snapshot().lead,'yi');
  close(g.course.yi.meters,base*9.8+20);
  close(g.course.bu.meters,base*9.8+1.6*9.8-20);
  g.tick(15.2);
  assert.equal(g.camps.snapshot().lead,null);
  g.tick(35);
  assert.equal(g.camps.snapshot().lead,'bu');
  g.tick(g.remaining+.1);
  const result=g.album.camps;
  assert.equal(result.yi.votes,10);
  assert.equal(result.bu.votes,1);
  assert.equal(result.winner,'bu');
  close(result.gap,56);
  close(result.yi.meters,7944);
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
  // 一二净增 96 + 16 - 52 - 3 × 20 = 0，布布净增 48。
  const eta=raceRemaining({course});
  close(eta,715.68);
  let frames=course,elapsed=0;
  for(const seconds of [6,4,5,45]){
    for(let i=0;i<seconds*60;i++)frames=advanceCourse(frames,1/60);
    elapsed+=seconds;
    const single=advanceCourse(course,elapsed);
    for(const camp of ['yi','bu']){
      for(const [key,value] of Object.entries(single[camp])){
        if(typeof value==='number')close(frames[camp][key],value);
        else if(Array.isArray(value)){
          assert.equal(frames[camp][key].length,value.length);
          value.forEach((v,i)=>close(frames[camp][key][i],v));
        }else assert.equal(frames[camp][key],value);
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
