import test from 'node:test';
import assert from 'node:assert/strict';
import {LobbyGame,WARMUP} from './lobby.mjs';
import {JOIN_TEXT,PHOTO,ROUND} from './gameplay/game.mjs';
import {runnerSize,runningOrder} from './gameplay/field.mjs';

globalThis.Image=class {};
globalThis.Path2D=class {};
const {cast,startingLine,syncWarmHearts}=await import('./gameplay/paint.mjs');
delete globalThis.Image;
delete globalThis.Path2D;

function game(racing=false){
  const g=new LobbyGame();
  g.host.open();
  if(racing)g.tick(WARMUP);
  g.tick(6);
  return g;
}
const join=(g,name='小树')=>g.dispatch({type:'chat',text:JOIN_TEXT,name});
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} ≠ ${b}`);
function frame(g,legacy=false){
  // A renderer owns deserialized snapshots, never the game's player objects.
  const s=structuredClone({...g.snapshot(),source:{connected:true}});
  if(legacy)for(const p of s.players)delete p.freeJoinAt;
  return s;
}
function runners(s){
  const line=s.lobby?startingLine(s):s;
  return cast(line,line.front,s.lobby?.time??s.now,new Map(),runningOrder(line)).filter(a=>a.p.id>0);
}
function airborne(s){
  const group=runners(s);
  assert.ok(group.length);
  for(const a of group){
    close(a.joinAge,.7);
    assert.ok(Array.isArray(a.shadow)&&a.y<a.shadow[1]);
    assert.ok(a.size>runnerSize(a.p.packed,s.weather));
  }
}

test('免费加入在热身和比赛都放大腾空，两队同时加入各播一次，重复口令不重播',()=>{
  for(const racing of [false,true])for(const shape of ['oval','square']){
    const g=game(racing);
    g.trackShape=shape;
    for(const name of ['小树','小梨'])assert.ok(join(g,name).ok);
    const at=g.now-(g.lobby?.remaining??0);
    const start=runners(frame(g));
    assert.equal(start.length,2);
    assert.equal(new Set(start.map(a=>a.p.camp)).size,2);
    for(const a of start){close(a.p.freeJoinAt,at);close(a.joinAge,0);}
    g.tick(.7);
    assert.equal(join(g).returning,true);
    airborne(frame(g));
    g.tick(2);
    assert.equal(join(g).returning,true);
    assert.equal(g.players.length,2);
    assert.ok(runners(frame(g)).every(a=>a.joinAge==null&&a.shadow==null));
  }
});

test('发令不重置免费入场动画，合影时排队的观众在下一轮热身才入场',()=>{
  const g=game();
  g.tick(g.lobby.remaining-.4);
  assert.ok(join(g).ok);
  g.tick(g.lobby.remaining);
  close(runners(frame(g))[0].joinAge,.4);
  g.tick(.3);
  airborne(frame(g));
  g.tick(ROUND-.3);
  assert.equal(g.phase,'photo');
  assert.equal(join(g,'小梨').queued,true);
  assert.equal(g.players.length,1);
  g.tick(PHOTO);
  assert.equal(g.phase,'lobby');
  assert.deepEqual(g.players.map(p=>p.name),['小梨']);
  close(g.players[0].freeJoinAt,g.now-WARMUP);
  g.tick(.7);
  airborne(frame(g));
});

test('旧后台只给新增弹幕席位补入场动画，不抢同帧礼物或重播旧席位',()=>{
  for(const racing of [false,true]){
    const g=game(racing);
    join(g,'原队员');
    const before=frame(g,true);
    g.tick(.1);
    join(g);
    g.dispatch({type:'gift',gift:'小心心',name:'小梨'});
    g.dispatch({type:'gift',gift:'墨镜',name:'小橘'});
    const first=frame(g,true);
    syncWarmHearts(first,before);
    assert.deepEqual(first.players.filter(p=>p.freeJoinAt!=null).map(p=>p.name),['小树']);
    if(!racing)assert.ok(first.players.find(p=>p.name==='小梨').warmHeartAt!=null);
    g.tick(.7);
    const next=frame(g,true);
    syncWarmHearts(next,first);
    close(runners(next).find(a=>a.p.name==='小树').joinAge,.7);
  }
});

test('旧后台首次打开、暂停、重连、跨轮和帧间长空档均不补播',()=>{
  for(const racing of [false,true]){
    const g=game(racing),before=frame(g,true);
    g.tick(.1);
    join(g);
    const fresh=frame(g,true);
    const skip=(last,s=structuredClone(fresh))=>{
      syncWarmHearts(s,last);
      assert.equal(s.players[0].freeJoinAt,undefined);
    };
    skip(null);
    skip({...before,round:before.round-1});
    skip({...before,paused:true});
    for(const source of [{connected:false},{connected:false,reconnecting:true}]){
      skip({...before,source});
      skip(before,{...structuredClone(fresh),source});
    }
    g.tick(1);
    skip(before,frame(g,true));
  }
});
