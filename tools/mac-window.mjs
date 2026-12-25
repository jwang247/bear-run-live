import {spawn} from 'node:child_process';
import {loadPresenter} from './host-voice/presenter.mjs';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {appendFile,rename,stat} from 'node:fs/promises';
import {createStage, check} from '../跑操团V12/stage-feed.mjs';
import {connectReader,openDesk} from '../跑操团V12/start.mjs';

// Fixed event codes, timestamps and elapsed milliseconds only. Rotate the
// local log once; never let a disk error interrupt the race or an input scan.
const healthFile=fileURLToPath(new URL('../.mac-runtime/stage-health.jsonl',import.meta.url));
let writing=Promise.resolve();
function onHealth(entry){
  writing=writing.then(async()=>{
    const size=await stat(healthFile).then(s=>s.size,e=>{if(e.code==='ENOENT')return 0;throw e;});
    if(size>=128*1024)await rename(healthFile,healthFile+'.previous');
    await appendFile(healthFile,JSON.stringify(entry)+'\n',{mode:0o600});
  }).catch(()=>{});
}
const stage=createStage({localPanel:true,windowMode:true,onHealth,readerFactory:connectReader,commentaryOptions:{presenter:loadPresenter()}});
let player, closing=false;
async function quit() {
  if(closing)return;
  closing=true;
  if(player?.pid && player.exitCode===null)player.kill();
  await stage.stop();
  await writing;
}
try{
  if(process.platform!=='darwin')throw Error('仅限 Mac 使用');
  await check();
  const existing=await fetch('http://127.0.0.1:8799/status',{redirect:'error',signal:AbortSignal.timeout(1000)})
    .catch(e=>{ if(e.cause?.code!=='ECONNREFUSED')throw e; });
  if(existing)throw Error('请先关闭 8799 上的旧舞台。');
  const ready=once(stage.server,'listening');
  stage.server.listen(8810,'127.0.0.1');
  await ready;
  openDesk(8810);
  const program=fileURLToPath(new URL('../.mac-runtime/BearStage.app/Contents/MacOS/BearStage',import.meta.url));
  player=spawn(program,['--direct'],{stdio:['pipe','pipe','inherit']});
  stage.attachWindow(player);
  process.once('SIGINT',quit);
  process.once('SIGTERM',quit);
  console.log('Mac 竖屏 · 在直播伴侣中添加窗口「跑操团竖屏」，使用系统扬声器采集音乐和对白。');
  console.log('在 http://127.0.0.1:8810/ 连接面板并启动自动跑操，请保持控制页开启。不会公开开播。按 Ctrl+C 关闭窗口与服务。');
  console.log('默认开启 DeepSeek 单句聊天，启动互动后发送筛选通过的当前一句，按量计费。可切换本机问答或关闭解说。');
  const [code,signal]=await once(player,'close');
  if(code && !closing)throw Error('画面窗口意外退出 '+(signal||code));
}catch(e){
  console.error(e.code==='EADDRINUSE'?'8810 已经在用，请先关闭原控制台。':e.message);
  process.exitCode=1;
}finally{
  if(stage.server.listening)await quit();
}
