import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {publicName} from './gift-lines.mjs';
import {giftRule} from './gameplay/gifts.mjs';

const deadlineMs=5500;
const failure=reason=>({ok:false,reason});
const errors=new Set(['permission','window','layout','offline','busy','expired','changed','unsupported','failed']);
// Only a read-only recheck can be repeated, never an actual send.
const retryableProbe=new Set(['window','layout','busy','expired']);
const targetId=/^\d{1,10}\.\d{1,19}\.\d{1,10}$/;
export function thanksLine(name,gift){
  const edge=/^[\p{Extended_Pictographic}\p{Emoji_Modifier}\ufe0f ]+|[\p{Extended_Pictographic}\p{Emoji_Modifier}\ufe0f ]+$/gu;
  const display=publicName(name).display.replace(edge,'');
  // Narrower than a spoken name. Never quote chat, arbitrary gift labels or model output.
  const safe=display!=='这位朋友' && !/[@＠]/u.test(name) && !/^\d+$|^(?:叫我|我是)/u.test(display) && /^[\u4e00-\u9fffA-Za-z0-9]{1,10}$/u.test(display)
    && !/主播|官方|管理员|客服|加油|送出|赠送|谢谢|打赏|刷礼|退款|[0-9]{4}/u.test(display);
  return '谢谢'+(safe?display:'你')+'送的'+(giftRule(gift)?.gift??'礼物')+'！';
}

// The native helper reads one bounded request from stdin. Never put viewer
// data in command arguments, console output, environment variables or files.
function nativeThanks(request,signal){
  const mac=process.platform==='darwin';
  if(!mac && process.platform!=='win32')return failure('unsupported');
  if(mac && !request.pid)return failure('window');
  const file=mac?fileURLToPath(new URL('../.mac-runtime/StudioThanks',import.meta.url)):
    join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const args=mac?[]:['-NoLogo','-NoProfile','-NonInteractive','-File',
    fileURLToPath(new URL('../tools/StudioThanks.ps1',import.meta.url))];
  return new Promise(resolve=>{
    const child=spawn(file,args,{stdio:['pipe','pipe','ignore'],windowsHide:true,signal});
    let data='';
    const stop=reason=>{resolve(failure(reason));child.kill();};
    child.on('error',e=>resolve(failure(e.code==='ENOENT'?'unsupported':'failed')));
    child.stdin.on('error',()=>stop('failed'));
    child.stdout.on('error',()=>stop('failed'));
    child.stdout.on('data',chunk=>{
      data+=chunk;
      if(data.length>1024)stop('failed');
    });
    child.on('close',code=>{
      try{if(code===0)return resolve(JSON.parse(data.trim()));}catch{}
      resolve(failure('failed'));
    });
    child.stdin.end(JSON.stringify(request)+'\n');
  });
}

export function createPublicThanks({clock=Date.now,allowed,invoke=nativeThanks}){
  let pid,active,pending,flight,suspended,reason='',submitted=0,skipped=0,next=0;
  const recent=new Map(), echoes=new Map();
  const ready=()=>pid!==undefined && allowed();
  const status=()=>({enabled:!!active,suspended:!!suspended,checking:flight?.op==='probe',sending:flight?.op==='send',
    available:ready(),reason,submitted,skipped});
  function stop(why=''){
    if(why && !flight && !active && !pending && !suspended)return;
    if(flight?.op==='send')skipped++;
    active=pending=suspended=undefined;
    reason=why;
    const task=flight;
    flight=undefined;
    task?.controller.abort();
  }
  // Only retain a previously confirmed window, never a pending ticket,
  // a draft or a send. A new outage invalidates any outstanding recheck.
  function suspend(){
    if(suspended && !suspended.resuming)return;
    const target=active?.target??suspended?.target;
    stop('interrupted');
    if(target)suspended={target,resuming:false,retryAt:0,delay:2000};
  }
  async function resume(){
    if(!suspended)return;
    suspended.resuming=true;
    await recheck();
  }
  function recheck(){
    const attempt=suspended;
    if(!attempt?.resuming || !ready())return;
    if(attempt.check)return attempt.check;
    if(flight || clock()<attempt.retryAt)return;
    attempt.check=run('probe').then(result=>{
      if(attempt!==suspended)return;
      attempt.check=undefined;
      if(!result.ok){
        if(!retryableProbe.has(result.reason))return stop(result.reason);
        reason=result.reason;
        attempt.retryAt=clock()+attempt.delay;
        attempt.delay=Math.min(30000,attempt.delay*2);
        return;
      }
      if(result.target!==attempt.target)return stop('changed');
      if(!ready())return suspend();
      suspended=undefined;
      reason='';
      active={target:attempt.target};
      return active;
    });
    return attempt.check;
  }
  function guard(){
    if(suspended){
      if(suspended.check && !ready())suspend();
      else recheck();
    }else if((active||pending||flight) && !ready())stop('interrupted');
    const now=clock();
    if(pending && pending.until<=now)pending=undefined;
    if(recent.size||echoes.size)
      for(const map of [recent,echoes])for(const [key,until] of map)if(until<=now)map.delete(key);
  }
  function bindPanel(value){
    if(value!==pid && pid!==undefined)stop('changed');
    pid=Number.isSafeInteger(value)&&value>=0?value:undefined;
  }
  async function run(op,target='',text=''){
    const controller=new AbortController();
    const task=flight={op,controller};
    const expiresAt=Date.now()+deadlineMs;
    const timer=setTimeout(()=>controller.abort(),deadlineMs);
    try{
      const result=await invoke({op,pid,target,text,expiresAt},controller.signal);
      if(controller.signal.aborted||Date.now()>=expiresAt)return failure('expired');
      if(result?.ok===true && (op==='send'||(typeof result.target==='string' && targetId.test(result.target))))return result;
      return failure(errors.has(result?.reason)?result.reason:'failed');
    }catch{return failure(controller.signal.aborted?'expired':'failed');}
    finally{
      clearTimeout(timer);
      if(flight===task)flight=undefined;
    }
  }
  // A successful read-only probe grants a single short confirmation window.
  // Tokens and native targets are never part of the public status response.
  async function probe(round,phase){
    if(!ready()||active||suspended||flight)return failure('thanks_unavailable');
    reason='';
    const attempt=pending={};
    const result=await run('probe');
    if(attempt!==pending||!ready())return failure('stale');
    if(!result.ok){
      stop(result.reason);
      return failure('thanks_probe');
    }
    pending={round,phase,target:result.target,ticket:randomUUID(),until:clock()+30000};
    return {ok:true,ticket:pending.ticket};
  }
  function confirm(ticket,round,phase){
    guard();
    if(!pending?.ticket || ticket!==pending.ticket || round!==pending.round || phase!==pending.phase || !ready())return failure('stale');
    active={target:pending.target};
    pending=undefined;
    return {ok:true};
  }
  async function receipt(item,action){
    guard();
    if(item?.type!=='gift' || action?.type!=='gift' || action.queued || !item.id || !item.uid)return;
    if(!active && !suspended?.resuming)return;
    if(clock()<next || recent.has(item.uid)){skipped++;return;}
    // The first live gift may arrive in the same read as the reconnect.
    // Wait only for this exact check. Never enqueue a burst or wait for a retry.
    if(!active){
      const check=suspended.check;
      if(!check || suspended.waiting===check){skipped++;return;}
      suspended.waiting=check;
      const restored=await check;
      if(!restored || restored!==active || !ready()){skipped++;return;}
    }
    const now=clock();
    if(flight || now<next || recent.has(item.uid)){skipped++;return;}
    const session=active, text=thanksLine(item.name,action.action);
    // Reserve before starting I/O. No retries, even when delivery is ambiguous.
    next=now+10000;
    recent.set(item.uid,now+30000);
    echoes.set(text,now+60000);
    const result=await run('send',session.target,text);
    if(session!==active)return;
    if(result.ok)submitted++;
    else{
      skipped++;
      stop(result.reason);
    }
  }
  const echo=text=>typeof text==='string' && (echoes.get(text.normalize('NFKC').trim().replace(/!$/,'！'))??0)>clock();
  return {bindPanel,probe,confirm,stop,suspend,resume,guard,status,receipt,echo};
}
