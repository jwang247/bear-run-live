import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stageMedia} from './game.mjs';
import {Script} from 'node:vm';
import {setImmediate as flush} from 'node:timers/promises';
import {Dialogue,reportSpeech,formatShares} from './dialogue.mjs';
import {captionLabel} from './dialogue-caption.mjs';
import {menu} from './gameplay/track-hud.mjs';
import {previewAudio} from './gameplay/preview-audio.mjs';
import {LobbyGame} from './lobby.mjs';

const link={connect(node){return node},disconnect(){}};
const gain=()=>({setValueAtTime(){},setTargetAtTime(){},cancelScheduledValues(){}});
class AudioClock {
  currentTime=10;
  state='running';
  destination={};
  createGain(){return {...link,gain:gain()}}
  createBufferSource(){return {...link,playbackRate:gain(),start(at){this.at=at},stop(){}}}
  createBuffer(_,length,rate){return {duration:length/rate,getChannelData:()=>new Float32Array(length)}}
  createDynamicsCompressor(){return {...link,threshold:{},knee:{},ratio:{},attack:{},release:{}}}
  async decodeAudioData(url){return {duration:url.includes('.mp3')?780:2.5}}
  async resume(){}
  async close(){this.state='closed'}
}
const fixed={seq:1,speaker:'主持人',kind:'local',presenter:true,text:'跟着队伍出发啦！',hasAudio:true,duet:true};
const dynamic={...fixed,seq:2,dynamicPresenter:true,duet:false,text:'小树，欢迎来操场！'};
const bear={seq:3,speaker:'一二',kind:'local',text:'来啦！',hasAudio:true};
const clip={duration:2.5};
const scene={source:{connected:true},host:{ready:true},distance:0,players:[],elapsed:30};
function fixture(){
  const ctx=new AudioClock(),reports=[];
  const d=new Dialogue({ctx,channels:{voice:{}},bed:ctx.createGain(),mode:'run'},
    (seq,seconds)=>reports.push([seq,+seconds.toFixed(3)]));
  const update=()=>d.update(scene,ctx.currentTime);
  update();
  return {ctx,reports,d,update};
}

test('动态主持能回答、致谢和接话，旧版仍只接受固定串场',()=>{
  const {ctx,d,update}=fixture();
  for(const item of [fixed,dynamic,{...dynamic,kind:'ai'},{...dynamic,thanks:true},{...dynamic,duet:true}]){
    assert.equal(d.offerLive({...item,buffer:clip}),true);
    ctx.currentTime+=.1;
    assert.equal(d.caption().speaker,'主持人');
    assert.equal(captionLabel(d.caption()),'');
    assert.equal(d.offerLive({...bear,buffer:clip}),false);
    ctx.currentTime+=clip.duration;
    update();
  }
  for(const patch of [{dynamicPresenter:false},{presenter:false},{kind:'unknown'},
    {buffer:null},{buffer:{duration:Infinity}},{speaker:'观众'},{text:'长'.repeat(49)}]){
    assert.equal(d.offerLive({...dynamic,buffer:clip,...patch}),false);
  }
});

test('语音进度只算音频时钟累计秒数，跳过预留时间、纯字幕和重复的播放结束事件',()=>{
  const {ctx,reports,d,update}=fixture();
  d.offerLive({...dynamic,buffer:clip});
  const {source,at}=d.active;
  ctx.currentTime=at-.01;
  update();
  assert.deepEqual(reports,[]);
  for(const offset of [1.1,1.1,1.2,2.2]){ctx.currentTime=at+offset;update()}
  ctx.currentTime=at+2.6;
  source.onended();
  update();
  assert.deepEqual(reports,[[2,1.1],[2,2.2],[2,2.5]]);
  d.offerLive({...bear,buffer:null});
  ctx.currentTime+=1;
  update();
  assert.equal(reports.length,3);
  d.offerLive({...bear,buffer:clip});
  ctx.currentTime+=.4;
  d.setVolume(0);
  assert.deepEqual(reports.at(-1),[3,.35]);
  d.reset();
  assert.equal(reports.length,4);
});

test('独立竖屏播放器保留服务端语句编号，控制台不重复播放或计时',async()=>{
  const page=readFileSync(new URL('./stage-feed.html',import.meta.url),'utf8');
  const handler=page.match(/^async function receiveLine\([^)]*\)[\s\S]*?^}/m)[0];
  const {ctx,d,reports}=fixture();
  const line={...dynamic,seq:781,kind:'ai'};
  const requests=[];
  const env={stageMedia,ctx,performance,AbortSignal,atob,raceLink:null,received:10,state:{...scene,commentary:line},
    recorder:null,nativeWindow:false,frameClock:{},sound:{dialogue:d},outputFresh:()=>true,
    acceptsReply:()=>true,lastSeq:0,epoch:0,spoken:0,accepted:0,presenterSpoken:0,
    async fetch(url){requests.push(url);return {ok:true,arrayBuffer:async()=>url}}};
  const receive=new Script(handler+'\nreceiveLine').runInNewContext(env);
  await receive(line);
  assert.deepEqual(requests,[]);
  env.nativeWindow=true;
  env.state.source={connected:false,reconnecting:true};
  await receive(line);
  await receive(line);
  ctx.currentTime+=3;
  d.active.source.onended();
  assert.deepEqual(requests,['/commentary.wav?seq=781']);
  assert.deepEqual(reports,[[781,clip.duration]]);
  assert.equal(env.presenterSpoken,1);
  // The Mac pipe sends audio on the first frame only. Repeated snapshots
  // cannot replay the same line, and no local HTTP round trip is needed.
  d.update(scene,ctx.currentTime);
  env.raceLink={};
  const next=env.state.commentary={...line,seq:782};
  let decoded;
  ctx.decodeAudioData=async bytes=>{decoded=Array.from(new Uint8Array(bytes));return clip;};
  await receive(next,'AQID');
  await receive(next);
  ctx.currentTime+=3;
  d.active.source.onended();
  assert.deepEqual(decoded,[1,2,3]);
  assert.deepEqual(requests,['/commentary.wav?seq=781']);
  assert.deepEqual(reports,[[781,clip.duration],[782,clip.duration]]);
  assert.equal(env.presenterSpoken,2);
});

test('试听页仅回传实际播出的序号和累计秒数，断线立即结算，旧音频不再播放',async t=>{
  const ctx=new AudioClock(),reports=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    if(url==='/speech-progress'){
      reports.push({mode:options.mode,method:options.method,body:JSON.parse(options.body)});
      throw Error('暂时未连接');
    }
    return {ok:true,arrayBuffer:async()=>url};
  });
  const before=globalThis.AudioContext;
  globalThis.AudioContext=class{constructor(){return ctx}};
  t.after(()=>{if(before)globalThis.AudioContext=before;else delete globalThis.AudioContext});
  const button={hidden:false,setAttribute(){},addEventListener(k,fn){this[k]=fn}};
  const trial=previewAudio(button,()=>{},null,reportSpeech);
  t.after(()=>trial.stop());
  const g=new LobbyGame({preview:true});
  const state={...g.snapshot(),source:{connected:true,preview:true},commentary:{...dynamic,room:true}};
  trial.update(state);
  assert.equal(reports.length,0);
  await button.click();
  await flush();
  ctx.currentTime+=.55;
  trial.update(state);
  assert.equal(trial.caption().text,dynamic.text);
  trial.interrupt();
  trial.update(state);
  ctx.currentTime+=1;
  trial.stop();
  assert.deepEqual(reports,[{mode:'same-origin',method:'POST',body:{seq:2,seconds:.5}}]);
});

test('试听从跑操切到合影能听到实时战报，下一次热身不重播',async t=>{
  const ctx=new AudioClock(),fetched=[];
  t.mock.method(globalThis,'fetch',async url=>{
    if(url.startsWith('/commentary'))fetched.push(url);
    return {ok:true,arrayBuffer:async()=>url};
  });
  const before=globalThis.AudioContext;
  globalThis.AudioContext=class{constructor(){return ctx}};
  t.after(()=>{if(before)globalThis.AudioContext=before;else delete globalThis.AudioContext;});
  const button={hidden:false,setAttribute(){},addEventListener(k,fn){this[k]=fn}};
  const trial=previewAudio(button);
  t.after(()=>trial.stop());
  const g=new LobbyGame({preview:true});
  const update=commentary=>trial.update({...g.snapshot(),source:{connected:true,preview:true},commentary});
  g.tick(g.lobby.remaining);
  g.tick(g.remaining-.1);
  update();
  await button.click();
  await flush();
  ctx.currentTime+=.1;
  g.tick(g.remaining);
  update();
  assert.equal(g.phase,'photo');
  const finish={...dynamic,photo:true,duet:true,text:'两队同时冲线！'};
  for(let i=0;i<8;i++){ctx.currentTime+=.1;g.tick(.1);update(i===7?finish:undefined);}
  await flush();
  ctx.currentTime+=.15;
  g.tick(.15);update(finish);
  assert.equal(trial.caption()?.text,finish.text);
  assert.equal(trial.caption()?.photo,true);
  ctx.currentTime+=8;
  g.tick(8);
  assert.equal(g.phase,'lobby');
  update(finish);
  assert.equal(trial.caption(),null);
  assert.deepEqual(fetched,['/commentary.wav?seq=2']);
});

test('主持字幕只显示台词，控制台依主持、一二、布布排序',()=>{
  for(const elapsed of [0,60,75,301,570])for(const clip of [fixed,dynamic,{...dynamic,kind:'ai'}]){
    const output=[];
    const ctx=new Proxy({fillText(text){output.push(text)}},{get:(obj,k)=>obj[k]??(()=>{})});
    const s={...scene,elapsed};
    menu(ctx,s,elapsed,{speaker:clip.speaker,label:captionLabel(clip),text:clip.text},
      {gifts(){},heading(){},join(){}});
    assert.deepEqual(output,[clip.text]);
  }
  assert.deepEqual(formatShares(null),['—','—','—']);
  assert.deepEqual(formatShares({'布布':.26,'主持人':.49,'一二':.25}),['49.0%','25.0%','26.0%']);
});
