import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {setImmediate as flush,setTimeout as wait} from 'node:timers/promises';
import {RunAudio} from './gameplay/sound.mjs';
import {previewAudio} from './gameplay/preview-audio.mjs';
import {clipStart} from './gameplay/background.mjs';
import {STEP_SECONDS,ROUND,PHOTO,RUN_RATE} from './gameplay/game.mjs';
import {LobbyGame} from './lobby.mjs';
import {Dialogue} from './dialogue.mjs';

// Offline Web Audio fixture. Every play/stop is recorded; no HTTP server,
// browser, microphone, real audio device, or model is used in these tests.
const song='/audio/running.mp3';
const link=()=>({connect(next){this.next=next;return next},disconnect(){this.disconnected=true}});
const param=()=>({value:1,cancelScheduledValues(){},setValueAtTime(v){this.value=v},setTargetAtTime(v){this.value=v}});
class Clock{
  currentTime=10;destination={};started=[];state='running';
  createBuffer(_,len,rate){return {duration:len/rate,getChannelData:()=>new Float32Array(len)}}
  createGain(){return {...link(),gain:param()}}
  createDynamicsCompressor(){return {...link(),threshold:{},knee:{},ratio:{},attack:{},release:{}}}
  createBufferSource(){
    const ctx=this;
    return {...link(),playbackRate:param(),
      start(at,offset){this.at=at;this.offset=offset;ctx.started.push(this)},
      stop(at=ctx.currentTime){this.stopped=at}};
  }
  async decodeAudioData(url){return {url,duration:url===song?783.16:.75}}
  async resume(){this.state='running'}
  async close(){this.state='closed'}
}
const snap=(g,commentary)=>({...g.snapshot(),source:{connected:true,preview:true},commentary});
const reply=(seq,room=true)=>({seq,speaker:'布布',text:'小熊你好呀',kind:'local',room,hasAudio:true,seconds:.75});
function fixture(t){
  const requests=[],states=[],events=[];
  const options={response:async url=>({ok:true,arrayBuffer:async()=>url,blob:async()=>new Blob(['mp3'])})};
  function replace(key,value){
    const before=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
    t.after(()=>{if(before)Object.defineProperty(globalThis,key,before);else delete globalThis[key]});
  }
  replace('fetch',async (url,init)=>{
    assert.ok(/^\/(audio\/|dialogue\.wav|commentary\.wav\?seq=)/.test(url),url);
    requests.push(url);return options.response(url,init);
  });
  replace('AudioContext',class extends Clock{constructor(){super();states.push(this)}});
  const button={hidden:false,setAttribute(){},addEventListener(name,fn){this[name]=fn}};
  const preview=previewAudio(button,value=>events.push(value));
  t.after(()=>preview.stop());
  return {requests,states,events,options,replace,button,preview};
}

test('原版《跑步曲》文件、起拍点、速率与默认菜单',async()=>{
  const html=await readFile(new URL('./stage-feed.html',import.meta.url),'utf8');
  const menu=html.split('<select id="track">')[1].split('</select>')[0].trim();
  assert.match(menu,/^<option value="clip">《跑步曲》/);
  assert.doesNotMatch(menu,/value="venue"|value="synth"/);
  assert.equal(clipStart,37.14);assert.equal(RUN_RATE,.949);
  assert.ok((await stat(new URL('../yierbubu-live/public/audio/running.mp3',import.meta.url))).size>1000000);
});

test('正式混音 · 三种客厅新曲与四个场地原曲互斥，合照停歌，回客厅复位',async t=>{
  const {requests}=fixture(t);
  const ctx=new Clock(),audio=new RunAudio(ctx),g=new LobbyGame({demo:false});
  assert.deepEqual(await audio.load({recording:true}),[]);
  audio.dialogue=new Dialogue(audio,null);
  const original=()=>ctx.started.filter(n=>n.buffer.url===song);
  const synth=()=>ctx.started.filter(n=>n.next?.next===audio.bed);
  for(const [i,venue] of ['tulip','xmas','beach','snow'].entries()){
    const kind=['balloon','hide','pillow','balloon'][i];
    g.activities.start(g.lobby,0,kind);
    audio.update(snap(g));
    assert.equal(audio.mode,'lobby');
    assert.ok(audio.dialogue.liveWindow);
    assert.equal(audio.bg.track.paused,true);
    const notes=synth().filter(n=>n.stopped==null);
    assert.ok(notes.some(n=>n.buffer===audio.bank[kind==='hide'?'pluck':'keys']));
    const count=synth().length;
    g.voteVenue('tester',venue);
    g.tick(180);ctx.currentTime+=180;
    audio.update(snap(g));audio.update(snap(g));
    assert.equal(g.venue,venue);
    assert.equal(audio.mode,'run');
    assert.equal(original().length,i+1);
    assert.equal(synth().length,count);
    const track=original().at(-1);
    assert.ok(notes.every(n=>n.stopped<=track.at));
    assert.equal(track.loop,true);assert.equal(track.playbackRate.value,.949);
    assert.ok(Math.abs(track.offset-37.14)<=STEP_SECONDS*RUN_RATE/2+.001);
    assert.equal(track.next,audio.bed);
    g.tick(ROUND);ctx.currentTime+=ROUND;audio.update(snap(g));
    assert.equal(audio.mode,'photo');assert.ok(track.disconnected);
    assert.equal(audio.bg.track.paused,true);
    g.tick(PHOTO);ctx.currentTime+=PHOTO;
  }
  assert.equal(requests.filter(u=>u===song).length,1);
  audio.jump(true);audio.update(snap(g));g.tick(180);audio.update(snap(g));
  assert.equal(original().at(-1).offset,0);
  audio.dispose();assert.ok(original().every(n=>n.disconnected));
});

test('本机试听 · 媒体播放器和正式混音使用同一原曲，并且只在跑操时播放',async t=>{
  const {replace,preview,button,requests,events}=fixture(t);
  const tracks=[];
  replace('Audio',class{
    constructor(){this.currentTime=0;this.duration=783.16;this.paused=true;this.plays=0;tracks.push(this)}
    set src(v){assert.match(v,/^blob:/);queueMicrotask(()=>this.oncanplay?.())}
    async play(){this.paused=false;this.plays++}
    pause(){this.paused=true}
  });
  replace('AudioContext',class extends Clock{createMediaElementSource(){return link()}});
  const g=new LobbyGame({demo:false});
  preview.update(snap(g));assert.equal(requests.length,0);
  await button.click();
  assert.deepEqual(events,[true]);
  assert.equal(requests.filter(u=>u===song).length,1);
  const [track]=tracks;assert.equal(track.paused,true);
  g.tick(180);preview.update(snap(g));preview.update(snap(g));
  assert.equal(track.paused,false);assert.equal(track.plays,1);
  assert.ok(Math.abs(track.currentTime-clipStart)<.2);
  assert.equal(track.playbackRate,RUN_RATE);
  g.tick(ROUND);preview.update(snap(g));assert.equal(track.paused,true);
  g.tick(PHOTO);preview.update(snap(g));assert.equal(track.paused,true);
  await button.click();preview.stop();
  assert.deepEqual(events,[true,false]);
});

test('试听动态语音 · 只播当前序号，一次取音失败后重试，纯字幕不取音，关闭停止',async t=>{
  const {preview,button,states,events,requests,options}=fixture(t);
  const g=new LobbyGame({demo:false}),base=options.response;
  let attempts=0;
  options.response=async url=>url.includes('seq=1')&&++attempts===1?{ok:false}:base(url);
  preview.update(snap(g));await button.click();
  const ctx=states[0],line=reply(1);
  const spoken=()=>ctx.started.filter(n=>n.buffer.url?.startsWith('/commentary.wav'));
  preview.update(snap(g,line));await flush();assert.equal(spoken().length,0);
  await wait(90);preview.update(snap(g,line));await flush();
  for(let i=0;i<6;i++)preview.update(snap(g,line));
  assert.equal(attempts,2);assert.equal(spoken().length,1);
  ctx.currentTime+=.1;assert.equal(preview.caption().text,line.text);
  preview.update(snap(g,{...reply(2),hasAudio:false}));await flush();
  assert.ok(!requests.some(u=>u.includes('seq=2')));
  g.tick(180);ctx.currentTime+=180;preview.update(snap(g));
  assert.ok(ctx.started.some(n=>n.buffer.url===song));
  ctx.currentTime+=1.3;g.tick(1.3);preview.update(snap(g,reply(3,false)));await flush();
  assert.equal(spoken().length,2);
  preview.stop();assert.equal(ctx.state,'closed');
  assert.deepEqual(events,[true,false]);assert.equal(preview.caption(),null);
});

test('旧语音即使完成解码也不能跨序号、小游戏、轮次或试听开关播放',async t=>{
  const {preview,states,button}=fixture(t);
  const g=new LobbyGame({demo:false});
  preview.update(snap(g));await button.click();
  const ctx=states[0],decoder=ctx.decodeAudioData.bind(ctx);
  let finish;
  ctx.decodeAudioData=url=>url.includes('commentary')?new Promise(resolve=>{finish=()=>resolve(decoder(url))}):decoder(url);
  for(let seq=1;seq<=4;seq++){
    finish=null;
    const line=reply(seq);
    preview.update(snap(g,line));await flush();
    assert.equal(typeof finish,'function');
    if(seq===1)preview.update(snap(g,{...reply(55),hasAudio:false}));
    if(seq===2){g.activities.start(g.lobby);preview.update(snap(g,line))}
    if(seq===3){g.tick(180);g.tick(ROUND+PHOTO);preview.update(snap(g,line))}
    if(seq===4)await button.click();
    finish();await flush();
    assert.equal(ctx.started.some(n=>n.buffer.url?.includes('commentary')),false);
  }
});
