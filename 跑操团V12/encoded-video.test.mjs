import {test} from 'node:test';
import assert from 'node:assert/strict';
import {FlvRelay} from '../试播工具/flv-relay.mjs';

const header=Buffer.from('464c5601050000000900000000','hex');
function tag(type,stamp,hex){
  const data=Buffer.from(hex,'hex'),t=Buffer.alloc(15+data.length);
  t[0]=type;
  t.writeUIntBE(data.length,1,3);
  t.writeUIntBE(stamp&0xffffff,4,3);
  t[7]=stamp>>>24;
  data.copy(t,11);
  t.writeUInt32BE(11+data.length,11+data.length);
  return t;
}
const key=stamp=>tag(9,stamp,'17010000000000000165');
const delta=stamp=>tag(9,stamp,'27010000000000000141');
const configure=tag(9,0,'170000000001');

test('FLV 只用新的视频时间戳判定进度，音频、配置、旧帧、半包与结束标记不续期',()=>{
  const r=new FlvRelay();
  for(const block of [header,key(0),configure,delta(30),tag(8,99,'af0102')]){
    r.push(block);
    assert.equal(r.videoTimestamp,null);
  }
  r.push(key(100));assert.equal(r.videoTimestamp,100);
  for(const block of [delta(100),delta(80),tag(8,114,'af0101'),tag(9,160,'1702000000'),configure]){
    r.push(block);
    assert.equal(r.videoTimestamp,100);
  }
  const d=delta(130);
  r.push(d.subarray(0,-1));assert.equal(r.videoTimestamp,100);
  r.push(d.subarray(-1));assert.equal(r.videoTimestamp,130);
  r.reset();assert.equal(r.videoTimestamp,null);
});

test('FLV 跨过 24 位及 32 位时间边界后仍能识别新画面',()=>{
  for(const end of [0xffffff,0xffffffff]){
    const r=new FlvRelay();
    r.push(Buffer.concat([header,configure,key(end-1),delta((end+2)>>>0)]));
    assert.equal(r.videoTimestamp,(end+2)>>>0);
  }
});
