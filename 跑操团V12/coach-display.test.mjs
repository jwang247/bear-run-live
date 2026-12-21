import {test} from 'node:test';
import assert from 'node:assert/strict';
import {coachDesk} from './gameplay/coach.mjs';
import {coachTiming} from './gameplay/coach-cues.mjs';
import {phone,phoneCrop} from './gameplay/phone-stage.mjs';
import {track} from './gameplay/field.mjs';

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

test('两种跑道的无字熊爪窗与天气、步速卡对齐，顶部保留 AI 标识，长屏不裁切',async t=>{
  globalThis.Path2D=class {};
  globalThis.Image=class {};
  t.after(()=>{delete globalThis.Path2D;delete globalThis.Image;});
  const {forecast,liveNotice}=await import('./gameplay/paint.mjs');
  const draw=coachDesk();
  let previous;
  for(const trackShape of ['oval','square']){
    const state={...base,trackShape};
    const calls=capture(draw,state),desk=frame(calls);
    assert.ok(calls.some(([op])=>op==='clip'));
    assert.ok(calls.every(([op])=>op!=='fillText' && op!=='strokeText'));
    const mast=capture(liveNotice,state);
    const ai=mast.find(([op,label])=>op==='fillText' && label==='AI 辅助解说');
    assert.ok(ai);
    const [,,x,y,width]=ai;
    let top=Infinity,bottom=0;
    for(let i=0;i<1000;i++){
      const edge=track(i/1000,0,-.5,trackShape);
      const screenY=phone.y+phone.scale*edge.y;
      top=Math.min(top,screenY);
      bottom=Math.max(bottom,screenY);
    }
    assert.ok(y>0 && y<top);
    for(const poll of [null,{slow:1234,normal:2000,fast:1766}]){
      const ballot=frame(capture(forecast,{...state,host:{...state.host,poll}}));
      assert.equal(ballot.top,desk.top);
      assert.equal(ballot.bottom,desk.bottom);
      assert.ok(desk.left-ballot.right>=10);
      assert.ok(desk.top>bottom && desk.bottom<900);
      if(previous)assert.deepEqual({desk,ballot},previous);
      previous={desk,ballot};
      for(const [a,b] of [[9,16],[1206,2622],[9,20]]){
        const crop=phoneCrop(a,b);
        assert.ok(ballot.left>=crop.left && desk.right<=crop.right);
        assert.ok(x-width/2>=crop.left && x+width/2<=crop.right);
      }
    }
  }
  assert.deepEqual(capture(draw,{...base,photoUntil:20}),[]);
});

test('候跑和开跑的熊爪动作按独立时钟插帧，暂停掉线时回到静止',t=>{
  globalThis.Path2D=class {};
  t.after(()=>delete globalThis.Path2D);
  const draw=coachDesk(),rest=capture(draw,base);
  for(const [kind,{seconds}] of Object.entries(coachTiming)){
    let changed=false;
    for(let i=0;i<seconds*45;i++){
      const age=i/45;
      const state={...base,now:12+age,coach:{kind,age,seq:1,pointer:{x:1,y:.25}}};
      const calls=capture(draw,state);
      assert.ok(calls.every(([op])=>op!=='fillText' && op!=='strokeText'),kind);
      if(!changed && JSON.stringify(calls)!==JSON.stringify(rest))changed=true;
    }
    assert.ok(changed,kind);
    for(const pause of [{paused:true},{host:{ready:false}},{source:{connected:false}}]){
      assert.deepEqual(capture(draw,{...base,...pause,coach:{kind,seq:1,age:.42}}),rest);
    }
  }
  const coach={kind:'heart',age:.25,seq:1};
  const atStart=capture(draw,{...base,lobby:{time:2},coach},2.0625);
  assert.deepEqual(atStart,capture(draw,{...base,coach:{...coach,age:.3125}}));
});
