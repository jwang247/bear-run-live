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

test('虚拟教练始终署名，长屏不切边，两个跑道和合影留出画面',t=>{
  globalThis.Path2D=class {};
  t.after(()=>delete globalThis.Path2D);
  const draw=coachDesk();
  for(const trackShape of ['oval','square']){
    const calls=capture(draw,{...base,trackShape});
    assert.ok(calls.some(([k,text])=>k==='fillText'&&text==='虚拟教练'));
    const [,x,y]=calls.find(([k])=>k==='translate');
    const [,,,w,h]=calls.find(([k])=>k==='roundRect');
    for(const [a,b] of [[9,16],[1206,2622],[9,20]]){
      const crop=phoneCrop(a,b);
      assert.ok(x>=crop.left && x+w<=crop.right && y+h<900);
    }
    for(let i=0;i<1000;i++){
      const edge=track(i/1000,0,-.5,trackShape);
      if(phone.x+phone.scale*edge.x>=x)assert.ok(phone.y+phone.scale*edge.y<y);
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
