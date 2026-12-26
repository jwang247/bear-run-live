import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
import {LIMIT,RACE_LAPS,RACE_METERS,WARMUP,PHOTO,CAMP_GOAL,raceRemaining} from './gameplay/game.mjs';
import {raceStanding,wholeMeters,lanePowers,signUp} from './gameplay/host-display.mjs';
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
  const gifts=el('hostGifts'),dialog=el('deskConfirm'),dismiss=el('dismiss');
  gifts.dataset.host='gifts';
  dismiss.dataset.host='dismiss';
  el('hostPanel').querySelectorAll=()=>[gifts,dismiss];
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
    fetch,Date:{now},AbortSignal,isCharmed,LIMIT,RACE_LAPS,RACE_METERS,WARMUP,PHOTO,CAMP_GOAL,venueFor,raceRemaining,raceStanding,wholeMeters,lanePowers,signUp,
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
test('权限恢复或换房后明确提示礼物仍关闭，手动确认后清除提示',()=>{
  const t=desk();
  const s={...t.director,available:true,ready:true,output:true,gifts:false,reconfirmReason:'permission'};
  t.ui.status({director:s});
  assert.match(t.el('safetyHint').textContent,/礼物反馈已关闭.*读取权限失效/);
  assert.equal(t.el('safetyHint').dataset.alert,'true');
  t.ui.status({director:{...s,reconfirmReason:'',gifts:true}});
  assert.doesNotMatch(t.el('safetyHint').textContent,/礼物反馈已关闭/);
  assert.deepEqual(t.calls,[]);
});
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
test('主持台显示最近三次连接变化和礼物补记，诊断只引用已知中文状态和数字',()=>{
  const t=desk();
  const healthLog=[
    {kind:'open',at:1000,reason:'manual'},
    {kind:'desk_lost',reason:'desk',at:2000},
    {kind:'desk_back',reason:'desk',at:2063,durationMs:63},
    {kind:'resume',reason:'敏感错误',at:6000,durationMs:2300,name:'访客名字'},
  ];
  const director={...t.director,healthLog,giftRecovery:{pending:1,recovered:2,missed:3}};
  t.ui.status({director});
  const text=t.el('hostMetrics').textContent;
  assert.match(text,/待确认 1 条.*已补记 2 条\n未补记 3 条，请核对伴侣记录/);
  assert.match(text,/\d\d:\d\d:\d\d 互动恢复 · 2.3 秒\n.*主持台已重连 · 63 毫秒\n.*主持台断线/);
  assert.doesNotMatch(text,/启动跑操|敏感错误|访客名字/);
  assert.equal(healthLog[0].kind,'open');
  assert.deepEqual(t.calls,[]);
  t.ui.status({director:{...t.director,healthLog:[{kind:'pause',reason:'原始错误',at:1000},{kind:'toString',at:9000},null],
    giftRecovery:{pending:'原始错误',recovered:-1,missed:4}}});
  assert.doesNotMatch(t.el('hostMetrics').textContent,/原始错误|toString|function|NaN/);
  t.ui.status({preview:true,director});
  assert.doesNotMatch(t.el('hostMetrics').textContent,/最近连接记录|重连礼物/);
});
test('礼物页换页后在主持台提示新旧不明，收起只提交当前提醒版本，回执保留历史',()=>{
  const t=desk();
  t.frame.host.reason='ready';
  const director={...t.director,gifts:true,notices:{gap:1,version:4},
    giftRecovery:{missed:2,unverified:3,lastUnverifiedAt:12000,name:'私人昵称'}};
  t.ui.status({director});
  assert.equal(t.el('hostState').textContent,'礼物待核对');
  assert.equal(t.el('hostPanel').dataset.live,'review');
  assert.equal(t.el('attention').hidden,false);
  assert.match(t.el('attentionText').textContent,/1 条礼物记录无法确认新旧.*未自动计入.*核对直播伴侣.*无需重复送礼.*收起提醒不会补记/);
  assert.match(t.el('hostHint').textContent,/新礼物仍会计入/);
  assert.equal(t.gifts.textContent,'关闭礼物反馈');
  assert.deepEqual(t.calls,[]);
  t.el('dismiss').onclick();
  assert.deepEqual(t.calls,[{action:'dismiss',value:4,round:1,phase:'race'}]);
  t.ui.status({director:{...director,notices:{gap:0,version:4}}});
  assert.equal(t.el('attention').hidden,true);
  assert.equal(t.el('hostState').textContent,'互动已启用');
  assert.equal(t.el('hostPanel').dataset.live,'true');
  assert.match(t.el('hostMetrics').textContent,/未补记 2 条.*\n礼物记录新旧不明 · 累计 3 条 · 最近 \d\d:\d\d:\d\d（本机时间）/);
  assert.doesNotMatch(t.el('hostMetrics').textContent,/私人昵称/);
});
test('重连未补记也要在顶部提示，与无法判断新旧的行分开计数',()=>{
  const t=desk();
  const director={...t.director,gifts:true,notices:{missed:2}};
  t.ui.status({director});
  assert.equal(t.el('hostState').textContent,'礼物待核对');
  assert.match(t.el('attentionText').textContent,/2 条礼物记录未能补记.*核对直播伴侣/);
  assert.doesNotMatch(t.el('attentionText').textContent,/确认新旧/);
  t.ui.status({director:{...director,notices:{gap:1,missed:2}}});
  assert.match(t.el('attentionText').textContent,/1 条礼物记录无法确认新旧.*2 条礼物记录未能补记/);
});
test('未读清提示保留在主持台，按实际开关说明后续礼物能否计入',()=>{
  const t=desk();
  const director={...t.director,gifts:true,notices:{unclear:1}};
  t.ui.frame({...t.frame,host:{ready:true,gifts:true,reviewGifts:true}});
  t.ui.status({director});
  assert.equal(t.el('hostState').textContent,'礼物待核对');
  assert.match(t.el('attentionText').textContent,/1 条礼物记录未读清.*无需重复送礼/);
  assert.match(t.el('hostHint').textContent,/后续能确认的新礼物仍会计入/);
  t.ui.status({director:{...director,gifts:false,reconnecting:true,giftPending:true}});
  assert.match(t.el('safetyHint').textContent,/连接稳定后会恢复礼物反馈/);
  t.ui.status({director:{...director,gifts:false}});
  assert.match(t.el('hostHint').textContent,/礼物反馈已关闭/);
});
test('待核对礼物只在正式台提示，不覆盖重连、暂停或未读清提醒',()=>{
  const t=desk();
  const director={...t.director,notices:{gap:1},giftRecovery:{unverified:1}};
  t.ui.status({director:{...director,reconnecting:true}});
  assert.equal(t.el('hostState').textContent,'互动重连中');
  assert.equal(t.el('attention').hidden,false);
  t.ui.status({director:{...director,notices:{gap:1,unclear:2}}});
  assert.match(t.el('attentionText').textContent,/2 条礼物记录未读清.*1 条礼物记录无法确认新旧/);
  t.ui.frame({...t.frame,host:{ready:false,reason:'paused'}});
  assert.equal(t.el('hostState').textContent,'互动已暂停');
  assert.equal(t.el('dismiss').disabled,true);
  t.ui.frame(t.frame);
  t.ui.status({preview:true,director});
  assert.equal(t.el('attention').hidden,true);
  assert.doesNotMatch(t.el('hostMetrics').textContent,/新旧不明/);
});
test('待核对统计仅显示有效计数和本机时间，异常值不会中断渲染',()=>{
  const t=desk();
  for(const invalid of ['原始错误',0,-1,1.5,Infinity,NaN,Number.MAX_SAFE_INTEGER+1]){
    t.ui.status({director:{...t.director,notices:{gap:invalid},giftRecovery:{unverified:invalid,lastUnverifiedAt:123}}});
    assert.equal(t.el('attention').hidden,true);
    assert.doesNotMatch(t.el('hostMetrics').textContent,/新旧不明|原始错误|NaN/);
    t.ui.status({director:{...t.director,giftRecovery:{unverified:1,lastUnverifiedAt:invalid}}});
    assert.match(t.el('hostMetrics').textContent,/新旧不明 · 累计 1 条$/);
  }
  t.ui.status({director:{...t.director,giftRecovery:{unverified:1,lastUnverifiedAt:8.64e15+1}}});
  assert.match(t.el('hostMetrics').textContent,/新旧不明 · 累计 1 条$/);
});
test('区分竖屏卡顿、面板失联和主持台中断，恢复后清掉当前提示，保留历史',()=>{
  const t=desk();
  const d={...t.director,reconnecting:true,available:false,recoveryReason:'window_stale',giftPending:true};
  t.ui.status({director:d,reader:{lastIssue:'broadcast_ended'}});
  assert.match(t.el('safetyHint').textContent,/竖屏画面未更新/);
  assert.match(t.el('hostHint').textContent,/竖屏预览/);
  assert.doesNotMatch(t.el('hostHint').textContent,/直播已结束|照常进行/);
  t.ui.status({director:{...d,recoveryReason:'layout'}});
  assert.match(t.el('safetyHint').textContent,/互动区布局变化/);
  assert.match(t.el('hostHint').textContent,/跑操和解说照常/);
  t.ui.frame({...t.frame,host:{ready:false,reason:'output',gifts:false}});
  const healthLog=[{kind:'pause',reason:'desk',at:1000}];
  t.ui.status({director:{...t.director,pauseReason:'desk',healthLog}});
  assert.match(t.el('safetyHint').textContent,/主持台连接中断.*已暂停游戏/);
  assert.match(t.el('hostHint').textContent,/恢复互动/);
  assert.doesNotMatch(t.el('hostState').textContent,/画面输出中断/);
  t.ui.frame(t.frame);
  t.ui.status({director:{...t.director,healthLog}});
  assert.doesNotMatch(t.el('safetyHint').textContent,/暂停|连接中断/);
  assert.match(t.el('hostMetrics').textContent,/游戏暂停 · 主持台连接中断/);
  assert.deepEqual(t.calls,[]);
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
test('主持台提示免费入队口令，关闭礼物反馈也能用',()=>{
  const {el,frame,ui}=desk();
  ui.frame({...frame,source:{connected:true},giftWindow:'now'});
  assert.match(el('hostHint').textContent,/发弹幕「加入」免费参加跑操/);
  ui.frame({...frame,source:{connected:true},giftWindow:'next'});
  assert.match(el('hostHint').textContent,/发弹幕「加入」免费排到下场/);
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
