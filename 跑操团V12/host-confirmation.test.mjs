import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
import {LIMIT,RACE_LAPS,RACE_METERS,WARMUP,PHOTO,CAMP_GOAL,raceRemaining} from './gameplay/game.mjs';
import {raceStanding,wholeMeters,lanePowers} from './gameplay/host-display.mjs';
import {isCharmed,teamRules} from './gameplay/race-course.mjs';
import {venueFor} from './gameplay/venues.mjs';

const source=readFileSync(new URL('./host-desk.mjs',import.meta.url),'utf8');
const page=readFileSync(new URL('./stage-feed.html',import.meta.url),'utf8');
test('视频控制页不使用会阻塞画面采集的浏览器弹框',()=>{
  assert.doesNotMatch(source+page,/\b(?:alert|confirm|prompt)\s*\(/);
  assert.match(page,/<dialog id="deskConfirm"/);
  assert.match(page,/<button value="cancel" autofocus>/);
});

// Exercise the actual desk handlers with the same module bindings as the stage.
function desk({now=Date.now,status}={}){
  const calls=[],elements=new Map();
  function el(id){
    if(!elements.has(id))elements.set(id,{
      dataset:{},contains:()=>true,setAttribute(){},replaceChildren(){},
      querySelector:()=>el('dismiss'),querySelectorAll:()=>[],
    });
    return elements.get(id);
  }
  const gifts=el('hostGifts'),dialog=el('deskConfirm');
  gifts.dataset.host='gifts';
  el('hostPanel').querySelectorAll=()=>[gifts];
  dialog.showModal=()=>{assert.ok(!dialog.open);dialog.open=true};
  const fetch=async(path,request)=>{
    if(path==='/status')return {json:status};
    const cmd=JSON.parse(request.body);
    if(cmd.action!=='log')calls.push(cmd);
    return {json:async()=>({ok:true,items:[],...(cmd.action==='probeThanks'?{ticket:'once'}:{})})};
  };
  const code=source.replace(/^import .*$/gm,'').replace('export function hostDesk','function hostDesk');
  const hostDesk=new Script(code+'\nhostDesk').runInNewContext({
    document:{createElement:()=>({dataset:{}}),getElementById:el,documentElement:{hasAttribute:()=>false}},
    fetch,Date:{now},AbortSignal,isCharmed,LIMIT,RACE_LAPS,RACE_METERS,WARMUP,PHOTO,CAMP_GOAL,venueFor,raceRemaining,raceStanding,wholeMeters,lanePowers,
  });
  const ui=hostDesk(()=>{});
  const frame={round:1,phase:'race',players:[],distance:0,elapsed:0,host:{ready:true,gifts:false}};
  const director={input:'panel',available:true,output:true,breaks:0,seq:0};
  ui.status({director});
  ui.frame(frame);
  return {el,calls,gifts,dialog,frame,director,ui,close(value){
    dialog.returnValue=value;dialog.open=false;dialog.onclose();
  }};
}
test('等待确认时可继续刷新画面，取消或 Esc 不开启，确认仅发送一次',()=>{
  const t=desk();
  t.gifts.onclick();
  assert.ok(t.dialog.open);
  for(let i=1;i<=60;i++)t.ui.frame({...t.frame,elapsed:i/10});
  assert.equal(t.calls.length,0);
  t.close('cancel');
  t.gifts.onclick();
  t.close('');
  assert.equal(t.calls.length,0);
  t.gifts.onclick();
  t.close('accept');
  t.dialog.onclose();
  assert.deepEqual(t.calls,[{action:'gifts',value:true,phase:'race',round:1}]);
});
test('切场、断流后恢复、已开启、名额已满时不沿用旧确认',()=>{
  for(const change of [{phase:'photo'},{round:2},{nextFull:true},{host:{ready:true,gifts:true}},null]){
    const t=desk();
    t.gifts.onclick();
    if(change)t.ui.frame({...t.frame,...change});
    else t.ui.status({director:{...t.director,breaks:1}});
    t.close('accept');
    assert.equal(t.calls.length,0);
  }
});

test('主持台先只读检查，必须确认真实公屏发送，取消、掉线及切场均不沿用授权',async()=>{
  for(const change of ['accept','cancel','drop','next']){
    const t=desk();
    t.frame.host.gifts=true;
    t.director.thanks={available:true,enabled:false};
    t.ui.status({director:t.director});
    const button=t.el('hostThanks');
    assert.equal(button.textContent,'检查公屏');
    await button.onclick();
    assert.match(t.el('confirmTitle').textContent,/真实公屏/);
    assert.ok(t.dialog.open);
    assert.deepEqual(t.calls.map(c=>c.action),['probeThanks']);
    if(change==='drop')t.ui.status({director:{...t.director,breaks:1}});
    if(change==='next')t.ui.frame({...t.frame,round:2});
    t.close(change==='cancel'?'cancel':'accept');
    if(change==='accept')assert.deepEqual(t.calls[1],{action:'thanks',value:'once',round:1,phase:'race'});
    else assert.equal(t.calls.length,1);
  }
  const t=desk();
  t.director.thanks={available:true,enabled:true,sending:true};
  t.ui.status({director:t.director});
  assert.equal(t.el('hostThanks').textContent,'关闭自动发送');
  await t.el('hostThanks').onclick();
  assert.deepEqual(t.calls,[{action:'thanks',value:false,round:1,phase:'race'}]);
});
test('互动掉线不显示暂停，取消礼物或致谢自动恢复只会发送关闭指令',async()=>{
  for(const action of ['gifts','thanks']){
    const t=desk();
    t.frame.host.reason='ready';
    const director={...t.director,reconnecting:true,available:false,gifts:false,giftPending:true,
      thanks:{enabled:false,available:false,suspended:true}};
    t.ui.status({director});
    assert.equal(t.el('hostState').textContent,'互动重连中');
    assert.match(t.el('hostHint').textContent,/跑操和解说照常/);
    assert.doesNotMatch(t.el('safetyHint').textContent,/暂停游戏/);
    assert.equal(t.el('hostOpen').hidden,true);
    assert.equal(t.el('hostPause').hidden,false);
    assert.equal(t.gifts.disabled,false);
    assert.equal(t.gifts.textContent,'取消恢复礼物');
    const thanks=t.el('hostThanks');
    assert.equal(thanks.disabled,false);
    assert.equal(thanks.textContent,'取消恢复致谢');
    assert.match(t.el('thanksState').textContent,/重连后自动核对/);
    if(action==='thanks')await thanks.onclick();
    else t.gifts.onclick();
    assert.deepEqual(t.calls,[{action,value:false,phase:'race',round:1}]);
    assert.ok(!t.dialog.open);
  }
});
test('掉线前未启用的开关保持关闭，重连核验中仍能取消自动致谢',async()=>{
  const t=desk(),button=t.el('hostThanks');
  const d={...t.director,reconnecting:true,available:false,gifts:false,giftPending:false,
    thanks:{available:false,enabled:false,suspended:false}};
  t.ui.status({director:d});
  assert.equal(t.gifts.disabled,true);
  assert.equal(button.disabled,true);
  t.gifts.onclick();
  await button.onclick();
  assert.equal(t.calls.length,0);
  assert.ok(!t.dialog.open);
  t.ui.status({director:{...d,reconnecting:false,available:true,gifts:true,
    thanks:{...d.thanks,suspended:true,checking:true}}});
  assert.equal(t.gifts.textContent,'关闭礼物反馈');
  assert.equal(button.disabled,false);
  assert.match(t.el('thanksState').textContent,/正在核对原公屏/);
  await button.onclick();
  assert.deepEqual(t.calls,[{action:'thanks',value:false,phase:'race',round:1}]);
});
test('上一场已结束时正确提示等待面板，连通后清除过期的结束状态',()=>{
  const t=desk(),reader={lastIssue:'broadcast_ended'};
  t.ui.frame({...t.frame,host:{...t.frame.host,ready:false,reason:'waiting'}});
  t.ui.status({director:{...t.director,available:false},reader});
  assert.match(t.el('hostHint').textContent,/上一场直播已结束/);
  assert.match(t.el('inputExplain').textContent,/重新确认/);
  t.ui.status({director:t.director,reader});
  assert.doesNotMatch(t.el('hostHint').textContent,/已结束/);
});
test('断线再重连后，未确认的开关失效，即使比赛没有暂停',async()=>{
  for(const action of ['gifts','thanks']){
    const t=desk();
    t.frame.host.gifts=action==='thanks';
    const director={...t.director,disconnects:4,thanks:{available:action==='thanks',enabled:false}};
    t.ui.status({director});
    if(action==='thanks')await t.el('hostThanks').onclick();
    else t.gifts.onclick();
    assert.ok(t.dialog.open);
    t.ui.status({director:{...director,disconnects:5}});
    t.close('accept');
    assert.equal(t.calls.some(c=>c.action===action),false);
  }
});
test('主持台按赛程预计冲线时间，即使票数和整秒不变也更新米差与完赛结果',()=>{
  const {el,frame,ui}=desk();
  assert.match(el('hostHint').textContent,/20 圈共 8000 米/);
  assert.match(el('raceTitle').textContent,/预计剩余 12:00/);
  const camps={yi:{members:1,votes:10,meters:416,boost:0},bu:{members:1,votes:19,meters:400,boost:8},
    lead:'yi',gap:16};
  ui.frame({...frame,camps,remaining:309.2});
  assert.match(el('raceTitle').textContent,/预计剩余 5:10/);
  assert.match(el('campStats').textContent,/一二领先16米/);
  ui.frame({...frame,camps:{...camps,gap:15},remaining:309.1});
  assert.match(el('campStats').textContent,/一二领先15米/);
  const power={...camps,yi:{...camps.yi,ride:60,theme:'emperor',water:5},bu:{...camps.bu,nitro:6}};
  ui.frame({...frame,camps:power,remaining:309.1});
  assert.match(el('campStats').textContent,/水枪↓5秒 龙轿↑60秒.*氮气↑6秒/);
  ui.frame({...frame,camps:{...power,yi:{...power.yi,theme:'tycoon'}},remaining:309.1});
  assert.match(el('campStats').textContent,/跑车↑60秒/);
  ui.frame({...frame,camps:{...power,bu:{...power.bu,boost:8,magic:teamRules.magic.seconds,magicWindup:teamRules.magic.windup}},remaining:309.1});
  assert.match(el('campStats').textContent,/布布派.*加速中8秒/);
  assert.doesNotMatch(el('campStats').textContent,/看呆|加速保留/);
  ui.frame({...frame,camps:{...power,bu:{...power.bu,boost:8,magic:teamRules.magic.seconds}},remaining:309.1});
  assert.match(el('campStats').textContent,/布布派.*加速保留8秒.*看呆5秒/);
  ui.frame({...frame,camps:{...camps,finished:true,winner:'yi',
    yi:{...camps.yi,meters:8000},bu:{...camps.bu,meters:7984,boost:0}},phase:'photo',remaining:0});
  assert.match(el('campStats').textContent,/8000米.*7984米.*一二率先冲线/);
});

test('Mac 短时输出中断后只续跑原场，礼物沿用原确认，绝不自动授权公屏',async()=>{
  for(const mode of ['on','off','paused','closed','newDesk','changed','expired','unread','unavailable','noReads','newRound','stale','preview','nativeGrace']){
    let now=1000,x;
    const t=desk({now:()=>now,status:async()=>({...x,
      room:{phase:'race',round:mode==='newRound'?2:1},
      director:{...x.director,ready:true,reason:'ready',gifts:false,notices:{unclear:mode==='unread'?1:0}}})});
    const tick=(ready,n)=>{
      const reason=ready?'ready':(['paused','closed'].includes(mode)?mode:'output');
      const gifts=ready&&mode!=='off';
      t.ui.frame({...t.frame,host:{...t.frame.host,ready,reason,gifts}});
      x={windowMode:true,windowGraceMs:mode==='nativeGrace'?5000:undefined,preview:mode==='preview',windowReady:mode!=='stale',ageMs:5,source:{connected:true},
         reader:{goodReads:mode==='noReads'?1:n,failures:!ready&&mode==='changed'?1:0},
         director:{...t.director,breaks:ready?0:1,disconnects:0,ready,reason,gifts,available:mode!=='unavailable'}};
      t.ui.status(x);
    };
    if(mode!=='newDesk')tick(true,1);
    now+=mode==='expired'?18000:1600;
    tick(false,2);assert.equal(t.calls.length,0);
    now+=1500;tick(false,3);tick(false,3);
    await new Promise(done=>setImmediate(done));
    const expected=mode==='on'?['open','gifts']:['off','unread','newRound'].includes(mode)?['open']:[];
    assert.deepEqual(t.calls.map(c=>c.action),expected,mode);
    if(mode==='on'){
      // The next interruption comes before the first normal polling tick.
      x.director.breaks=2;
      now+=900;x.reader.goodReads++;t.ui.status(x);
      now+=900;x.reader.goodReads++;t.ui.status(x);
      await new Promise(done=>setImmediate(done));
      assert.deepEqual(t.calls.map(c=>c.action),['open','gifts','open','gifts']);
    }
  }
});
