import test from 'node:test';
import assert from 'node:assert/strict';
import {connectFrames} from './stage-stream.mjs';

test('断开或连续无帧后仅重建一条消息流，丢弃旧回调，恢复后重置退避',()=>{
  const messages=[],waits=[];
  let source,task,lost=0;
  const stream=connectFrames(m=>messages.push(m),()=>lost++,{
    open:()=>source={close(){this.closed=true;}},
    schedule(fn,ms){waits.push(ms);task=fn;return fn;},
    cancel(fn){if(task===fn)task=null;}
  });
  const first=source,late=first.onmessage,fail=first.onerror;
  first.onmessage(1);fail();fail();
  assert.equal(first.closed,true);
  assert.deepEqual(waits,[400]);
  task();source.onerror();task();late(2);
  stream.check();source.onmessage(3);stream.check();
  assert.equal(lost,2);
  stream.check();
  assert.equal(source.closed,true);
  assert.deepEqual(messages,[1,3]);
  assert.equal(lost,3);
  assert.deepEqual(waits,[400,800,400]);
  stream.close();
  assert.equal(task,null);
});
