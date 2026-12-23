import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {clockInBeijing,liveNotice} from './gameplay/paint.mjs';
import {phoneCrop} from './gameplay/phone-stage.mjs';
import {header} from './gameplay/track-hud.mjs';
import {venues} from './gameplay/venues.mjs';
const midnight=Date.UTC(2026,11,20,16,0,0);
test('北京时间按真实秒切换，跨分钟、跨午夜、校时反跳都不依赖游戏计时',()=>{
  for(const [offset,expected] of [[-1,'23:59:59'],[0,'00:00:00'],[999,'00:00:00'],
    [1000,'00:00:01'],[59999,'00:00:59'],[60000,'00:01:00'],[0,'00:00:00']])
    assert.equal(clockInBeijing(midnight+offset),expected);
});
test('热身、跑操、合影共用角标，暂停或断连保留时间、隐藏连接标识',t=>{
  globalThis.Path2D=class {};
  t.after(()=>delete globalThis.Path2D);
  const draw=(s,ms=midnight)=>{
    const lines=[],frames=[];
    const c=new Proxy({
      roundRect:(x,y,w,h)=>frames.push({left:x,right:x+w,top:y,bottom:y+h}),
      fillText:(msg,x,y,w)=>lines.push({msg,x,y,w,h:parseFloat(c.font.split(' ')[1])})
    },{get:(obj,key)=>obj[key]??(()=>{})});
    liveNotice(c,s,ms);
    const [mast]=frames;
    for(const [w,h] of [[9,20],[1206,2622],[9,16]]){
      const crop=phoneCrop(w,h);
      assert.ok(mast.left>=crop.left && mast.right<=crop.right);
    }
    let last=mast.left;
    for(const {msg,x,y,w,h} of lines){
      assert.ok(x-w/2>=last && x+w/2<=mast.right,msg);
      assert.ok(y-h/2>=mast.top && y+h/2<=mast.bottom,msg);
      last=x+w/2;
    }
    if(!s.album){
      const start=lines.length;
      header(c,s,2.5,12);
      assert.ok(frames[1].top>mast.bottom);
      assert.ok(lines.splice(start).some(t=>t.msg===venues.find(v=>v.key===s.venue).name));
    }
    return lines;
  };
  for(const {key:venue} of venues)for(const state of [{lobby:{time:15,remaining:15}},{elapsed:32},{album:{},photoUntil:114,now:109}]){
    const s={...state,venue,players:[],hosted:true,trackOnly:true,host:{ready:true},source:{connected:true}};
    const lines=draw(s);
    const scene=s.album?['毕业合影']:[];
    assert.deepEqual(lines.map(t=>t.msg),['北京时间','00:00:00',...scene,'正常直播无不良引导','弹幕互动']);
    assert.ok(draw(s,midnight+1000).some(l=>l.msg==='00:00:01'));
    assert.deepEqual(draw({...s,source:{...s.source,preview:true}}).map(l=>l.msg),['离线试玩','00:00:00',...scene,'弹幕互动']);
    for(const other of [{demo:true},{host:{ready:false,reason:'waiting'}},{host:{ready:false,reason:'closed'}}])
      assert.ok(!draw({...s,...other}).some(l=>l.msg.includes('正常直播')));
    for(const [item,status] of [[{...s,paused:true},'互动暂停中'],[{...s,source:{connected:false}},'互动连接中断']]){
      assert.deepEqual(draw(item).map(l=>l.msg),['北京时间','00:00:00',...scene,status]);
    }
  }
  const html=readFileSync(new URL('./stage-feed.html',import.meta.url),'utf8');
  assert.doesNotMatch(html,/fillText\('本机试玩'/);
});
