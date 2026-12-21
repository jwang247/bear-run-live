import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {CoachEvents} from './coach-events.mjs';

test('熊爪不再读取或发送本机鼠标坐标，旧入口已删除',async()=>{
  for(const name of ['stage-feed.html','stage-feed.mjs','host-desk.mjs']){
    const source=await readFile(new URL(name,import.meta.url),'utf8');
    assert.doesNotMatch(source,/coach-pointer|pointermove|mousemove|coach\.point\(/,name);
  }
  const events=new CoachEvents({host:{ready:true}});
  assert.equal(events.point,undefined);
  events.react('pointer');
  assert.equal(events.snapshot(),null);
  events.react('gift');
  assert.deepEqual(events.snapshot(),{kind:'gift',seq:1,age:0});
});
