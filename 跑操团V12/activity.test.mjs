import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createInteractions} from './events.mjs';
import {parseRow,tracker} from './panel-events.mjs';
import {LobbyGame,LIKE_GOAL} from './lobby.mjs';
import {games,playCommand} from './gameplay/activities.mjs';
import {ROUND,PHOTO,JUMP_SECONDS} from './gameplay/game.mjs';

// Fixtures use literal viewer messages. No server, actual reader or clock.
const script={
  balloon:{rescue:'救布布',higher:'再飞高点'},
  hide:{curtain:'窗帘',sofa:'沙发',box:'纸箱'},
  pillow:{yi:'一二',bu:'布布'},
};
const emptyVotes={tulip:0,xmas:0,beach:0,snow:0};
const row=(name,text,key)=>({area:'chat',structured:true,key,parts:['等级 8',name,'：',...text]});
function boot(kind,random=()=>0) {
  const cues=[],api=createInteractions(()=>0,null,cue=>cues.push(cue)),g=api.game;
  api.heartbeatUpdate({connected:true});
  g.activities.random=random;
  if(kind)g.activities.start(g.lobby,g.lobby.time,kind);
  let seq=0;
  function send(input,id=++seq){
    const event=parseRow(input,{conversation:true});
    assert.ok(event,JSON.stringify(input));
    const response=api.event({...event,id});
    assert.equal(response.status,200,JSON.stringify(response.body));
    return response.body;
  }
  const chat=(name,text,id)=>send(row(name,text),id);
  const gift=(name,gift='小心心',id)=>send({area:'gift',structured:true,parts:[name,'送出了',gift,'×1']},id);
  return {g,api,chat,gift,cues};
}

test('七条客厅口令从面板分片到事件分派，非口令和错误来源不能触发',()=>{
  for(const [kind,choices] of Object.entries(script)){
    assert.deepEqual(games[kind].choices,choices);
    for(const [key,word] of Object.entries(choices)){
      const {g,api,chat,cues}=boot(kind);
      assert.deepEqual(playCommand(word),{kind,key});
      assert.deepEqual(parseRow(row('糖果',word),{conversation:true}),{type:'chat',name:'糖果',text:word});
      assert.deepEqual(chat('糖果',word,'one'),{ok:true,intent:'roomPlay',kind,key});
      assert.equal(chat('糖果',word,'one').ignored,'duplicate');
      assert.deepEqual(g.lobby.activity.feedback,{at:0,key,name:'糖果'});
      assert.equal(g.players.length,0);
      assert.deepEqual(g.lobby.venueVotes,emptyVotes);
      assert.deepEqual(cues,[]);
      assert.equal(parseRow({area:'gift',parts:['糖果','送出了',word]}),undefined);
      for(const bad of [word+'！','我说'+word,word+'呀','弹幕发送'+word])assert.equal(playCommand(bad),undefined);
      assert.equal(parseRow(row('糖果',word.slice(0,1)+'\n'+word.slice(1)),{conversation:true}),undefined);
      assert.equal(api.event({type:'chat',name:'糖果',text:word,gift:'小心心'}).status,400);
      api.heartbeatUpdate({connected:false});
      assert.equal(api.event({type:'chat',name:'糖果',text:word}).body.error,'source_offline');
    }
  }
});

test('采集器只消费新出现的口令，面板重连不补发旧动作',()=>{
  const {g,api}=boot('balloon'),scan=tracker({seed:'offline-fixture',conversation:true});
  const old=row('旧消息','救布布','time:10:05:00:1');
  const input=row('小叶','救布布','time:10:05:01:2');
  assert.deepEqual(scan.tick([old],10),[]);
  const events=scan.tick([old,input],20);
  assert.equal(events.length,1);
  assert.equal(api.event(events[0]).body.intent,'roomPlay');
  assert.deepEqual(scan.tick([{...input,key:'time:10:05:01:1'}],30),[]);
  scan.reset();
  assert.deepEqual(scan.tick([old,input],40),[]);
  assert.equal(g.lobby.activity.balloons,4);
});

test('每组三种活动不重复，换组和合影回客厅都不连着开同一种',()=>{
  for(const draw of [0,.39,.69,.999999]){
    const g=new LobbyGame({demo:false,carryPlayers:false,activityRandom:()=>draw,random:()=>0});
    const seen=[];
    for(let i=0;i<21;i++){
      const a=g.lobby.activity;
      assert.equal(a.serial,i+1);
      assert.notEqual(a.kind,seen.at(-1));
      seen.push(a.kind);
      if(seen.length%3===0)assert.deepEqual(new Set(seen.slice(-3)),new Set(Object.keys(script)));
      if(i%5===4){
        g.tick(180);assert.equal(g.phase,'race');
        g.tick(ROUND+PHOTO);assert.equal(g.phase,'lobby');
      }else g.tick(a.end-g.lobby.time+3.61);
    }
  }
});

test('气球 5 只起步、最多 7 只，救完立即结算，展示结果时不再改数',()=>{
  const {g,chat}=boot('balloon'),a=g.lobby.activity;
  assert.equal(a.balloons,5);
  assert.equal(chat('访客','窗帘').ignored,'different_activity');
  for(let i=0;i<2;i++)chat('小叶','再飞高点');
  assert.equal(chat('小叶','再飞高点').ignored,'balloon_limit');
  assert.equal(a.balloons,7);
  g.tick(1.25);
  for(let i=0;i<7;i++)chat('小熊'+i,'救布布');
  assert.deepEqual(a.change,{at:1.25,from:1,to:0});
  assert.equal(a.finish,1.25);assert.equal(a.done,true);
  assert.equal(chat('慢一步','再飞高点').ignored,'activity_finished');
  assert.equal(a.balloons,0);
  g.tick(3.59);assert.equal(g.lobby.activity,a);
  g.tick(.02);assert.notEqual(g.lobby.activity.kind,'balloon');
  assert.equal(g.lobby.activity.start,1.25+3.6);
});

test('捉迷藏三个位置均可抽中，猜错不结束，同一帧最先答对者获胜',()=>{
  for(const [i,word] of ['窗帘','沙发','纸箱'].entries()){
    const {g,chat,api}=boot('hide',()=>i/3+.01),a=g.lobby.activity;
    assert.equal(script.hide[a.spot],word);
    assert.deepEqual(api.summary().room.activity,{kind:'hide',serial:a.serial,done:false});
    chat('试试',i===0?'沙发':'窗帘');
    assert.equal(a.winner,null);assert.equal(a.done,false);
    g.tick(2);assert.equal(a.probe,null);
    const first=chat('先到的观众',word,'first');
    assert.equal(first.intent,'roomPlay');
    assert.equal(chat('后到的观众',word,'second').ignored,'activity_finished');
    assert.equal(a.winner,'先到的观众');assert.equal(a.finish,2);
    assert.equal(a.feedback.name,a.winner);
    g.tick(3.61);
    assert.equal(chat('后到的观众',word,'second').ignored,'duplicate');
  }
});

for(const [kind,limit] of [['balloon',20],['hide',30],['pillow',30]]){
  test(kind+' 倒计时截止后立即拒绝操作，结果展示 3.6 秒再换场',()=>{
    const {g,chat}=boot(kind),a=g.lobby.activity;
    assert.equal(a.end-a.start,limit);
    g.tick(limit-.25);assert.equal(a.done,false);
    g.tick(.25);assert.equal(a.done,true);assert.equal(a.finish,limit);
    assert.equal(chat('迟到',Object.values(script[kind])[0]).ignored,'activity_finished');
    if(kind==='hide')assert.equal(a.winner,null);
    if(kind==='pillow')assert.deepEqual(a.score,{yi:0,bu:0});
    if(kind==='balloon')assert.equal(a.balloons,5);
    g.tick(3.59);assert.equal(g.lobby.activity.serial,a.serial);
    g.tick(.02);assert.equal(g.lobby.activity.serial,a.serial+1);
    assert.equal(g.lobby.activity.start,limit+3.6);
  });
}

test('枕头两侧独立冷却 480 毫秒，忙时消息不排队、不顺延、不可重放',()=>{
  const {g,chat}=boot('pillow'),a=g.lobby.activity;
  chat('甲','一二');
  assert.equal(chat('乙','一二','busy').ignored,'throw_busy');
  assert.equal(chat('丙','布布').key,'bu');
  assert.equal(a.shots.length,2);
  g.tick(.479);
  assert.equal(chat('丁','布布').ignored,'throw_busy');
  assert.equal(chat('戊','一二').ignored,'throw_busy');
  g.tick(.001);
  assert.equal(chat('乙','一二','busy').ignored,'duplicate');
  assert.equal(chat('己','一二').key,'yi');
  g.tick(.22);
  assert.equal(chat('庚','布布').key,'bu');
  assert.equal(chat('辛','一二').ignored,'throw_busy');
  assert.deepEqual(a.score,{yi:2,bu:2});
  const view=g.snapshot().lobby.activity;
  view.score.yi=500;view.shots[0].side='bu';
  assert.equal(a.shots[0].side,'yi');
  g.tick(2.5);
  assert.deepEqual(a.shots,[]);assert.equal(a.feedback,null);
  assert.deepEqual(a.score,{yi:2,bu:2});
  assert.deepEqual(g.pending,[]);
});

test('暂停和大步推进按客厅时间执行，不重放已过期的投掷和提示',()=>{
  const {g,chat}=boot('pillow');
  g.dispatch({type:'pause',value:true});g.tick(50);
  assert.equal(chat('小红','一二').ignored,'activity_paused');
  assert.equal(g.lobby.time,0);
  g.dispatch({type:'pause',value:false});
  chat('小红','布布');
  const expected=new LobbyGame({demo:false,activityRandom:()=>0});
  const actual=new LobbyGame({demo:false,activityRandom:()=>0});
  for(let i=0;i<175;i++)expected.tick(1);
  actual.tick(175);
  assert.deepEqual(actual.lobby.activity,expected.lobby.activity);
  g.tick(175);
  assert.equal(g.lobby.activity.feedback,null);
  assert.deepEqual(g.lobby.activity.shots??[],[]);
  assert.equal(g.now,0);
});

test('跳跃只占一个位置，忙时消耗消息 ID，切换活动不会遗留跳跃',()=>{
  const {g,chat}=boot('balloon');
  chat('甲','小熊跳一下');
  const hop=g.lobby.hop;
  assert.ok(hop);assert.equal(hop.white,true);
  for(let i=0;i<45;i++)assert.equal(chat('观众'+i,'小熊跳一下','j'+i).ignored,'jump_busy');
  assert.equal(g.lobby.hop,hop);
  assert.equal(chat('乙','救布布').key,'rescue');
  g.tick(JUMP_SECONDS);assert.equal(g.lobby.hop,null);
  assert.equal(chat('观众0','小熊跳一下','j0').ignored,'duplicate');
  g.tick(2);assert.equal(g.lobby.hop,null);
  g.tick(23.42-g.lobby.time);
  chat('丙','小熊跳一下');assert.ok(g.lobby.hop);
  g.tick(.2);assert.equal(g.lobby.hop,null);
  assert.deepEqual(g.pending,[]);assert.equal(g.players.length,0);
});

test('活动进行中可投票、改票、入队，点赞达标立即出发，不等待揭晓结束',()=>{
  const {api,g,chat,gift}=boot('hide');
  assert.equal(g.observeTotal(10000,1).likes,0);
  chat('甲','海边');chat('乙','雪地');assert.equal(chat('甲','雪地').changed,true);
  assert.equal(chat('甲','雪地').ignored,'already_voted');
  gift('骑手','墨镜');
  assert.equal(api.summary().glasses.active,0);
  chat('甲','沙发');assert.equal(g.lobby.activity.done,false);
  assert.deepEqual(g.lobby.venueVotes,{...emptyVotes,snow:2});
  assert.equal(g.observeTotal(10000+LIKE_GOAL-1,1).likes,1999);
  g.tick(7);chat('乙','窗帘');assert.equal(g.lobby.activity.done,true);
  assert.equal(g.observeTotal(10000+LIKE_GOAL,1).started,true);
  assert.equal(g.lobby,null);assert.equal(g.phase,'race');
  assert.equal(g.elapsed,0);assert.equal(g.players[0].name,'骑手');
  assert.equal(api.summary().room.activity,null);assert.equal(api.summary().glasses.active,1);
  assert.equal(g.effects.find(e=>e.kind==='emperor').until-g.now,60);
  assert.deepEqual(g.venueResult,{venue:'snow',total:2,count:2,reason:'vote'});
  assert.equal(chat('丙','圣诞').ignored,'vote_unavailable');
  assert.equal(g.venue,'snow');
});

test('客厅满 180 秒优先出发，即使当前活动刚开始且没有点赞数据',()=>{
  const {g,chat,gift}=boot('balloon');
  g.tick(179);g.activities.start(g.lobby,179,'pillow');
  chat('晴天','一二');chat('海风','海边');gift('花花');
  assert.ok(g.lobby.activity.end>180);
  g.tick(1);
  assert.equal(g.phase,'race');assert.equal(g.venue,'beach');
  assert.equal(g.players[0].name,'花花');assert.equal(g.snapshot().lobby,null);
  assert.equal(g.observeTotal(2000,1).ok,false);
});

test('骑行入场秒数只登记一次，合照预约下一场从零开始，旧轮状态清除',()=>{
  const {g,gift,chat,api}=boot('pillow');
  g.tick(2.5);gift('小花','小心心','firstHeart');
  const first=g.players[0].id;
  g.tick(3);gift('小花');gift('小白','加油鸭');
  const second=g.players.find(p=>p.name==='小白').id;
  assert.deepEqual(g.lobby.riderTimes,{[first]:2.5,[second]:5.5});
  const snap=g.snapshot();snap.lobby.riderTimes[first]=888;
  assert.equal(g.lobby.riderTimes[first],2.5);
  chat('甲','布布');chat('乙','圣诞');chat('丙','小熊跳一下');
  const old=g.lobby.activity;
  g.tick(180);g.tick(ROUND);
  assert.equal(g.phase,'photo');
  assert.equal(gift('下一场').action.queued,true);
  assert.equal(api.summary().waiting,1);
  g.tick(PHOTO);
  assert.equal(g.round,2);assert.equal(g.phase,'lobby');
  assert.deepEqual(g.players.map(p=>p.name),['下一场']);
  assert.deepEqual(g.lobby.riderTimes,{[g.players[0].id]:0});
  assert.equal(api.summary().waiting,0);
  assert.deepEqual(g.lobby.venueVotes,emptyVotes);
  assert.equal(g.lobby.hop,null);assert.equal(g.lobby.likes,0);
  assert.equal(g.lobby.activity.feedback,null);assert.notEqual(g.lobby.activity.kind,old.kind);
  assert.equal(gift('小花','小心心','firstHeart').ignored,'duplicate');
  assert.equal(g.players.length,1);
});
