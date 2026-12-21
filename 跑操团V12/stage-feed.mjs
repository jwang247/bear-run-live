import {games} from './gameplay/activities.mjs';
import {venues} from './gameplay/venues.mjs';
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { createInteractions } from './events.mjs';
import {LocalVoice} from './local-voice.mjs';
import { Commentary } from './commentary.mjs';
import { VIDEO_FPS, outputFresh } from './smooth-clock.mjs';
import {likeSampler} from './studio-likes.mjs';
import {createMirror} from './mirror.mjs';
import {createDirector} from './director.mjs';

const host = '127.0.0.1';
const defaultPort = 8848;
const encoderTimeout = 12_000;
const root = new URL('./', import.meta.url);
const game = new URL('./gameplay/', root);
const audioAssets = new URL('../yierbubu-live/public/', root);
import {releaseId} from './release.mjs';
export {releaseId};
const stageFiles = new Set(['/host-desk.mjs','/smooth-clock.mjs', '/dialogue.mjs', '/dialogue-caption.mjs',
  '/dialogue-lines.mjs', '/dialogue.wav']);
const search = ['../', '../试播工具/'].map(path => new URL(path, root));
const find = name => search.map(path => new URL(name, path)).find(path => existsSync(path));
const relayFile = find('flv-relay.mjs');
if (!relayFile) throw new Error('找不到本机试播工具的 flv-relay.mjs');
const { FlvRelay } = await import(relayFile.href);
const ffmpegPath = () => {
  if(process.platform==='darwin'){
    const binary=new URL('../.mac-runtime/ffmpeg',root);
    if(!existsSync(binary))throw Error('请先双击「检查环境.command」准备 Mac 编码器。');
    return fileURLToPath(binary);
  }
  const path = find('relay-ffmpeg.exe');
  if (!path) throw new Error('找不到随附的 relay-ffmpeg.exe');
  return fileURLToPath(path);
};
const mime = {
  mjs: 'text/javascript; charset=utf-8', html: 'text/html; charset=utf-8', svg: 'image/svg+xml', png: 'image/png',
  wav: 'audio/wav', mp3: 'audio/mpeg',
};
const assetPath = /^\/(?:host-display|phone-stage|room|room-art|activities|activity-board|room-rides|room-hide|room-play|preview-audio|venues|venue-board|summer-art|winter-art|venue-music|background|bears|effects|field|game|nametags|paint|rides|score|sound|spiral)\.mjs$|^\/(?:audio\/(?:yi|er|go|halt|wake|rest)\.wav|audio\/running\.mp3|gifts\/(?:banana|beer|candy|emperor|flowers|heart|hug|love|lovehand|popper|rose|swan|tycoon|wand)\.svg|gifts\/water\.png)$/;
const mediaId = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const optionsForEncoder = [
  '-nostdin', '-hide_banner', '-loglevel', 'warning', '-probesize', '96k', '-analyzeduration', '250000',
  '-f', 'webm', '-i', 'pipe:0', '-map', '0:v:0', '-map', '0:a:0',
  '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency',
  '-pix_fmt', 'yuv420p', '-crf', '17', '-maxrate', '9500k', '-bufsize', '9500k',
  '-r', String(VIDEO_FPS), '-fps_mode', 'cfr', '-g', String(VIDEO_FPS), '-keyint_min', String(VIDEO_FPS),
  '-sc_threshold', '0', '-threads', '6',
  '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2',
  '-flvflags', 'no_duration_filesize', '-flush_packets', '1', '-f', 'flv', 'pipe:1',
];

function send(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
}

function reject(status, code) {
  return Object.assign(new Error(code), { httpStatus: status });
}

async function readBody(req, limit) {
  if (Number(req.headers['content-length']) > limit) {
    req.resume();
    throw reject(413, 'body_too_large');
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) {
      req.resume();
      throw reject(413, 'body_too_large');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJson(req) {
  if (req.headers['content-type']?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
    req.resume();
    throw reject(415, 'expected_json');
  }
  const bytes = await readBody(req, 8192);
  try { return JSON.parse(bytes); }
  catch { throw reject(400, 'invalid_json'); }
}

function requestUrl(req) {
  const port = req.socket.localPort;
  if (![host + ':' + port, 'localhost:' + port].includes(req.headers.host)) throw reject(403, 'loopback_only');
  const target = req.url;
  if (!/^\/(?!\/)/.test(target) || /[\\#]/.test(target)) throw reject(400, 'invalid_target');
  const url = new URL(target, 'http://' + req.headers.host);
  if (url.pathname !== target.split('?')[0]) throw reject(400, 'invalid_target');
  return url;
}

function requireLocalWriter(req, url) {
  if (req.method !== 'POST') throw reject(405, 'post_required');
  if (url.search || req.headers.origin || req.headers.referer || req.headers['sec-fetch-site']) {
    req.resume();
    throw reject(403, 'local_writer_only');
  }
}

function requireRenderer(req) {
  if (req.method !== 'POST') throw reject(405, 'post_required');
  const expected = 'http://' + req.headers.host;
  if (req.headers.origin !== expected || ![undefined, 'same-origin'].includes(req.headers['sec-fetch-site'])) {
    req.resume();
    throw reject(403, 'local_renderer_only');
  }
}

async function renderedPaint() {
  return readFile(new URL('paint.mjs',game),'utf8');
}

export function createStage({ clock, outputClock=Date.now, encoderFile, localPanel = false, preview=false, priorStats, upstream, commentaryOptions, readLikes, readerFactory, mirror=false, mirrorFetch, windowMode=false } = {}) {
  if(windowMode && (!localPanel || preview || mirror || upstream || process.platform!=='darwin'))
    throw Error('竖屏窗口仅供 Mac 正式本机舞台使用');
  if(mirror && (preview||localPanel||upstream))throw Error('镜像模式只能读取原舞台，不能启用试玩或第二个读屏程序');
  if(preview && (localPanel || upstream))throw Error('试玩与正式数据不能混用');
  const follower=mirror?createMirror(mirrorFetch,clock):null;
  const interactions = mirror?null:createInteractions(clock,priorStats,(cue,gift)=>narrator.cue(cue,gift),preview,true);
  const { game: team, summary } = interactions??{};
  const previewBeat=()=>{if(preview)interactions.heartbeatUpdate({connected:true});};
  let testId=0;
  previewBeat();
  const viewers = new Set();
  const desks = new Set();
  const relay = new FlvRelay();
  let encoder;
  let lastPacket = null;
  const likes=localPanel?likeSampler(team,readLikes):null;
  const emitting=()=>Boolean((windowMode || encoder) && outputFresh(lastPacket,outputClock()));
  const activeStage=()=>viewers.size>0&&(!localPanel||emitting());
  let session = '';
  let encoderWarning = '';
  let telemetry = {};
  let initialPacket = false;
  let clockTimer, encoderTimer;
  // Only a listening preview tab can start speech. No remote API, panel
  // reader or encoder is attached to the preview.
  const listening=new Set();
  let local;
  const trialVoice={
    async render(speaker,text){return local?.render(speaker,text)??null;},
    close(){listening.clear();local?.close();local=undefined;}
  };
  const narrator=mirror?null:new Commentary({...commentaryOptions,game:team,
    ...(preview?{api:{used:0},voice:trialVoice}:{}),
    connected:()=>team.host.ready && !team.host.mic && (preview?activeStage():emitting()) && summary().source.connected});
  if(preview)narrator.setMode('local');
  const director=mirror?null:createDirector({interactions,preview,localPanel,readerFactory,clock,
    output:()=>desks.size>0 && emitting(),clear:()=>narrator.clear()});

  function markOutput(){
    // A stalled event loop can deliver the next packet before the watchdog.
    // Inspect the old timestamp before replacing it. Never re-arm on receipt.
    director?.guard();
    lastPacket=outputClock();
  }

  function stopEncoder() {
    narrator?.setMode('off');
    if (encoder) {
      const job = encoder;
      encoder = undefined;
      job.stdin.destroy();
      if(job.pid>0)job.kill();
    }
    relay.reset();
    if(!preview)director?.guard();
    session = '';
    initialPacket = false;
  }

  function startEncoder(id) {
    const job = spawn(encoderFile ?? ffmpegPath(), optionsForEncoder, {
      windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
    });
    encoder = job;
    session = id;
    initialPacket = true;
    encoderWarning = '';
    job.stdin.on('error', error => { if (encoder === job) encoderWarning = error.message; });
    job.stderr.on('data', bytes => { if (encoder === job) encoderWarning = bytes.toString().trim().slice(-420); });
    job.stdout.on('data', bytes => { if (encoder === job) relay.push(bytes); });
    job.on('error', error => { if (encoder === job) encoderWarning = error.message; });
    job.on('close', code => {
      if (encoder !== job) return;
      encoder = undefined;
      if (code && !encoderWarning) encoderWarning = 'FFmpeg 退出，状态码 ' + code;
      stopEncoder();
    });
  }

  function frame(res) {
    if (!res.writableNeedDrain && !res.destroyed) {
      if(follower){
        const snapshot=follower.frame();
        if(snapshot)res.write('data: '+JSON.stringify(snapshot)+'\n\n');
        return;
      }
      director.guard();
      const {source,waiting}=summary();
      if(preview)source.preview=true;
      source.connected=source.connected && team.host.ready;
      // A replacement encoder can warm up against the real outgoing stage
      // while the original reader alone processes events. Never mix two teams.
      const incoming=upstream?.();
      res.write('data: ' + JSON.stringify(incoming?.frame ?? { ...team.snapshot(), source,waiting,
        votes:interactions.votes(),liveReplies:narrator.mode!=='off',commentary:narrator.frame() }) + '\n\n');
      if(!incoming?.frame)interactions.markFrame();
    }
  }

  async function writeMedia(req, res, url) {
    requireRenderer(req);
    const id = url.searchParams.get('id');
    if (!mediaId.test(id ?? '')) throw reject(400, 'invalid_session');
    if (url.pathname === '/stop') {
      if (id === session) stopEncoder();
      res.writeHead(204).end();
      return;
    }
    const bytes = await readBody(req, 6_000_000);
    const isHeader = bytes.length >= 4 && bytes.readUInt32BE(0) === 0x1a45dfa3;
    if (!encoder && isHeader) startEncoder(id);
    if (!encoder || id !== session || (isHeader && !initialPacket) || bytes.length === 0) {
      throw reject(409, 'encoder_session_conflict');
    }
    initialPacket = false;
    markOutput();
    const mode=url.searchParams.get('reply');
    if(narrator){
      narrator.setMode(mode==='ai' && localPanel?'ai':mode==='local'||mode==='ai'?'local':'off');
      narrator.voiceGap=url.searchParams.has('gap') ? Math.max(0,Number(url.searchParams.get('gap'))||0) : Infinity;
    }
    telemetry = {
      accepted: Math.max(0,parseInt(url.searchParams.get('accepted'),10)||0),
      spoken: Math.max(0,parseInt(url.searchParams.get('spoken'),10)||0),
      fps: Math.max(0, Math.min(60, Number(url.searchParams.get('fps')) || 0)),
      peak: Math.max(0, Math.min(1, Number(url.searchParams.get('peak')) || 0)),
    };
    await new Promise((resolve, fail) => encoder.stdin.write(bytes, error => error ? fail(error) : resolve()));
    res.writeHead(204).end();
  }

  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Content-Security-Policy', "frame-ancestors 'none'");
    try {
      const url = requestUrl(req);
      if(windowMode && ['/stage.flv','/stop','/frame','/scene'].includes(url.pathname))
        throw reject(403,'window_only');
      if(windowMode && url.pathname==='/window-meter'){
        requireRenderer(req);
        if(!req.headers['user-agent']?.includes('BearStage/1') || !viewers.size)throw reject(403,'player_required');
        const info=await readJson(req);
        if(!info || !['peak','fps','gap','accepted','spoken'].every(k=>Number.isFinite(info[k]) && info[k]>=0))
          throw reject(400,'invalid_meter');
        markOutput();
        narrator.setMode('local');
        narrator.voiceGap=Math.min(120,info.gap);
        telemetry={fps:Math.min(120,info.fps),peak:Math.min(1,info.peak),spoken:info.spoken,accepted:info.accepted};
        res.writeHead(204).end();
        return;
      }
      if(mirror && ['/event','/source','/scene','/room','/host'].includes(url.pathname)){
        req.resume();
        throw reject(403,'mirror_read_only');
      }
      if(url.pathname==='/host'){
        requireRenderer(req);
        const result=director.command(await readJson(req));
        return send(res,result.ok?200:409,result);
      }
      if(url.pathname==='/room'){
        requireRenderer(req);
        const cmd=await readJson(req);
        if(preview && cmd?.kind==='listen' && mediaId.test(cmd.tab) && typeof cmd.value==='boolean'){
          if(cmd.value){
            if(!viewers.size || (listening.size>=8 && !listening.has(cmd.tab)))return send(res,409,{ok:false});
            listening.add(cmd.tab);
            if(!local){local=new LocalVoice({timeoutMs:18000});local.warm();}
          }else{
            listening.delete(cmd.tab);
            if(!listening.size)trialVoice.close();
          }
          return send(res,200,{ok:true});
        }
        director.guard();
        if(!cmd || cmd.round!==team.round||cmd.phase!==team.phase)
          return send(res,409,{ok:false,reason:'stale'});
        if(!team.host.ready)return send(res,409,{ok:false,reason:'paused',room:team.roomInfo()});
        let result={ok:false};
        if(preview && team.lobby && (cmd.kind==='play'||cmd.kind==='switch')){
          const r=team.lobby,a=r.activity;
          if(cmd.serial!==a.serial)return send(res,409,{ok:false,reason:'activity_changed'});
          if(cmd.kind==='switch' && typeof cmd.value==='string' && Object.hasOwn(games,cmd.value)){
            team.activities.start(r,r.time,cmd.value);
            result={ok:true};
          }else if(cmd.kind==='play' && typeof cmd.value==='string' && Object.hasOwn(games[a.kind].choices,cmd.value)){
            const id=++testId,text=games[a.kind].choices[cmd.value];
            result=interactions.event({type:'chat',text,id,name:'试玩队员'+id}).body;
          }
        }else if(preview && cmd.kind==='like' && team.lobby)
          result=team.observeTotal((team.lastTotal??0)+500,cmd.round,'preview');
        else if(!preview && cmd.kind==='total' && team.lobby && activeStage() && team.lobby.likeSource!=='studio')
          result=team.observeTotal(cmd.value,cmd.round,'manual');
        else if(preview && cmd.kind==='photo' && team.phase==='race')result=team.dispatch({type:'event',value:'photo'});
        else if(preview && team.lobby && venues.some(v=>v.key===cmd.kind)){
          // One demo voter per desk. Changing the course replaces this vote.
          const v=venues.find(v=>v.key===cmd.kind);
          result=interactions.event({type:'chat',name:'试玩选场',uid:'desk',text:v.short,id:++testId}).body;
        }else if(preview && team.phase==='race' && ['sun','snowfall','rain'].includes(cmd.kind)){
          const id=++testId,text={sun:'晴天',snowfall:'下雪',rain:'下雨'}[cmd.kind];
          result=interactions.event({type:'chat',name:'天气投票'+id,text,id}).body;
        }else if(preview && ['jump','heart','hello','glasses'].includes(cmd.kind)){
          const id=++testId;
          const item=cmd.kind==='heart'||cmd.kind==='glasses'?{type:'gift',gift:cmd.kind==='heart'?'小心心':'墨镜'}:
            {type:'chat',text:{jump:'小熊跳一下',hello:'你好'}[cmd.kind]};
          result=director.event({...item,id,name:'试玩队员'+id}).body;
        }
        return send(res,result.ok?200:409,{...result,room:team.roomInfo()});
      }
      if(preview && ['/source','/event','/frame','/stop','/scene','/stage.flv'].includes(url.pathname))throw reject(403,'preview_only');
      if (['/event', '/source'].includes(url.pathname)) {
        if (localPanel) throw reject(403, 'reader_pipe_only');
        requireLocalWriter(req, url);
        const value = await readJson(req);
        const result = url.pathname === '/event' ? director.event(value) : director.heartbeatUpdate(value);
        return send(res, result.status, result.body);
      }
      if (['/frame', '/stop'].includes(url.pathname)) return await writeMedia(req, res, url);
      if(url.pathname==='/scene'){
        requireRenderer(req);
        req.resume();
        if(!session || url.searchParams.get('id')!==session)throw reject(403,'renderer_required');
        return send(res,200,{ok:narrator.cue({topic:'scene'})});
      }
      if (!['GET', 'HEAD'].includes(req.method)) throw reject(405, 'get_required');
      if (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host) throw reject(403, 'cross_origin');
      if (req.headers['sec-fetch-site'] === 'cross-site') throw reject(403, 'cross_origin');
      if(url.pathname==='/commentary.wav'){
        const seq=url.searchParams.get('seq');
        const wav=follower?await follower.audio(seq):narrator.audio(seq);
        if(!wav)throw reject(404,'expired');
        res.writeHead(200,{'Content-Type':'audio/wav','Content-Length':wav.length});
        return res.end(req.method==='HEAD'?undefined:wav);
      }
      if (url.search) throw reject(404, 'unknown_resource');
      if (url.pathname === '/status') {
        director?.guard();
        const gameStatus=follower?follower.status():{...summary(), ...upstream?.()?.status,
          commentary:narrator.info(),votes:interactions.votes()};
        return send(res, 200, {
          app: 'yierbubu-message-stage', release:releaseId, preview, mirror, director:director?.status(), ...gameStatus, ...relay.status(), ...telemetry,
          ...(windowMode?{windowMode:true,windowReady:emitting()}:{}),
          ageMs: lastPacket===null ? null : outputClock() - lastPacket, encoder: encoder?.pid ?? null, encoderWarning,
        });
      }
      if (url.pathname === '/stage.flv') {
        if (relay.status().clients >= 8 && req.method !== 'HEAD') throw reject(503, 'too_many_clients');
        return relay.attach(req, res);
      }
      if (url.pathname === '/events') {
        if (req.method === 'HEAD') return res.writeHead(200, { 'Content-Type': 'text/event-stream' }).end();
        if (viewers.size >= 8) throw reject(503, 'too_many_clients');
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
        res.flushHeaders();
        viewers.add(res);
        if(!windowMode||!req.headers['user-agent']?.includes('BearStage/1'))desks.add(res);
      res.once('close', () => {
        const player=windowMode&&!desks.has(res);
        desks.delete(res);viewers.delete(res);
        if(player&&desks.size===viewers.size)lastPacket=null;
        director?.guard();
        if(preview && !viewers.size)trialVoice.close();
      });
        frame(res);
        return;
      }
      const player = windowMode && url.pathname==='/window.html' && req.headers['user-agent']?.includes('BearStage/1');
      const home = player || url.pathname === '/';
      const stageFile = stageFiles.has(url.pathname);
      if (!home && !stageFile && !assetPath.test(url.pathname)) throw reject(404, 'unknown_resource');
      const file = home ? new URL('stage-feed.html', root) : new URL(url.pathname.slice(1), stageFile ? root : url.pathname.startsWith('/audio/') ? audioAssets : game);
      const kind = file.pathname.split('.').at(-1);
      let body = await readFile(file);
      if(home && process.platform==='darwin'){
        body=body.toString('utf8').replace('<html lang="zh">',player?'<html lang="zh" data-mac data-window>':'<html lang="zh" data-mac>')
          .replace('<option value="local">','<option value="local" selected>');
      }
      res.writeHead(200, { 'Content-Type': mime[kind], 'Content-Length': Buffer.byteLength(body) });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch (error) {
      if (res.headersSent) return res.destroy();
      if (!error.httpStatus) console.error('[message-stage]', error.message);
      send(res, error.httpStatus ?? 500, { ok: false, error: error.httpStatus ? error.message : 'local_service_error' });
    }
  });
  server.requestTimeout = 15_000;
  server.once('listening', () => {
    if(follower)void follower.start();
    let previous = performance.now(), ticks = 0;
    clockTimer = setInterval(() => {
      if(follower){
        for(const viewer of viewers)frame(viewer);
        return;
      }
      const current = performance.now();
      if(ticks%40===0)director.refresh();
      director.guard();
      const active=activeStage();
      likes?.update(active && director.pollLikes(),current);
      // A transport recovery alone must never resume a hosted round.
      if(active)team.tick(Math.min(.25,(current-previous)/1000));
      narrator.tick();
      previous = current;
      // Snapshot the exact instant advanced by the game, never a stale tick
      // from a second, independently drifting interval.
      if (++ticks % 2 === 0) for (const viewer of viewers) frame(viewer);
    }, mirror?100:50);
    encoderTimer = setInterval(() => { if (encoder && lastPacket!==null && outputClock() - lastPacket > encoderTimeout) stopEncoder(); }, 2000);
  });

  function stop() {
    director?.close();
    likes?.close();
    [clockTimer, encoderTimer].forEach(clearInterval);
    stopEncoder();
    narrator?.close();
    follower?.close();
    for (const viewer of viewers) viewer.end();
    const closed = new Promise(resolve => server.close(resolve));
    server.closeAllConnections();
    return closed;
  }

  return { server, stop, interactions };
}

export async function check() {
  const { stdout } = await promisify(execFile)(ffmpegPath(), ['-hide_banner', '-encoders'], {
    timeout: 5000, windowsHide: true,
  });
  if (!/\blibx264\b/.test(stdout) || !/\baac\b/.test(stdout)) throw new Error('FFmpeg 缺少 H.264 或 AAC 编码器');
  await Promise.all([
    renderedPaint(),
    readFile(new URL('phone-stage.mjs',game)),
    readFile(new URL('stage-feed.html', root)),
    ...[...stageFiles].map(path => readFile(new URL(path.slice(1), root))),
    ...['audio/yi.wav', 'audio/er.wav', 'audio/go.wav', 'audio/halt.wav', 'audio/wake.wav', 'audio/rest.wav','audio/running.mp3']
      .map(path => readFile(new URL(path, audioAssets))),
    ...['activities.mjs','activity-board.mjs','room-rides.mjs','room-play.mjs','room-hide.mjs','preview-audio.mjs','venues.mjs','venue-board.mjs','summer-art.mjs','winter-art.mjs','venue-music.mjs','room.mjs','room-art.mjs','game.mjs','field.mjs','effects.mjs','spiral.mjs','rides.mjs','bears.mjs','nametags.mjs','sound.mjs','background.mjs','score.mjs',
      ...['heart','beer','candy','rose','popper','love','lovehand','swan','flowers','emperor','tycoon','banana'].map(i=>'gifts/'+i+'.svg'),'gifts/water.png']
      .map(path=>readFile(new URL(path,game))),
  ]);
  console.log('消息舞台自检通过 · 原版声画资源、FLV 中继、H.264/AAC 可用');
}

async function main() {
  if (process.argv.includes('--check')) return check();
  const port = Number(process.env.MESSAGE_STAGE_PORT ?? defaultPort);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('MESSAGE_STAGE_PORT 需要是可用的本机端口');
  const stage = createStage({ encoderFile: ffmpegPath() });
  await new Promise((resolve, fail) => {
    stage.server.once('error', fail);
    stage.server.listen(port, host, () => {
      stage.server.off('error', fail);
      resolve();
    });
  });
  console.log('本机消息互动舞台 http://' + host + ':' + stage.server.address().port + '/');
  console.log('FLV 视频源 http://' + host + ':' + stage.server.address().port + '/stage.flv');
  process.once('SIGINT', () => void stage.stop());
  process.once('SIGTERM', () => void stage.stop());
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
