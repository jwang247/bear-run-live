import test from 'node:test';
import assert from 'node:assert/strict';
import {LobbyGame,WARMUP} from './lobby.mjs';
import {CAMP_GOAL} from './gameplay/game.mjs';
import {track,runningOrder} from './gameplay/field.mjs';
import {teamScene} from './gameplay/paint.mjs';
import {campStyle} from './gameplay/nametags.mjs';
import {sprintRibbon,captainBadge} from './gameplay/camp-effects.mjs';

function canvas(){
  const points=[],labels=[];
  let depth=0;
  const c=new Proxy({
    save(){depth++;},restore(){depth--;},
    get depth(){return depth;},points,labels,
    fillText(name){labels.push(name);},
    moveTo(x,y){points.push({x,y});},
    lineTo(x,y){points.push({x,y});}
  },{get:(o,k)=>o[k]??(()=>{})});
  return c;
}

test('两种跑道上的单派冲刺沿队长所在道弯曲，另一派和平时不画冲刺带',()=>{
  for(const shape of ['oval','square'])for(const key of ['yi','bu']){
    const g=new LobbyGame({preview:true,runningOrder});
    g.trackShape=shape;
    g.tick(WARMUP);
    for(let i=0;i<CAMP_GOAL;i++)g.camps.pick('v',key);
    g.tick(3);
    const s={...g.snapshot(),source:{connected:true}};
    for(const front of [.01,.28,.54,.99]){
      const {group}=teamScene(s,s.now,front,new Map());
      const active=group.find(a=>a.p.pacer&&a.p.camp===key);
      const c=canvas();
      for(const a of group)if(a!==active)sprintRibbon(c,a,s.now,front,shape);
      assert.equal(c.points.length,0);
      sprintRibbon(c,active,s.now,front,shape);
      assert.equal(c.depth,0);
      for(const i of [0,7,15,32]){
        const p=track(front,active.p.row+i*.12,key==='yi'?.25:1.75,shape);
        assert.deepEqual(c.points[i],{x:p.x,y:p.y});
      }
      const view={left:0,top:0,right:540,bottom:960};
      captainBadge(c,active,active.y-25,view,[]);
      assert.deepEqual(c.labels,[campStyle[key].label]);
      assert.equal(c.depth,0);
    }
  }
});

test('同一观众换派时切换形象，合影记录最后队色，提前合影不按票数判胜',()=>{
  const g=new LobbyGame({preview:true});
  g.dispatch({type:'gift',gift:'小心心',uid:'v',name:'西西'});
  const {id}=g.players[0];
  g.tick(WARMUP);
  for(const key of ['yi','yi','bu'])g.camps.pick('v',key);
  g.dispatch({type:'event',value:'photo'});
  assert.equal(g.album.camps.winner,null);
  assert.equal(g.album.camps.finished,false);
  assert.equal(g.album.camps.yi.votes,2);
  const saved=g.album.players[0];
  assert.deepEqual([saved.id,saved.white,saved.camp],[id,false,'bu']);
});
