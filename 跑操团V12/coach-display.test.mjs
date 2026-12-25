import {test} from 'node:test';
import assert from 'node:assert/strict';
import {coachDesk} from './gameplay/coach.mjs';
import {coachTiming} from './gameplay/coach-cues.mjs';
import {pawWindow,phoneCrop} from './gameplay/phone-stage.mjs';
import {teamFrame} from './gameplay/team-camera.mjs';
import {liveNotice,renderer} from './gameplay/paint.mjs';
import {LobbyGame} from './lobby.mjs';
import {menu} from './gameplay/track-hud.mjs';
import {WARMUP} from './gameplay/game.mjs';

const base={source:{connected:true},host:{ready:true},now:12};
function capture(draw,state,time=state.now){
  const calls=[];
  let depth=0;
  const c=new Proxy({globalAlpha:1},{
    get(obj,k){
      return obj[k]??((...args)=>{
        if(k==='save')depth++;
        if(k==='restore')depth--;
        for(const n of args)if(typeof n==='number')assert.ok(Number.isFinite(n),k);
        calls.push([k,...args]);
        if(k==='createLinearGradient')return {addColorStop(){}};
      });
    }
  });
  draw(c,state,time);
  assert.equal(depth,0);
  return calls;
}

// Use the first painted frame, including the tabletop's screen translation.
// Comparing layout constants would miss a renderer that still draws at an old offset.
function frame(calls){
  let dx=0,dy=0;
  for(const [op,x,y,w,h] of calls){
    if(op==='translate'){dx+=x;dy+=y;}
    if(op==='roundRect'){
      assert.ok(w>0 && h>0);
      return {left:dx+x,right:dx+x+w,top:dy+y,bottom:dy+y+h};
    }
  }
  assert.fail('缺少卡片外框');
}

test('正式渲染器在热身和开跑时均不绘制鼠标熊爪小窗',t=>{
  globalThis.Path2D=class {};
  const makeCanvas=()=>{
    const canvas={};
    const gradient=()=>({addColorStop(){}});
    const context=new Proxy({canvas,globalAlpha:1,
      createLinearGradient:gradient,createRadialGradient:gradient,
      measureText:s=>({width:s.length*12}),
      translate(x,y){
        assert.ok(x!==pawWindow.deskX || y!==pawWindow.y,'旧鼠标小窗重新出现');
      }
    },{get:(o,k)=>o[k]??(()=>{})});
    canvas.getContext=()=>context;
    return canvas;
  };
  globalThis.document={createElement:makeCanvas};
  t.after(()=>{delete globalThis.Path2D;delete globalThis.document});
  const draw=renderer(makeCanvas());
  const game=new LobbyGame({preview:true,random:()=>0});
  for(const seconds of [1,WARMUP-1,1]){
    game.tick(seconds);
    const s={...game.snapshot(),source:{connected:true}};
    draw(s,s.lobby?.time??s.now,null);
  }
});

test('独立熊爪动画素材若单独绘制，保留原裁切和内场礼物板间距',t=>{
  globalThis.Path2D=class {};
  t.after(()=>delete globalThis.Path2D);
  const draw=coachDesk();
  let previous;
  for(const trackShape of ['oval','square']){
    const state={...base,trackShape,players:[]};
    const mast=capture(liveNotice,state);
    assert.ok(!mast.some(([op,label])=>op==='fillText' && /AI\s*(自动主持|辅助解说)/.test(label)));
    assert.ok(!mast.some(([op,label])=>op==='fillText' && label==='系统陪跑'));
    const status=mast.find(([op,label])=>op==='fillText' && label==='弹幕互动');
    assert.ok(status);
    const [,,x,y,width]=status;
    assert.ok(y>0 && y<teamFrame.top);
    for(const [lobby,elapsed] of [[{time:4,remaining:26},0],[null,60],[null,580]]){
      const s={...state,lobby,elapsed,host:{...state.host,gifts:true}};
      const calls=capture(draw,s),desk=frame(calls);
      assert.ok(calls.some(([op])=>op==='clip'));
      assert.ok(calls.every(([op])=>op!=='fillText' && op!=='strokeText'));
      assert.deepEqual(desk,{left:pawWindow.deskX,right:pawWindow.deskX+pawWindow.deskWidth,
        top:pawWindow.y,bottom:pawWindow.y+pawWindow.height});
      const hud=capture(menu,s),board=frame(hud);
      assert.ok(hud.some(([op,label])=>op==='fillText' && label==='小心心'));
      assert.equal(hud.some(([op,label])=>op==='fillText' && label==='弹幕投步速'),false);
      assert.equal(desk.left+desk.right,540);
      assert.equal(board.left+board.right,540);
      assert.ok(desk.top>teamFrame.top && desk.bottom<board.top);
      assert.ok(board.bottom<teamFrame.bottom);
      if(previous)assert.deepEqual({desk,board},previous);
      previous={desk,board};
      for(const [a,b] of [[9,16],[1206,2622],[9,20]]){
        const crop=phoneCrop(a,b);
        assert.ok(desk.left>=crop.left && board.right<=crop.right);
        assert.ok(x-width/2>=crop.left && x+width/2<=crop.right);
      }
    }
  }
  assert.deepEqual(capture(draw,{...base,photoUntil:20}),[]);
});

test('候跑和开跑的熊爪动作按独立时钟插帧，暂停掉线时回到静止',t=>{
  globalThis.Path2D=class {};
  t.after(()=>delete globalThis.Path2D);
  const draw=coachDesk(),rest=capture(draw,{...base,paused:true});
  for(const [kind,{seconds}] of Object.entries(coachTiming)){
    let changed=false;
    for(let i=0;i<seconds*45;i++){
      const age=i/45;
      const state={...base,now:12+age,coach:{kind,age,seq:1}};
      const calls=capture(draw,state);
      assert.ok(calls.every(([op])=>op!=='fillText' && op!=='strokeText'),kind);
      if(!changed && JSON.stringify(calls)!==JSON.stringify(capture(draw,{...state,coach:null})))changed=true;
    }
    assert.ok(changed,kind);
    for(const pause of [{paused:true},{host:{ready:false}},{source:{connected:false}}]){
      assert.deepEqual(capture(draw,{...base,...pause,coach:{kind,seq:1,age:.42}}),rest);
    }
  }
  const coach={kind:'heart',age:.25,seq:1};
  const atStart=capture(draw,{...base,lobby:{time:2},coach},2.0625);
  assert.deepEqual(atStart,capture(draw,{...base,now:14.0625,coach:{...coach,age:.3125}}));
});

test('自动动画以固定范围连续移动鼠标和熊爪，跨热身、跑步无跳变，旧指针坐标不影响画面',t=>{
  globalThis.Path2D=class {};
  t.after(()=>delete globalThis.Path2D);
  const draw=coachDesk();
  const coords=state=>{
    const calls=capture(draw,state,state.lobby?.time??state.now);
    const body=calls.findIndex(([op,x,y,w,h])=>op==='ellipse'&&x===0&&y===9&&w===54&&h===65);
    const [,x,y]=calls.slice(0,body).findLast(([op])=>op==='translate');
    const [,px,py]=calls.slice(body).filter(([op])=>op==='translate')[1];
    assert.equal(px,x);
    assert.equal(py,y-10);
    return [x,y];
  };
  let last;
  const xs=[],ys=[];
  for(let i=-225;i<=225;i++){
    const seconds=i/45;
    const state=seconds<0?{...base,lobby:{time:WARMUP+seconds}}:{...base,now:base.now+seconds};
    const [x,y]=coords(state);
    assert.ok(x>=133&&x<=175&&y>=73&&y<=99);
    if(last){
      const d=Math.hypot(x-last[0],y-last[1]);
      assert.ok(d>.15&&d<1);
    }
    last=[x,y];xs.push(x);ys.push(y);
  }
  assert.ok(Math.max(...xs)-Math.min(...xs)>41);
  assert.ok(Math.max(...ys)-Math.min(...ys)>20);
  const stale={kind:'pointer',seq:4,age:.15,pointer:{x:0,y:1}};
  assert.deepEqual(capture(draw,{...base,coach:stale}),capture(draw,base));
});
