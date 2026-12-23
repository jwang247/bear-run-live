import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {drawBear,teamPainter} from './gameplay/bears.mjs';

// Capture joints after their actual canvas transforms. No artwork, timing
// or geometry helpers from the implementation are imported into the test.
const original=globalThis.Path2D;
globalThis.Path2D=class {constructor(d){this.d=d}};
after(()=>{if(original)globalThis.Path2D=original;else delete globalThis.Path2D;});

function brush(){
  const stack=[],paws=[],feet=[],ears=[],calls=[];
  let matrix=[1,0,0,1,0,0];
  function point(x,y){
    const [a,b,c,d,e,f]=matrix;
    return [x*a+y*c+e,x*b+y*d+f].map(v=>Math.round(v*1e5)/1e5);
  }
  const ctx={
    globalAlpha:1,
    save(){stack.push(matrix)},
    restore(){matrix=stack.pop()},
    translate(x,y){matrix=[...matrix.slice(0,4),...point(x,y)]},
    scale(x,y){const [a,b,c,d,e,f]=matrix;matrix=[a*x,b*x,c*y,d*y,e,f]},
    rotate(r){
      const [a,b,c,d,e,f]=matrix,u=Math.cos(r),v=Math.sin(r);
      matrix=[a*u+c*v,b*u+d*v,c*u-a*v,d*u-b*v,e,f];
    },
    quadraticCurveTo(ex,ey,x,y){paws.push(point(x,y))},
    ellipse(x,y,rx,ry){
      if(Math.abs(x)===27.2 && y<0)ears.push(point(x,y));
      calls.push(['oval',...point(x,y),rx,ry]);
    },
    fill(path){if(path)calls.push([path.d,...matrix])},
    stroke(path){
      if(path?.d.startsWith('M-7 -2'))feet.push(point(0,0));
      if(path)calls.push([path.d,...matrix]);
    },
    beginPath(){},moveTo(){},clearRect(){}
  };
  return {ctx,stack,paws,feet,ears,calls};
}
function pose(beat,opts={}){
  const capture=brush();
  drawBear(capture.ctx,0,0,100,{time:beat*.49,warmup:true,pose:'stand',...opts});
  assert.equal(capture.stack.length,0);
  return capture;
}

test('两只领队和中央教练同拍伸展、侧伸和交替抬腿，支撑脚固定，末拍收势',()=>{
  for(const opts of [{white:true},{white:false},{pose:'coach'}]){
    const start=pose(0,opts);
    assert.equal(start.paws.length,2);
    assert.deepEqual(start.feet,[[-12,34],[12,34]]);
    for(const set of [0,40,80]){
      const raised=pose(set+2,opts);
      assert.ok(raised.paws.every((p,i)=>p[1]<start.paws[i][1]-28));
      const a=pose(set+10,opts),b=pose(set+14,opts);
      assert.ok(a.paws[0][1]>a.paws[1][1]+20 && b.paws[1][1]>b.paws[0][1]+20);
      assert.ok(a.ears[0][0]>b.ears[0][0]+10);
      for(const p of [raised,a,b])assert.deepEqual(p.feet,start.feet);
      const left=pose(set+24.5,opts),right=pose(set+25.5,opts);
      assert.deepEqual(left.feet,[[-12,34],[12,24]]);
      assert.deepEqual(right.feet,[[-12,24],[12,34]]);
      assert.ok(left.paws[1][1]<left.paws[0][1] && right.paws[0][1]<right.paws[1][1]);
    }
    for(const beat of [120,59.9/.49]){
      assert.deepEqual(pose(beat,opts).feet,start.feet);
      assert.deepEqual(pose(beat,opts).paws,start.paws);
    }
  }
});

test('晴雨雪热身手脚不越过顶部名牌，每一拍都有一只脚踩地',()=>{
  for(const weather of ['sun','snow','rain'])for(const white of [false,true]){
    for(let i=0;i<=320;i++){
      const p=pose(i/8,{weather,white});
      assert.ok(p.feet.some(([x,y])=>Math.abs(x)===12&&y===34));
      assert.ok(p.paws.every(([x,y])=>Math.abs(x)<43&&y>-10&&y<35));
      assert.ok(p.ears.every(([,y])=>y-(white?8:10)>-55));
    }
  }
});

test('跑步、互动起跳、跌倒、起飞和合影都不叠加热身动作',()=>{
  for(const kind of ['jump','run','slip','flight','photo']){
    const options={pose:kind,hop:{bend:.1,arc:.8},yaw:.7,progress:.6};
    const regular=pose(10,{...options,warmup:false});
    const same=pose(10,options);
    assert.deepEqual(same.calls,regular.calls);
    assert.deepEqual(same.paws,[]);
  }
});

test('同帧同款队员复用热身画布，开跑后不会沿用旧姿势',t=>{
  const tiles=[],previous=globalThis.document;
  globalThis.document={createElement(){
    const b=brush();
    tiles.push(b);
    return {getContext:()=>b.ctx};
  }};
  t.after(()=>{if(previous)globalThis.document=previous;else delete globalThis.document;});
  const draw=teamPainter(),ctx={drawImage(){}};
  const opts={white:true,pose:'stand',warmup:true,time:1,strideTime:.98};
  for(let i=0;i<51;i++)draw(ctx,20,30,35,opts);
  assert.equal(tiles.length,1);
  assert.equal(tiles[0].paws.length,2);
  draw(ctx,20,30,35,{...opts,pose:'run',warmup:false});
  assert.equal(tiles.length,2);
  assert.equal(tiles[1].paws.length,0);
});

test('同一只熊换派时发带和冬装跟队换色，反复使用动作缓存不会串色',async t=>{
  const {campStyle}=await import('./gameplay/nametags.mjs');
  const previous=globalThis.document;
  const tiles=[];
  globalThis.document={createElement(){
    const {ctx}=brush(),colors=new Set();
    ctx.fill=()=>colors.add(ctx.fillStyle);
    const tile={getContext:()=>ctx,colors};
    tiles.push(tile);return tile;
  }};
  t.after(()=>{if(previous)globalThis.document=previous;else delete globalThis.document;});
  const draw=teamPainter();
  for(const weather of ['sun','snow']){
    for(const white of [true,false]){
      for(const camp of ['yi','bu','yi']){
        const c={drawImage({colors}){
          assert.ok(colors.has(campStyle[camp].rim));
          assert.ok(!colors.has(campStyle[camp==='yi'?'bu':'yi'].rim));
          if(weather==='snow')assert.ok(colors.has(campStyle[camp].bright));
        }};
        draw(c,40,40,35,{white,camp,weather,time:1,strideTime:1,pose:'run'});
      }
    }
  }
  assert.equal(tiles.length,4);
});
