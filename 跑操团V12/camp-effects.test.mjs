import test from 'node:test';
import assert from 'node:assert/strict';
import {LobbyGame,WARMUP} from './lobby.mjs';
import {CAMP_GOAL,teamRules} from './gameplay/game.mjs';
import {track,runningOrder} from './gameplay/field.mjs';
import {teamScene,drawTeam} from './gameplay/paint.mjs';
import {teamCamera,teamFrame} from './gameplay/team-camera.mjs';
import {campStyle} from './gameplay/nametags.mjs';
import {sprintRibbon,captainBadge,drawCaptainCheer} from './gameplay/camp-effects.mjs';

function canvas(){
  const points=[],labels=[],colours=[],boxes=[];
  let depth=0;
  const c=new Proxy({
    save(){depth++;},restore(){depth--;},
    get depth(){return depth;},points,labels,colours,boxes,
    measureText(value){return {width:value.length*12};},
    roundRect(x,y,w,h,r){boxes.push({x,y,w,h,r});},
    fillText(name){labels.push(name);colours.push(this.fillStyle);},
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
      assert.deepEqual(c.labels,[key==='yi'?'一二':'布布']);
      assert.equal(c.depth,0);
    }
  }
});

test('投票保持小熊原貌，大啤酒才切换形象，合影记录实际队色且提前合影不判胜',()=>{
  const g=new LobbyGame({preview:true});
  g.dispatch({type:'gift',gift:'小心心',uid:'v',name:'西西'});
  const {id}=g.players[0];
  g.tick(WARMUP);
  for(const key of ['yi','yi','bu'])g.camps.pick('v',key);
  assert.equal(g.players[0].camp,'yi');
  g.dispatch({type:'gift',gift:'大啤酒',uid:'v',name:'西西'});
  g.camps.pick('v','yi');
  g.dispatch({type:'event',value:'photo'});
  assert.equal(g.album.camps.winner,null);
  assert.equal(g.album.camps.finished,false);
  assert.equal(g.album.camps.yi.votes,3);
  const saved=g.album.players[0];
  assert.deepEqual([saved.id,saved.white,saved.camp],[id,false,'bu']);
});

test('两名领跑熊交替加油，气泡独立于主持与回执，热身、掉线、暂停、寻物时让位',()=>{
  const g=new LobbyGame({preview:true,random:()=>0,runningOrder});
  g.companionSeed=123;
  const frame=()=>({...g.snapshot(),source:{connected:true,preview:true}});
  const render=s=>{
    const c=canvas(),scene=teamScene(s,s.now,s.front,new Map());
    const before=structuredClone(s);
    drawTeam(c,s,s.now,scene,()=>{},teamCamera(scene.group));
    assert.deepEqual(s,before);
    assert.equal(c.depth,0);
    for(const name of ['一二','布布'])assert.ok(c.labels.includes(name));
    assert.ok(!c.labels.includes('一二派')&&!c.labels.includes('布布派'));
    return c.labels.flatMap((name,i)=>name.endsWith('！')?[c.colours[i]]:[]);
  };
  assert.deepEqual(render({...frame(),elapsed:2}),[]);
  g.tick(WARMUP);g.tick(2);
  const first=frame();
  assert.deepEqual(render(first),[campStyle.yi.ink]);
  assert.deepEqual(render({...first,camps:{...first.camps,yi:{...first.camps.yi,banana:1.6}}}),[]);
  assert.deepEqual(render({...first,paused:true}),[]);
  assert.deepEqual(render({...first,source:{connected:false}}),[]);
  assert.deepEqual(render({...first,activity:{kind:'seek',mark:'star',target:-1}}),[]);
  assert.deepEqual(render({...first,host:{...first.host,reviewGifts:true}}),[]);
  assert.deepEqual(render({...first,host:{...first.host,feedback:{kind:'chat',text:'观众发言'}}}),[campStyle.yi.ink]);
  g.tick(3);
  assert.deepEqual(render(frame()),[]);
  g.tick(4.5);
  assert.deepEqual(render(frame()),[campStyle.bu.ink]);
});

test('气泡随比赛情势选词，读完一句再换，镜头拉远仍清楚，名牌密集时退让',()=>{
  const s={round:1,elapsed:2,distance:1,camps:{yi:{},bu:{},lead:'bu'}};
  const zoom=.35,x=270/zoom,y=370/zoom,view=Object.fromEntries(Object.entries(teamFrame).map(([k,v])=>[k,v/zoom]));
  const captains=[{a:{p:{camp:'yi'},x,y:y+38,size:44},badge:{x,y}}];
  const labels={placed:[],obstacles:[],scale:1.33};
  const draw=(stage,spaces=labels,c=canvas())=>{
    drawCaptainCheer(c,stage,captains,view,zoom,spaces);
    assert.equal(c.depth,0);
    return c;
  };
  const first=draw(s);
  assert.deepEqual(first.labels,['追上去！']);
  assert.ok(first.boxes[0].h>=26);
  const ahead={...s,camps:{...s.camps,lead:'yi'}};
  const hit={...s,elapsed:6,camps:{...s.camps,yi:{magic:1.5}}};
  assert.deepEqual(draw(hit).labels,['看呆啦！']);
  assert.deepEqual(draw({...hit,camps:{...hit.camps,yi:{magic:teamRules.magic.seconds,magicWindup:.4}}}).labels,[]);
  assert.deepEqual(draw({...hit,camps:{...hit.camps,yi:{magic:1.5,banana:.4}}}).labels,[]);
  assert.deepEqual(draw(ahead,labels,first).labels,['追上去！','追上去！']);
  assert.deepEqual(draw(ahead).labels,['稳住呀！']);
  assert.deepEqual(draw({...s,distance:19.2}).labels,['向终点冲！']);
  const crowd={x:x/labels.scale,y:y/labels.scale,w:950,h:950};
  for(const key of ['placed','obstacles'])assert.deepEqual(draw(s,{...labels,[key]:[crowd]}).labels,[]);
});
