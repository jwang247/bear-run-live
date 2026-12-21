import test from 'node:test';
import assert from 'node:assert/strict';
import {motionClock,previewClock,VIDEO_FPS} from './smooth-clock.mjs';

test('试玩在 60 和 120 Hz 屏幕上均匀绘制，切回前台不会补画积压的帧',()=>{
  for(const hz of [60,120]){
    let next;
    const drawn=[];
    previewClock(t=>drawn.push(t),fn=>{next=fn;});
    for(let i=0;i<hz;i++)next(Math.round(i*10000/hz)/10);
    assert.equal(drawn.length,60);
    drawn.forEach((stamp,i)=>assert.ok(Math.abs(stamp-i*1000/60)<.1));
    next(5000);
    assert.equal(drawn.length,61);
    assert.equal(drawn.at(-1),5000);
  }
});

test('热身消息轻微延迟时动作连续，开跑和新一场分别对准自己的时间',()=>{
  const sample=motionClock();
  const s={round:2,now:185,source:{connected:true},lobby:{time:0}};
  assert.equal(sample(s,0,0),0);
  const before=sample(s,0,110);
  s.lobby.time=.1;
  const after=sample(s,126,126);
  assert.ok(after>before && after-before<=.0171);
  s.lobby=null;
  assert.equal(sample(s,140,140),185);
  s.round++;
  s.lobby={time:0};
  assert.equal(sample(s,160,157),0);
});

test('正式输出仍按音频帧序号推进，断连和暂停时冻结并限制外推',()=>{
  const sample=motionClock();
  const s={round:1,now:10,source:{connected:true}};
  assert.equal(sample(s,0,0,100),10);
  assert.ok(Math.abs(sample(s,0,8,101)-10-1/VIDEO_FPS)<=.00101);
  assert.equal(sample(s,0,700),10.32);
  s.source.connected=false;
  assert.equal(sample(s,0,730),10);
  s.source.connected=true;
  s.paused=true;
  assert.equal(sample(s,0,800),10);
  s.paused=false;
  assert.equal(sample(s,820,820),10);
});
