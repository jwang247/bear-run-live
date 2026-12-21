import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {LobbyGame} from './lobby.mjs';
import {LIMIT,ROUND,gifts,PACER_ROW} from './gameplay/game.mjs';
import {hostStatus,ready,showGifts,photoResult} from './gameplay/host-display.mjs';
import {phone,photoCam,phoneCrop} from './gameplay/phone-stage.mjs';
import {arrangeEffects} from './gameplay/effects.mjs';
import {runningOrder} from './gameplay/field.mjs';

globalThis.Image=class {};
globalThis.Path2D=class {};
after(()=>{delete globalThis.Path2D});
const {liveNotice,menu,forecast,cast,header,startingLine}=await import('./gameplay/paint.mjs');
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
const meter=s=>capture(c=>{header(c,s,0,s.lobby.time);menu(c,s,s.lobby.time)});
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

test('起跑线沿用本场操场和入队状态，没有旧场景、场地投票或开跑倒计时',()=>{
  const s=state();
  assert.equal(s.trackOnly,true);
  assert.equal(s.lobby.activity,null);
  const lines=meter(s).text;
  assert.match(lines,/仅观赛 · 未开放入队/);
  assert.match(lines,/观众入队 2 人/);
  assert.match(lines,/等待发令/);
  assert.match(lines,/教练发令后开跑/);
  assert.doesNotMatch(lines,/客厅|集满|点赞|气球|捉迷藏|枕头|自动|马上出发|05:00|第 1 圈/);
  assert.equal(capture(c=>forecast(c,s)).text,'');
  assert.match(meter({...s,host:{...s.host,gifts:true}}).text,/冲突动作以后一个为准/);
  const title=v=>capture(c=>liveNotice(c,v,0)).text;
  assert.equal(title(s),title(race(s)));
  assert.doesNotMatch(title(s),/客厅/);
  assert.match(result(s).text,/仅观赛 · 未开放入队 · 已排队 2 人/);
  assert.match(result(s).text,/秒后回起跑线/);
  assert.match(board({...race(s),elapsed:ROUND-1}).text,/未开放入队/);
});

test('观赛口令和原十二种礼物按开关分开，手动模式与满员撤掉礼物表',()=>{
  const s=state();
  s.host.gifts=false;
  s.host.pace='fast';
  s.feed=[{message:'不应显示的旧引导',until:99}];
  const guide=board(s);
  for(const label of ['仅观赛 · 未开放入队','我在','累了','还有几圈','小熊跳一下','加速'])assert.ok(guide.text.includes(label));
  assert.doesNotMatch(guide.text,/小心心|旧引导/);
  s.host.gifts=true;
  assert.equal(showGifts(s),true);
  const enabled=board(s);
  for(const {gift} of gifts)assert.ok(enabled.text.includes(gift),gift);
  assert.match(enabled.text,/仅指定礼物可入队/);
  assert.match(meter(s).text,/仅指定礼物可入队/);
  assert.match(result(s).text,/本场入队已结束.*礼物排下场，暂勿送礼/);
  assert.match(board({...s,source:{connected:true,preview:true}}).text,/模拟礼物入队/);
  inFrame(enabled,phone);
  s.host.manual=true;
  assert.equal(showGifts(s),false);
  assert.doesNotMatch(board(s).text,/小心心/);
  for(const panel of [meter(s),board(s),result(s)])assert.match(panel.text,/仅观赛 · 未开放入队/);
  s.host.manual=false;
  s.players=Array(LIMIT).fill(s.players[0]);
  assert.doesNotMatch(board(s).text,/小心心|免费入队/);
  assert.match(board(s).text,/本场已满，暂勿送礼/);
  assert.match(meter(s).text,/本场已满/);
});

test('零观众时系统陪跑可展示，手动代录和关闭礼物不宣称弹幕能入队',()=>{
  for(const manual of [true,false]){
    const g=new LobbyGame({hosted:true,demo:false});
    g.host.open();
    g.host.manual=manual;
    const frame=()=>({...g.snapshot(),source:{connected:true}});
    const s=frame();
    s.host.gifts=manual; // Even a stale gift flag cannot enable manual entry.
    for(const frame of [meter(s),board(s),result(s),board({...race(s),elapsed:ROUND-1,giftWindow:'next'})]){
      assert.match(frame.text,/仅观赛 · 未开放入队/);
      assert.doesNotMatch(frame.text,/报名|免费|送出|小心心|等第一位|先有观众|需有队员/);
    }
    assert.equal(g.host.control('depart').ok,true);
    g.tick(39);
    const active=frame();
    assert.match(capture(c=>header(c,active,1,39)).text,/观众入队 0 人/);
    assert.match(capture(c=>forecast(c,active)).text,/弹幕换天气/);
    const order=runningOrder(active);
    assert.equal(order.team.filter(p=>p.companion).length,5);
    assert.ok(order.team.every(p=>p.companion||p.pacer));
    const vote=board({...active,host:{...s.host,poll:{slow:1,normal:2,fast:3},feedback:{text:'收到投票'}}});
    assert.match(vote.text,/发口令投票/);
    assert.match(vote.text,/未开放入队/);
    g.tick(ROUND+2-active.elapsed);
    const album=frame();
    assert.equal(album.album.players.length,0);
    const ending=capture(c=>photoResult(c,album,album.now));
    assert.match(ending.text,/一二布布完成跑操/);
    assert.doesNotMatch(ending.text,/报名|免费|送出|小心心/);
  }
});

test('每种暂停和面板失联时三阶段都停掉互动引导，不显示旧回执、礼物表或天气投票',()=>{
  const s=state();
  s.host.gifts=true;
  s.host.feedback={kind:'gift',seq:1,text:'小树刚刚入队'};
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
    assert.equal(capture(c=>forecast(c,race(halted))).text,'');
  }
});

test('36 字回执完整可见，合影发声时回执移至字幕下方',()=>{
  const s=state();
  const message='柠檬树下的小布丁 · 你的小熊已经到位啦，等教练发令就能一起去海边跑步哦！'.slice(0,36);
  assert.equal(message.length,36);
  s.host.feedback={kind:'gift',seq:5,text:message};
  for(const panel of [meter(s),board(s),result(s)])assert.ok(panel.text.includes(message),panel.text);
  const spoken=result({...s,photoCaption:true});
  assert.ok(spoken.text.includes(message));
  assert.ok(spoken.labels.every(l=>l.y>801&&l.y<870));
  inFrame(spoken,photoCam);
  inFrame(board(s),phone);
});

test('正式和试玩在原跑道站定，热身、点名不消耗礼物，不会在发令时重复入场',()=>{
  for(const preview of [false,true]){
    const g=new LobbyGame({hosted:true,demo:false,preview});
    g.host.open();
    const snapshot=()=>({...g.snapshot(),source:{connected:true,preview}});
    for(const gift of ['墨镜','棒棒糖','小心心']){
      assert.ok(g.dispatch({type:'gift',name:gift,uid:gift,gift}).ok);
    }
    const sample=(s,t)=>{
      const line=startingLine(s),front=PACER_ROW/20;
      const team=cast(line,front,t,new Map(),runningOrder(line));
      arrangeEffects(team,line,t,front);
      return team;
    };
    const first=snapshot(),effects=structuredClone(first.effects);
    assert.ok(effects.length>0);
    const before=sample(first,0);
    assert.ok(before.every(p=>p.pose==='stand'&&!p.feature));
    assert.equal(before.filter(p=>p.p.pacer).length,2);
    assert.equal(before.filter(p=>p.p.id>0).length,3);
    g.tick(70);
    const still=snapshot(),group=sample(still,70);
    assert.deepEqual(group.map(p=>[p.x,p.y]),before.map(p=>[p.x,p.y]));
    const id=still.players[0].id;
    Object.assign(still.lobby,{locateId:id,locateUntil:74});
    assert.equal(sample(still,71).find(a=>a.high).p.id,id);
    assert.ok(!sample(still,75).some(a=>a.high));
    g.jumpOnce();g.tick(.45);
    const up=sample(snapshot(),70.45).filter(p=>p.hop);
    assert.equal(up.length,1);assert.ok(up[0].p.pacer);
    const pending=snapshot();
    assert.deepEqual(pending.effects,effects);
    assert.equal(pending.elapsed,0);
    assert.ok(g.host.control('depart').ok);
    const live=snapshot();
    assert.equal(live.venue,first.venue);assert.equal(live.trackShape,first.trackShape);
    const team=cast(live,live.front,live.now,new Map(),runningOrder(live));
    assert.ok(team.filter(p=>p.p.id>0).every(p=>p.x!==270||p.y!==432));
    arrangeEffects(team,live,live.now,live.front);
    assert.ok(team.some(p=>p.feature==='emperor'));
  }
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

test('投票明细和教练选择分行显示，票数不会被换行拆开',()=>{
  const s=race(state());
  s.host.feedback={kind:'coach',decision:{slow:1234,normal:2000,fast:1766,total:5000,choice:'慢走'}};
  const card=board(s);
  assert.ok(card.labels.some(l=>l.label==='慢 1234 · 常 2000 · 快 1766'));
  assert.ok(card.labels.some(l=>l.label==='共 5000 票 · 教练选慢走'));
  inFrame(card,phone);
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
