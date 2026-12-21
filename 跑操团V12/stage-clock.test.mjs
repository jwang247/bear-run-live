import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

globalThis.Image=class {};
const {clockInBeijing,liveNotice}=await import('./gameplay/paint.mjs');
delete globalThis.Image;
const midnight=Date.UTC(2026,11,20,16,0,0);
test('北京时间按真实秒切换，跨分钟、跨午夜、校时反跳都不依赖游戏计时',()=>{
  for(const [offset,expected] of [[-1,'23:59:59'],[0,'00:00:00'],[999,'00:00:00'],
    [1000,'00:00:01'],[59999,'00:00:59'],[60000,'00:01:00'],[0,'00:00:00']])
    assert.equal(clockInBeijing(midnight+offset),expected);
});
test('热身、跑操、合影共用角标，暂停或断连保留时间、隐藏连接标识',()=>{
  const draw=(s,ms=midnight)=>{
    const lines=[];
    const c=new Proxy({fillText:(msg,x,y,w)=>lines.push({msg,x,y,w})},
      {get:(obj,key)=>obj[key]??(()=>{})});
    liveNotice(c,s,ms);
    return lines;
  };
  for(const state of [{lobby:{time:15}},{elapsed:32},{album:{},photoUntil:114,now:109}]){
    const s={...state,hosted:true,trackOnly:true,host:{ready:true},source:{connected:true}};
    const lines=draw(s);
    const scene=s.album?'毕业合影':'郁金香校园 · 椭圆';
    assert.deepEqual(lines.map(t=>t.msg),['北京时间','00:00:00',scene,'正常直播无不良引导','弹幕互动']);
    assert.ok(lines.every(t=>t.x-t.w/2>=60 && t.x+t.w/2<=394));
    assert.ok(lines.every(t=>t.y>136 && t.y<166));
    assert.ok(draw(s,midnight+1000).some(l=>l.msg==='00:00:01'));
    assert.deepEqual(draw({...s,source:{...s.source,preview:true}}).map(l=>l.msg),['离线试玩','00:00:00',scene,'弹幕互动']);
    for(const other of [{demo:true},{host:{ready:false,reason:'waiting'}},{host:{ready:false,reason:'closed'}}])
      assert.ok(!draw({...s,...other}).some(l=>l.msg.includes('正常直播')));
    for(const [item,status] of [[{...s,paused:true},'互动暂停中'],[{...s,source:{connected:false}},'互动连接中断']]){
      assert.deepEqual(draw(item).map(l=>l.msg),['北京时间','00:00:00',scene,status]);
    }
  }
  const html=readFileSync(new URL('./stage-feed.html',import.meta.url),'utf8');
  assert.doesNotMatch(html,/fillText\('本机试玩'/);
});
