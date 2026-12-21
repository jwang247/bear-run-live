import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createStage, check, releaseId } from './stage-feed.mjs';
import { tracker } from './panel-events.mjs';
import { readKey } from './companion.mjs';
import { LocalVoice } from './local-voice.mjs';

const version='V'+releaseId.split('-').at(-1);
const mac=process.platform==='darwin';
const readerIssues=new Set(['permission','login','window','panel','layout','read_error','slow']);
const timings=['readMs','locateMs','giftMs','chatMs','guardMs','stallMs'];
const phases=['idle','locate','layout','gift','chat'];
export function connectReader(interactions, read = () => spawn(fileURLToPath(new URL(mac?'../.mac-runtime/StudioPanel':'./StudioPanel-v8.exe',import.meta.url)),
    ['--pipe', String(process.pid)], {windowsHide:true,stdio:['ignore','pipe','ignore']}), track = tracker({conversation:true,singleChat:true})) {
  let connected = false, closing = false, child, retry, last = 0;
  const health=track.health??{};
  Object.assign(health,{goodReads:0,peakReadMs:0,failures:0,lastIssue:null,lastIssueAt:null,
    lastIssueStage:null,workerRestarts:0,lastRestartAt:null,peakGuardMs:0});
  interactions.setReaderHealth(health);
  function offline(reason='invalid') {
    if(!closing){
      health.lastIssue=reason;
      health.lastIssueAt=Date.now();
      health.lastIssueStage=health.stage??null;
      health.failures++;
    }
    if (connected) track.reset();
    connected=false;
    interactions.heartbeatUpdate({connected:false});
  }
  function launch() {
    if (closing) return;
    let workerRestarts=0;
    last=Date.now();
    const proc=child=read();
    const lines=createInterface({input:proc.stdout,crlfDelay:Infinity});
    lines.on('line',line=>{
      if(closing||child!==proc) return;
      last=Date.now();
      try {
        if(line.length>200000) return offline();
        const frame=JSON.parse(line);
        // Only bounded numeric timings and predefined codes belong in status.
        for(const k of timings)health[k]=Number.isSafeInteger(frame[k]) && frame[k]>=0 && frame[k]<=60000 ? frame[k] : null;
        health.stage=Number.isInteger(frame.lastStage)?phases[frame.lastStage]??null:null;
        if(Number.isSafeInteger(frame.workerRestarts) && frame.workerRestarts>workerRestarts && frame.workerRestarts<=1_000_000){
          health.workerRestarts+=frame.workerRestarts-workerRestarts;
          workerRestarts=frame.workerRestarts;
          health.lastRestartAt=Date.now();
        }
        health.peakGuardMs=Math.max(health.peakGuardMs,health.guardMs??0);
        health.peakReadMs=Math.max(health.peakReadMs,health.readMs??0);
        if(frame.connected!==true) return offline(readerIssues.has(frame.reason)?frame.reason:'offline');
        if(!Array.isArray(frame.rows) || frame.rows.length>600) return offline();
        if(!connected) track.reset();
        connected=true;
        health.goodReads++;
        interactions.heartbeatUpdate({connected:true});
        const previous=health.unclearGifts??0;
        const items=track.tick(frame.rows);
        if(health.unclearGifts>previous)interactions.reviewGifts?.(health.unclearGifts-previous);
        for (const item of items) interactions.event(item);
      } catch { offline(); }
    });
    function lost(){
      if(child!==proc) return;
      child=undefined;
      lines.close();
      offline('exited');
      if(!closing) retry=setTimeout(launch,1800);
    }
    proc.on('error',lost);proc.once('close',lost);
  }
  launch();
  const watchdog=setInterval(()=>{
    // Allow V7 to report a slow read itself at 5.5 s. A dead pipe must
    // still fail closed before the ten-second source expiry.
    if(child && Date.now()-last>7000) {offline('timeout');child.kill();}
  },1000);
  return () => {
    closing=true;
    clearTimeout(retry);
    clearInterval(watchdog);
    if(child?.pid>0)child.kill();
    offline();
  };
}
export function openDesk(port){
  if(mac){
    const address='http://127.0.0.1:'+port+'/';
    const opener=spawn('/usr/bin/open',['-a','Google Chrome',address],{stdio:'ignore'});
    opener.on('error',()=>console.log('请用 Chrome 打开 '+address));
    opener.on('exit',code=>{if(code)console.log('请用 Chrome 打开 '+address);});
    opener.unref();
    return;
  }
  const opener=spawn('rundll32.exe',['url.dll,FileProtocolHandler','http://127.0.0.1:'+port+'/'],{windowsHide:true,stdio:'ignore'});
  opener.on('error',()=>console.log('请用浏览器访问上面的本机互动页。'));
  opener.unref();
}
export function launchMode(args){
  const preview=args.includes('--preview'),mirror=args.includes('--mirror');
  if(preview&&mirror)throw Error('不能同时指定 --preview 和 --mirror。');
  const port=preview?8912:mirror||args.includes('--phone')?8810:8799;
  return {preview,mirror,localPanel:!preview&&!mirror,port};
}
async function run() {
  const args=process.argv.slice();
  if(args.includes('--phone')&&!args.includes('--preview')){
    const inspect=port=>fetch('http://127.0.0.1:'+port+'/status',{redirect:'error',signal:AbortSignal.timeout(1600)})
      .then(r=>r.json()).catch(e=>{if(e.cause?.code==='ECONNREFUSED')return null;throw Error('无法确认 '+port+' 的状态，未启动重复的消息读取程序。');});
    const current=await inspect(8810);
    if(current?.app==='yierbubu-message-stage'&&current.release===releaseId&&!current.preview){
      console.log('手机版已在运行，请继续使用已打开的主持台。');
      if(args.includes('--open')&&!current.encoder)openDesk(8810);
      return;
    }
    if(current)throw Error('8810 正被其他程序使用。');
    const prev=await inspect(8799);
    if(prev?.app==='yierbubu-message-stage'&&!prev.preview&&prev.release===releaseId&&prev.director)args.push('--mirror');
    else if(prev)throw Error('8799 已有其他服务，未启动重复的消息读取程序。');
  }
  const mode=launchMode(args);
  const {port,preview,mirror,localPanel}=mode;
  await check();
  if(process.argv.includes('--check')){
    if(!localPanel)return;
    const voice=new LocalVoice();
    try{
      const [key,clip]=await Promise.all([readKey(),voice.render('一二','小熊准备好啦！')]);
      console.log(key?'已找到本机解说密钥，未发送网络请求。':'密钥不可用，将使用本机台词。');
      console.log(clip?version+' 本机奶音合成通过。':version+' 本机奶音暂不可用，动态回答将改用字幕。');
    }finally{voice.close();}
    return;
  }
  if(preview && process.argv.includes('--open')){
    const running=await fetch('http://127.0.0.1:'+port+'/status',{redirect:'error',signal:AbortSignal.timeout(800)})
      .then(r=>r.json()).catch(()=>null);
    if(running?.preview && running.release===releaseId && running.app==='yierbubu-message-stage')return openDesk(port);
  }
  const stage=createStage({localPanel,preview,mirror,readerFactory:connectReader});
  const ready=once(stage.server,'listening');
  stage.server.listen(port,'127.0.0.1');
  await ready;
  if(preview)console.log('本地试玩 http://127.0.0.1:8912/ · 无真实消息，不启动推流。');
  else if(mirror){
    console.log(version+' 只读镜像 http://127.0.0.1:8810/   直播伴侣视频源 http://127.0.0.1:8810/stage.flv');
    console.log('请保留 8799 原主持台和输出。镜像只读取原场次、互动和解说，不启动第二个读屏程序。');
  }
  else {
  console.log(version+' 现场主持台 http://127.0.0.1:'+port+'/   直播伴侣视频源 http://127.0.0.1:'+port+'/stage.flv');
  console.log('默认手动代录观众评论，不访问直播伴侣。先启动本机视频源，再在主持台确认就绪。请真人在场主持，离开时在直播伴侣下播。');
  if(mac)console.log('默认本机解说。若互动未接通，请核对启动程序的 macOS 辅助功能权限，并展开礼物与评论分区。');
  console.log('弹幕分类在本机完成。选用 DeepSeek 时按互动触发，不限累计次数，按实际用量计费。');
  console.log('此程序不会开播。请保持“互动消息”面板展开，勿最小化直播伴侣。按 Ctrl+C 可关闭本机服务。');
  }
  if(process.argv.includes('--open'))openDesk(port);
  async function close(){ await stage.stop(); }
  process.once('SIGINT',close);
  process.once('SIGTERM',close);
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  run().catch(err=>{console.error(err.code==='EADDRINUSE'?launchMode(process.argv).port+' 已在使用，未启动新实例。':err.message);process.exitCode=1;});

