import test from 'node:test';
import assert from 'node:assert/strict';
import {LobbyGame} from './lobby.mjs';
import {drawAway,roomLines} from './gameplay/room.mjs';
import {drawHide} from './gameplay/room-hide.mjs';
import {roomAct} from './gameplay/room-play.mjs';

function sample(kind){
  const game=new LobbyGame({demo:false,preview:true,activityRandom:()=>0});
  game.activities.start(game.lobby,0,kind);
  const state=game.snapshot();
  state.source={connected:true};
  return state;
}

// Exercise the canvas paths without a browser, a live room, or a speech service.
function canvas(t){
  const priorPath=globalThis.Path2D,priorDocument=globalThis.document;
  t.after(()=>{
    if(priorPath)globalThis.Path2D=priorPath;else delete globalThis.Path2D;
    if(priorDocument)globalThis.document=priorDocument;else delete globalThis.document;
  });
  globalThis.Path2D=class {constructor(d){this.d=d} ellipse(){}roundRect(){}};
  function context(){
    let stack=0;
    const ops=[],labels=[],gradient=()=>({addColorStop(){}});
    const c=new Proxy({
      ops,labels,globalAlpha:1,canvas:{},
      save:()=>stack++,restore:()=>assert.ok(--stack>=0),
      balanced:()=>assert.equal(stack,0),measureText:value=>({width:value.length*20}),
      fillText:(label,x,y,width)=>labels.push({label,x,y,width}),
      createLinearGradient:gradient,createRadialGradient:gradient
    },{get:(target,key)=>target[key]??((...args)=>{
      for(const arg of args)if(typeof arg==='number'&&!Number.isFinite(arg))assert.fail(key+' has an invalid coordinate');
      if(['translate','rotate','scale','ellipse','fill'].includes(key))ops.push([key,...args]);
    })});
    return c;
  }
  globalThis.document={createElement:()=>({getContext:context})};
  return context;
}

test('角色分句做表情，另一方只倾听，动作不会改变游戏进度',()=>{
  for(const gesture of ['wave','look','laugh','nod','cheer','surprise','shy','think','bounce','point']){
    const line={gesture,text:'你听见了吗？',speaker:'一二',progress:.64};
    const yi=roomAct(line,3,true),bu=roomAct(line,3,false);
    assert.ok(yi.rig.mouth>0);
    assert.equal(bu.rig.mouth,0);
    assert.ok(bu.listen>0);
    assert.equal(roomAct({...line,progress:1},3,true).speakingWeight,0);
    assert.ok(Object.values(yi.rig).every(v=>typeof v==='boolean'||Number.isFinite(v)));
  }
});

test('观众回执和口播只显示一次，投票和口令仍可单独反馈',()=>{
  const s=sample('balloon');
  s.lobby.receipt={text:'谢谢小花送来的小心心！'};
  s.roomCaption={speaker:'一二',text:'谢谢小花',room:true,thanks:true};
  s.commentary={...s.roomCaption,text:s.lobby.receipt.text};
  assert.deepEqual(roomLines(s,3),{speaker:'一二',text:'谢谢小花',aside:''});
  s.lobby.receipt=null;s.commentary=null;
  s.lobby.activity.feedback={name:'小叶',key:'higher'};
  s.roomCaption={speaker:'布布',text:'我的脚离地了！',ambient:true};
  const line=roomLines(s,3);
  assert.equal(line.text,s.roomCaption.text);
  assert.ok(line.aside.includes('小叶'));
  s.source.connected=false;
  assert.equal(roomLines(s,3).aside,'');
  assert.equal(roomLines(s,3).speaker,'');
});

test('三种客厅活动中骑行、口播与动作可同时绘制，不借动画增加票数或得分',t=>{
  const create=canvas(t);
  for(const kind of ['balloon','pillow','hide']){
    const s=sample(kind),c=create();
    s.lobby.riders=[{id:1,white:true,name:'小叶',at:0}];
    s.roomCaption={speaker:'布布',text:'别碰到我的耳朵！',progress:.46,gesture:'wave',ambient:true};
    const before=structuredClone(s);
    let background=0;
    drawAway(c,s,.95,()=>background++,true);
    c.balanced();
    const words=c.labels.map(item=>item.label);
    assert.equal(background,1);
    for(const word of ['小叶','布布',s.roomCaption.text])assert.ok(words.includes(word),word+' missing in '+kind);
    assert.ok(!words.some(word=>word==='熊熊客厅'||word.includes('赞去跑操')));
    const spoken=c.labels.find(q=>q.label===s.roomCaption.text);
    assert.ok(spoken.y>670&&spoken.y<729);
    assert.ok(spoken.x+spoken.width/2<540);
    for(const stamp of [1.36,3.9,5.81,10.4,17.82,19.52]){
      c.ops.length=0;
      drawAway(c,s,stamp);
      c.balanced();
    }
    assert.ok(c.labels.some(q=>q.label==='熊熊客厅'));
    assert.deepEqual(s,before);
  }
});

test('捉迷藏揭晓前，三种藏身处的绘制指令完全相同，揭晓后各自出现',t=>{
  const create=canvas(t);
  const s=sample('hide');
  s.roomCaption={speaker:'布布',text:'嘘！',progress:.62,gesture:'shy'};
  function frame(spot,at){
    const c=create();
    s.lobby.activity.spot=spot;
    drawHide(c,s,at);c.balanced();
    return c.ops;
  }
  for(const at of [0,1.9,2.48,4.2,8.89,19.75,29.98]){
    assert.deepEqual(frame('sofa',at),frame('box',at));
    assert.deepEqual(frame('sofa',at),frame('curtain',at));
  }
  s.lobby.activity.done=true;
  assert.notDeepEqual(frame('sofa',31),frame('box',31));
});
