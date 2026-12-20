import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {createStage, check} from '../跑操团V12/stage-feed.mjs';
import {connectReader} from '../跑操团V12/start.mjs';

const stage=createStage({localPanel:true,windowMode:true});
let player, finish, closing=false;
async function quit() {
  if(closing)return;
  closing=true;
  if(player?.pid && player.exitCode===null)player.kill();
  finish?.();
  await stage.stop();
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
  finish=connectReader(stage.interactions);
  const program=fileURLToPath(new URL('../.mac-runtime/BearStage.app/Contents/MacOS/BearStage',import.meta.url));
  player=spawn(program,[],{stdio:'inherit'});
  process.once('SIGINT',quit);
  process.once('SIGTERM',quit);
  console.log('Mac 竖屏 · 在直播伴侣中添加窗口「跑操团竖屏」，使用系统扬声器采集音乐和对白。');
  console.log('仅本机解说。不会公开开播。按 Ctrl+C 关闭窗口与服务。');
  const [code,signal]=await once(player,'close');
  if(code && !closing)throw Error('画面窗口意外退出 '+(signal||code));
}catch(e){
  console.error(e.code==='EADDRINUSE'?'8810 已经在用，请先关闭原主持台。':e.message);
  process.exitCode=1;
}finally{
  if(stage.server.listening)await quit();
}
