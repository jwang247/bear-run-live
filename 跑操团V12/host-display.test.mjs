import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {LobbyGame} from './lobby.mjs';
import {LIMIT,ROUND,gifts} from './gameplay/game.mjs';
import {hostStatus,ready,showGifts,photoResult} from './gameplay/host-display.mjs';
import {lobbyMeter,phone,photoCam,phoneCrop} from './gameplay/phone-stage.mjs';
import {roomLines} from './gameplay/room.mjs';
import {drawRoomRides} from './gameplay/room-rides.mjs';
import {runningOrder} from './gameplay/field.mjs';

globalThis.Image=class {};
globalThis.Path2D=class {};
after(()=>{delete globalThis.Path2D});
const {liveNotice,menu,forecast,cast}=await import('./gameplay/paint.mjs');
delete globalThis.Image;

function state(){
  const g=new LobbyGame({hosted:true,demo:false});
  g.host.open();
  const s=g.snapshot();
  s.source={connected:true};
  s.players=[{name:'小树',id:1},{name:'奶糖',id:2}];
  return s;
}
function capture(draw){
  const labels=[];
  const c=new Proxy({
    globalAlpha:1,createLinearGradient:()=>({addColorStop(){}}),
    fillText(label,x,y,w){labels.push({label,x,y,w,align:c.textAlign});},
    measureText(label){return {width:Array.from(label).length*18};}
  },{get:(obj,key)=>obj[key]??(()=>{})});
  draw(c);
  return {labels,text:labels.map(t=>t.label).join('')};
}
const race=s=>({...s,lobby:null,elapsed:39,now:39});
const photo=s=>({...race(s),album:{at:ROUND},elapsed:ROUND,now:ROUND+2,photoUntil:ROUND+8,waiting:2});
const meter=s=>capture(c=>lobbyMeter(c,s));
const board=s=>capture(c=>menu(c,s.lobby?race(s):s,39));
const result=s=>capture(c=>photoResult(c,photo(s),ROUND+2));
function inFrame({labels},cam={x:0,scale:1}){
  for(const [w,h] of [[9,16],[1206,2622],[9,20]]){
    const crop=phoneCrop(w,h);
    for(const {label,x,w,align} of labels){
      const start=cam.x+cam.scale*(align==='left'?x:x-w/2);
      assert.ok(start>=crop.left && start+w*cam.scale<=crop.right,label);
    }
  }
}

test('三阶段保留 AI、系统陪跑和手动模式提示，长屏不裁掉标题或口令',()=>{
  const s=state();
  s.host.manual=true;
  for(const step of [s,race(s),photo(s)]){
    const top=capture(c=>liveNotice(c,step));
    for(const label of ['AI 辅助解说','系统陪跑','主持人代录'])assert.ok(top.text.includes(label));
    assert.doesNotMatch(top.text,/正常直播|非录播/);
    assert.ok(top.labels.every(l=>l.x+l.w/2<=394));
    inFrame(top);
  }
  inFrame(meter(s),phone);
  inFrame(board(s),phone);
  inFrame(result(s),photoCam);
  inFrame(capture(c=>forecast(c,race(s))));
});

test('客厅由主持人发令，满赞和活动结束不许诺自动开跑，查队及递水有对应反馈',()=>{
  const s=state(),r=s.lobby;
  r.likes=r.goal;
  const lines=meter(s).text;
  assert.match(lines,/发「报名」免费入队/);
  assert.match(lines,/2 人已入队/);
  assert.match(lines,/教练发令后开跑/);
  assert.ok(lines.includes('赞 '+r.goal+'/'+r.goal));
  assert.doesNotMatch(lines,/集满|自动|马上出发/);
  r.activity.done=true;
  assert.equal(roomLines(s,5).text,'等教练选下一项');
  r.locateId=1;r.locateUntil=9;
  assert.match(roomLines(s,6).text,/小树，找到你啦/);
  r.drinkUntil=13;
  assert.match(roomLines(s,10).text,/喝口水/);
  assert.match(result(s).text,/发「报名」排下一场 · 已排队 2 人/);
  assert.match(board({...race(s),elapsed:ROUND-1}).text,/排下一场/);
});

test('免费口令和原十二种礼物按开关分开，手动模式与满员撤掉礼物表',()=>{
  const s=state();
  s.host.gifts=false;
  s.host.pace='fast';
  s.feed=[{message:'不应显示的旧引导',until:99}];
  const guide=board(s);
  for(const label of ['免费入队','我在','累了','还有几圈','小熊跳一下','加速'])assert.ok(guide.text.includes(label));
  assert.doesNotMatch(guide.text,/小心心|旧引导/);
  s.host.gifts=true;
  assert.equal(showGifts(s),true);
  const enabled=board(s);
  for(const {gift} of gifts)assert.ok(enabled.text.includes(gift),gift);
  assert.match(enabled.text,/免费入队/);
  inFrame(enabled,phone);
  s.host.manual=true;
  assert.equal(showGifts(s),false);
  assert.doesNotMatch(board(s).text,/小心心/);
  s.host.manual=false;
  s.players=Array(LIMIT).fill(s.players[0]);
  assert.doesNotMatch(board(s).text,/小心心|免费入队/);
  assert.match(board(s).text,/本场已满，暂勿送礼/);
  assert.match(meter(s).text,/本场已满/);
});

test('每种暂停和面板失联时三阶段都停掉互动引导，不显示旧回执、礼物表或天气投票',()=>{
  const s=state();
  s.host.gifts=true;
  s.host.feedback={kind:'join',seq:1,text:'小树刚刚报名'};
  for(const reason of ['waiting','offline','output','paused','closed','stale','pausedFrame']){
    const halted={...s,paused:reason==='pausedFrame',source:{connected:reason!=='stale'},
      host:{...s.host,ready:reason==='stale'||reason==='pausedFrame',reason}};
    assert.equal(ready(halted),false);
    assert.equal(showGifts(halted),false);
    for(const panel of [meter(halted),board(halted),result(halted)]){
      assert.match(panel.text,/暂勿送礼/);
      assert.ok(panel.text.includes(hostStatus(halted)));
      assert.doesNotMatch(panel.text,/免费入队|小心心|口令|报名|送你花花/);
    }
    assert.equal(roomLines(halted,0).text,hostStatus(halted));
    assert.equal(capture(c=>forecast(c,race(halted))).text,'');
  }
});

test('36 字回执完整可见，合影发声时回执移至字幕下方',()=>{
  const s=state();
  const message='柠檬树下的小布丁 · 你的报名已经收到啦，等教练发令就能一起去海边跑步哦！'.slice(0,36);
  assert.equal(message.length,36);
  s.host.feedback={kind:'join',seq:5,text:message};
  for(const panel of [meter(s),board(s),result(s)])assert.ok(panel.text.includes(message),panel.text);
  const spoken=result({...s,photoCaption:true});
  assert.ok(spoken.text.includes(message));
  assert.ok(spoken.labels.every(l=>l.y>801&&l.y<870));
  inFrame(spoken,photoCam);
  inFrame(board(s),phone);
});

test('客厅满员时查队的观众优先乘车，定位结束后按原名单轮换',()=>{
  const s=state();
  s.players=Array.from({length:LIMIT},(_,i)=>({name:'队员'+(i+1),id:i+1}));
  Object.assign(s.lobby,{riders:s.players,locateId:LIMIT,locateUntil:4});
  const first=capture(c=>drawRoomRides(c,s,.9));
  assert.equal(first.text,'队员'+LIMIT);
  const later=capture(c=>drawRoomRides(c,s,9));
  assert.ok(later.labels.length>0);
  assert.ok(!later.text.includes('队员'+LIMIT));
});

test('查队高亮只放大当前队员，不改变跑道位置或裁掉长屏边缘',()=>{
  const s=race(state());
  s.weather='sun';
  const player={id:1,joined:0,lane:0,row:1,highlight:48};
  const view=(front,hosted)=>cast({...s,hosted},front,40,new Map(),{team:[player]})[0];
  const crop=phoneCrop(9,20);
  for(const shape of ['square','oval']){
    s.trackShape=shape;
    for(let i=0;i<100;i++){
      const normal=view(i/100,false);
      const high=view(i/100,true);
      assert.ok(high.size>normal.size);
      assert.deepEqual([high.x,high.y],[normal.x,normal.y]);
      const x=phone.x+phone.scale*high.x,half=phone.scale*high.size/2;
      assert.ok(x-half>=crop.left && x+half<=crop.right);
    }
  }
});

test('投票卡显示发令前的三档真实票数，关闭或暂停后不再出现',()=>{
  const s=race(state());
  s.host.gifts=true;
  s.host.poll={slow:12,normal:0,fast:231};
  const card=board(s);
  for(const label of ['下一段怎么跑','慢走','常速','加速','12 票','0 票','231 票','发口令投票','教练现场决定步速']){
    assert.ok(card.text.includes(label),label);
  }
  inFrame(card,phone);
  assert.ok(!showGifts(s));
  s.paused=true;
  assert.doesNotMatch(board(s).text,/发口令投票|小心心/);
  s.paused=false;
  s.host.poll=null;
  assert.ok(showGifts(s));
});

test('临近合影、下场占满与主持人即将超时，均隐藏礼物牌，展示真实状态',()=>{
  const s=race(state());
  s.host.gifts=true;
  assert.equal(showGifts(s),true);
  for(const [props,line] of [
    [{giftWindow:'mixed'},'时长不足的特效排下场'],
    [{giftWindow:'next',elapsed:299.8},'礼物排下场，暂勿送礼'],
    [{giftWindow:'next',elapsed:299.8,nextFull:true,nextSeats:51,waiting:50},'下场已满，暂勿送礼'],
    [{host:{...s.host,caution:true}},'即将暂停，暂勿送礼'],
  ]){
    const v={...s,...props};
    assert.ok(!showGifts(v));
    const p=board(v);
    assert.ok(p.text.includes(line),p.text);
    assert.doesNotMatch(p.text,/闪耀星辰|小心心/);
    inFrame(p,phone);
  }
  const full=result({...s,nextFull:true,nextSeats:51});
  assert.doesNotMatch(full.text,/报名/);
  assert.match(full.text,/已占 51 席/);
  inFrame(full,photoCam);
});

test('正式画面直接标明五只陪跑熊的身份，昵称碰撞只改系统牌，真实队员与试玩不变',()=>{
  const player={id:1,name:'陪跑2号',row:0,lane:1};
  const state={players:[player],now:30,hosted:true,source:{connected:true}};
  const labels=s=>runningOrder(s).team.filter(p=>p.companion).map(p=>p.name);
  const names=['陪跑1号','陪跑2号·2','陪跑3号','陪跑4号','陪跑5号'];
  assert.deepEqual(labels(state),names);
  assert.deepEqual(labels({...state,round:13,source:{connected:false}}),names);
  assert.equal(runningOrder(state).team.find(p=>p.id===1).name,'陪跑2号');
  assert.equal(state.players.length,1);
  assert.deepEqual(labels({...state,source:{connected:true,preview:true}}),labels({...state,hosted:false}));
  assert.notDeepEqual(labels({...state,source:{connected:true,preview:true}}),names);
});
