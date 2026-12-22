import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pawWindow,photoCam,phoneCrop,playSpace} from './gameplay/phone-stage.mjs';
import {teamFrame} from './gameplay/team-camera.mjs';
import {forecast,header} from './gameplay/track-hud.mjs';
import {launchMode} from './start.mjs';

const screens=[[1206,2622],[9,20],[9,19.5],[9,16]].map(([w,h])=>({...phoneCrop(w,h),top:0,bottom:960}));
const inside=(a,b)=>a.left>=b.left && a.right<=b.right && a.top>=b.top && a.bottom<=b.bottom;
const disjoint=(a,b)=>a.right<=b.left || b.right<=a.left || a.bottom<=b.top || b.bottom<=a.top;

test('手机裁切保留完整跟拍区、熊爪窗及等比居中合影',()=>{
  const transforms=[];
  playSpace({translate:(...p)=>transforms.push(p),scale:(...p)=>transforms.push(p)},photoCam);
  const {x,y,scale}=photoCam;
  assert.deepEqual(transforms,[[x,y],[scale,scale]]);
  const photo={left:x,right:x+540*scale,top:y,bottom:y+960*scale};
  const paw={left:pawWindow.deskX,right:pawWindow.deskX+pawWindow.deskWidth,
    top:pawWindow.y,bottom:pawWindow.y+pawWindow.height};
  assert.ok(Math.abs(photo.left+photo.right-540)<1e-7);
  assert.equal(teamFrame.left+teamFrame.right,540);
  assert.ok(teamFrame.right-teamFrame.left>=400 && teamFrame.bottom-teamFrame.top>=400);
  assert.ok(teamFrame.top>185 && teamFrame.bottom<paw.top);
  assert.deepEqual(phoneCrop(1080,1920),{left:0,right:540});
  assert.deepEqual(phoneCrop(9,20),{left:54,right:486});
  for(const crop of screens)for(const area of [photo,teamFrame,paw])assert.ok(inside(area,crop));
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
function captureCard(draw){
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
  draw(c);
  return {boxes,labels};
}

test('步速投票在开跑后才显示，四位票数与字幕同屏也不重叠、不越界',()=>{
  const poll={slow:1234,normal:2000,fast:1766};
  const state={source:{connected:true},host:{ready:true,poll,pollSeconds:15},players:[],elapsed:60};
  const {boxes:[score]}=captureCard(c=>header(c,state,2.5,60));
  for(const patch of [{source:{connected:false}},{lobby:{time:0,hop:null}},{paused:true},
    {host:{ready:true,poll:null},votes:{sun:2,snow:1,rain:1}}]){
    assert.deepEqual(captureCard(c=>forecast(c,{...state,...patch})),{boxes:[],labels:[]});
  }
  for(const caption of [null,{speaker:'布布',label:'AI',text:'松露，今天想去哪个操场呀？'},
    {speaker:'一二',label:'',text:'给你看我新学的热身动作！'}]){
    const {boxes:[frame,...cells],labels}=captureCard(c=>forecast(c,state,caption));
    assert.equal(cells.length,3);
    assert.ok(frame.top>score.bottom && frame.bottom<teamFrame.top);
    for(const crop of screens)assert.ok(inside(frame,crop));
    const visible=labels.map(t=>t.label);
    assert.ok(visible.includes('弹幕投步速') && visible.includes('剩 15 秒 · 可改票'));
    if(caption){
      assert.ok(visible.includes([caption.label,caption.speaker].filter(Boolean).join(' · ')));
      assert.ok(visible.includes(caption.text));
    }
    for(const [i,line] of labels.entries()){
      assert.ok(inside(line,frame),line.label);
      for(const other of labels.slice(i+1))assert.ok(disjoint(line,other),line.label+' / '+other.label);
    }
    const captions=cells.map(cell=>{
      assert.ok(inside(cell,frame));
      return labels.filter(line=>inside(line,cell)).map(line=>line.label).join('').replace(/\s/g,'');
    });
    assert.deepEqual(captions,['慢走1234票','常速2000票','加速1766票']);
  }
});
