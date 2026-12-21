import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {phone,photoCam,phoneCrop,playSpace} from './gameplay/phone-stage.mjs';
import {track} from './gameplay/field.mjs';
import {launchMode} from './start.mjs';

test('gameplay and photos have a centred, uniform camera on phones',()=>{
  for(const f of [phone,photoCam]){
    const transforms=[];
    playSpace({translate:(...p)=>transforms.push(p),scale:(...p)=>transforms.push(p)},f);
    assert.deepEqual(transforms,[[f.x,f.y],[f.scale,f.scale]]);
    assert.ok(Math.abs(f.x+270*f.scale-270)<1e-7);
  }
  assert.deepEqual(phoneCrop(1080,1920),{left:0,right:540});
  for(const [w,h] of [[1206,2622],[9,20],[9,19.5],[9,16]]){
    const crop=phoneCrop(w,h);
    assert.ok(phone.x>=crop.left && 540-phone.x<=crop.right);
    for(const shape of ['oval','square']){
      for(let i=0;i<1000;i++){
        const edge=track(i/1000,0,-.5,shape);
        const x=phone.x+phone.scale*edge.x, y=phone.y+phone.scale*edge.y;
        assert.ok(x-5>=crop.left && x+5<=crop.right);
        assert.ok(y>=226 && y<=805);
        for(const lane of [0,1,2]){
          const bear=track(i/1000,0,lane,shape);
          const bx=phone.x+phone.scale*bear.x;
          assert.ok(bx-22>=crop.left && bx+22<=crop.right);
        }
      }
    }
  }
});
test('phone framing is display-only and the saved live URL works on later starts',()=>{
  const page=readFileSync(new URL('./stage-feed.html',import.meta.url),'utf8');
  assert.match(page,/<canvas width="1080" height="1920" id="field">/);
  assert.match(page,/aspect-ratio:1206 \/ 2622;object-fit:cover/);
  assert.match(page,/canvas\.captureStream\(0\)/);
  assert.deepEqual(launchMode(['--phone']),{port:8810,mirror:false,localPanel:true,preview:false});
  assert.deepEqual(launchMode(['--phone','--mirror']),{port:8810,mirror:true,localPanel:false,preview:false});
});

// fillText's maxWidth and the font's em height bound the label even for
// wide CJK fonts. Check the whole text slot instead of just its anchor.
function captureBallot(draw,state){
  const boxes=[],labels=[];
  const c=new Proxy({
    roundRect(x,y,w,h){boxes.push({left:x,right:x+w,top:y,bottom:y+h});},
    fillText(label,x,y,width){
      const height=Number(/([\d.]+)px/.exec(c.font)[1]);
      assert.equal(c.textBaseline,'middle');
      const left=c.textAlign==='center'?x-width/2:c.textAlign==='right'?x-width:x;
      labels.push({label,left,right:left+width,top:y-height/2,bottom:y+height/2});
    }
  },{get:(obj,k)=>obj[k]??(()=>{})});
  draw(c,state);
  return {boxes,labels};
}
const inside=(a,b)=>a.left>=b.left && a.right<=b.right && a.top>=b.top && a.bottom<=b.bottom;
const disjoint=(a,b)=>a.right<=b.left || b.right<=a.left || a.bottom<=b.top || b.bottom<=a.top;

test('天气与步速仅在开跑后显示，标题和高票数不遮挡或溢出各自的卡片',async t=>{
  globalThis.Image=class {};
  t.after(()=>delete globalThis.Image);
  const {forecast}=await import('./gameplay/paint.mjs');
  const s={source:{connected:true},host:{ready:true},votes:{sun:1,snow:2,rain:0}};
  for(const [poll,title,choices] of [
    [null,'弹幕换天气',['晴天1票','下雪2票','下雨0票']],
    [{slow:1234,normal:2000,fast:1766},'弹幕投步速',['慢走1234票','常速2000票','加速1766票']]
  ]){
    const state={...s,host:{...s.host,poll}};
    for(const patch of [{source:{connected:false}},{lobby:{time:0,hop:null}},{paused:true}]){
      assert.deepEqual(captureBallot(forecast,{...state,...patch}),{boxes:[],labels:[]});
    }
    const {boxes:[frame,...cells],labels}=captureBallot(forecast,state);
    assert.ok(labels.some(t=>t.label.includes(title)));
    for(const [i,line] of labels.entries()){
      assert.ok(inside(line,frame),line.label);
      for(const other of labels.slice(i+1))assert.ok(disjoint(line,other),line.label+' / '+other.label);
    }
    const captions=cells.map(cell=>{
      assert.ok(inside(cell,frame));
      return labels.filter(line=>inside(line,cell)).map(line=>line.label).join('').replace(/\s/g,'');
    });
    for(const choice of choices)assert.ok(captions.includes(choice),choice);
  }
});
