import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {leadPanel,campPanel} from './gameplay/host-display.mjs';
import {giftPanel,joinPanel,photoCam,phoneCrop,playSpace} from './gameplay/phone-stage.mjs';
import {stageRect} from './gameplay/gift-arrival.mjs';
import {teamFrame} from './gameplay/team-camera.mjs';
import {menu,header} from './gameplay/track-hud.mjs';
import {launchMode} from './start.mjs';

const screens=[[1206,2622],[9,20],[9,19.5],[9,16]].map(([w,h])=>({...phoneCrop(w,h),top:0,bottom:960}));
const inside=(a,b)=>a.left>=b.left && a.right<=b.right && a.top>=b.top && a.bottom<=b.bottom;
const disjoint=(a,b)=>a.right<=b.left || b.right<=a.left || a.bottom<=b.top || b.bottom<=a.top;

test('手机裁切保留顶部比分和应援、全景跑道、内场礼物板及等比居中合影',()=>{
  const transforms=[];
  playSpace({translate:(...p)=>transforms.push(p),scale:(...p)=>transforms.push(p)},photoCam);
  const {x,y,scale}=photoCam;
  assert.deepEqual(transforms,[[x,y],[scale,scale]]);
  const photo={left:x,right:x+540*scale,top:y,bottom:y+960*scale};
  const board={left:giftPanel.x,right:giftPanel.x+giftPanel.width,
    top:giftPanel.y,bottom:giftPanel.y+giftPanel.height};
  assert.ok(Math.abs(photo.left+photo.right-540)<1e-7);
  assert.equal(teamFrame.left+teamFrame.right,540);
  assert.ok(teamFrame.right-teamFrame.left>=400 && teamFrame.bottom-teamFrame.top>=365);
  assert.ok(leadPanel.y>139 && leadPanel.y+leadPanel.h<campPanel.y);
  assert.equal(campPanel.y+campPanel.h,237);
  assert.ok(campPanel.y+campPanel.h+12<=teamFrame.top && teamFrame.bottom<=855);
  assert.equal((board.top+board.bottom)/2,556);
  assert.ok(joinPanel.y>teamFrame.top && joinPanel.y+joinPanel.height<board.top);
  assert.ok(stageRect.y>board.bottom && stageRect.y+stageRect.height<teamFrame.bottom);
  assert.ok(inside(board,teamFrame));
  for(const crop of screens)for(const {x,y,w,h} of [leadPanel,campPanel]){
    assert.ok(inside({left:x,top:y,right:x+w,bottom:y+h},crop));
  }
  assert.deepEqual(phoneCrop(1080,1920),{left:0,right:540});
  assert.deepEqual(phoneCrop(9,20),{left:54,right:486});
  for(const crop of screens)for(const area of [photo,teamFrame,board])assert.ok(inside(area,crop));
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

test('满员时双熊标题、冲刺提醒、距离与字幕在所有手机裁切内且互不遮挡',t=>{
  globalThis.Path2D=class {};
  t.after(()=>delete globalThis.Path2D);
  const state={source:{connected:true},host:{ready:true},players:Array(51).fill({}),elapsed:60,
    camps:{lead:'bu',gap:1120}};
  for(const progress of [2,15,18.9,19.01,19.999]){
    const {boxes:[score],labels:status}=captureCard(c=>header(c,state,progress,60));
    for(const crop of screens)assert.ok(inside(score,crop));
    for(const [i,line] of status.entries()){
      assert.ok(inside(line,score),line.label);
      for(const other of status.slice(i+1))assert.ok(disjoint(line,other),line.label+' / '+other.label);
    }
    for(const caption of [null,{speaker:'布布',label:'AI',text:'松露，今天想去哪个操场呀？'},
      {speaker:'一二',label:'',text:'给你看我新学的热身动作！'},
      {speaker:'主持人',text:'一二布布跑操团，两边的小熊都在做最后的冲刺。'}]){
      const {boxes,labels}=captureCard(c=>menu(c,state,60,caption));
      assert.ok(score.bottom<leadPanel.y);
      const bubble=boxes.find(box=>box.top>teamFrame.bottom);
      const lines=labels.filter(l=>l.top>teamFrame.bottom);
      if(!caption){
        assert.equal(bubble,undefined);
        assert.deepEqual(lines,[]);
        continue;
      }
      assert.ok(bubble.top>=teamFrame.bottom+6 && bubble.bottom<=900);
      for(const crop of screens)assert.ok(inside(bubble,crop));
      if(caption.speaker==='主持人')assert.deepEqual(lines.map(l=>l.label),[caption.text]);
      else {
        assert.equal(lines.length,2);
        assert.equal(lines[1].label,caption.text);
        assert.ok(disjoint(lines[0],lines[1]));
      }
      for(const line of lines)assert.ok(inside(line,bubble));
    }
  }
});
