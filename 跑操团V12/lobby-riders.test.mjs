import test from 'node:test';
import assert from 'node:assert/strict';
import {LobbyRiders} from './lobby-riders.mjs';
import {drawRoomRides} from './gameplay/room-rides.mjs';

const guests=r=>r.list([],new Map(),{});
const names=r=>guests(r).map(v=>v.name);
test('只收本轮有效访客，重复互动不占新位置，不泄露身份或可变内部记录',()=>{
  const r=new LobbyRiders();
  assert.deepEqual(guests(r),[]);
  for(const input of [[null,'甲',1],['','甲',1],['x','  ',2],['y','熊'.repeat(29),3],
      ['u','甲',NaN],['u','甲',-1]])assert.equal(r.visit(...input),false);
  assert.equal(r.visit('private-observer-uid',' 小兔🌷 ',1.5),true);
  assert.equal(r.visit('private-observer-uid','新昵称',1.7),false);
  assert.equal(r.visit('other-identity','小兔🌷',2.1),false);
  const first=guests(r)[0];
  assert.deepEqual(Object.keys(first).sort(),['at','id','name','white']);
  assert.equal(first.name,'小兔🌷');assert.equal(first.at,1.5);
  assert.ok(first.id<0);assert.equal(typeof first.white,'boolean');
  assert.doesNotMatch(JSON.stringify([r,guests(r)]),/private-observer-uid|other-identity|uid/);
  first.name='篡改';assert.deepEqual(names(r),['小兔🌷']);
  assert.deepEqual(guests(new LobbyRiders()),[]);
});

test('正式名额不被抽样，上车后送礼只保留正式形象，同昵称不额外叠加',()=>{
  const r=new LobbyRiders(),players=[],ids=new Map(),times={};
  r.visit('observer:a','旧名',2);r.visit('observer:b','小花',3);
  r.visit('observer:c','小白',4);
  const snapshots=guests(r);
  assert.equal(snapshots.length,3);
  assert.deepEqual(players,[]);assert.equal(ids.size,0);
  players.push({id:1,name:'改名后',white:true,stats:{laps:0},privateData:'secret'},
    {id:2,name:'小花',white:false,stats:{laps:1}});
  ids.set('observer:a',players[0]);ids.set('observer:d',players[1]);times[1]=8;times[2]=9;
  const list=r.list(players,ids,times);
  assert.deepEqual(list,[{id:1,name:'改名后',white:true,at:8},{id:2,name:'小花',white:false,at:9},snapshots[2]]);
  assert.equal(list.some(v=>'stats' in v||'privateData' in v),false);
  assert.equal(players.length,2);assert.equal(ids.size,2);
  assert.equal(r.list([{id:7,demo:true,name:'示例'}],new Map(),{}).length,3);
});

test('高并发时控制候选数，淘汰后重复消息不能补位，51 名正式参与者均在',()=>{
  const r=new LobbyRiders();
  for(let i=0;i<4000;i++)r.visit('observer:'+i,'访客'+i,i/20);
  const latest=guests(r);
  assert.equal(latest.length,24);
  assert.equal(new Set(latest.map(v=>v.id)).size,24);
  assert.ok(latest.some(v=>v.at>198));
  assert.equal(r.visit('observer:0','访客0',220),false);
  assert.equal(r.visit('重放昵称','访客0',221),false);
  assert.deepEqual(guests(r),latest);
  const players=Array.from({length:51},(_,i)=>({id:i+1,name:'队员'+i,white:i%2===0}));
  const all=r.list(players,new Map(),{});
  assert.equal(all.length,75);
  assert.deepEqual(all.slice(0,51).map(v=>v.name),players.map(v=>v.name));
  assert.equal(new Set(all.map(p=>p.id)).size,75);
});

// Capture only labels, not pixels. This exercises the real ride scheduler
// and drawing paths without a browser, screen, image dependency or service.
function frames(t){
  const original=globalThis.Path2D;
  globalThis.Path2D=class {};
  t.after(()=>{if(original)globalThis.Path2D=original;else delete globalThis.Path2D});
  const names=[],rects=[];
  const c=new Proxy({
    globalAlpha:1,measureText:value=>({width:value.length*8}),
    fillText:value=>names.push(value),rect:(...values)=>rects.push(values),
    createLinearGradient:()=>({addColorStop(){}}),
  },{get:(target,key)=>target[key]??(()=>{})});
  return (s,time)=>{
    names.length=rects.length=0;
    drawRoomRides(c,s,time);
    if(rects.length)assert.deepEqual(rects[0],[0,677,540,120]);
    assert.ok(names.length<=4);
    assert.equal(names.length,new Set(names).size);
    return [...names];
  };
}
test('无需送礼即可在客厅骑行，转为队员的途中不闪退或分身，旧快照仍可绘制',t=>{
  const frame=frames(t),r=new LobbyRiders();
  const s={players:[],lobby:{riders:[]},round:1};
  assert.deepEqual(frame(s,0),[]);
  r.visit('a','青柠',0);
  s.lobby.riders=guests(r);
  assert.deepEqual(frame(s,.9),['青柠']);
  s.players.push({id:1,name:'青柠',white:true});
  s.lobby.riders=r.list(s.players,new Map([['a',s.players[0]]]),{1:1});
  assert.deepEqual(frame(s,1.05),['青柠']);
  s.lobby.riders=[];
  assert.deepEqual(frame(s,1.1),[]);
  delete s.lobby.riders;
  assert.deepEqual(frame(s,1.15),['青柠']);
  s.round++;s.players=[];s.lobby={riders:[]};
  assert.deepEqual(frame(s,.7),[]);
});

test('满员连续入场仍有正式队员轮换，新访客优先经过，静态名单无人永久缺席',t=>{
  const frame=frames(t),r=new LobbyRiders();
  const players=Array.from({length:51},(_,i)=>({id:i+1,name:'队员'+i,white:i%2===0}));
  const s={round:1,players,lobby:{}},seen=new Set();
  for(let i=0;i<24;i++)r.visit('u'+i,'来宾'+i,0);
  s.lobby.riders=r.list(players,new Map(),{});
  for(let i=0;i<780;i++)for(const name of frame(s,i/10))seen.add(name);
  assert.equal(seen.size,75);
  for(let i=0;i<15;i++){
    r.visit('new'+i,'新客'+i,78+i);
    s.lobby.riders=r.list(players,new Map(),{});
    if(i===0)seen.clear();
    for(let j=0;j<10;j++)for(const name of frame(s,78+i+j/10))seen.add(name);
  }
  assert.ok([...seen].some(n=>n.startsWith('新客')));
  assert.ok([...seen].filter(n=>n.startsWith('队员')).length>=3);
});

test('满额限流没有上车的观众可在稍后参与，已经上车的不能重复领位',()=>{
  const r=new LobbyRiders();
  for(let i=0;i<25;i++)assert.equal(r.visit('id-'+i,'访客'+i,0),true);
  assert.equal(r.visit('cool','稍等',.5),false);
  assert.equal(r.visit('cool','稍等',1),true);
  assert.equal(r.visit('cool','稍等',2),false);
  assert.equal(guests(r).length,24);
});
