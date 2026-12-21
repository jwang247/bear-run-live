import {venueFor} from './venues.mjs';
import {LIMIT,ROUND} from './game.mjs';
const el=id=>document.getElementById(id);
const failures={
  review:'请先在伴侣核对未读清的礼物，再确认处理。请勿让观众重复赠送。',
  capacity:'本场或下场已满，或即将合影，暂时不能开启礼物反馈。请先核对名额和排队情况。',
  inactive:'长时间没有主持操作，先核对现场状况，再决定是否恢复礼物反馈。',
  stale:'场次刚刚发生变化，请按当前场次操作。',
  paused:'请先恢复主持。',offline:'消息还没有接通，请检查直播伴侣的评论和礼物面板。',output:'请先启动本机视频源，确认输出正常。',
  roster:'本轮已有队员，不能中途切换身份来源。',pause_first:'切换消息来源前，请先暂停互动。',
  no_reader:'读取器不可用，请使用手动代录。',input:'请核对真实昵称和口令。',unsupported_command:'未识别这条口令，请由主持人直接回应。',
  unknown:'当前环节暂不支持这个操作。',closed:'本机活动已结束，重新启动程序可开新场。',invalid_identity:'请核对观众昵称。',
  action_rejected:'这次操作未执行。请看回执，别重复赠礼。',unsupported:'未执行，请由主持人核对。'
};
const reasons={waiting:'等待主持',ready:'互动已启用',paused:'互动已暂停',closed:'本机活动已结束',output:'画面输出中断',offline:'消息中断',unattended:'主持操作超时'};
const toggle=(id,pressed)=>el(id).setAttribute('aria-pressed',String(pressed));
export function hostDesk(refresh){
  const panel=el('hostPanel');
  let frame,info,preview=false,busy=false,prior=-1,reading=false,topic='';
  async function post(value){
    const r=await fetch('/host',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(value),signal:AbortSignal.timeout(5000)});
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
      else if(r.ignored==='chat_busy')el('hostMessage').textContent='上一句还在处理中。这条没有排队，请主持人直接回应。';
      else if(r.ignored)el('hostMessage').textContent='这次未重复执行，请看本局反馈。';
      else if(action==='record'){
        el('hostText').value='';
        el('hostMessage').textContent=r.intent==='singleChat'?'单句聊天已接收，正在准备回复，请稍后查看互动回执。':'已处理，具体结果请看互动回执。';
      }else if(action==='input')el('hostMessage').textContent='消息来源已切换。';
      else if(action==='close')el('hostMessage').textContent='只结束了本机活动，公开直播须在直播伴侣结束。';
    }catch{el('hostMessage').textContent='状态未确认，请先核对当前队伍和回执。';}
    finally{busy=false;await refresh();update();}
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
    panel.dataset.live=String(live);
    if(!el('sourceDock').contains(el('start')))el('sourceDock').append(el('start'));
    el('deskBadge').textContent=simulated?'离线试玩 · 无真实礼物':'本机控制 · 请在伴侣确认开播状态';
    el('hostState').textContent=reasons[h.reason]||'准备中';
    const safe=el('safetyHint');
    safe.hidden=simulated||closed;
    const noClient=!info.windowMode&&info.ready&&info.activeClients===0;
    const stopped=!live&&h.reason!=='waiting';
    safe.dataset.alert=String(stopped||h.caution||noClient);
    safe.textContent=stopped?'已暂停游戏和礼物反馈。请核对未处理的互动。直播伴侣仍可能在播，若离席请立即下播。':
      h.caution?'约 '+Math.max(1,Math.ceil((d.untilPauseMs??0)/1000))+' 秒后自动暂停。请回应观众或在伴侣结束直播。':
      noClient?'本机视频流暂无接收端。请核对伴侣预览和手机画面，勿把本机预览当作已推流。':
      '连续 3 分钟无主持操作会暂停互动。话筒声音、面板在线和观众消息不会延长时间。';
    const attention=d.notices;
    el('attention').hidden=closed||!(attention?.check||attention?.chat||attention?.unclear);
    el('attentionText').textContent=[
      attention?.unclear?'有 '+attention.unclear+' 条礼物记录未读清，礼物表已提示暂勿送礼。请核对伴侣记录，无需重复赠送。':'',
      attention?.chat?'有 '+attention.chat+' 条闲聊需要主持人接话，请查看伴侣原评论并现场回应。':'',
      attention?.check?'有 '+attention.check+' 条反馈需要核对，请查看伴侣原记录，提醒观众不要重复赠礼。':''
    ].filter(Boolean).join(' ');
    el('hostHint').textContent=closed?'本机已停止互动。请确认直播伴侣已下播。':
      live&&!d.output?'本机画面有延迟，请先核对输出，暂勿送礼。':
      !live?(h.reason==='offline'?'请核对漏收的互动。连接恢复后请主动确认，再按需开启礼物。':
        !d.output?'先启动本机画面，再核对麦克风、真人出镜与 AI 标识。':'请保持现场主持，确认画面、声音和输入，再继续。'):
      h.reviewGifts?'先在直播伴侣核对未读清的礼物。可读事件仍会处理，原评论可继续互动。':
      h.mic?'小熊已让声，请用直播伴侣麦克风现场讲解。':lobby?
        (simulated?'热身结束自动开跑，可以模拟送礼测试入队。':
          h.gifts?'热身结束自动开跑，已识别的任意礼物都能入队。':'热身结束自动开跑，当前未开放观众入队。'):
        frame.phase==='race'?'听听观众想慢走还是加速，带队改变节奏。':'回顾这场比赛，下一轮先热身一分钟。';
    el('inputSelect').hidden=simulated||d.input==='external';
    el('inputMode').value=d.input;
    el('inputMode').disabled=busy||live||closed||!!count||!!frame.waiting;
    el('inputExplain').textContent=d.input==='panel'?(d.available?'已定位本机消息面板，仍需核对观众端。':'尚未接通，请检查授权与面板是否展开。'):
      '手动模式不读取直播伴侣。仅在未入队且暂停时可切换来源。';
    for(const button of panel.querySelectorAll('[data-host]'))button.disabled=busy||closed;
    panel.querySelector('[data-host="dismiss"]').disabled=!live||busy;
    el('hostOpen').hidden=live||closed;
    el('hostOpen').disabled=busy||!d.output||!d.available;
    el('hostOpen').textContent=h.reason==='waiting'?'开始主持':'确认恢复';
    el('hostPause').hidden=!live;
    el('hostMic').disabled=!live||busy;
    el('hostMic').textContent=h.mic?'恢复小熊解说':'主持人讲话';
    toggle('hostMic',h.mic);
    el('testSignal').hidden=!simulated;
    el('testSignal').textContent=d.available?'模拟掉线':'模拟重新连通';
    el('endHost').hidden=simulated;
    el('hostGifts').hidden=h.manual||simulated||!live;
    el('hostGifts').disabled=busy||(!h.gifts&&(h.caution||h.reviewGifts||count>=LIMIT||frame.nextFull||frame.giftWindow==='next'));
    el('hostGifts').textContent=h.gifts?'关闭礼物反馈':'开启礼物反馈';
    toggle('hostGifts',h.gifts);
    el('raceTitle').textContent='第 '+frame.round+' 场 · '+(lobby?'热身 '+Math.ceil(frame.lobby.remaining)+' 秒':frame.phase==='race'?'跑操中':'合影中');
    el('hostRoster').textContent=count+' 人入队'+(frame.nextFull?' · 下场已满':frame.nextSeats?' · 下场占位 '+frame.nextSeats:'');
    el('hostDepart').hidden=!lobby;
    el('hostDepart').disabled=!live||busy;
    el('hostDepart').textContent='提前开跑';
    el('paceActions').hidden=frame.phase!=='race';
    el('hostPoll').hidden=frame.phase!=='race'||!!h.poll;
    el('hostPoll').disabled=busy||!live;
    el('pollStats').hidden=!h.poll;
    if(h.poll)el('pollStats').textContent='慢走 '+h.poll.slow+' 票 · 常速 '+h.poll.normal+' 票 · 加速 '+h.poll.fast+' 票。选定下方步速结束投票，暂停将清票。';
    el('routeVote').textContent=lobby?venueFor(frame.venue).name+' · '+(frame.trackShape==='square'?'方形':'椭圆')+'跑道':
      '本场跳跃 '+frame.jumpsThisRound+' 次 · 完成 '+Math.floor(frame.distance)+' 圈';
    for(const b of panel.querySelectorAll('button[data-pick]')){
      b.disabled=!live||busy;
      b.setAttribute('aria-pressed',String(b.dataset.pick===h.pace));
    }
    el('manualEntry').hidden=(!simulated&&!h.manual)||closed;
    for(const b of el('manualEntry').querySelectorAll('input,button'))b.disabled=!live||busy;
    el('entryLabel').textContent=simulated?'模拟一条观众弹幕':'代录已看到的真实弹幕';
    const prompt=chat?'口令或单句聊天':'弹幕口令';
    const input=el('hostText');
    if(input.placeholder!==prompt){input.placeholder=prompt;input.setAttribute('aria-label',prompt);}
    el('entryHelp').textContent=simulated?'可更换测试昵称。下方口令点选后执行。':chat?
      '只代录真实评论。单句聊天经本机筛选后发给 DeepSeek，按量计费。请勿输入个人隐私。':
      '仅代录真实弹幕，不能代录礼物。普通聊天可在互动解说设置中开启。';
    if(simulated&&!preview)el('hostName').value='试玩小熊';
    preview=simulated;
    const seeking=frame.activity?.kind==='seek';
    const preset=h.poll?'poll':seeking?'seek':frame.phase;
    el('guideToggle').disabled=busy||!live;
    el('guideToggle').textContent='安静时带操 · '+(h.guide?'开':'关');
    el('guideToggle').setAttribute('aria-pressed',String(h.guide));
    const play=live&&!h.mic&&!h.poll&&!h.caution&&!h.reviewGifts&&frame.phase!=='photo';
    el('poseQuestion').disabled=!play||busy||seeking||!!h.feedback||(lobby?frame.lobby.remaining:ROUND-frame.elapsed)<15;
    el('guideStatus').textContent=!play?'带操已让位，当前由主持人控场。':
      frame.activity?[frame.activity.title,frame.activity.hint].join('　'):
      h.guide&&attention?.check?'先核对礼物反馈，确认后恢复自动带操。':h.guide?'空闲时小熊出题或带操，真实消息优先。发「找找」也能开题。':'自动带操已关，仍可出题或发送「找找」。';
    if(topic!==preset){
      topic=preset;
      const words=h.poll?['慢走','常速','加速','我在']:seeking?['一二','布布','找找']:lobby?['怎么加入','找找','你好','跳','布布加油']:frame.phase==='race'?['我在','累了','跳','找找','一二加油','还有几圈']:['我在','我排第几','本轮口令'];
      el('hostPresets').replaceChildren(...words.map(word=>{
        const b=document.createElement('button');b.type='button';b.textContent=word;b.disabled=busy||!live;
        b.onclick=()=>{el('hostText').value=word;el('hostText').focus()};return b;
      }));
    }
    const alert=d.disconnects?' · 断联 '+d.disconnects+' 次':'';
    const elapsed=a?.lastHandledMs;
    const c=info.commentary;
    el('hostMetrics').textContent='已受理评论 '+(a?.comments||0)+' · 礼物事件 '+(a?.gifts||0)+alert+
      (c&&(chat||c.chatAccepted||c.chatSkipped)?'\n单句受理 '+c.chatAccepted+' · 本机发布 '+c.chats+' · 待发 '+c.chatWaiting+' · 撤下 '+c.chatWithdrawn+
        ' · 未受理（含重复） '+c.chatSkipped+
        (Number.isFinite(c.lastChatMs)?'\n上次单句发布距今 '+Math.floor(c.lastChatMs/1000)+' 秒':''):'')+
      (frame.nextSeats?'\n下场已占 '+frame.nextSeats+' 席（含保留），其中排队 '+frame.waiting+' 人':'')+
      (h.gifts&&frame.giftWindow==='mixed'?'\n剩余时间不够的特效将排到下场，请向观众说明。':'')+
      (h.gifts&&frame.giftWindow==='next'?'\n临近合影或合影中，新增礼物排入下场。':'')+
      (a?.ignored?'\n忽略或暂未回应 '+a.ignored+' 条，请结合伴侣核对':'')+
      (a?.failed?'\n未执行 '+a.failed+' 条，请核对原始记录':'')+
      '\n'+(Number.isFinite(elapsed)?'上次受理距今 '+Math.floor(elapsed/1000)+' 秒':'本场尚未受理互动')+' · 本机显示回执 '+(d.receipts||0)+
      (d.grouped?' · '+d.grouped+' 条合并提示':'')+
      (d.overflow?' · 切场或暂停撤下 '+d.overflow+' 条待显示回执':'')+
      (d.unopenedGifts?'\n礼物关闭期间收到 '+d.unopenedGifts+' 条，请核对官方记录':'')+
      (d.rejectedWhilePaused?'\n暂停期间 '+d.rejectedWhilePaused+' 条未处理，请核对':'')+
      (info.commentary?.merged?'\n已合并 '+info.commentary.merged+' 条同类感谢':'');
    el('logTotal').textContent='最近 60 条内 · 共 '+d.seq+' 条';
    drawLog(closed?-2:Math.max(d.seq,h.feedback?.seq??0));
  }
  el('manualEntry').onsubmit=e=>{
    e.preventDefault();void act('record',el('hostText').value,el('hostName').value.trim());
  };
  el('inputMode').onchange=()=>{
    const v=el('inputMode').value;
    if(v==='panel'&&!confirm('仅在平台允许本机读取时启用。将读取直播伴侣面板中的可见评论和礼物，礼物效果需另行开启。')){update();return;}
    void act('input',v);
  };
  for(const b of panel.querySelectorAll('[data-host]'))b.onclick=()=>{
    const key=b.dataset.host;
    if(key==='dismiss')return void act(key,info.director.notices.version);
    if(key==='close'&&!confirm((frame.nextSeats?'下场还有 '+frame.nextSeats+' 席（含保留），结束会清空未执行的动作，请先核对。\n':'')+
      '结束后本机活动需要重启程序。此按钮不会在直播伴侣下播。'))return;
    if(key==='gifts'&&!frame.host.gifts&&!confirm('请先核对账号具有相应权限，评论和礼物可正常接收，确认启用本场礼物反馈？暂停后需重新确认。'))return;
    void act(key,key==='testSignal'?!info.director.available:['mic','gifts','guide'].includes(key)?!frame.host[key]:b.dataset.pick);
  };
  return {frame(s){frame=s;update();},status(x){info=x;update();}};
}
