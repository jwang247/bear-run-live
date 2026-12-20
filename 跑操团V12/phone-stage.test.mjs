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


test('weather stays below both tracks. The room and race rotate the like prompt',async()=>{
  globalThis.Image=class {};
  const {racePrompt,hintsFor,forecast}=await import('./gameplay/paint.mjs');
  const {roomLines}=await import('./gameplay/room.mjs');
  const line='点赞和大家一起玩吧！';
  const prompts=Array.from({length:46},(_,i)=>racePrompt({liveReplies:true,jumpsThisRound:0,round:5,elapsed:6*i,players:[]},6*i)?.join('')??'');
  assert.ok(prompts.some(x=>x.endsWith(line)));
  assert.ok(prompts.every(x=>!x.includes('天气')));
  assert.ok(hintsFor([]).some(x=>x.includes(line)));
  const s={source:{connected:true},lobby:{activity:{start:0,serial:5,kind:'balloon'}}};
  assert.equal(roomLines(s,5.3).text,line);
  const text=[];
  const c=new Proxy({fillText:(label,x,y)=>text.push({label,x,y})},{get:(obj,k)=>obj[k]??(()=>{})});
  forecast(c,{source:{connected:false}});assert.equal(text.length,0);
  forecast(c,{source:{connected:true},votes:{sun:1,snow:2,rain:0}});
  assert.ok(text.some(t=>t.label.includes('弹幕换天气')));
  assert.ok(text.every(t=>t.y>phone.y+phone.scale*877.5 && t.y<843));
  assert.equal(text.length,4);
});
