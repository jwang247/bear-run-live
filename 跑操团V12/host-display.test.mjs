import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {LobbyGame,WARMUP} from './lobby.mjs';
import {createInteractions} from './events.mjs';
import {LIMIT,ROUND,PHOTO,gifts,PACER_ROW,LAP_METERS} from './gameplay/game.mjs';
import {hostStatus,ready,giftsActive,photoResult,campPanel} from './gameplay/host-display.mjs';
import {giftPanel,joinPanel,photoCam,phoneCrop} from './gameplay/phone-stage.mjs';
import {captionLabel} from './dialogue-caption.mjs';
import {arrangeEffects} from './gameplay/effects.mjs';
import {runnerSize,runningOrder} from './gameplay/field.mjs';

globalThis.Image=class {};
globalThis.Path2D=class {};
after(()=>{delete globalThis.Path2D});
const {menu,header}=await import('./gameplay/track-hud.mjs');
const {teamCamera,teamFrame}=await import('./gameplay/team-camera.mjs');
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
const race=s=>({...s,lobby:null,elapsed:39,now:39,remaining:ROUND-39});
const photo=s=>({...race(s),album:{at:ROUND},elapsed:ROUND,now:ROUND+2,photoUntil:ROUND+8,waiting:2});
const meter=s=>capture(c=>{header(c,s,0,s.lobby.time);menu(c,s,s.lobby.time)});
const board=(s,t=0)=>capture(c=>menu(c,s.lobby?race(s):s,t));
const result=s=>capture(c=>photoResult(c,photo(s),ROUND+2));
const hints=['任意礼物都可以参加跑步哦','双击屏幕点赞和大家一起玩吧！'];
const topLine=frame=>frame.labels.filter(l=>l.y>campPanel.y+campPanel.h&&l.y<teamFrame.top).map(l=>l.label);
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
});

test('起跑线沿用本场操场和入队状态，显示每轮热身倒计时且无旧场景和场地投票',()=>{
  const s=state();
  assert.equal(s.trackOnly,true);
  assert.deepEqual(s.lobby,{time:0,hop:null,remaining:30});
  const lines=meter(s).text;
  assert.match(lines,/未开启礼物，暂勿送礼/);
  assert.match(lines,/8只小熊一起跑/);
  assert.match(lines,/距离开跑00:30/);
  assertNoBubble(meter(s));
  for(const [remaining,value] of [[28.8,'00:29'],[10,'00:10'],[.03,'00:01']]){
    const frame={...s,lobby:{...s.lobby,time:30-remaining,remaining}};
    assert.ok(meter(frame).text.includes('距离开跑'+value));
    assert.ok(meter({...frame,paused:true}).text.includes('倒计时暂停'+value));
    inFrame(capture(c=>header(c,frame,0,frame.lobby.time)));
  }
  assert.doesNotMatch(board(s).text,/距离开跑|热身中/);
  assert.doesNotMatch(lines,/客厅|集满|点赞|气球|捉迷藏|枕头|等待发令|马上出发|10:00|12:00|第 1 圈/);
  checkHeading(meter({...s,host:{...s.host,gifts:true}}),hints[0]);
  const title=v=>capture(c=>liveNotice(c,v,0)).text;
  assert.equal(title(s),title(race(s)));
  assert.doesNotMatch(title(s),/客厅/);
  assert.match(result(s).text,/发弹幕「加入」免费排到下场/);
  assert.match(result(s).text,/秒后回起跑线/);
  assert.doesNotMatch(result(s).text,/排下场|已排队|已占/);
  assert.match(board({...race(s),elapsed:ROUND-1}).text,/未开启礼物，暂勿送礼/);
});

// Compare positions as well as labels: a status must never displace a row.
function fixedList(panel){
  assert.doesNotMatch(panel.text,/跑操口令|队员定位|给熊喝水|查看进度|一起跳跃|同意@|邀请 /);
  const rows=panel.labels.filter(l=>l.y>giftPanel.y+25 && l.y<giftPanel.y+giftPanel.height);
  assert.ok(rows.every(row=>!row.label.includes('秒')));
  const powers={
    '爱你呦':['对手看呆','美熊计'],'墨镜':['龙袍登基','皇帝降临'],'闪耀星辰':['超级加速','星耀超跑'],
    '鲜花':['本队加速','氮气爆发'],'抖音':['对手减速','水枪扫射'],'玫瑰':['对手滑倒','扔香蕉皮'],
  };
  for(const {gift,action} of gifts){
    const labels=rows.filter(({label})=>label===gift);
    assert.equal(labels.length,1,gift);
    const {x,y,w}=labels[0],power=powers[gift];
    if(gift==='闪耀星辰'){
      const partner=rows.find(l=>l.label===power[0] && Math.abs(l.y-y)<1);
      assert.equal(w,partner.w,'闪耀星辰应与超级加速均分文字空间');
      assert.ok(w>=((giftPanel.width-4)/2-35)/2);
    }
    if(power)assert.ok(rows.some(l=>l.label===power[0] && Math.abs(l.y-y)<1 &&
      l.x>x+w && l.x+l.w<=x+73),gift);
    assert.ok(rows.some(l=>l.x===x && l.y>y && l.y<y+19 &&
      l.label===(power?.[1]??action)),action);
  }
  inFrame(panel);
  return rows;
}

test('内场十二种礼物的名称和玩法全程固定，候跑、礼物关闭、核对和满员不改布局',()=>{
  const s=state();
  s.feed=[{message:'不应显示的旧引导',until:99}];
  s.host.gifts=true;
  assert.ok(giftsActive(s));
  const positions=fixedList(board(s));
  assert.equal(positions.length,30);
  assert.ok(positions.every(l=>l.x>=giftPanel.x+10 && l.x+l.w<=giftPanel.x+giftPanel.width));
  assert.deepEqual(positions.slice(4,8).map(l=>l.label),['天鹅之梦','和一二牵手','送你花花','和布布牵手']);
  const names=positions.filter(l=>gifts.some(row=>row.gift===l.label));
  assert.equal(new Set(names.map(l=>l.x)).size,2);
  assert.equal(new Set(names.map(l=>Math.round(l.y))).size,6);
  for(const [flags,hint] of [
    [{},hints[0]],
    [{gifts:false},'未开启礼物，暂勿送礼'],
    [{reviewGifts:true},hints[0]],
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
  checkHeading(board(s,10),hints[0]);
  assert.match(result(s).text,/今天也一起跑过啦！.*6 秒后回起跑线/);
  assert.doesNotMatch(result(s).text,/礼物排下场|暂勿送礼|入队已结束|系统陪跑/);
  checkHeading(board({...s,source:{connected:true,preview:true}},10),hints[0]);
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

test('顶部品牌和人数常驻，含两位领跑和四只陪跑，打卡不增加数量',()=>{
  const g=new LobbyGame({preview:true});
  const count=expected=>{
    const s={...g.snapshot(),source:{connected:true},waiting:3};
    const panel=capture(c=>header(c,s,0,s.lobby?.time??s.now));
    assert.deepEqual(panel.labels.filter(l=>l.y<195&&l.label.endsWith('只小熊一起跑')).map(l=>l.label),[expected+'只小熊一起跑']);
    const brand=panel.labels.find(l=>l.label==='一二布布跑操团');
    assert.ok(brand && parseFloat(brand.font.split(' ')[1])>=18);
    for(const [i,l] of panel.labels.entries()){
      const halfHeight=t=>parseFloat(t.font.split(' ')[1])/2;
      for(const other of panel.labels.slice(i+1)){
        assert.ok(Math.abs(l.y-other.y)>halfHeight(l)+halfHeight(other) ||
          Math.abs(l.x-other.x)>(l.w+other.w)/2,l.label+' / '+other.label);
      }
    }
    assert.doesNotMatch(panel.text,/观众入队|系统陪跑|领跑|虚拟队员/);
    inFrame(panel);
  };
  count(6);
  const heart={type:'gift',gift:'小心心',name:'小树'};
  g.dispatch(heart);count(7);
  g.dispatch(heart);count(7);
  g.tick(WARMUP);count(7);
  for(let i=1;i<LIMIT;i++)g.dispatch({...heart,name:'小树'+i});
  count(LIMIT+6);
});

test('零观众时系统陪跑可展示，关闭礼物仍可发加入免费跟跑',()=>{
  for(const preview of [true,false]){
    const g=new LobbyGame({preview});
    g.host.open();
    g.host.control('gifts',false);
    const frame=()=>({...g.snapshot(),source:{connected:true,preview}});
    const s=frame();
    for(const frame of [meter(s),board(s)]){
      assert.match(frame.text,/未开启礼物，暂勿送礼/);
      assert.match(frame.text,/发弹幕加入免费参加跑操/);
      assert.doesNotMatch(frame.text,/报名|送出|等第一位|先有观众|需有队员/);
    }
    assert.match(result(s).text,/发弹幕「加入」免费排到下场/);
    assert.match(board({...race(s),elapsed:ROUND-1,giftWindow:'next'}).text,/发弹幕加入免费排到下场/);
    g.tick(g.lobby.remaining);assert.equal(g.phase,'race');
    g.tick(39);
    const active=frame();
    assert.match(capture(c=>header(c,active,1,39)).text,/6只小熊一起跑/);
    const order=runningOrder(active);
    assert.equal(order.team.filter(p=>p.companion).length,4);
    assert.ok(order.team.every(p=>p.companion||p.pacer));
    assert.match(board(active).text,/未开启礼物，暂勿送礼/);
    g.tick(ROUND+2-active.elapsed);
    const album=frame();
    assert.equal(album.album.players.length,0);
    const ending=capture(c=>photoResult(c,album,album.now));
    assert.match(ending.text,/一二布布完成跑操/);
    assert.match(ending.text,/发弹幕「加入」免费排到下场/);
    assert.doesNotMatch(ending.text,/报名|送出|小心心/);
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
      assert.doesNotMatch(panel.text,/发弹幕|免费入队|小树刚刚入队|口令|报名|弹幕投步速/);
    }
    for(const panel of [meter(halted),board(halted)])fixedList(panel);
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
    assert.equal(new Set(before.map(a=>a.p.lane)).size,2);
    assert.equal(new Set(before.map(a=>a.shadow.map(Math.round).join(','))).size,3);
    const fullSize=runnerSize(false,g.weather);
    assert.ok(before.every(a=>a.high && a.busyArrival && a.size>=fullSize && a.size<=fullSize+10 && a.y<a.shadow[1]));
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

test('跨越开跑后第一分钟时不弹出步速投票或结算，固定礼物表和字幕不变',()=>{
  const g=new LobbyGame({preview:true});
  g.tick(WARMUP);
  const screen=()=>({...g.snapshot(),source:{connected:true}});
  const positions=fixedList(board(screen()));
  for(const at of [59,60,61,74,75,76]){
    g.tick(at-g.elapsed);
    const frame=screen();
    const card=board(frame);
    assertNoBubble(card);
    assert.doesNotMatch(card.text,/慢走|弹幕投步速|可改票|平票/);
    assert.deepEqual(fixedList(card),positions);
    assert.ok(giftsActive(frame));
    inFrame(card);
  }
});

test('临近合影与下场占满时，固定礼物表并展示真实状态',()=>{
  const s=race(state());
  s.host.gifts=true;
  assert.equal(giftsActive(s),true);
  for(const [props,line] of [
    [{giftWindow:'mixed'},'全队效果最晚到冲线'],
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

test('四只星标熊同场同名，重连和镜像一致，换场不重名，碰撞只改系统名牌',()=>{
  const state={players:[],now:30,source:{connected:true},companionSeed:42};
  const labels=s=>runningOrder(s).team.filter(p=>p.companion).map(p=>p.name);
  const names=labels(state);
  assert.equal(names.length,4);
  assert.ok(names.every(name=>name && !/^陪跑\d+号$/.test(name)));
  assert.deepEqual(labels({...state,source:{connected:false}}),names);
  assert.deepEqual(labels({...state,source:{connected:true,preview:true}}),names);
  assert.notDeepEqual(labels({...state,companionSeed:1}),names);
  assert.deepEqual(labels({...state,now:112}),names);
  const rounds=Array.from({length:75},(_,i)=>labels({...state,round:i+1}));
  assert.equal(new Set(rounds.flat()).size,300);
  assert.ok(labels({...state,round:76}).every(n=>!rounds.at(-1).includes(n)));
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
  assert.equal(first.length,4);
  g.tick(WARMUP);
  assert.deepEqual(labels(),first);
  assert.equal(g.players.length,0);
  g.tick(ROUND);
  assert.equal(g.album.players.length,0);
  g.tick(PHOTO);
  assert.ok(labels().every(name=>!first.includes(name)));
});

const seek={kind:'seek',title:'找一找，谁带着小星星？',hint:'发「一二」或「布布」',target:-1,mark:'star',age:1};
test('热身计时器在顶部状态栏右侧，末十秒变色、末三秒按秒放大，暂停静止，开跑切换为距终点米数',()=>{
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
    assert.ok(timer.x>380 && Math.abs(title.x-timer.x)<15);
    assert.ok(timer.y+parseFloat(timer.font.split(' ')[1])/2<title.y-8);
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
  assert.match(running.text,/距终点7600米/);
  assert.doesNotMatch(running.text,/\d+:\d+/);
});

test('右上角按领跑里程显示距终点米数，最后不足一米不提前归零',()=>{
  const s=race(state());
  for(const [covered,left] of [[0,8000],[400,7600],[7010.05,990],[7900,100],[7999.8,1],[8000,0]]){
    const panel=capture(c=>header(c,s,covered/LAP_METERS,s.now));
    const badge=panel.labels.slice(-3);
    assert.deepEqual(badge.map(l=>l.label),['距终点',String(left),'米']);
    assert.ok(badge.every(l=>l.x-l.w/2>=363&&l.x+l.w/2<=471));
    inFrame(panel);
  }
});

test('免费加入口令常驻内场，队满和临近冲线提示下场，无位或重连时收起',()=>{
  const s=race(state());
  const full={...s,players:Array(LIMIT).fill(s.players[0])};
  for(const gifts of [false,true]){
    s.host.gifts=gifts;
    for(const frame of [s,{...s,giftWindow:'mixed'},{...s,nextFull:true}]){
      for(const t of [0,5,10]){
        const panel=board(frame,t);
        const rows=panel.labels.filter(l=>l.y>joinPanel.y&&l.y<joinPanel.y+joinPanel.height);
        assert.deepEqual(rows.map(l=>l.label),['发弹幕','加入','免费参加跑操']);
        assert.ok(joinPanel.y+joinPanel.height<giftPanel.y);
        assert.match(rows[1].font,/900 25px/);
        assert.ok(rows.every(l=>l.x-l.w/2>=joinPanel.x&&l.x+l.w/2<=joinPanel.x+joinPanel.width));
        inFrame(panel);
      }
    }
    for(const frame of [full,{...s,giftWindow:'next'}]){
      assert.match(board(frame).text,/发弹幕加入免费排到下场/);
      assert.doesNotMatch(board({...frame,nextFull:true}).text,/发弹幕加入/);
    }
    assert.doesNotMatch(board({...s,source:{reconnecting:true,connected:false}}).text,/发弹幕加入/);
  }
});

test('两句提示只在礼物表头轮播，每五秒切换，静默时顶部不画气泡',()=>{
  const s=state();
  s.host.gifts=true;
  const slots=fixedList(board(s));
  for(const phase of [s,race(s)]){
    for(const players of [[],s.players,Array(LIMIT-1).fill(s.players[0])]){
      for(const [t,i] of [[0,0],[4.99,0],[5,1],[9.99,1],[10,0],[14.99,0],[15,1],[19.99,1],[20,0]]){
        const frame=capture(c=>menu(c,{...phase,players},t));
        checkHeading(frame,hints[i]);
        assertNoBubble(frame);
        assert.deepEqual(fixedList(frame),slots);
      }
    }
  }
});

test('热身、跑操和冲刺时语音字幕独立显示，礼物板继续轮播，读完收起字幕',()=>{
  const s=state();
  s.host.gifts=true;
  const slots=fixedList(board(s));
  for(const phase of [s,race(s),{...race(s),distance:16,elapsed:480,now:480,remaining:120}]){
    for(const [kind,speaker,label] of [['ai','一二','AI'],['local','布布','问答']]){
      const text='桔子软糖，一起跑吧！';
      for(const [i,hint] of hints.entries()){
        const frame=capture(c=>menu(c,phase,i*5,{label:captionLabel({kind}),speaker,text}));
        assert.deepEqual(topLine(frame),[label+' · '+speaker,text]);
        checkHeading(frame,hint);
        assert.deepEqual(fixedList(frame),slots);
        const silent=capture(c=>menu(c,phase,i*5+.5));
        assertNoBubble(silent);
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
    for(const [flags,status] of [[{reviewGifts:true},hint],
      [{gifts:false},'未开启礼物，暂勿送礼'],[{ready:false},'礼物玩法 · 暂勿送礼']]){
      const frame=board({...s,host:{...s.host,...flags}},i*5);
      checkHeading(frame,status);
      assertNoBubble(frame);
      assert.deepEqual(fixedList(frame),slots);
    }
    checkHeading(board({...s,players:Array(LIMIT).fill(s.players[0])},i*5),'本场已满，暂勿送礼');
    checkHeading(board({...s,nextFull:true},i*5),'下场已满，暂勿送礼');
    checkHeading(board({...s,giftWindow:'mixed'},i*5),i?hint:'全队效果最晚到冲线');
    for(const kind of ['gift','chat','help','warn','batch']){
      const frame=board({...s,activity:seek,host:{...s.host,feedback:{kind,text:'观众回执'}}},i*5);
      assertNoBubble(frame);
      checkHeading(frame,hint);
      assert.doesNotMatch(frame.text,/观众回执|谁带着小星星|下一段怎么跑/);
    }
  }
});

test('待核对记录留在后台，已开启入场时展示双句轮播，断开、关闭和满员时不发送入场提示',()=>{
  const s=race(state());
  s.host.gifts=true;
  s.host.reviewGifts=true;
  const original=structuredClone(s);
  for(const [i,hint] of hints.entries()){
    checkHeading(board(s,i*5),hint);
    checkHeading(board({...s,source:{connected:false}},i*5),'礼物玩法 · 暂勿送礼');
    checkHeading(board({...s,host:{...s.host,gifts:false}},i*5),'未开启礼物，暂勿送礼');
    checkHeading(board({...s,players:Array(LIMIT).fill(s.players[0])},i*5),'本场已满，暂勿送礼');
  }
  assert.doesNotMatch(result(s).text,/礼物记录不清|暂勿送礼/);
  assert.deepEqual(s,original);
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
      assert.ok(y-r>teamFrame.top+2 && y+r<teamFrame.bottom-2);
    }
  }
  const affected={...live,camps:{...live.camps,yi:{...live.camps.yi,magic:1}}};
  assert.ok(trace(affected).clue);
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
