import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {setImmediate as flush,setTimeout as wait} from 'node:timers/promises';
import {RunAudio} from './gameplay/sound.mjs';
import {previewAudio} from './gameplay/preview-audio.mjs';
import {clipStart} from './gameplay/background.mjs';
import {STEP_SECONDS,ROUND,PHOTO,RUN_RATE} from './gameplay/game.mjs';
import {LobbyGame,WARMUP} from './lobby.mjs';
import {Dialogue} from './dialogue.mjs';

// Offline Web Audio fixture. Every play/stop is recorded; no HTTP server,
// browser, microphone, real audio device, or model is used in these tests.
const song='/audio/running.mp3';
const link=()=>({connect(next){this.next=next;return next},disconnect(){this.disconnected=true}});
const param=()=>({value:1,cancelScheduledValues(){},setValueAtTime(v){this.value=v},setTargetAtTime(v){this.value=v}});
class Clock{
  currentTime=10;destination={};started=[];state='running';
  createBuffer(_,len,rate){const data=new Float32Array(len);return {duration:len/rate,getChannelData:()=>data}}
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
    assert.ok(/^\/(audio\/|commentary\.wav\?seq=)/.test(url),url);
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

test('正式混音 · 起跑线伴奏与四个场地原曲互斥，合照停歌，回到起跑线复位',async t=>{
  const {requests}=fixture(t);
  const ctx=new Clock(),audio=new RunAudio(ctx),g=new LobbyGame({preview:true,
    random:(()=>{const picks=[0,.1,0,.5,.4,.2,.99,.6];return ()=>picks.shift()??0})()});
  assert.deepEqual(await audio.load({recording:true}),[]);
  audio.dialogue=new Dialogue(audio);
  const original=()=>ctx.started.filter(n=>n.buffer.url===song);
  const synth=()=>ctx.started.filter(n=>n.next?.next===audio.bed);
  for(const [i,venue] of ['tulip','xmas','beach','snow'].entries()){
    audio.update(snap(g));
    assert.equal(audio.mode,'lobby');
    assert.ok(audio.dialogue.liveWindow);
    assert.equal(audio.bg.track.paused,true);
    const notes=synth().filter(n=>n.stopped==null);
    assert.ok(notes.some(n=>n.buffer===audio.bank.keys));
    const count=synth().length;
    g.tick(WARMUP);ctx.currentTime+=WARMUP;
    assert.equal(g.phase,'race');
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
    // Keep the sound clock in sync, including the old three-minute boundary.
    const advance=seconds=>{
      for(let t=0;t<seconds;t+=.25){
        g.tick(.25);ctx.currentTime+=.25;audio.update(snap(g));
      }
    };
    advance(180);
    assert.equal(audio.mode,'run');
    assert.equal(audio.bg.track.paused,false);
    assert.equal(original().at(-1),track);
    assert.equal(audio.dialogue.liveWindow.seconds,ROUND-180);
    advance(ROUND-181);
    assert.equal(audio.dialogue.liveWindow.seconds,1);
    assert.equal(original().at(-1),track);
    advance(1);
    assert.equal(audio.mode,'photo');assert.ok(track.disconnected);
    assert.equal(audio.bg.track.paused,true);
    g.tick(PHOTO);ctx.currentTime+=PHOTO;
  }
  assert.equal(requests.filter(u=>u===song).length,1);
  audio.jump(true);audio.update(snap(g));g.tick(g.lobby.remaining);audio.update(snap(g));
  assert.equal(original().at(-1).offset,0);
  audio.dispose();assert.ok(original().every(n=>n.disconnected));
});

test('冲刺鼓跟随实际里程和脚步，最后一圈加密，暂停、断线与合影立即停鼓',async t=>{
  fixture(t);
  const ctx=new Clock(),audio=new RunAudio(ctx),g=new LobbyGame({preview:true});
  assert.deepEqual(await audio.load({recording:true}),[]);
  const drums=()=>ctx.started.filter(n=>n.buffer===audio.bank.tom);
  audio.update(snap(g));
  assert.equal(drums().length,0);
  g.tick(WARMUP);
  const base=snap(g),start=ctx.currentTime;
  let k=0;
  function bar(distance){
    const before=drums().length;
    for(let i=0;i<8;i++,k++){
      const now=k*STEP_SECONDS;
      ctx.currentTime=start+now;
      const s={...base,now,elapsed:now,distance};
      audio.update(s);audio.update(s);
    }
    return drums().length-before;
  }
  assert.equal(bar(14.999),0);
  assert.equal(bar(15),5);
  assert.equal(bar(18.999),5);
  assert.equal(bar(19),8);
  const track=ctx.started.filter(n=>n.buffer.url===song);
  assert.equal(track.length,1);assert.equal(track[0].playbackRate.value,RUN_RATE);
  const steps=ctx.started.filter(n=>n.next.next===audio.channels.steps);
  assert.equal(steps.length,k);
  for(const n of drums()){
    assert.ok(steps.some(step=>step.at===n.at));
    assert.equal(n.next.next,audio.bed); // Same music gain and speech ducking as the recording.
    assert.ok(n.next.gain.value<=.18);
  }
  for(const patch of [{paused:true},{source:{connected:false}},{photoUntil:k*STEP_SECONDS+PHOTO}]){
    const s={...base,now:k*STEP_SECONDS,distance:19.5};
    ctx.currentTime=start+s.now;
    audio.update(s);
    const count=drums().length;
    assert.ok(drums().at(-1).stopped==null);
    audio.update({...s,...patch});
    assert.equal(drums().length,count);
    assert.ok(drums().every(n=>n.stopped<=ctx.currentTime));
    k++;
  }
  audio.dispose();
});

test('鲜花只播短促氮气声，热身礼物在起跑生效，重复帧和重连不重播',()=>{
  const ctx=new Clock(),audio=new RunAudio(ctx),g=new LobbyGame({preview:true});
  const gift=()=>assert.ok(g.dispatch({type:'gift',name:'花花',gift:'鲜花'}).ok);
  const effects=()=>ctx.started.filter(n=>n.next.next===audio.channels.effects);
  gift();audio.update(snap(g));
  assert.equal(effects().length,0);
  g.tick(WARMUP);audio.update(snap(g));audio.update(snap(g));
  assert.equal(effects().length,1);
  ctx.currentTime+=.5;g.tick(.5);gift();
  audio.update(snap(g));audio.update(snap(g));
  assert.equal(effects().length,2);
  assert.ok(effects().every(n=>n.buffer===audio.bank.nitro && n.buffer.duration<.6));
  audio.update({...snap(g),source:{connected:false}});
  audio.update(snap(g));
  assert.equal(effects().length,2);
  for(const sample of [audio.bank.tom,audio.bank.nitro]){
    const peak=Math.max(...sample.getChannelData(0).map(Math.abs));
    assert.ok(peak>.1 && peak<1);
  }
  audio.dispose();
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
  const g=new LobbyGame({preview:true});
  preview.update(snap(g));assert.equal(requests.length,0);
  await button.click();
  assert.deepEqual(events,[true]);
  assert.equal(requests.filter(u=>u===song).length,1);
  const [track]=tracks;assert.equal(track.paused,true);
  g.tick(g.lobby.remaining);preview.update(snap(g));preview.update(snap(g));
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
  const g=new LobbyGame({preview:true}),base=options.response;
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
  g.tick(g.lobby.remaining);ctx.currentTime+=180;preview.update(snap(g));
  assert.ok(ctx.started.some(n=>n.buffer.url===song));
  ctx.currentTime+=1.3;g.tick(1.3);preview.update(snap(g,reply(3,false)));await flush();
  assert.equal(spoken().length,2);
  preview.stop();assert.equal(ctx.state,'closed');
  assert.deepEqual(events,[true,false]);assert.equal(preview.caption(),null);
});

test('旧语音即使完成解码也不能跨序号、开跑、轮次或试听开关播放',async t=>{
  const {preview,states,button}=fixture(t);
  const g=new LobbyGame({preview:true});
  preview.update(snap(g));await button.click();
  const ctx=states[0],decoder=ctx.decodeAudioData.bind(ctx);
  let finish;
  ctx.decodeAudioData=url=>url.includes('commentary')?new Promise(resolve=>{finish=()=>resolve(decoder(url))}):decoder(url);
  for(let seq=1;seq<=4;seq++){
    finish=null;
    const line=reply(seq,!!g.lobby);
    preview.update(snap(g,line));await flush();
    assert.equal(typeof finish,'function');
    if(seq===1)preview.update(snap(g,{...reply(55),hasAudio:false}));
    if(seq===2){g.tick(g.lobby.remaining);preview.update(snap(g,line))}
    if(seq===3){g.tick(ROUND+PHOTO);preview.update(snap(g,line))}
    if(seq===4)await button.click();
    finish();await flush();
    assert.equal(ctx.started.some(n=>n.buffer.url?.includes('commentary')),false);
  }
});

test('试听断线立即停歌和语音，首个就绪帧恢复授权，不补播旧回复',async t=>{
  const {preview,button,states,events,requests}=fixture(t),g=new LobbyGame({preview:true});
  g.tick(g.lobby.remaining);
  preview.update(snap(g));
  await button.click();
  const [ctx]=states,line=reply(10,false);
  const tracks=()=>ctx.started.filter(n=>n.buffer.url===song);
  const speech=()=>ctx.started.filter(n=>n.buffer.url?.startsWith('/commentary.wav'));
  preview.update(snap(g,line));await flush();
  ctx.currentTime+=.1;
  assert.equal(preview.caption().text,line.text);
  assert.equal(tracks().length,1);assert.equal(speech().length,1);
  preview.interrupt();preview.interrupt();
  assert.ok(tracks()[0].disconnected && tracks()[0].stopped<=ctx.currentTime);
  assert.ok(speech()[0].stopped<=ctx.currentTime+.03);
  assert.equal(preview.caption(),null);
  assert.equal(ctx.state,'running');
  for(const patch of [{source:{preview:true,connected:false}},{paused:true},{host:{ready:false}}]){
    preview.update({...snap(g,reply(11,false)),...patch});
  }
  await flush();
  assert.deepEqual(events,[true]);
  assert.equal(tracks().length,1);
  assert.ok(!requests.includes('/commentary.wav?seq=11'));
  g.tick(.25);ctx.currentTime+=.15;
  for(let i=0;i<4;i++)preview.update(snap(g,line));
  await flush();
  assert.deepEqual(events,[true,true]);
  assert.equal(states.length,1);
  assert.equal(tracks().length,2);
  assert.equal(tracks()[1].stopped,undefined);
  assert.equal(requests.filter(url=>url===song).length,1);
  assert.equal(requests.filter(url=>url==='/commentary.wav?seq=10').length,1);
  assert.equal(speech().length,1);
  preview.update(snap(g,reply(12,false)));await flush();
  assert.equal(speech().length,2);
  assert.equal(speech()[1].buffer.url,'/commentary.wav?seq=12');
});

test('解码中断后恢复候跑伴奏，迟到的语音不会跨连接播放',async t=>{
  const {preview,button,states,requests}=fixture(t),g=new LobbyGame({preview:true});
  preview.update(snap(g));await button.click();
  const [ctx]=states,notes=ctx.started.slice(),line=reply(30);
  assert.ok(notes.length);
  const decode=ctx.decodeAudioData.bind(ctx);
  let finish;
  ctx.decodeAudioData=url=>new Promise(resolve=>{finish=()=>resolve(decode(url))});
  preview.update(snap(g,line));await flush();
  assert.equal(typeof finish,'function');
  preview.interrupt();
  assert.ok(notes.every(n=>n.stopped<=ctx.currentTime));
  g.tick(.1);ctx.currentTime+=.1;
  preview.update(snap(g,line));finish();await flush();
  assert.ok(ctx.started.length>notes.length);
  assert.equal(requests.filter(url=>url==='/commentary.wav?seq=30').length,1);
  assert.ok(!ctx.started.some(n=>n.buffer.url?.includes('commentary')));
  assert.equal(preview.caption(),null);
});

for(const reason of ['手动关闭','切换正式模式','退出页面'])test('断线期间'+reason+'会彻底释放试听，重新连接不自动播放',async t=>{
  const {preview,button,states,events,requests}=fixture(t),g=new LobbyGame({preview:true});
  preview.update(snap(g));await button.click();
  const [ctx]=states;
  preview.interrupt();
  if(reason==='手动关闭')await button.click();
  else if(reason==='切换正式模式')preview.update({...snap(g),source:{preview:false,connected:true}});
  else preview.stop();
  assert.equal(ctx.state,'closed');
  const count=ctx.started.length;
  preview.update(snap(g,reply(40)));await flush();
  assert.equal(ctx.started.length,count);
  assert.ok(!requests.includes('/commentary.wav?seq=40'));
  assert.equal(states.length,1);
  assert.deepEqual(events,[true,false]);
});

test('试听 · 迟到的音频说完再停，同场新序号忙时直接丢弃',async t=>{
  const {preview,button,states,requests}=fixture(t);
  const g=new LobbyGame({preview:true});
  preview.update(snap(g));await button.click();
  const ctx=states[0];
  preview.update(snap(g,{...reply(1),duet:true}));await flush();
  const first=ctx.started.find(n=>n.buffer.url?.includes('seq=1'));
  ctx.currentTime+=.2;
  preview.update(snap(g,null));
  preview.update(snap(g,reply(2)));await flush();
  assert.equal(first.stopped,undefined);
  assert.ok(preview.caption()?.duet);
  ctx.currentTime+=1;
  preview.update(snap(g,reply(2)));await flush();
  assert.ok(!requests.some(u=>u.includes('seq=2')));
  preview.update(snap(g,reply(3)));await flush();
  assert.ok(requests.some(u=>u.includes('seq=3')));
});
