import {isCharmed} from './race-course.mjs';
import {venueFor} from './venues.mjs';
import {LIMIT,RACE_LAPS,RACE_METERS,WARMUP,PHOTO,CAMP_GOAL,raceRemaining} from './game.mjs';
import {raceStanding,wholeMeters,lanePowers,signUp} from './host-display.mjs';
function deskPowers(side){
  return side?Object.values(lanePowers(side)).filter(Boolean).join(' '):'';
}
const el=id=>document.getElementById(id);
const failures={
  thanks_unavailable:'请先确认互动、礼物反馈和本机画面都正常。',thanks_probe:'公屏检查未通过，请看自动致谢提示。',
  review:'请先在伴侣核对未读清的礼物，再确认处理。请勿让观众重复赠送。',
  capacity:'本场或下场已满，或即将合影，暂时不能开启礼物反馈。请先核对名额和排队情况。',
  stale:'场次刚刚发生变化，请按当前场次操作。',
  paused:'请先恢复互动。',offline:'消息还没有接通，请检查直播伴侣的评论和礼物面板。',output:'请先启动本机视频源，确认输出正常。',
  no_reader:'读取器不可用，请检查本机面板和读取权限。',input:'请核对测试昵称和口令。',unsupported_command:'没有匹配的口令。',
  unknown:'当前环节暂不支持这个操作。',closed:'本机活动已结束，重新启动程序可开新场。',invalid_identity:'请核对观众昵称。',
  action_rejected:'这次操作未执行。请看回执，别重复赠礼。',unsupported:'未执行，请检查互动回执。'
};
const thanksReasons={
  permission:'没有操作权限，请检查系统辅助功能设置。',window:'请还原直播伴侣，只保留一个直播窗口，移开遮挡右侧互动区的窗口。',
  layout:'未找到唯一的公屏输入框和发送按钮，请展开互动消息。',offline:'未确认正在直播。',
  busy:'输入框正在使用或有草稿，请先核对。',changed:'直播窗口已变化，请重新核对账号和房间。',
  expired:'检查或提交超时，请核对公屏。',unsupported:'本机发送工具不可用，请检查安装。',
  failed:'操作未确认，请核对公屏和草稿。',interrupted:'互动中断或礼物需核对，恢复后需重新开启。'
};
const reasons={waiting:'等待连接',ready:'互动已启用',paused:'互动已暂停',closed:'本机活动已结束',output:'画面输出中断',offline:'消息中断'};
const connectionCauses={
  desk:'主持台连接中断',window_stale:'竖屏画面未更新',window_closed:'竖屏窗口已断开',output:'画面输出中断',
  layout:'互动区布局变化',window:'找不到伴侣窗口',slow:'面板读取过慢',permission:'读取权限失效',
  app_changed:'伴侣进程已变更',broadcast_ended:'直播已结束',login:'需要重新登录',panel:'找不到互动区',
  timeout:'读取超时',exited:'读取器退出',offline:'面板离线',read_error:'面板读取失败',source:'互动来源中断',
  paused:'手动暂停',closed:'本机活动已结束',manual:'手动操作'
};
const connectionEvents={interrupt:'互动中断',resume:'互动恢复',pause:'游戏暂停',open:'启动跑操',
  desk_lost:'主持台断线',desk_back:'主持台已重连',reset:'重新核对授权'};
const connectionTime=new Intl.DateTimeFormat('zh-CN',{hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit'});
const causeLabel=code=>typeof code==='string'&&Object.hasOwn(connectionCauses,code)?connectionCauses[code]:'';
const receiptCount=n=>Number.isSafeInteger(n)&&n>0?n:0;
function connectionHistory({giftRecovery,healthLog}){
  // Only local times, fixed labels and aggregate counts belong in this panel.
  const pending=receiptCount(giftRecovery?.pending), recovered=receiptCount(giftRecovery?.recovered), missed=receiptCount(giftRecovery?.missed);
  let text=pending||recovered||missed?'\n重连礼物 · 待确认 '+pending+' 条 · 已补记 '+recovered+' 条'+
    (missed?'\n未补记 '+missed+' 条，请核对伴侣记录':''):'';
  const unverified=receiptCount(giftRecovery?.unverified), at=giftRecovery?.lastUnverifiedAt;
  if(unverified)text+='\n礼物记录新旧不明 · 累计 '+unverified+' 条'+
    (Number.isSafeInteger(at)&&at>0&&at<=8.64e15?' · 最近 '+connectionTime.format(at)+'（本机时间）':'');
  if(!Array.isArray(healthLog))return text;
  const lines=[];
  for(const item of healthLog.slice(-3).reverse()){
    if(!Number.isSafeInteger(item?.at)||item.at<0||item.at>8.64e15||
      typeof item.kind!=='string'||!Object.hasOwn(connectionEvents,item.kind))continue;
    const {at,kind,reason,durationMs:ms}=item;
    const cause=['interrupt','pause','reset'].includes(kind)?causeLabel(reason):'';
    const elapsed=Number.isFinite(ms)&&ms>0?' · '+(ms<1000?Math.round(ms)+' 毫秒':+(ms/1000).toFixed(1)+' 秒'):'';
    lines.push(connectionTime.format(at)+' '+connectionEvents[kind]+(cause?' · '+cause:'')+elapsed);
  }
  return text+(lines.length?'\n最近连接记录（本机时间）\n'+lines.join('\n'):'');
}
const toggle=(id,pressed)=>el(id).setAttribute('aria-pressed',String(pressed));
export function hostDesk(refresh){
  const panel=el('hostPanel');
  let frame,info,preview=false,busy=false,prior=-1,reading=false,topic='';
  // Native prompts stall the canvas and MediaRecorder on this same page.
  // A dialog leaves frame uploads running while the operator decides.
  const dialog=el('deskConfirm');
  let pending,probing=false;
  function ask(action,value,title,body,label){
    if(pending||busy||!frame||!info?.director)return;
    const {round,phase,nextSeats}=frame;
    const {breaks,input,disconnects}=info.director;
    const reply=el('reply').value;
    pending={action,value,valid:()=>{
      if(frame.host.reason==='closed'||busy)return false;
      if(action==='close')return nextSeats===frame.nextSeats&&round===frame.round;
      if(action==='input')return input==='idle'&&info.director.input===input&&reply===el('reply').value;
      const d=info.director;
      if(frame.round!==round||frame.phase!==phase||breaks!==d.breaks||disconnects!==d.disconnects||
         !frame.host.ready||!d.available||!d.output||d.reconnecting)return false;
      if(action==='thanks')return frame.host.gifts&&d.thanks?.available&&!d.thanks.enabled&&!d.thanks.suspended;
      return !frame.host.gifts&&!d.gifts&&!d.giftPending&&!el('hostGifts').disabled;
    }};
    el('confirmTitle').textContent=title;
    el('confirmBody').textContent=body;
    el('confirmAction').textContent=label;
    dialog.returnValue='';
    dialog.showModal();
  }
  dialog.onclose=()=>{
    const request=pending;
    pending=null;
    if(!request||dialog.returnValue!=='accept')return;
    if(!request.valid()){
      el('hostMessage').textContent='场次或连接状态已变化，操作未执行，请重新确认。';
      return;
    }
    void act(request.action,request.value);
  };
  async function post(value){
    const r=await fetch('/host',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(value),signal:AbortSignal.timeout(value.action==='probeThanks'?7500:5000)});
    return r.json();
  }
  async function act(action,value,name){
    if(!frame||busy)return;
    busy=true;
    el('hostMessage').textContent='';
    update();
    try{
      const r=await post({action,value,name,phase:frame.phase,round:frame.round});
      if(!r.ok)el('hostMessage').textContent=failures[r.reason]||failures.unsupported;
      else if(action==='record' && r.ignored==='silent')el('hostText').value='';
      else if(r.ignored==='chat_busy')el('hostMessage').textContent='上一句还在处理中，这条没有排队。';
      else if(r.ignored)el('hostMessage').textContent='这次未重复执行，请看本局反馈。';
      else if(action==='record'){
        el('hostText').value='';
        el('hostMessage').textContent=r.intent==='singleChat'?'单句聊天已接收，正在准备回复，请稍后查看互动回执。':'已处理，具体结果请看互动回执。';
      }else if(action==='trialHeart')el('hostMessage').textContent=r.action?.queued?'测试小熊已排入下场。':'已模拟小心心，可发「找我」查看位置。';
      else if(action==='trialBeer')el('hostMessage').textContent=r.action?.queued?'测试小熊已排入下场。':'已模拟大啤酒。小熊换道，应援票不变。';
      else if(action==='trialCheer')el('hostMessage').textContent='已模拟 '+CAMP_GOAL+' 条「'+value+'」，请看应援进度。';
      else if(action==='input')el('hostMessage').textContent='已启动面板读取，请检查连接状态。';
      else if(action==='close')el('hostMessage').textContent='只结束了本机活动，公开直播须在直播伴侣结束。';
      if(info.preview && r.thanksPreview)el('hostMessage').textContent+=' 致谢预览（不发送）'+r.thanksPreview;
    }catch{el('hostMessage').textContent='状态未确认，请先核对当前队伍和回执。';}
    finally{busy=false;await refresh();update();}
  }
  // A desk can update mid-stream while an older server is still running.
  // Once the server handles short gaps itself, never undo its hard stop.
  // Never persist permission across a reload, a reader change or a long outage.
  let armed, stable, restoring=false, generation=0, recoveries=0;
  function cancelResume(){
    armed=stable=undefined;
    generation++;
  }
  function recoverWindow(x){
    const d=x.director, r=x.reader, h=frame?.host, now=Date.now();
    if(!x.windowMode||x.windowGraceMs||x.preview||x.mirror||document.documentElement.hasAttribute('data-window')||
       !h||!r||d?.input!=='panel'||!Number.isSafeInteger(r.goodReads)||
       !Number.isSafeInteger(r.failures)||!Number.isSafeInteger(d.breaks)||
       !Number.isSafeInteger(d.disconnects)||!d.available||d.reconnecting||
       !x.source?.connected||h.reason==='paused'||h.reason==='closed'||
       d.reason==='paused'||d.reason==='closed')return cancelResume();
    if(restoring||busy||probing||pending)return;
    const fresh=d.output&&x.windowReady&&x.ageMs>=0&&x.ageMs<700;
    if(d.ready&&h.ready&&d.reason==='ready'&&h.reason==='ready'){
      if(fresh){
        armed={at:now,reads:r.goodReads,failures:r.failures,breaks:d.breaks,
          disconnects:d.disconnects,gifts:d.gifts===true};
        stable=undefined;
      }
      return;
    }
    if(!armed||d.reason!=='output'||h.reason!=='output'||d.ready||h.ready)return;
    if(now-armed.at>15000||now<armed.at||r.failures!==armed.failures||
       d.disconnects!==armed.disconnects||d.breaks!==armed.breaks+1||
       r.goodReads<armed.reads)return cancelResume();
    if(!fresh){stable=undefined;return;}
    // A single fresh report after a stall is insufficient. Require two
    // distinct meter reports and new successful reads from the same panel.
    const meter=now-x.ageMs;
    if(!stable){stable={meter,reads:r.goodReads};return;}
    if(meter-stable.meter<500||r.goodReads<=stable.reads)return;
    const prior=armed, epoch=generation;
    const {round,phase}=frame;
    armed=stable=undefined;
    restoring=true;
    void (async()=>{
      try{
        const opened=await post({action:'open',round,phase});
        if(!opened.ok||epoch!==generation)return;
        // Another stall can arrive before the next 1.5s status poll.
        // Count this completed open, but never invent a fresh permission.
        recoveries++;
        armed={...prior,at:Date.now(),reads:r.goodReads,breaks:d.breaks};
        if(!prior.gifts)return;
        const check=await (await fetch('/status',{signal:AbortSignal.timeout(2200)})).json();
        const current=check.director;
        if(generation!==epoch)return;
        if(!current?.ready&&current?.reason==='output')return;
        if(!current?.ready||current.reason!=='ready'||current.gifts||
           current.input!=='panel'||current.disconnects!==prior.disconnects||
           current.breaks!==prior.breaks+1||check.reader?.failures!==prior.failures||
           !check.windowReady||check.ageMs>=700||!check.source?.connected||!current.available||
           !current.output||current.reconnecting||current.notices?.unclear||current.notices?.check||
           check.room?.round!==round||check.room?.phase!==phase||check.nextFull||
           check.giftWindow==='next'||check.count>=LIMIT||pending||busy)return cancelResume();
        const resumed=await post({action:'gifts',value:true,round,phase});
        if(!resumed.ok&&resumed.reason!=='paused')cancelResume();
      }catch{ /* The normal status poll shows the authoritative state. */ }
      finally{restoring=false;void refresh();}
    })();
  }
  function drawLog(seq){
    if(reading||seq===prior)return;
    reading=true;
    post({action:'log'}).then(data=>{
      if(!data.ok)return;
      const items=data.items;
      el('hostList').replaceChildren(...items.map(item=>{
        const li=document.createElement('li');
        li.dataset.kind=item.kind;li.textContent=item.text;
        return li;
      }));
      prior=seq;
    }).catch(()=>{}).finally(()=>{reading=false;});
  }
  function update(){
    if(!frame?.host||!info?.director||document.documentElement.hasAttribute('data-window'))return;
    const h=frame.host, d=info.director, a=info.interaction, live=h.ready, closed=h.reason==='closed';
    const lobby=!!frame.lobby, count=frame.players.length;
    const simulated=info.preview;
    const chat=!simulated&&(frame.singleChat??(info.commentary?.mode==='chat'));
    el('openReply').hidden=simulated||closed;
    el('openReply').textContent=chat?'单句聊天已开启 · 解说设置':'互动解说与单句聊天设置';
    panel.hidden=false;
    if(!el('sourceDock').contains(el('start')))el('sourceDock').append(el('start'));
    el('deskBadge').textContent=simulated?'离线试玩 · 无真实礼物':'本机控制 · 请在伴侣确认开播状态';
    const reconnecting=live&&d.reconnecting;
    const issue=(reconnecting&&d.recoveryReason)||info.reader?.lastIssue;
    const ended=issue==='broadcast_ended' && d.input==='panel' && !d.available;
    const windowLag=reconnecting&&issue==='window_stale';
    const attention=d.notices, gap=simulated?0:receiptCount(attention?.gap);
    const missed=simulated?0:receiptCount(attention?.missed);
    const review=live&&!reconnecting&&!simulated&&(gap>0||missed>0||attention?.unclear>0);
    panel.dataset.live=review?'review':String(live);
    el('hostState').textContent=reconnecting?'互动重连中':
      review?'礼物待核对':
      h.reason==='output'&&d.pauseReason==='desk'?'主持台断线后暂停':reasons[h.reason]||'准备中';
    const safe=el('safetyHint');
    safe.hidden=simulated||closed;
    const noClient=!info.windowMode&&!info.screenOpen&&info.ready&&info.activeClients===0;
    const stopped=!live&&h.reason!=='waiting';
    const reconfirm=live&&!reconnecting&&!d.gifts&&causeLabel(d.reconfirmReason);
    safe.dataset.alert=String(stopped||noClient||reconnecting||!!reconfirm);
    const cause=causeLabel(reconnecting?d.recoveryReason:stopped?d.pauseReason:'');
    safe.textContent=(cause?cause+'。':'')+(reconnecting?'暂时无法接收新互动，请勿送礼。'+(d.giftPending?'连接稳定后会恢复礼物反馈。':''):
      stopped?'已暂停游戏和礼物反馈。直播伴侣可能仍在播，请检查输出和消息来源。':
      reconfirm?'礼物反馈已关闭（'+reconfirm+'）。请核对账号、场次和权限，再按需开启礼物反馈和公屏致谢。':
      noClient?'视频流暂无接收端，请核对伴侣预览和手机画面。':
      '本机自动运行。公开使用前请确认平台允许此类玩法，并按要求完成内容声明。');
    el('attention').hidden=closed||!(attention?.check||attention?.unclear||gap||missed);
    el('attentionText').textContent=[
      attention?.unclear?'有 '+attention.unclear+' 条礼物记录未读清。':'',
      gap?'有 '+gap+' 条礼物记录无法确认新旧，未自动计入。':'',
      missed?'重连期间有 '+missed+' 条礼物记录未能补记。':'',
      attention?.unclear||gap||missed?'请核对直播伴侣记录，无需重复送礼。收起提醒不会补记。':'',
      attention?.check?'有 '+attention.check+' 条反馈需要核对，请查看伴侣原记录，提醒观众不要重复赠礼。':''
    ].filter(Boolean).join(' ');
    const prompt=signUp(frame);
    const routine=(prompt?prompt+' · ':'')+'热身 '+WARMUP+' 秒 · '+RACE_LAPS+' 圈共 '+RACE_METERS+' 米 · 合影 '+PHOTO+' 秒';
    el('hostHint').textContent=closed?'本机互动已结束。直播状态请查看直播伴侣。':
      ended?'上一场直播已结束。返回直播伴侣主界面后会自动连接互动面板。':
      windowLag?'请检查竖屏预览。画面恢复后，连续两次读取面板正常即可恢复互动。':
      reconnecting?'跑操和解说照常进行。连续两次读取正常后自动恢复互动。':
      !live&&!d.output?'请先启动本机画面，再连接互动消息。':
      !live&&!d.available&&info.reader?.lastIssue==='window'?'请还原直播伴侣窗口，展开互动消息，连接后点「恢复互动」。':
      !live&&!d.available?'请检查互动面板和读取权限。':
      stopped?'画面和面板已接通，请点「恢复互动」。礼物反馈需重新开启。':
      review&&d.gifts&&d.available?'后续能确认的新礼物仍会计入。':
      live&&h.reviewGifts&&!d.gifts?'礼物反馈已关闭。请核对记录，收起提醒后再按需开启。':routine;
    if(info.windowMode&&armed&&h.reason==='output'&&d.output&&d.available)
      el('hostHint').textContent='画面已接通，正在核对连续画面和互动面板。';
    el('inputSelect').hidden=simulated||closed||d.input==='external';
    el('connectPanel').hidden=d.input!=='idle';
    el('connectPanel').disabled=busy;
    el('inputExplain').textContent=d.input==='idle'?'未读取直播伴侣，连接后仅处理新消息。':
      ended?'新一场请重新确认礼物和公屏致谢。':
      windowLag?'正在等待竖屏恢复输出和面板确认。':
      reconnecting&&issue==='login'?'请重新登录直播伴侣，并核对账号及互动开关。':
      reconnecting&&issue==='permission'?'请恢复读取权限，再核对礼物和致谢开关。':
      reconnecting?'正在重试，请保持伴侣的互动消息区展开。':
      d.available?'本机面板已连接'+(recoveries?' · 已自动续跑 '+recoveries+' 次':''):'面板未接通，请检查授权与面板是否展开。';
    for(const button of panel.querySelectorAll('[data-host]'))button.disabled=busy||closed;
    panel.querySelector('[data-host="dismiss"]').disabled=!live||busy;
    el('hostOpen').hidden=live||closed;
    el('hostOpen').disabled=busy||!d.output||!d.available;
    el('hostOpen').textContent=h.reason==='waiting'?'启动自动跑操':'恢复互动';
    el('hostPause').hidden=!live;
    el('testSignal').hidden=!simulated;
    el('testSignal').textContent=d.available?'模拟掉线':'模拟重新连通';
    el('endHost').hidden=simulated;
    const giftsOn=d.gifts??h.gifts;
    el('hostGifts').hidden=simulated||!live;
    el('hostGifts').disabled=busy||(!d.giftPending&&!giftsOn&&
      (!d.available||reconnecting||h.reviewGifts||count>=LIMIT||frame.nextFull||frame.giftWindow==='next'));
    el('hostGifts').textContent=d.giftPending?'取消恢复礼物':giftsOn?'关闭礼物反馈':'开启礼物反馈';
    toggle('hostGifts',giftsOn);
    const t=d.thanks;
    el('thanksPanel').hidden=simulated||closed||d.input!=='panel'||!t;
    if(t){
      const checking=probing||t.checking,button=el('hostThanks');
      button.disabled=busy||(!t.enabled&&!t.suspended&&(checking||!t.available||reconnecting));
      button.textContent=t.suspended?'取消恢复致谢':t.enabled?'关闭自动发送':checking?'检查中…':'检查公屏';
      toggle('hostThanks',t.enabled);
      const detail=t.enabled?(t.sending?'正在提交感谢语。':'已开启，将以主播账号发到真实公屏。'):
        t.suspended?(reconnecting?'已暂停发送。重连后自动核对原公屏。':
          checking?'正在核对原公屏，通过后自动恢复致谢。':
          '等待原公屏可用，将自动重试。'+(thanksReasons[t.reason]||'')):
        checking?'只检查输入框，不发送。':thanksReasons[t.reason]?'已关闭。'+thanksReasons[t.reason]+(t.skipped?' 请检查是否留有未发草稿。':''):
        t.available?'默认关闭。检查公屏后需再次确认才会自动发送。':'已关闭。请先启用互动和礼物反馈，并核对异常记录。';
      const stats=t.submitted||t.skipped?' 已提交 '+t.submitted+' 条，跳过或未确认 '+t.skipped+' 条。':'';
      el('thanksState').textContent=detail+stats;
    }
    const seconds=Math.ceil(raceRemaining(frame));
    const clock=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
    el('raceTitle').textContent='第 '+frame.round+' 场 · '+(lobby?'热身 '+Math.ceil(frame.lobby.remaining)+' 秒':frame.phase==='race'?'预计剩余 '+clock:'合影中');
    el('hostRoster').textContent=count+' 人入队'+(frame.nextFull?' · 下场已满':frame.nextSeats?' · 下场占位 '+frame.nextSeats:'');
    const camps=frame.camps;
    el('campStats').hidden=!camps;
    if(camps){
      const photo=frame.phase==='photo';
      const describe=side=>{
        const {members,votes,boost,meters}=side;
        const total=members+'人应援 '+votes+'票';
        if(photo)return total+' · '+wholeMeters(meters)+'米';
        const status=!live?'已暂停':isCharmed(side)||side.banana>0?'加速保留':lobby?'开跑加速':'加速中';
        const cheer=boost>0?status+Math.ceil(boost)+'秒':'';
        return [total,cheer,deskPowers(side)].filter(Boolean).join(' · ');
      };
      const score=lobby?'等待起跑':raceStanding(camps,photo);
      el('campStats').textContent='一二派 '+describe(camps.yi)+' ｜ 布布派 '+describe(camps.bu)+' ｜ '+score;
    }
    el('raceSummary').textContent=lobby?venueFor(frame.venue).name+' · '+(frame.trackShape==='square'?'方形':'椭圆')+'跑道':
      '本场跳跃 '+frame.jumpsThisRound+' 次 · 完成 '+Math.floor(frame.distance)+' 圈';
    el('trialEntry').hidden=!simulated||closed;
    for(const b of el('trialEntry').querySelectorAll('input,button'))b.disabled=!live||busy||!d.available;
    if(simulated&&!preview)el('hostName').value='试玩小熊';
    preview=simulated;
    const seeking=frame.activity?.kind==='seek';
    const trio=!!info.commentary?.dynamicPresenter;
    const preset=(seeking?'seek':frame.phase)+(trio?'-trio':'');
    el('guideToggle').disabled=busy||!live;
    el('guideToggle').textContent='安静时闲聊 · '+(h.guide?'开':'关');
    el('guideToggle').setAttribute('aria-pressed',String(h.guide));
    el('guideStatus').textContent=!live?'场次未运行':frame.phase==='photo'?'合影后自动开始下一轮':
      h.reviewGifts?'有礼物未读清，暂缓闲聊。':
      frame.activity?[frame.activity.title,frame.activity.hint].join('　'):
      h.guide?(trio?'主持人和双熊聊赛况':'双熊聊赛况')+'，观众优先。同问合并回答，个人聊天不排队。':'闲聊已关，发「找找」仍可出题。';
    if(simulated&&topic!==preset){
      topic=preset;
      const words=seeking?['一二','布布','找找']:lobby?['怎么加入','找找','你好','跳']:frame.phase==='race'?['我在','累了','跳','找找','还有几圈']:['我在','我排第几','本轮口令'];
      if(trio && !seeking && (lobby||frame.phase==='race'))words.unshift('主持人，怎么加速');
      const cheers=camps && frame.phase!=='photo'?['一二加油','布布加油']:[];
      if(cheers.length)words.unshift(...cheers,'哪派领先');
      words.unshift('加入');
      function chip(word,repeat=false){
        const b=document.createElement('button');b.type='button';b.disabled=busy||!live||!d.available;
        b.textContent=word+(repeat?' ×'+CAMP_GOAL:'');
        if(cheers.includes(word))b.dataset.camp=word==='一二加油'?'yi':'bu';
        b.onclick=repeat?()=>void act('trialCheer',word,el('hostName').value.trim()):
          ()=>{el('hostText').value=word;el('hostText').focus()};
        return b;
      }
      el('hostPresets').replaceChildren(...words.map(word=>chip(word)),...cheers.map(word=>chip(word,true)));
    }
    const alert=d.disconnects?' · 断联 '+d.disconnects+' 次':'';
    const elapsed=a?.lastHandledMs;
    const c=info.commentary;
    el('hostMetrics').textContent='已受理评论 '+(a?.comments||0)+' · 礼物事件 '+(a?.gifts||0)+alert+
      (c&&(chat||c.chatAccepted||c.chatSkipped)?'\n单句受理 '+c.chatAccepted+' · 本机发布 '+c.chats+' · 生成中 '+c.chatWaiting+' · 撤下 '+c.chatWithdrawn+
        ' · 未受理（含重复） '+c.chatSkipped+
        (Number.isFinite(c.lastChatMs)?'\n上次单句发布距今 '+Math.floor(c.lastChatMs/1000)+' 秒':''):'')+
      (c?.groupReplies?'\n同问合并发布 '+c.groupReplies+' 条 · 共回应 '+c.groupViewers+' 人次':'')+
      (frame.nextSeats?'\n下场已占 '+frame.nextSeats+' 席（含保留），其中排队 '+frame.waiting+' 人':'')+
      (h.gifts&&frame.giftWindow==='mixed'?'\n全队效果最晚到冲线。变大时长不足时排到下场。':'')+
      (h.gifts&&frame.giftWindow==='next'?'\n临近合影或合影中，新增礼物排入下场。':'')+
      (a?.ignored?'\n忽略或暂未回应 '+a.ignored+' 条，请结合伴侣核对':'')+
      (a?.failed?'\n未执行 '+a.failed+' 条，请核对原始记录':'')+
      '\n'+(Number.isFinite(elapsed)?'上次受理距今 '+Math.floor(elapsed/1000)+' 秒':'本场尚未受理互动')+' · 本机显示回执 '+(d.receipts||0)+
      (d.grouped?' · '+d.grouped+' 条合并提示':'')+
      (d.overflow?' · 切场或暂停撤下 '+d.overflow+' 条待显示回执':'')+
      (d.reconnects?' · 自动恢复 '+d.reconnects+' 次':'')+
      (d.unopenedGifts?'\n礼物关闭期间收到 '+d.unopenedGifts+' 条，请核对官方记录':'')+
      (d.rejectedWhilePaused?'\n暂停或重连期间 '+d.rejectedWhilePaused+' 条未处理，请核对':'')+
      (simulated?'':connectionHistory(d));
    el('logTotal').textContent='最近 60 条内 · 共 '+d.seq+' 条';
    drawLog(closed?-2:Math.max(d.seq,h.feedback?.seq??0));
  }
  el('trialEntry').onsubmit=e=>{
    e.preventDefault();void act('record',el('hostText').value,el('hostName').value.trim());
  };
  for(const action of ['trialHeart','trialBeer'])
    el(action).onclick=()=>void act(action,undefined,el('hostName').value.trim());
  el('hostThanks').onclick=async()=>{
    if(info.preview||pending||busy||probing||!frame||!info.director?.thanks)return;
    if(info.director.thanks.enabled||info.director.thanks.suspended)return act('thanks',false);
    if(!info.director.thanks.available||info.director.reconnecting)return;
    const {round,phase}=frame,{breaks,disconnects}=info.director;
    probing=true;
    el('hostMessage').textContent='';
    update();
    try{
      const r=await post({action:'probeThanks',round,phase});
      await refresh();
      if(!r.ok){el('hostMessage').textContent=failures[r.reason]||failures.unsupported;return;}
      if(!r.ticket || frame.round!==round || frame.phase!==phase || breaks!==info.director.breaks ||
         disconnects!==info.director.disconnects || info.director.reconnecting || info.director.thanks?.suspended ||
         !frame.host.gifts || !info.director.thanks?.available || info.director.thanks.enabled){
        el('hostMessage').textContent=failures.stale;return;
      }
      ask('thanks',r.ticket,'开启真实公屏自动致谢？',
        '请核对直播伴侣账号和直播间，仅在平台允许时开启。程序只能识别窗口，换号或换直播间前请先关闭。\n确认后，以该主播账号公开发送类似「谢谢小熊送的小心心！」的短句。每 10 秒最多一条，同一人 30 秒内只谢一次。忙时跳过，不补发。\n断线后暂停发送，重连并核对原公屏后自动恢复。手动暂停会关闭致谢。请在 30 秒内确认。','确认自动发送');
    }catch{el('hostMessage').textContent='未能确认公屏状态，未开启自动致谢。';}
    finally{probing=false;update();}
  };
  el('connectPanel').onclick=()=>{
    const notice=el('reply').value==='chat'?'\n单句聊天已开启。筛选通过的当前一句将发至 DeepSeek，按量计费。可切换本机问答关闭。':'';
    ask('input','panel','连接本机互动面板','仅在平台允许本机读取时启用。将读取直播伴侣面板中的可见评论和礼物，礼物反馈需另行开启。'+notice,'确认连接');
  };
  for(const b of panel.querySelectorAll('[data-host]'))b.onclick=()=>{
    const key=b.dataset.host;
    if(['pause','close','open','gifts'].includes(key))cancelResume();
    if(key==='dismiss')return void act(key,info.director.notices.version);
    if(key==='close')return ask('close',undefined,'结束本机活动',(frame.nextSeats?'下场还有 '+frame.nextSeats+' 席（含保留），结束会清空未执行的动作，请先核对。\n':'')+
      '结束后本机活动需要重启程序。此按钮不会在直播伴侣下播。','确认结束');
    if(key==='gifts'){
      const d=info.director;
      if(d.giftPending||(d.gifts??frame.host.gifts))return void act('gifts',false);
      if(!d.available||d.reconnecting)return;
      return ask('gifts',true,'开启礼物反馈',
        '请先核对账号具有相应权限，评论和礼物可正常接收。互动断线期间比赛继续，重连后自动恢复礼物反馈。手动暂停后需重新确认。','确认开启');
    }
    void act(key,key==='testSignal'?!info.director.available:key==='guide'?!frame.host.guide:undefined);
  };
  // Always retain the newest state for commands. Only repaint the desk when
  // a displayed value changes, not on every fractional stride or gesture.
  let lastView,checking=false,lastCheck=0;
  function onFrame(s){
    frame=s;
    const h=s.host;
    if(!h)return;
    if(h.reason==='paused'||h.reason==='closed')cancelResume();
    // Browser background timers may be throttled. Only during recovery,
    // use the incoming state stream to request a fresh status measurement.
    if(armed&&h.reason==='output'&&!restoring&&!checking&&!busy&&Date.now()-lastCheck>=800){
      checking=true;
      lastCheck=Date.now();
      Promise.resolve(refresh()).finally(()=>{checking=false;});
    }
    const view=[s.round,s.phase,s.venue,s.trackShape,s.singleChat,s.players.length,
      Math.ceil(s.lobby?.remaining??raceRemaining(s)),Math.floor(s.distance),s.jumpsThisRound,
      s.nextSeats,s.nextFull,s.waiting,s.giftWindow,h.ready,h.reason,h.reviewGifts,h.gifts,
      h.guide,h.feedback?.seq,
      s.activity?.kind,s.activity?.title,s.activity?.hint,s.camps?.yi.votes,s.camps?.bu.votes,
      s.camps?.lead,s.camps&&wholeMeters(s.camps.gap),Math.ceil(s.camps?.yi.boost),Math.ceil(s.camps?.bu.boost),
      deskPowers(s.camps?.yi),deskPowers(s.camps?.bu)].join('|');
    if(view===lastView)return;
    lastView=view;
    update();
  }
  return {frame:onFrame,status(x){info=x;recoverWindow(x);update();}};
}
