import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {LobbyGame,WARMUP} from './lobby.mjs';
import {createInteractions} from './events.mjs';
import {LIMIT,ROUND,PHOTO,gifts,PACER_ROW} from './gameplay/game.mjs';
import {hostStatus,ready,giftsActive,photoResult} from './gameplay/host-display.mjs';
import {giftPanel,photoCam,phoneCrop} from './gameplay/phone-stage.mjs';
import {captionLabel} from './dialogue-caption.mjs';
import {arrangeEffects} from './gameplay/effects.mjs';
import {runningOrder} from './gameplay/field.mjs';

globalThis.Image=class {};
globalThis.Path2D=class {};
after(()=>{delete globalThis.Path2D});
const {menu,forecast,header}=await import('./gameplay/track-hud.mjs');
const {teamCamera}=await import('./gameplay/team-camera.mjs');
const {liveNotice,cast,startingLine,portrait,drawTeam,teamScene,syncWarmHearts}=await import('./gameplay/paint.mjs');
delete globalThis.Image;

function state(){
  const g=new LobbyGame();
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
    fillText(label,x,y,w){labels.push({label,x,y,w,align:c.textAlign,font:c.font});},
    measureText(label){return {width:Array.from(label).length*18};}
  },{get:(obj,key)=>obj[key]??(()=>{})});
  draw(c);
  return {labels,text:labels.map(t=>t.label).join('')};
}
const race=s=>({...s,lobby:null,elapsed:39,now:39});
const photo=s=>({...race(s),album:{at:ROUND},elapsed:ROUND,now:ROUND+2,photoUntil:ROUND+8,waiting:2});
const meter=s=>capture(c=>{header(c,s,0,s.lobby.time);menu(c,s,s.lobby.time)});
const board=(s,t=0)=>capture(c=>menu(c,s.lobby?race(s):s,t));
const result=s=>capture(c=>photoResult(c,photo(s),ROUND+2));
const hints=['任意礼物都可以加入跑操哦！','发「找我」点亮自己的小熊吧～','发「小熊跳一下」随机一只小熊跳起来～','双击屏幕点赞和大家一起玩吧！'];
const topLine=frame=>frame.labels.filter(l=>l.y>=145&&l.y<=185).map(l=>l.label);
function assertNoBubble(frame){
  assert.deepEqual(topLine(frame),[]);
}
function checkHeading(frame,expected){
  const parts=frame.labels.filter(l=>l.y>=giftPanel.y&&l.y<giftPanel.y+25);
  assert.equal(parts.map(l=>l.label).join(''),expected);
  for(const l of parts){
    const left=l.align==='left'?l.x:l.x-l.w/2;
    assert.ok(left>=giftPanel.x+5 && left+l.w<=giftPanel.x+giftPanel.width-5);
  }
  for(const hint of hints)assert.ok(!topLine(frame).join('').includes(hint));
}
function inFrame({labels},cam={x:0,scale:1}){
  for(const [w,h] of [[9,16],[1206,2622],[9,20]]){
    const crop=phoneCrop(w,h);
    for(const {label,x,w,align} of labels){
      const start=cam.x+cam.scale*(align==='left'?x:x-w/2);
      assert.ok(start>=crop.left && start+w*cam.scale<=crop.right,label);
    }
  }
}

test('三阶段均保留顶部文案和互动状态，长屏不裁掉标题或口令',()=>{
  const s=state();
  for(const step of [s,race(s),photo(s)]){
    const top=capture(c=>liveNotice(c,step));
    assert.match(top.text,/弹幕互动/);
    const notice=top.labels.filter(l=>l.label==='正常直播无不良引导');
    assert.equal(notice.length,1);
    const status=top.labels.find(l=>l.label==='弹幕互动');
    assert.ok(status.x-status.w/2>notice[0].x+notice[0].w/2);
    assert.doesNotMatch(top.text,/非录播|主持|AI|解说|接管|真人|系统陪跑/);
    assert.ok(top.labels.every(l=>l.y<85));
    inFrame(top);
  }
  inFrame(meter(s));
  inFrame(board(s));
  inFrame(result(s),photoCam);
  inFrame(capture(c=>forecast(c,race(s))));
});

test('起跑线沿用本场操场和入队状态，显示每轮热身倒计时且无旧场景和场地投票',()=>{
  const s=state();
  assert.equal(s.trackOnly,true);
  assert.deepEqual(s.lobby,{time:0,hop:null,remaining:30});
  const lines=meter(s).text;
  assert.match(lines,/未开启礼物，暂勿送礼/);
  assert.match(lines,/9只小熊一起跑/);
  assert.match(lines,/距离开跑00:30/);
  assertNoBubble(meter(s));
  for(const [remaining,value] of [[28.8,'00:29'],[10,'00:10'],[.03,'00:01']]){
    const frame={...s,lobby:{...s.lobby,time:30-remaining,remaining}};
    assert.ok(meter(frame).text.includes('距离开跑'+value));
    assert.ok(meter({...frame,paused:true}).text.includes('倒计时暂停'+value));
    inFrame(capture(c=>header(c,frame,0,frame.lobby.time)));
  }
  assert.doesNotMatch(board(s).text,/距离开跑|热身中/);
  assert.doesNotMatch(lines,/客厅|集满|点赞|气球|捉迷藏|枕头|等待发令|马上出发|05:00|第 1 圈/);
  assert.equal(capture(c=>forecast(c,s)).text,'');
  checkHeading(meter({...s,host:{...s.host,gifts:true}}),hints[0]);
  const title=v=>capture(c=>liveNotice(c,v,0)).text;
  assert.equal(title(s),title(race(s)));
  assert.doesNotMatch(title(s),/客厅/);
  assert.match(result(s).text,/仅观赛 · 未开放入队/);
  assert.match(result(s).text,/秒后回起跑线/);
  assert.doesNotMatch(result(s).text,/排下场|已排队|已占/);
  assert.match(board({...race(s),elapsed:ROUND-1}).text,/未开启礼物，暂勿送礼/);
});

// Compare positions as well as labels: a status must never displace a row.
function fixedList(panel){
  assert.doesNotMatch(panel.text,/跑操口令|队员定位|给熊喝水|查看进度|一起跳跃|同意@|邀请 /);
  const rows=panel.labels.filter(l=>l.y>giftPanel.y+25 && l.y<giftPanel.y+giftPanel.height);
  for(const {gift,action} of gifts){
    const labels=rows.filter(({label})=>label===gift);
    assert.equal(labels.length,1,gift);
    const {x,y}=labels[0];
    assert.ok(panel.labels.some(l=>l.x===x && l.y>y && l.y<y+19 &&
      l.label===action),action);
  }
  inFrame(panel);
  return rows;
}

test('右下角十二种礼物的名称和玩法全程固定，候跑、投票、礼物关闭、核对和满员只改状态栏',()=>{
  const s=state();
  s.feed=[{message:'不应显示的旧引导',until:99}];
  s.host.pace='fast';
  s.host.gifts=true;
  assert.ok(giftsActive(s));
  const positions=fixedList(board(s));
  assert.equal(positions.length,24);
  assert.ok(positions.every(l=>l.x>=282 && l.x+l.w<=478));
  assert.deepEqual(positions.slice(4,8).map(l=>l.label),['天鹅之梦','和一二牵手','送你花花','和布布牵手']);
  assert.equal(new Set(positions.map(l=>l.x)).size,2);
  assert.equal(new Set(positions.map(l=>l.y)).size,12);
  for(const [flags,hint] of [
    [{},'任意礼物都可以加入跑操哦！'],
    [{gifts:false},'未开启礼物，暂勿送礼'],
    [{poll:{slow:1,normal:0,fast:2}},'任意礼物都可以加入跑操哦！'],
    [{reviewGifts:true},'礼物记录不清，暂勿送礼'],
  ]){
    for(const feedback of [null,{seq:7,kind:'chat',text:'小树 · 第2圈'}]){
      const v={...s,host:{...s.host,...flags,feedback}};
      for(const panel of [meter(v),board(v)]){
        assert.deepEqual(fixedList(panel),positions);
        assert.ok(panel.text.includes(hint),hint);
        assert.doesNotMatch(panel.text,/旧引导/);
      }
    }
  }
  checkHeading(board(s,10),hints[2]);
  assert.match(result(s).text,/今天也一起跑过啦！.*6 秒后回起跑线/);
  assert.doesNotMatch(result(s).text,/礼物排下场|暂勿送礼|入队已结束|系统陪跑/);
  checkHeading(board({...s,source:{connected:true,preview:true}},10),hints[2]);
  const full={...s,players:Array(LIMIT).fill(s.players[0])};
  assert.equal(giftsActive(full),false);
  assert.deepEqual(fixedList(board(full)),positions);
  assert.match(board(full).text,/本场已满，暂勿送礼/);
  assert.match(meter(full).text,/本场已满/);
});

test('不绘制旧观众邀请和配对，仍显示一二和布布的礼物牵手位',()=>{
  const s=race(state());
  const [a,b]=s.players;
  Object.assign(a,{mate:2,row:2,lane:0});
  Object.assign(b,{mate:1,row:2,lane:1});
  s.invites=[{from:1,to:2,until:45}];
  const links=()=>runningOrder(s).team.filter(p=>p.mate).map(p=>[p.id,p.mate]);
  assert.deepEqual(links(),[]);
  fixedList(board(s));
  s.yiMate=1;s.buMate=2;
  assert.deepEqual(links(),[[-1,1],[-2,2],[1,-1],[2,-2]]);
  fixedList(board(s));
});

test('顶部只显示本场一起跑的小熊总数，含两位领跑和五只陪跑，打卡不增加数量',()=>{
  const g=new LobbyGame({preview:true});
  const count=expected=>{
    const s={...g.snapshot(),source:{connected:true},waiting:3};
    const panel=capture(c=>header(c,s,0,s.lobby?.time??s.now));
    assert.deepEqual(panel.labels.filter(l=>l.y<195&&l.label.endsWith('只小熊一起跑')).map(l=>l.label),[expected+'只小熊一起跑']);
    for(const [i,l] of panel.labels.entries()){
      const next=panel.labels[i+1];
      if(next)assert.ok(l.x+l.w/2<next.x-next.w/2);
    }
    assert.doesNotMatch(panel.text,/观众入队|系统陪跑|领跑|虚拟队员/);
    inFrame(panel);
  };
  count(7);
  const heart={type:'gift',gift:'小心心',name:'小树'};
  g.dispatch(heart);count(8);
  g.dispatch(heart);count(8);
  g.tick(WARMUP);count(8);
  for(let i=1;i<LIMIT;i++)g.dispatch({...heart,name:'小树'+i});
  count(LIMIT+7);
});

test('零观众时系统陪跑可展示，关闭礼物不宣称弹幕能入队',()=>{
  for(const preview of [true,false]){
    const g=new LobbyGame({preview});
    g.host.open();
    g.host.control('gifts',false);
    const frame=()=>({...g.snapshot(),source:{connected:true,preview}});
    const s=frame();
    for(const frame of [meter(s),board(s),result(s),board({...race(s),elapsed:ROUND-1,giftWindow:'next'})]){
      assert.match(frame.text,/仅观赛 · 未开放入队|未开启礼物，暂勿送礼/);
      assert.doesNotMatch(frame.text,/报名|免费|送出|等第一位|先有观众|需有队员/);
    }
    g.tick(g.lobby.remaining);assert.equal(g.phase,'race');
    g.tick(39);
    const active=frame();
    assert.match(capture(c=>header(c,active,1,39)).text,/7只小熊一起跑/);
    assert.equal(capture(c=>forecast(c,active)).text,'');
    const order=runningOrder(active);
    assert.equal(order.team.filter(p=>p.companion).length,5);
    assert.ok(order.team.every(p=>p.companion||p.pacer));
    const vote=board({...active,host:{...s.host,poll:{slow:1,normal:2,fast:3},feedback:{text:'收到投票'}}});
    assert.match(vote.text,/弹幕投步速/);
    assert.match(vote.text,/未开启礼物，暂勿送礼/);
    g.tick(ROUND+2-active.elapsed);
    const album=frame();
    assert.equal(album.album.players.length,0);
    const ending=capture(c=>photoResult(c,album,album.now));
    assert.match(ending.text,/一二布布完成跑操/);
    assert.doesNotMatch(ending.text,/报名|免费|送出|小心心/);
  }
});

test('暂停和失联时礼物表标明暂勿送礼，不显示旧回执或投票',()=>{
  const s=state();
  s.host.gifts=true;
  s.host.feedback={kind:'gift',seq:1,text:'小树刚刚入队'};
  for(const reason of ['waiting','offline','output','paused','closed','stale','pausedFrame']){
    const halted={...s,paused:reason==='pausedFrame',source:{connected:reason!=='stale'},
      host:{...s.host,ready:reason==='stale'||reason==='pausedFrame',reason}};
    assert.equal(ready(halted),false);
    assert.equal(giftsActive(halted),false);
    assert.ok(capture(c=>liveNotice(c,halted)).text.includes(hostStatus(halted)));
    assert.ok(result(halted).text.includes(hostStatus(halted)));
    assertNoBubble(meter(halted));
    assertNoBubble(board(halted));
    for(const panel of [meter(halted),board(halted),result(halted)]){
      assert.match(panel.text,/暂勿送礼/);
      assert.doesNotMatch(panel.text,/免费入队|小树刚刚入队|口令|报名|弹幕投步速/);
    }
    for(const panel of [meter(halted),board(halted)])fixedList(panel);
    assert.equal(capture(c=>forecast(c,race(halted))).text,'');
  }
});

test('整张合照不常驻排队提示，十二种礼物都自动转入下场，同一事件只执行一次',()=>{
  for(const {gift} of gifts){
    const rx=createInteractions(()=>0,null,()=>{},true);
    rx.heartbeatUpdate({connected:true});
    const g=rx.game;
    g.tick(WARMUP);g.tick(ROUND);
    const output=()=>capture(c=>photoResult(c,{...g.snapshot(),source:{connected:true}},g.now)).text;
    assert.doesNotMatch(output(),/排下场|暂勿送礼|入队已结束|已占|已排队|系统陪跑|AI/);
    const event={type:'gift',gift,name:'团团',id:'photo-1'};
    const before=output();
    assert.equal(rx.event(event).body.action.queued,true,gift);
    assert.equal(rx.event(event).body.ignored,'duplicate');
    assert.equal(g.pending.length,1);
    assert.equal(g.album.players.length,0);
    assert.equal(output(),before,gift);
    assert.doesNotMatch(output(),/暂勿送礼|排队|登记|预约|团团/);
    g.tick(PHOTO);
    assert.equal(g.pending.length,0);
    assert.equal(g.lobby.remaining,30);
    assert.deepEqual(g.players.map(p=>p.name),['团团']);
    assert.equal(rx.summary().interaction.gifts,1);
  }
});

test('36 字回执不占用对话区，合影发声时回执仍完整显示在字幕下方',()=>{
  const s=state();
  const message='柠檬树下的小布丁 · 你的小熊已经到位啦，等热身结束就能一起去海边跑步哦！'.slice(0,36);
  assert.equal(message.length,36);
  s.host.feedback={kind:'gift',seq:5,text:message};
  assertNoBubble(meter(s));
  assertNoBubble(board(s));
  assert.ok(result(s).text.includes(message));
  const spoken=result({...s,photoCaption:true});
  assert.ok(spoken.text.includes(message));
  assert.ok(spoken.labels.every(l=>l.y>801&&l.y<870));
  inFrame(spoken,photoCam);
  inFrame(board(s));
});

test('正式和试玩在原跑道站定，热身、点名不消耗礼物，不会在开跑时重复入场',()=>{
  for(const preview of [false,true]){
    const g=new LobbyGame({preview});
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
    const before=sample(first,3);
    assert.ok(before.every(p=>p.pose==='stand'&&!p.feature));
    assert.equal(before.filter(p=>p.p.pacer).length,2);
    assert.equal(before.filter(p=>p.p.id>0).length,3);
    g.tick(20);
    const still=snapshot(),group=sample(still,20);
    assert.deepEqual(group.map(p=>[p.x,p.y]),before.map(p=>[p.x,p.y]));
    const id=still.players[0].id;
    Object.assign(still.lobby,{locateId:id,locateUntil:24});
    assert.equal(sample(still,21).find(a=>a.high).p.id,id);
    assert.ok(!sample(still,25).some(a=>a.high));
    g.jumpOnce();g.tick(.45);
    const up=sample(snapshot(),20.45).filter(p=>p.hop);
    assert.equal(up.length,1);assert.ok(up[0].p.pacer);
    const pending=snapshot();
    assert.deepEqual(pending.effects,effects);
    assert.equal(pending.elapsed,0);
    g.tick(g.lobby.remaining);assert.equal(g.phase,'race');
    const live=snapshot();
    assert.equal(live.venue,first.venue);assert.equal(live.trackShape,first.trackShape);
    const team=cast(live,live.front,live.now,new Map(),runningOrder(live));
    assert.ok(team.filter(p=>p.p.id>0).every(p=>p.x!==270||p.y!==432));
    arrangeEffects(team,live,live.now,live.front);
    assert.ok(team.some(p=>p.feature==='emperor'));
  }
});

for(const [gift,roll] of [['天鹅之梦',0],['送你花花',.18],['玫瑰',.999]]){
  test(gift+'动作期间，未入队观众发跳跃口令会选中一只实际能跳的熊',t=>{
    const api=createInteractions(()=>0,null,undefined,true),g=api.game;
    api.heartbeatUpdate({connected:true});
    g.tick(WARMUP);
    assert.ok(api.event({type:'gift',name:'队员',gift}).body.action);
    g.tick(1.5);
    // These rolls used to select the paired mascot or the banana thrower.
    t.mock.method(Math,'random',()=>roll);
    assert.ok(api.event({type:'chat',name:'观众',text:'小熊跳一下'}).body.action);
    g.tick(.45);
    const s={...g.snapshot(),source:{connected:true}};
    const airborne=teamScene(s,s.now,s.front,new Map()).group.filter(a=>a.hop);
    assert.equal(airborne.length,1);
    assert.equal(airborne[0].p.id,g.jump.id);
    assert.equal(g.jumpsThisRound,1);
    assert.equal(g.players.length,1);
    if(gift==='玫瑰'){
      g.tick(2.2);
      g.jumpOnce();
      assert.equal(g.jump.id,g.players[0].id);
    }
  });
}

test('没有陪跑队列且双熊都在牵手时不虚增跳跃次数',()=>{
  const g=new LobbyGame({preview:true});
  g.tick(WARMUP);
  for(const gift of ['天鹅之梦','送你花花'])assert.ok(g.dispatch({type:'gift',name:gift,gift}).ok);
  g.tick(2);
  assert.equal(g.jumpOnce().ignored,'jump_unavailable');
  assert.equal(g.jumpsThisRound,0);
  assert.equal(g.jump,null);
});

test('老后台切换新版画面只为新增小心心队员补动画，保留开跑衔接，不重放已有记录',()=>{
  const g=new LobbyGame({preview:true});
  const snapshot=()=>{
    const s=structuredClone({...g.snapshot(),source:{connected:true}});
    for(const p of s.players)delete p.warmHeartAt;
    return s;
  };
  g.tick(WARMUP-.6);
  const old=snapshot(),gift={type:'gift',name:'测试 ×2',gift:'小心心',count:3};
  g.dispatch(gift);
  g.dispatch({...gift,gift:'墨镜',name:'另一位'});
  const first=snapshot();
  for(const prev of [null,{...old,round:0},{...old,paused:true},{...old,feed:first.feed}]){
    const s=snapshot();syncWarmHearts(s,prev);
    assert.ok(s.players.every(p=>p.warmHeartAt==null));
  }
  syncWarmHearts(first,old);
  const at=first.players[0].warmHeartAt;
  assert.ok(Math.abs(at+.6)<1e-6);
  assert.equal(first.players[1].warmHeartAt,undefined);
  g.tick(.3);g.dispatch(gift);
  const next=snapshot();syncWarmHearts(next,first);
  assert.equal(next.players[0].warmHeartAt,at);
  g.tick(g.lobby.remaining);
  const race=snapshot();syncWarmHearts(race,next);
  const runner=cast(race,race.front,race.now,new Map(),runningOrder(race)).find(a=>a.p.name===gift.name);
  assert.ok(Math.abs(runner.arrival-.6)<1e-6 && runner.high);
  assert.equal(g.players.length,2);
});

function entryFrame(g){
  const s={...g.snapshot(),source:{connected:true,preview:g.preview}};
  const line=s.lobby?startingLine(s):s;
  const t=s.lobby?.time??s.now;
  return cast(line,line.front,t,new Map(),runningOrder(line)).filter(a=>a.p.id>0);
}

test('起跑线首颗小心心放大跃进入队，暂停冻结，重复打卡和连击不重播',()=>{
  for(const preview of [true,false]){
    const g=new LobbyGame({preview});
    g.host.open();
    const heart={type:'gift',name:'小树',uid:'tree',gift:'小心心',count:15};
    assert.equal(g.dispatch(heart).returning,false);
    const [start]=entryFrame(g);
    assert.equal(start.arrival,0);
    g.tick(.2);
    const [pop]=entryFrame(g);
    assert.ok(pop.size>55 && pop.high);
    assert.equal(g.dispatch(heart).returning,true);
    assert.equal(g.players.length,1);
    assert.equal(entryFrame(g)[0].arrival,pop.arrival);
    g.tick(.36);
    const [leap]=entryFrame(g);
    assert.ok(leap.shadow[1]-leap.y>48 && leap.high);
    g.host.pause();g.tick(4);
    assert.equal(entryFrame(g)[0].arrival,leap.arrival);
    g.host.open();g.tick(.82);
    const [landed]=entryFrame(g);
    assert.ok(landed.high && landed.pose==='stand');
    assert.ok(Math.hypot(landed.x-start.x,landed.y-start.y)>50);
    g.tick(2);g.dispatch(heart);
    const [settled]=entryFrame(g);
    assert.ok(!settled.high && settled.arrival==null);
    assert.deepEqual([settled.x,settled.y],[landed.x,landed.y]);
    assert.equal(g.elapsed,0);
  }
});

test('多人同时热身入队各走自己的跑道，临开跑连续落位，原有礼物不抢动画',()=>{
  for(const trackShape of ['square','oval']){
    const g=new LobbyGame({preview:true});g.trackShape=trackShape;
    g.tick(WARMUP-.45);
    for(const name of ['小树','栗子','阿橘'])g.dispatch({type:'gift',gift:'小心心',name});
    g.tick(.44999);
    const before=entryFrame(g);
    assert.equal(before.length,3);
    assert.equal(new Set(before.map(a=>Math.round(a.x))).size,3);
    assert.ok(before.every(a=>a.high && a.size<=46 && a.y<a.shadow[1]));
    g.tick(g.lobby.remaining);
    const after=entryFrame(g);
    for(const a of before){
      const b=after.find(b=>b.p.id===a.p.id);
      assert.ok(Math.abs(b.arrival-.45)<1e-6);
      assert.ok(Math.hypot(b.x-a.x,b.y-a.y)<.02);
    }
    g.tick(1);
    assert.ok(entryFrame(g).every(a=>a.arrival==null && a.pose==='run'));
    g.tick(ROUND-1);
    assert.ok(g.dispatch({type:'gift',gift:'小心心',name:'等下场'}).queued);
    g.tick(PHOTO);
    g.dispatch({type:'gift',gift:'墨镜',name:'领队'});
    g.dispatch({type:'gift',gift:'小心心',name:'领队'});
    assert.equal(g.players.length,2);
    assert.ok(entryFrame(g).every(a=>a.arrival==null && a.pose==='stand'));
  }
});

test('查队高亮只放大当前队员，不改变跑道位置或裁掉长屏边缘',()=>{
  const s=race(state());
  s.weather='sun';
  const player={id:1,joined:0,lane:0,row:1};
  const view=(front,highlight)=>cast(s,front,40,new Map(),{team:[{...player,highlight}]})[0];
  const crop=phoneCrop(9,20);
  for(const shape of ['square','oval']){
    s.trackShape=shape;
    for(let i=0;i<100;i++){
      const normal=view(i/100,0);
      const high=view(i/100,48);
      assert.ok(high.size>normal.size);
      assert.deepEqual([high.x,high.y],[normal.x,normal.y]);
      const camera=teamCamera([high]);
      const x=camera.x+camera.scale*high.x,half=camera.scale*high.size/2;
      assert.ok(x-half>=crop.left && x+half<=crop.right);
    }
  }
});

test('投票结果不占用气泡，平票或无人投票时仍维持原速',()=>{
  const s=race(state());
  s.host.feedback={kind:'coach',decision:{slow:1234,normal:2000,fast:1766,total:5000,choice:'常速',tied:false}};
  const card=board(s);
  assertNoBubble(card);
  assert.doesNotMatch(card.text,/慢 1234|共 5000 票/);
  inFrame(card);
  for(const tie of [false,true]){
    const g=new LobbyGame({preview:true});
    g.tick(30);g.tick(60);
    if(tie){g.host.vote('a','slow');g.host.vote('b','fast');}
    g.tick(15);
    const panel=board({...g.snapshot(),source:{connected:true}});
    assert.equal(g.host.current.decision.tied,tie);
    assert.equal(g.host.pace,'normal');
    assertNoBubble(panel);
    assert.doesNotMatch(panel.text,/教练|主持/);
    inFrame(panel);
  }
});

test('步速投票在顶部显示，礼物表保持不动，长屏不裁切，结束后收起',()=>{
  const s=race(state());
  s.host.gifts=true;
  const positions=fixedList(board(s));
  const strip=()=>capture(c=>forecast(c,s));
  assert.equal(strip().text,'');
  assertNoBubble(board(s));
  s.host.poll={slow:12,normal:0,fast:231};
  s.host.pollSeconds=15;
  const card=board(s),voting=strip();
  assert.deepEqual(fixedList(card),positions);
  assert.match(card.text,/弹幕投步速.*剩 15 秒/);
  assert.match(voting.text,/可改票/);
  s.host.pollSeconds=1;
  assert.match(board(s).text,/剩 1 秒/);
  assert.doesNotMatch(voting.text,/弹幕换天气/);
  for(const label of ['慢走','常速','加速','12 票','0 票','231 票','弹幕投步速']){
    assert.ok(voting.text.includes(label),label);
  }
  inFrame(voting);
  assert.ok(giftsActive(s));
  s.paused=true;
  assert.equal(strip().text,'');
  assert.doesNotMatch(board(s).text,/弹幕投步速/);
  s.paused=false;
  s.host.poll=null;
  assert.equal(strip().text,'');
  assertNoBubble(board(s));
  assert.deepEqual(fixedList(board(s)),positions);
});

test('临近合影与下场占满时，固定礼物表并展示真实状态',()=>{
  const s=race(state());
  s.host.gifts=true;
  assert.equal(giftsActive(s),true);
  for(const [props,line] of [
    [{giftWindow:'mixed'},'时长不足的特效排下场'],
    [{giftWindow:'next',elapsed:ROUND-.2},'礼物玩法'],
    [{giftWindow:'next',elapsed:ROUND-.2,nextFull:true,nextSeats:51,waiting:50},'下场已满，暂勿送礼'],
  ]){
    const v={...s,...props};
    assert.ok(!giftsActive(v));
    const p=board(v);
    assert.ok(p.text.includes(line),p.text);
    assert.deepEqual(fixedList(p),fixedList(board(s)));
    inFrame(p);
  }
  const full=result({...s,nextFull:true,nextSeats:51});
  assert.doesNotMatch(full.text,/报名/);
  assert.match(full.text,/下场已满，暂勿送礼/);
  inFrame(full,photoCam);
});

test('五只星标熊同场同名，重连和镜像一致，换场不重名，碰撞只改系统名牌',()=>{
  const state={players:[],now:30,source:{connected:true},companionSeed:42};
  const labels=s=>runningOrder(s).team.filter(p=>p.companion).map(p=>p.name);
  const names=labels(state);
  assert.equal(names.length,5);
  assert.ok(names.every(name=>name && !/^陪跑\d+号$/.test(name)));
  assert.deepEqual(labels({...state,source:{connected:false}}),names);
  assert.deepEqual(labels({...state,source:{connected:true,preview:true}}),names);
  assert.notDeepEqual(labels({...state,companionSeed:1}),names);
  assert.deepEqual(labels({...state,now:112}),names);
  const rounds=Array.from({length:60},(_,i)=>labels({...state,round:i+1}));
  assert.equal(new Set(rounds.flat()).size,300);
  assert.ok(labels({...state,round:61}).every(n=>!rounds.at(-1).includes(n)));
  const players=[{id:1,name:names[1],row:0,lane:1},{id:2,name:names[1]+'·2',row:0,lane:2}];
  assert.equal(labels({...state,players})[1],names[1]+'·3');
  const team=runningOrder({...state,players}).team;
  assert.equal(team.find(p=>p.id===1).name,names[1]);
  assert.ok(team.filter(p=>p.companion).every(p=>p.id<0));
  assert.equal(players.length,2);
});

test('同场热身到跑操沿用一组昵称，下一场自动换组，系统熊不参加毕业照',()=>{
  const g=new LobbyGame();
  g.host.open();
  const labels=()=>runningOrder({...g.snapshot(),source:{connected:true}}).team.filter(p=>p.companion).map(p=>p.name);
  const first=labels();
  assert.equal(first.length,5);
  g.tick(WARMUP);
  assert.deepEqual(labels(),first);
  assert.equal(g.players.length,0);
  g.tick(ROUND);
  assert.equal(g.album.players.length,0);
  g.tick(PHOTO);
  assert.ok(labels().every(name=>!first.includes(name)));
});

const seek={kind:'seek',title:'找一找，谁带着小星星？',hint:'发「一二」或「布布」',target:-1,mark:'star',age:1};
test('热身计时器在顶部状态栏右侧，末十秒变色、末三秒按秒放大，暂停静止，开跑复原',()=>{
  const s=state();
  const read=(remaining,paused=false)=>{
    const time=WARMUP-remaining;
    let background;
    const frame=capture(c=>{
      c.fill=()=>{background=c.fillStyle;};
      header(c,{...s,paused,lobby:{...s.lobby,time,remaining}},0,time);
    });
    inFrame(frame);
    const [title,timer]=frame.labels.slice(-2);
    assert.equal(title.label,paused?'倒计时暂停':'距离开跑');
    assert.ok(timer.x>380 && title.x+title.w/2<timer.x-timer.w/2);
    assert.ok(title.y>92 && timer.y>92 && timer.y<139);
    const size=parseFloat(timer.font.split(' ')[1]);
    assert.ok(size>=22);
    return {size,color:background,clock:timer.label};
  };
  assert.equal(read(30).clock,'00:30');
  assert.notEqual(read(10.01).color,read(10).color);
  assert.ok(read(3).size>read(2.55).size);
  assert.equal(read(2,true).size,read(1.55,true).size);
  assert.equal(read(.001).clock,'00:01');
  const running=capture(c=>header(c,race(s),1,39));
  assert.doesNotMatch(running.text,/距离开跑|倒计时暂停/);
  assert.ok(running.labels.some(l=>l.label==='04:21'&&l.x>380));
  for(const [elapsed,label] of [[0,'05:00'],[180,'02:00'],[240,'01:00'],[299,'00:01']]){
    const panel=capture(c=>header(c,{...race(s),elapsed,now:elapsed},elapsed/29,elapsed));
    assert.equal(panel.labels.at(-1).label,label);
    inFrame(panel);
  }
});

test('四句提示只在礼物表头轮播，每五秒切换，静默时顶部不画气泡',()=>{
  const s=state();
  s.host.gifts=true;
  const slots=fixedList(board(s));
  for(const phase of [s,race(s)]){
    for(const players of [[],s.players,Array(LIMIT-1).fill(s.players[0])]){
      for(const [t,i] of [[0,0],[4.99,0],[5,1],[9.99,1],[10,2],[14.99,2],[15,3],[19.99,3],[20,0]]){
        const frame=capture(c=>menu(c,{...phase,players},t));
        checkHeading(frame,hints[i]);
        assertNoBubble(frame);
        assert.deepEqual(fixedList(frame),slots);
      }
    }
  }
});

test('热身、跑操、投票中语音字幕独立显示，礼物板继续轮播，读完收起字幕',()=>{
  const s=state();
  s.host.gifts=true;
  const slots=fixedList(board(s));
  const poll={slow:12,normal:0,fast:19};
  for(const phase of [s,race(s),{...race(s),host:{...s.host,poll,pollSeconds:10}}]){
    for(const [kind,speaker,label] of [['ai','一二','AI'],['local','布布','问答']]){
      const text='桔子软糖，一起跑吧！';
      for(const [i,hint] of hints.entries()){
        const frame=capture(c=>menu(c,phase,i*5,{label:captionLabel({kind}),speaker,text}));
        assert.deepEqual(topLine(frame).slice(0,2),[label+' · '+speaker,text]);
        assert.equal(topLine(frame).includes('弹幕投步速'),!!phase.host.poll);
        checkHeading(frame,hint);
        assert.deepEqual(fixedList(frame),slots);
        const silent=capture(c=>menu(c,phase,i*5+.5));
        if(phase.host.poll)assert.equal(topLine(silent)[0],'弹幕投步速');
        else assertNoBubble(silent);
        checkHeading(silent,hint);
      }
    }
  }
});

test('异常和满员提示优先，回执不占用顶部，临近合影只替换入队提示',()=>{
  const s=race(state());
  s.host.gifts=true;
  const slots=fixedList(board(s));
  for(const [i,hint] of hints.entries()){
    for(const [flags,status] of [[{reviewGifts:true},'礼物记录不清，暂勿送礼'],
      [{gifts:false},'未开启礼物，暂勿送礼'],[{ready:false},'礼物玩法 · 暂勿送礼']]){
      const frame=board({...s,host:{...s.host,...flags}},i*5);
      checkHeading(frame,status);
      assertNoBubble(frame);
      assert.deepEqual(fixedList(frame),slots);
    }
    checkHeading(board({...s,players:Array(LIMIT).fill(s.players[0])},i*5),'本场已满，暂勿送礼');
    checkHeading(board({...s,nextFull:true},i*5),'下场已满，暂勿送礼');
    checkHeading(board({...s,giftWindow:'mixed'},i*5),i?hint:'时长不足的特效排下场');
    for(const kind of ['gift','chat','help','warn','batch','vote']){
      const frame=board({...s,activity:seek,host:{...s.host,feedback:{kind,text:'观众回执'}}},i*5);
      assertNoBubble(frame);
      checkHeading(frame,hint);
      assert.doesNotMatch(frame.text,/观众回执|谁带着小星星|下一段怎么跑/);
    }
  }
});

test('无人入队的热身与开跑都可递水，寻物图标跟随两只领队，长屏不裁切',()=>{
  const s={...state(),players:[],activity:seek,coachDrinkUntil:44};
  s.lobby.drinkUntil=4;
  const trace=(frame,front=PACER_ROW/20)=>{
    let position,clue,cup=false,camera;
    const waiting=!!frame.lobby;
    capture(c=>{
      c.translate=(x,y)=>{position={x,y}};
      c.fill=()=>{
        if(c.fillStyle==='#fff49d88')clue=position;
        if(c.fillStyle==='#66cfe1')cup=true;
      };
      const s=waiting?startingLine(frame):frame,t=waiting?frame.lobby.time:frame.now;
      const scene=teamScene(s,t,front,new Map());
      camera=teamCamera(scene.group);
      drawTeam(c,s,t,scene,()=>{},camera);
    });
    if(clue)clue={x:camera.x+camera.scale*clue.x,y:camera.y+camera.scale*clue.y,r:17*camera.scale};
    return {clue,cup};
  };
  for(const frame of [s,race(s)]){
    const a=trace(frame);
    const b=trace({...frame,activity:{...seek,target:-2}});
    assert.ok(a.cup&&b.cup);
    assert.ok(a.clue.y<b.clue.y);
    assert.deepEqual(trace({...frame,paused:true}),{clue:undefined,cup:false});
    assert.equal(trace({...frame,activity:null}).clue,undefined);
  }
  const live={...race(s),now:45};
  assert.equal(trace(live).cup,false);
  const crop=phoneCrop(9,20);
  for(const trackShape of ['square','oval'])for(const target of [-1,-2]){
    for(let i=0;i<48;i++){
      const activity={...seek,target,mark:['star','heart','sun','flower'][i%4],age:i*.2};
      const {x,y,r}=trace({...live,trackShape,activity},i/48).clue;
      assert.ok(x-r>=crop.left && x+r<=crop.right);
      assert.ok(y-r>189 && y+r<616);
    }
  }
  const carried={...live,players:[{id:1,name:'小树',row:0,lane:0}],effects:[{kind:'hug',partner:-1,id:1,at:41,until:49}]};
  assert.ok(trace(carried).clue);
});

test('合影展示真实跳跃次数，忽略旧版天气票数，零人入队也可见，无数据不填造',t=>{
  const original=globalThis.document;
  t.after(()=>{if(original)globalThis.document=original;else delete globalThis.document;});
  const page=album=>capture(c=>{
    globalThis.document={createElement:()=>({getContext:()=>c})};
    portrait({round:1,laps:10,players:[],...album});
  });
  const active=page({jumps:5,weatherPicks:2});
  assert.match(active.text,/观众入队 0 人.*跳跃 5 次/);
  assert.doesNotMatch(active.text,/选天气/);
  assert.match(page({players:[{name:'小树'}],jumps:7,weatherPicks:1}).text,/跳跃 7 次/);
  assert.doesNotMatch(page({}).text,/跳跃|选天气|系统陪跑|AI/);
  inFrame(active,photoCam);
});
