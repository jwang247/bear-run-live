import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createInteractions} from './events.mjs';
import {WARMUP} from './lobby.mjs';
import {parseRow} from './panel-events.mjs';
import {createStage} from './stage-feed.mjs';
import {ROUND,PHOTO,LAP,JUMP_SECONDS,gifts} from './gameplay/game.mjs';
import {nextVenue,venueFor} from './gameplay/venues.mjs';

// Literal fixtures exercise the actual viewer vocabulary, independently of the UI.
const courses=[
  ['tulip','郁金香','郁金香校园','sun'],
  ['xmas','圣诞','圣诞操场','snow'],
  ['beach','海边','海边操场','sun'],
  ['snow','雪地','雪地操场','snow'],
];
const clearSkyVotes={sun:0,rain:0,snow:0};
function boot(){
  let seq=0;
  const api=createInteractions(()=>0,null,undefined,true);
  const g=api.game;
  api.heartbeatUpdate({connected:true});
  function send(area,parts,extra={}){
    const input=parseRow({area,structured:true,parts},{conversation:true});
    assert.ok(input,'Unrecognized panel row '+parts.join(''));
    const response=api.event({...input,id:++seq,...extra});
    assert.equal(response.status,200,JSON.stringify(response.body));
    return response.body;
  }
  const chat=(name,text,extra)=>send('chat',[name+'：',text],extra);
  const gift=(name,label,extra)=>send('gift',[name,'送出了',label,'×1'],extra);
  return {api,g,chat,gift};
}

for(const [key,short,name,sky] of courses){
  test(name+' · 场地名只查规则，不改场地或生成投票',()=>{
    const {g,chat,api}=boot();
    const original=g.venue;
    assert.equal(venueFor(key).sky,sky);
    for(const label of [short,name,'投给'+short]){
      chat('甲',label);
      assert.equal(g.venue,original);
      assert.equal(g.roomInfo().venueVotes,undefined);
      assert.deepEqual(api.votes(),clearSkyVotes);
    }
    assert.equal(g.players.length,0);
    g.tick(WARMUP-1);
    assert.equal(g.phase,'lobby');
    g.tick(g.lobby.remaining);
    assert.equal(g.venue,original);
  });
}

test('首次四等分，之后排除上次场地并三等分，边界只取一次随机数',()=>{
  const keys=courses.map(([key])=>key);
  for(const last of [undefined,...keys]){
    const choices=keys.filter(key=>key!==last);
    for(const [i,venue] of choices.entries()){
      // Both ends of each half-open interval, including 0 and just below 1.
      for(const draw of [i/choices.length,(i+1)/choices.length-Number.EPSILON]){
        let calls=0;
        const selected=nextVenue(last,()=>{calls++;return draw});
        assert.equal(calls,1);
        assert.equal(selected,venue);
      }
    }
  }
});

test('天气票和选场互不串用，三人同选后清票，断线与合影均重置',()=>{
  const {g,api,chat}=boot();
  assert.equal(chat('甲','下雪').intent,'snow');
  assert.deepEqual(api.votes(),clearSkyVotes);
  const sky=venueFor(g.venue).sky;
  chat('甲','雪地');
  g.tick(g.lobby.remaining);
  assert.equal(g.weather,sky);
  assert.equal(chat('甲','下雨').intent,'rain');
  assert.equal(chat('甲','晴天').ignored,'already_voted');
  chat('丙','晴天');
  chat('乙','下雨');
  assert.deepEqual(api.votes(),{sun:1,rain:2,snow:0});
  assert.equal(g.weather,sky);
  chat('丁','下雨');
  assert.equal(g.weather,'rain');
  assert.equal(g.weatherPicks,1);
  assert.deepEqual(api.votes(),clearSkyVotes);
  chat('甲','晴天');
  api.heartbeatUpdate({connected:false});
  assert.deepEqual(api.votes(),clearSkyVotes);
  assert.equal(g.weather,sky);
  api.heartbeatUpdate({connected:true});
  for(const who of ['甲','乙','丙'])chat(who,'晴天');
  assert.equal(g.weather,'sun');
  chat('甲','下雨');
  g.tick(ROUND);
  assert.equal(g.album.weather,'sun');
  assert.equal(g.album.weatherPicks,2);
  assert.deepEqual(api.votes(),clearSkyVotes);
  assert.equal(chat('甲','下雪').ignored,'vote_unavailable');
  g.tick(PHOTO);
  assert.equal(g.weatherPicks,0);
  chat('甲','海边');
  g.tick(g.lobby.remaining);
  assert.equal(g.weather,venueFor(g.venue).sky);
  assert.deepEqual(api.votes(),clearSkyVotes);
});

// Verify the semantic effect, not simply a successful receipt or an on-screen label.
const effects={
  小心心:({g,p,api})=>{
    assert.equal(g.players.length,1);
    assert.equal(p.name,'甜筒');
    assert.equal(api.summary().hearts.joined,1);
  },
  大啤酒:({p,white})=>assert.equal(p.white,!white),
  棒棒糖:({g,p})=>assert.equal(p.giant-g.now,12),
  玫瑰:({g,find})=>{
    assert.equal(find('peel').until-g.now,4);
    assert.ok(g.effects.some(e=>e.kind==='trip'&&e.id===g.players[0].id));
    g.tick(.5);
    assert.equal(g.players[0].stats.falls,1);
  },
  鲜花:({g,p})=>assert.equal(p.flightUntil-g.now,6),
  加油鸭:({g,p})=>assert.equal(g.leader,p.id),
  爱你呦:({g,find})=>{
    const hug=find('hug');
    assert.equal(hug.partner,g.players[0].id);
    assert.equal(hug.until-g.now,20);
  },
  天鹅之梦:({g,p})=>assert.equal(g.yiMate,p.id),
  送你花花:({g,p})=>assert.equal(g.buMate,p.id),
  抖音:({g,find})=>{
    const spray=find('water');
    assert.equal(spray.until-g.now,5);
    assert.ok(spray.targets.length>0);
    assert.deepEqual(spray.sweep,spray.targets);
  },
  墨镜:({g,find})=>assert.equal(find('emperor').until-g.now,60),
  闪耀星辰:({g,find})=>assert.equal(find('tycoon').until-g.now,60)
};
test('礼物清单与十二种效果断言逐个对应',()=>{
  assert.deepEqual(gifts.map(r=>r.gift).sort(),Object.keys(effects).sort());
  assert.equal(gifts.length,12);
});
for(const [label,check] of Object.entries(effects)){
  test('礼物面板 → 起跑线保留效果 → 开跑生效 · '+label,()=>{
    const {g,api,gift}=boot();
    if(['玫瑰','爱你呦'].includes(label))gift('同伴','小心心');
    if(label==='大啤酒')gift('甜筒','小心心');
    const white=g.players.find(p=>p.name==='甜筒')?.white;
    const message={id:'test-gift'};
    assert.equal(gift('甜筒',label,message).action.action,label);
    assert.equal(gift('甜筒',label,message).ignored,'duplicate');
    g.tick(WARMUP-.1);
    assert.equal(g.phase,'lobby');
    assert.equal(g.now,0);
    g.tick(g.lobby.remaining);
    const p=g.players.find(q=>q.name==='甜筒');
    assert.ok(p);
    const find=kind=>g.effects.find(e=>e.kind===kind&&e.id===p.id);
    check({p,g,api,find,white});
  });
}

test('关闭旧自动突发，弹幕“加速”只在投票时计票，结算后才提速',()=>{
  const {g,chat,gift}=boot();
  gift('测试队员','小心心');
  g.tick(g.lobby.remaining);
  assert.equal(g.snapshot().auto,false);
  assert.equal(g.dispatch({type:'auto',value:true}).ok,false);
  for(const value of ['sleep','freeze','speed','boost']){
    assert.equal(g.dispatch({type:'event',value}).ok,false);
  }
  for(let sec=1;sec<ROUND;sec++){
    if(sec%10===1)chat('测试队员','加速');
    g.tick(1);
    assert.equal(g.snapshot().auto,false);
    assert.deepEqual(g.effects,[]);
    const distance=(sec+Math.max(0,sec-75)*.24)/LAP;
    assert.ok(Math.abs(g.distance-distance)<1e-8);
  }
});

test('起跑线和跑道同时只跳一次，忙时弹幕不会排队或重新播放',()=>{
  const {chat,g}=boot();
  for(const phase of ['lobby','race']){
    if(phase==='race')g.tick(g.lobby.remaining);
    const hop=()=>g.lobby?g.lobby.hop:g.jump;
    assert.ok(chat('甲','小熊跳一下').action);
    const first={...hop()};
    const burst=Array.from({length:30},(_,i)=>({id:phase+'-'+i}));
    for(const msg of burst)assert.equal(chat('乙','小熊跳一下',msg).ignored,'jump_busy');
    assert.deepEqual(hop(),first);
    assert.equal(g.pending.length,0);
    g.tick(JUMP_SECONDS+.01);
    for(const msg of burst)assert.equal(chat('乙','小熊跳一下',msg).ignored,'duplicate');
    assert.equal(hop(),null);
    assert.ok(chat('丙','小熊跳一下').action);
  }
  assert.equal(g.jumpsThisRound,2);
  g.tick(ROUND);
  assert.equal(chat('甲','小熊跳一下').ignored,'jump_unavailable');
});

for(const preview of [true,false]){
  test('/room · '+(preview?'试玩端直接显示操场，保留三人天气投票':'正式端拒绝全部选场和天气模拟按钮'),async()=>{
    // Ephemeral loopback fixture. No panel process, studio reader, model or encoder.
    const stage=createStage({preview,localPanel:!preview,clock:()=>0,
      commentaryOptions:{api:{used:0},voice:{close(){}}}});
    stage.server.listen(0,'127.0.0.1');
    await once(stage.server,'listening');
    try{
      const origin='http://127.0.0.1:'+stage.server.address().port;
      const {game:g,votes}=stage.interactions;
      const post=async(kind,allowed)=>{
        const r=await fetch(origin+'/room',{method:'POST',headers:{origin,'content-type':'application/json'},
          body:JSON.stringify({kind,phase:g.phase,round:g.round})});
        assert.equal(r.status,allowed?200:409,kind);
        const payload=await r.json();
        assert.equal(payload.ok,allowed);
        return payload;
      };
      for(const [key] of courses){
        const {room}=await post(key,false);
        assert.equal(room.venueVotes,undefined);assert.equal(room.venue,g.venue);
        assert.equal(room.phase,'lobby');
      }
      for(const key of ['sun','rain','snowfall'])await post(key,false);
      g.tick(preview?WARMUP-1:180);
      assert.equal(g.phase,'lobby');
      if(preview){
        await post('heart',true);
        g.tick(g.lobby.remaining);
      }
      for(const [key] of courses)await post(key,false);
      for(const [kind,sky] of [['sun','sun'],['rain','rain'],['snowfall','snow']]){
        for(let i=1;i<=3;i++){
          await post(kind,preview);
          assert.deepEqual(votes(),preview?{...clearSkyVotes,[sky]:i%3}:clearSkyVotes);
        }
        if(preview)assert.equal(g.weather,sky);
      }
      assert.equal(g.weatherPicks,preview?3:0);
      assert.equal(g.players.length,preview?1:0);
      assert.equal((await (await fetch(origin+'/status')).json()).encoder,null);
    }finally{await stage.stop()}
  });
}
