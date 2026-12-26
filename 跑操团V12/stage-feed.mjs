import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import {createInterface} from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import {giftImages} from './gameplay/gifts.mjs';
import {LIMIT} from './gameplay/game.mjs';
import { createInteractions } from './events.mjs';
import {LocalVoice} from './local-voice.mjs';
import { Commentary } from './commentary.mjs';
import { VIDEO_FPS, outputFresh, nativeGraceMs, pipeGraceMs } from './smooth-clock.mjs';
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
// Only expose this finite list. Startup checks exactly the same files
// that the stage may serve, including modules imported by the browser.
const assets=new Map();
function expose(base,paths){
  for(const path of paths)assets.set('/'+path,new URL(path,base));
}
expose(root,['host-desk.mjs','smooth-clock.mjs','stage-stream.mjs','dialogue.mjs','dialogue-caption.mjs']);
expose(audioAssets,['audio/running.mp3']);
expose(game,[
  ...['host-display','coach','coach-cues','phone-stage','preview-audio','venues','summer-art','winter-art',
    'background','bears','beijing-clock','camp-effects','effects','field','game','gifts','nametags','paint','rides','score',
    'race-album','race-course','race-effects','gift-arrival','sound','team-camera','track-hud'].map(name=>name+'.mjs'),
  ...Object.values(giftImages),
]);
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
// One returning preview viewer per gift. The regular join logic balances
// both lanes, and these names also work with the desk's cheer commands.
const trialGifts=new Map([
  ['glasses',{name:'小金',gift:'墨镜'}],
  ['tycoon',{name:'星星',gift:'闪耀星辰'}],
  ['rose',{name:'莓莓',gift:'玫瑰'}],
  ['water',{name:'阿浪',gift:'抖音'}],
  ['popper',{name:'小芽',gift:'鲜花'}],
  ['magic',{name:'小桃',gift:'爱你呦'}],
]);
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

export function createStage({ clock, outputClock=()=>performance.now(), onHealth, encoderFile, localPanel = false, preview=false, priorStats, upstream, commentaryOptions, readerFactory, mirror=false, mirrorFetch, windowMode=false } = {}) {
  if(windowMode && (!localPanel || preview || mirror || upstream || process.platform!=='darwin'))
    throw Error('竖屏窗口仅供 Mac 正式本机舞台使用');
  if(mirror && (preview||localPanel||upstream))throw Error('镜像模式只能读取原舞台，不能启用试玩或第二个读屏程序');
  if(preview && (localPanel || upstream))throw Error('试玩与正式数据不能混用');
  const follower=mirror?createMirror(mirrorFetch,clock):null;
  const interactions = mirror?null:createInteractions(clock,priorStats,(...args)=>narrator.cue(...args),preview,
    localPanel?(...args)=>narrator.single(...args):undefined);
  const { game: team, summary } = interactions??{};
  const previewBeat=()=>{if(preview)interactions.heartbeatUpdate({connected:true});};
  let testId=0;
  previewBeat();
  const viewers = new Set();
  const desks = new Set();
  const relay = new FlvRelay();
  let encoder;
  let lastPacket = null;
  let lastEncoded = null;
  const emitting=()=>{
    const now=outputClock();
    return outputFresh(lastPacket,now) && (windowMode || !!encoder && outputFresh(lastEncoded,now));
  };
  // The native window paints separately from its status upload. A late
  // upload can suspend intake without destroying an otherwise live race.
  let direct=null,deskLostAt=null,pipeClosed=false;
  const directReady=()=>!!direct && viewers.has(direct);
  // A brief desk reload may keep an existing session alive. It must never
  // authorize starting a game, or reopening one after a manual pause.
  const deskActive=()=>desks.size>0 || (directReady() && team.host.ready &&
    deskLostAt!==null && outputFreshWithin(deskLostAt,pipeGraceMs));
  function outputFreshWithin(at,limit){
    const age=outputClock()-at;
    return at!==null && age>=0 && age<limit;
  }
  const windowGraceMs=()=>directReady()?pipeGraceMs:nativeGraceMs;
  const windowGrace=()=>{
    if(!windowMode || !deskActive() || viewers.size<=desks.size || pipeClosed)return false;
    return outputFreshWithin(lastPacket,windowGraceMs());
  };
  const outputIssue=()=>pipeClosed?'window_closed':!deskActive()?'desk':windowMode?'window_stale':'output';
  const hasMedia=()=>emitting()||windowGrace();
  const activeStage=()=>viewers.size>0&&(!localPanel||hasMedia());
  let session = '';
  let encoderWarning = '';
  let telemetry = {};
  let initialPacket = false;
  // Keep the desk's choice across reloads, independently of a paused or
  // disconnected session. Preview and external input never get cloud chat.
  let replyPreference=localPanel?'chat':'local';
  let muted=false;
  let clockTimer, encoderTimer;
  // Only a listening preview tab can start speech. No remote API, panel
  // reader or encoder is attached to the preview.
  const listening=new Set();
  let local;
  const trialVoice={
    get enabled(){return !!local;},
    async render(speaker,text,options){return local?.render(speaker,text,options)??null;},
    close(){listening.clear();local?.close();local=undefined;}
  };
  const narrator=mirror?null:new Commentary({...commentaryOptions,game:team,
    ...(preview?{api:{used:0},voice:trialVoice}:{}),
    connected:()=>team.host.ready && (preview?activeStage():hasMedia())});
  if(preview)narrator.setMode('local');
  const director=mirror?null:createDirector({interactions,preview,localPanel,readerFactory,clock,
    windowGrace,outputIssue,onHealth,healthClock:outputClock,
    output:()=>deskActive() && emitting(),clear:()=>localPanel?narrator.setMode('off'):narrator.clear()});

  function updateSpeech(){
    if(!localPanel)return;
    const active=!muted && team.host.ready && deskActive() && hasMedia();
    narrator.setMode(active?replyPreference:'off');
  }

  function markOutput(){
    // A stalled event loop can deliver the next packet before the watchdog.
    // Inspect the old timestamp before replacing it. Never re-arm on receipt.
    director?.guard();
    lastPacket=outputClock();
  }

  function acceptMeter(info){
    if(!info || !['peak','fps','gap','accepted','spoken'].every(k=>Number.isFinite(info[k]) && info[k]>=0))
      return false;
    markOutput();
    updateSpeech();
    narrator.voiceGap=Math.min(120,info.gap);
    telemetry={fps:Math.min(120,info.fps),peak:Math.min(1,info.peak),spoken:info.spoken,accepted:info.accepted,
      ...(Number.isSafeInteger(info.presenterSpoken)&&info.presenterSpoken>=0&&info.presenterSpoken<=info.spoken?
        {presenterSpoken:info.presenterSpoken}:{})};
    return true;
  }
  function acceptProgress(record){
    if(!Number.isSafeInteger(record?.seq)||record.seq<1||
       !Number.isFinite(record.seconds)||record.seconds<=0||record.seconds>16.05||
       Object.keys(record).length!==2)return false;
    narrator.progress(record.seq,record.seconds);
    return true;
  }

  // Only mac-window.mjs owns these streams. No HTTP client can use them to
  // impersonate an active renderer. Desk controls stay on the loopback server.
  function attachWindow(child){
    if(!windowMode || direct)throw Error('invalid_window');
    const {stdin:pipe,stdout}=child;
    const messages=createInterface({input:stdout,crlfDelay:Infinity});
    const close=()=>{
      if(direct!==player)return;
      pipeClosed=true;
      direct=null;
      viewers.delete(player);
      messages.close();
      lastPacket=null;
      director.guard();
      if(!pipe.destroyed)pipe.end();
    };
    let lastAudio;
    const player={
      get writableNeedDrain(){return pipe.writableNeedDrain;},
      get destroyed(){return pipe.destroyed||pipe.writableEnded;},
      write(snapshot){
        const line=snapshot.commentary;
        if(line?.hasAudio && line.seq!==lastAudio){
          const bytes=narrator.audio(String(line.seq));
          if(bytes){
            lastAudio=line.seq;
            snapshot.voiceData=Buffer.from(bytes).toString('base64');
          }
        }
        pipe.write(JSON.stringify(snapshot)+'\n');
      },
      end:close
    };
    pipeClosed=false;
    direct=player;
    pipe.on('error',close);
    stdout.on('error',close);
    messages.once('close',close);
    child.once('close',close);
    messages.on('line',line=>{
      if(direct!==player||line.length>1024)return;
      let msg;
      try{msg=JSON.parse(line);}catch{return;}
      if(msg?.type==='ready'){
        lastAudio=undefined;
        viewers.add(player);
        frame(player);
      }else if(viewers.has(player)){
        if(msg?.type==='meter')acceptMeter(msg.data);
        if(msg?.type==='speech')acceptProgress(msg.data);
      }
    });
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
    lastEncoded=null;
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
    job.stdout.on('data', bytes => {
      if(encoder!==job)return;
      const before=relay.videoTimestamp;
      relay.push(bytes);
      if(relay.videoTimestamp===null){lastEncoded=null;return;}
      if(before===relay.videoTimestamp)return;
      const now=outputClock();
      // Inspect the previous gap first. A recovered encoder cannot silently
      // re-enable interactions after a freeze.
      if(!outputFresh(lastEncoded,now))director?.guard();
      lastEncoded=now;
    });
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
      if(director.reconnecting()){
        source.connected=false;
        source.reconnecting=true;
      }else source.connected=source.connected && team.host.ready;
      // A replacement encoder can warm up against the real outgoing stage
      // while the original reader alone processes events. Never mix two teams.
      const incoming=upstream?.();
      const snapshot=incoming?.frame ?? { ...team.snapshot(), source,waiting,
        ...(windowMode?{singleChat:narrator.mode==='chat'}:{}),
        liveReplies:narrator.mode!=='off',commentary:narrator.frame() };
      if(res===direct)direct.write(snapshot);
      else res.write('data: ' + JSON.stringify(snapshot) + '\n\n');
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
      const cloud=mode==='chat'||mode==='ai';
      if(localPanel){
        replyPreference=cloud||mode==='local'?mode:'off';
        muted=url.searchParams.get('muted')==='1';
        updateSpeech();
      }else narrator.setMode(mode==='local'||cloud?'local':'off');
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
      if(url.pathname==='/speech-progress'){
        requireRenderer(req);
        if(mirror || upstream?.()?.frame || url.search)throw reject(403,'no_local_playback');
        if(windowMode && !req.headers['user-agent']?.includes('BearStage/1'))throw reject(403,'player_required');
        const record=await readJson(req);
        if(direct || !acceptProgress(record))throw reject(400,'invalid_playback');
        res.writeHead(204).end();
        return;
      }
      if(windowMode && url.pathname==='/window-reply'){
        requireRenderer(req);
        if(!desks.size || req.headers['user-agent']?.includes('BearStage/1'))throw reject(403,'desk_required');
        const {mode}=await readJson(req)??{};
        if(!['local','chat','off'].includes(mode))throw reject(400,'invalid_mode');
        replyPreference=mode;
        updateSpeech();
        return send(res,200,{ok:true,mode});
      }
      if(windowMode && url.pathname==='/window-meter'){
        requireRenderer(req);
        if(!req.headers['user-agent']?.includes('BearStage/1') || !viewers.size)throw reject(403,'player_required');
        const info=await readJson(req);
        if(direct || !acceptMeter(info))throw reject(400,'invalid_meter');
        res.writeHead(204).end();
        return;
      }
      if(mirror && ['/event','/source','/scene','/room','/host'].includes(url.pathname)){
        req.resume();
        throw reject(403,'mirror_read_only');
      }
      if(url.pathname==='/host'){
        requireRenderer(req);
        const result=await director.command(await readJson(req));
        updateSpeech();
        return send(res,result.ok?200:409,result);
      }
      if(url.pathname==='/room'){
        requireRenderer(req);
        const cmd=await readJson(req);
        if(preview && cmd?.kind==='listen' && mediaId.test(cmd.tab) && typeof cmd.value==='boolean'){
          if(cmd.value){
            if(!viewers.size || (listening.size>=8 && !listening.has(cmd.tab)))return send(res,409,{ok:false});
            listening.add(cmd.tab);
            if(!local){narrator.clear();local=new LocalVoice({timeoutMs:18000});narrator.warm();}
          }else{
            listening.delete(cmd.tab);
            if(!listening.size){narrator.clear();trialVoice.close();}
          }
          return send(res,200,{ok:true});
        }
        director.guard();
        if(!cmd || cmd.round!==team.round||cmd.phase!==team.phase)
          return send(res,409,{ok:false,reason:'stale'});
        if(!team.host.ready)return send(res,409,{ok:false,reason:'paused',room:team.roomInfo()});
        let result={ok:false};
        if(preview && cmd.kind==='photo' && team.phase==='race')result=team.dispatch({type:'event',value:'photo'});
        else if(preview && cmd.kind==='campPair' && !team.photo && team.host.gifts &&
            team.players.length<=LIMIT-2 && team.nextInfo().giftWindow!=='next'){
          // Each supporter and their gift share an identity. Use the same
          // event path as the panel, never inject scores into the renderer.
          for(const [prefix,text] of [['甜桃','一二加油'],['栗子','布布加油']]){
            const name=prefix+(++testId);
            result=director.event({type:'chat',name,text,id:testId}).body;
            if(!result.ok)break;
            result=director.event({type:'gift',name,gift:'小心心',id:++testId}).body;
            if(!result.ok)break;
          }
        }
        else if(preview && cmd.kind==='sameQuestion' && !team.photo){
          // Send three independent comments through the ordinary rules.
          // The preview never injects a prewritten combined answer.
          for(const [name,text] of [['小禾','怎么进入？'],['小松','我关注了为什么没有我'],['小团子','怎么进队']]){
            result=director.event({type:'chat',name,text,id:++testId}).body;
            if(!result.ok)break;
          }
        }
        else if(preview && !team.photo && trialGifts.has(cmd.kind)){
          const {name,gift}=trialGifts.get(cmd.kind);
          result=director.event({type:'gift',name,gift,id:++testId}).body;
          if(result.ok && !result.action?.queued){
            const runner=team.players.find(p=>p.name===name);
            if(runner)result.trialRunner={name,camp:runner.camp};
          }
        }
        else if(preview && ['jump','heart','hello','generic'].includes(cmd.kind)){
          const id=++testId;
          const gift={heart:'小心心',generic:'纸飞机'}[cmd.kind];
          const item=gift?{type:'gift',gift}:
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
          commentary:narrator.info()};
        return send(res, 200, {
          app: 'yierbubu-message-stage', release:releaseId, preview, mirror, director:director?.status(), ...gameStatus, ...relay.status(), ...telemetry,
          ...(localPanel?{replyPreference}:{}),
          ...(windowMode?{windowMode:true,windowReady:emitting(),windowGraceMs:windowGraceMs(),windowPipe:directReady()} : {}),
          ...(!windowMode&&!preview?{encodedAgeMs:lastEncoded===null?null:outputClock()-lastEncoded}:{}),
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
        if(!windowMode||!req.headers['user-agent']?.includes('BearStage/1')){
          if(deskLostAt!==null){
            // A returning connection can arrive before the timer fires.
            // Check the *old* gap before granting a new controller lease.
            director.guard();
            director.deskChange(true,outputClock()-deskLostAt);
            deskLostAt=null;
          }
          desks.add(res);
          // Load only the offline worker while the host sets up the panel.
          // Speech and model requests remain gated on a live, connected desk.
          if(localPanel && desks.size===1 && !muted && replyPreference!=='off')
            narrator.warm();
        }
      res.once('close', () => {
        const player=windowMode&&!desks.has(res);
        desks.delete(res);viewers.delete(res);
        if(player&&desks.size===viewers.size)lastPacket=null;
        if(!player && !desks.size && directReady() && team.host.ready){
          deskLostAt=outputClock();
          director.deskChange(false);
        }
        director?.guard();
        if(preview && !viewers.size){narrator.clear();trialVoice.close();}
      });
        frame(res);
        return;
      }
      const player = windowMode && url.pathname==='/window.html' && req.headers['user-agent']?.includes('BearStage/1');
      const home = player || url.pathname === '/';
      const file = home ? new URL('stage-feed.html',root) : assets.get(url.pathname);
      if (!file) throw reject(404, 'unknown_resource');
      const kind = file.pathname.split('.').at(-1);
      let body = await readFile(file);
      if(home){
        body=body.toString('utf8').replace('<option value="'+replyPreference+'">','<option value="'+replyPreference+'" selected>');
        if(process.platform==='darwin')body=body.replace('<html lang="zh">',player?'<html lang="zh" data-mac data-window>':'<html lang="zh" data-mac>');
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
  // The desk polls every 1.5s. Allow a stalled loopback socket to drain
  // before expiring its HTTP keep-alive, without extending media freshness.
  if(windowMode)server.keepAliveTimeout=15_000;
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
      // Output recovery alone must never resume a hosted round.
      const dt=Math.min(.25,(current-previous)/1000);
      if(active)team.tick(dt);
      narrator.tick();
      if(active){
        const quiet=!narrator.busy && narrator.mode!=='off';
        team.activities.advance(team,dt,quiet);
        narrator.guide();
      }
      previous = current;
      // Snapshot the exact instant advanced by the game, never a stale tick
      // from a second, independently drifting interval.
      if (++ticks % 2 === 0) for (const viewer of viewers) frame(viewer);
    }, mirror?100:50);
    encoderTimer = setInterval(() => { if (encoder && lastPacket!==null && outputClock() - lastPacket > encoderTimeout) stopEncoder(); }, 2000);
  });

  function stop() {
    director?.close();
    [clockTimer, encoderTimer].forEach(clearInterval);
    stopEncoder();
    narrator?.close();
    follower?.close();
    for (const viewer of viewers) viewer.end();
    const closed = new Promise(resolve => server.close(resolve));
    server.closeAllConnections();
    return closed;
  }

  return { server, stop, interactions, attachWindow };
}

export async function check() {
  const { stdout } = await promisify(execFile)(ffmpegPath(), ['-hide_banner', '-encoders'], {
    timeout: 5000, windowsHide: true,
  });
  if (!/\blibx264\b/.test(stdout) || !/\baac\b/.test(stdout)) throw new Error('FFmpeg 缺少 H.264 或 AAC 编码器');
  await Promise.all([
    readFile(new URL('stage-feed.html',root)),
    ...Array.from(assets.values(),file=>readFile(file)),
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
