import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {RunAudio} from './gameplay/sound.mjs';
import {ROUND, PHOTO} from './gameplay/game.mjs';
import {LobbyGame} from './lobby.mjs';
import {Dialogue} from './dialogue.mjs';
import {exchanges} from './dialogue-lines.mjs';

// Use the original samples, including the quiet margins of each cut in the
// dialogue bank. Music, footsteps and chimes never fill a speech gap.
const hz=24000, cycle=180+ROUND+PHOTO;
function pcm(name, samples){
  return {name, sampleRate:hz, numberOfChannels:1, length:samples.length,
    duration:samples.length/hz, getChannelData:()=>samples};
}
function wav(name, path){
  const b=readFileSync(new URL(path,import.meta.url));
  assert.equal(b.toString('ascii',8,12),'WAVE');
  assert.equal(b.readUInt16LE(20),1);
  assert.equal(b.readUInt16LE(22),1);
  assert.equal(b.readUInt32LE(24),hz);
  assert.equal(b.readUInt16LE(34),16);
  assert.equal(b.toString('ascii',36,40),'data');
  assert.equal(b.readUInt32LE(40),b.length-44);
  const samples=new Float32Array((b.length-44)/2);
  for(let i=0;i<samples.length;i++)samples[i]=b.readInt16LE(44+2*i)/32768;
  return pcm(name,samples);
}
const bank=wav('对白','./dialogue.wav');
const cues=['go','yi','er','halt','wake','rest'].map(name=>[
  '/audio/'+name+'.wav',wav(name,'../yierbubu-live/public/audio/'+name+'.wav')]);
const line=exchanges[0].lines[0];
const guest=pcm('致谢',bank.getChannelData(0).subarray(Math.round(line.offset*hz),
  Math.round((line.offset+line.duration)*hz)));

// Keep both the booked and actual stop times. A source cancelled before its
// scheduled start is silent, even if its other half has already been heard.
function audible({buffer,start,offset,rate,end},until){
  const data=buffer.getChannelData(0);
  const first=Math.round(offset*hz);
  let a=first,b=Math.min(data.length,first+Math.round((Math.min(until,end)-start)*rate*hz));
  while(a<b && Math.abs(data[a])<.005)a++;
  while(b>a && Math.abs(data[b-1])<.005)b--;
  if(a>=b)return null;
  return {name:buffer.name,start:start+(a-first)/hz/rate,end:start+(b-first)/hz/rate};
}

async function stage(t,seed){
  const assets=new Map([...cues,['/audio/running.mp3',{duration:780}]]);
  t.mock.method(globalThis,'fetch',async path=>{
    assert.ok(assets.has(path),'意外音频请求 '+path);
    return {ok:true,arrayBuffer:async()=>assets.get(path)};
  });
  const voices=[],pending=new Set();
  const connect=next=>next;
  const param=()=>({value:1,cancelScheduledValues(){},
    setValueAtTime(v){this.value=v;},setTargetAtTime(v){this.value=v;}});
  const ctx={
    state:'running',currentTime:0,destination:{},decodeAudioData:async data=>data,
    createDynamicsCompressor:()=>({connect,threshold:param(),knee:param(),ratio:param(),attack:param(),release:param()}),
    createGain:()=>({connect,gain:param()}),
    createBuffer:(_,length,rate)=>{
      const samples=new Float32Array(length);
      return {duration:length/rate,getChannelData:()=>samples};
    },
    createBufferSource:()=>({
      connect,disconnect(){},playbackRate:param(),
      start(at=0,offset=0,length=this.buffer.duration-offset){
        const start=Math.max(at,ctx.currentTime),rate=this.playbackRate.value;
        this.event={buffer:this.buffer,start,offset,rate,end:this.loop?Infinity:start+length/rate};
        pending.add(this);
        if(this.buffer.name)voices.push(this.event);
      },
      stop(at=0){this.event.end=Math.min(this.event.end,Math.max(ctx.currentTime,at));},
    }),
  };
  const audio=new RunAudio(ctx);
  assert.deepEqual(await audio.load({recording:true}),[]);
  // Seed only the game and scheduler, not the hundreds of thousands of
  // inaudible noise samples generated while constructing the instruments.
  t.mock.method(Math,'random',()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32));
  const game=new LobbyGame({demo:false});
  const dialogue=audio.dialogue=new Dialogue(audio,bank);
  t.after(()=>audio.dispose());
  function tick(i,extra={}){
    ctx.currentTime=i/10;
    for(const node of pending)if(node.event.end<=ctx.currentTime){
      pending.delete(node);
      node.onended?.();
    }
    if(i)game.tick(.1);
    const state={...game.snapshot(),source:{connected:true},liveReplies:true,...extra};
    audio.update(state);
    return state;
  }
  const heard=()=>voices.map(v=>audible(v,ctx.currentTime)).filter(Boolean).sort((a,b)=>a.start-b.start);
  return {tick,heard,ctx,audio,dialogue,game};
}

function verify(t,heard,end,transitions){
  const stamp=s=>s.toFixed(3)+'s';
  let longest=0,worst='';
  let previous={name:'开场',end:0};
  for(const next of [...heard,{name:'结束',start:end}]){
    const gap=next.start-previous.end;
    const where=transitions.findLast(x=>x.at<=previous.end);
    const context=where?.name+' '+previous.name+' '+stamp(previous.end)+' → '+next.name+' '+stamp(next.start);
    assert.ok(gap>=-1/hz,'语音重叠 '+context);
    if(gap>longest){longest=gap;worst=context;}
    previous=next;
  }
  t.diagnostic(heard.length+' 段人声，最长静音 '+stamp(longest)+'，'+worst);
  assert.ok(longest<=3+1/hz,'超过 3 秒未发声 '+worst);
}

for(const seed of [721,31415,90210])test('三轮客厅、跑操、口令、合影及切场，无叠音且有声间隔不超过三秒 · '+seed,async t=>{
  const {tick,ctx,heard}=await stage(t,seed);
  const transitions=[];
  for(let i=0;i<=cycle*30;i++){
    const {round,phase}=tick(i);
    const name=round+'-'+phase;
    if(name!==transitions.at(-1)?.name)transitions.push({name,at:ctx.currentTime});
  }
  const events=heard();
  for(let round=1;round<=3;round++){
    for(const phase of ['lobby','race','photo']){
      const name=round+'-'+phase;
      const index=transitions.findIndex(x=>x.name===name);
      assert.ok(index>=0,'没有进入 '+name);
      const inPhase=events.filter(x=>x.start>=transitions[index].at && x.start<(transitions[index+1]?.at??ctx.currentTime));
      assert.ok(inPhase.some(x=>x.name==='对白'),name+' 没有对白');
      if(phase==='race')for(const cue of ['go','yi','er']){
        assert.ok(inPhase.some(x=>x.name===cue),name+' 缺少口令 '+cue);
      }
    }
  }
  verify(t,events,ctx.currentTime,transitions);
});

test('客厅、跑步各插入一次优先致谢，拒绝同时到达的第二条，原对白让位后继续',async t=>{
  const {tick,ctx,dialogue,heard}=await stage(t,955);
  const transitions=[],sent=new Set();
  let commentary,until=0;
  for(let i=0;i<=cycle*10;i++){
    const state=tick(i,{commentary:i/10<until?commentary:null});
    const name=state.phase;
    if(name!==transitions.at(-1)?.name)transitions.push({name,at:ctx.currentTime});
    const caption=dialogue.caption();
    if(!['lobby','race'].includes(name) || sent.has(name) || !caption || caption.kind ||
      caption.progress<.3 || caption.progress>.7 || dialogue.voiceGap<guest.duration+.3)continue;
    commentary={speaker:'布布',text:'谢谢你来玩！',kind:'local',room:name==='lobby',thanks:true,buffer:guest};
    assert.ok(dialogue.offerLive(commentary));
    assert.equal(dialogue.offerLive(commentary),false);
    sent.add(name);
    until=ctx.currentTime+.05+guest.duration;
  }
  assert.deepEqual([...sent],['lobby','race']);
  const events=heard();
  const replies=events.filter(x=>x.name==='致谢');
  assert.equal(replies.length,2);
  for(const reply of replies){
    assert.ok(reply.end-reply.start>guest.duration*.7,'致谢被抢断');
    assert.ok(events.some(x=>x.name==='对白' && x.start>=reply.end && x.start<reply.end+12),'致谢后没有恢复对白');
  }
  verify(t,events,ctx.currentTime,transitions);
});

test('只有字幕的回复不占人声时间，点赞达标可在对白中途提前出发',async t=>{
  const {tick,heard,ctx,game,dialogue}=await stage(t,241);
  const transitions=[{name:'lobby',at:0}];
  let departed=false,sawCaption=false;
  game.observeTotal(0,game.round);
  for(let i=0;i<=600;i++){
    const state=tick(i);
    if(i===40)assert.ok(dialogue.offerLive({
      speaker:'一二',kind:'local',text:'欢迎来熊熊客厅！',room:true,seconds:10,
    }));
    const caption=dialogue.caption();
    if(i>40 && i<140 && caption?.kind==='local')sawCaption=true;
    if(i>150 && !departed && caption?.progress>.25 && caption.progress<.75){
      assert.ok(game.observeTotal(2000,game.round).started);
      departed=true;
    }
    if(state.phase==='race' && transitions.length===1)transitions.push({name:'race',at:ctx.currentTime});
  }
  assert.ok(sawCaption && departed);
  const events=heard();
  assert.ok(events.some(x=>x.name==='对白' && x.start>4 && x.start<14));
  assert.ok(events.some(x=>x.name==='go'));
  verify(t,events,ctx.currentTime,transitions);
});

test('主动静音覆盖对白和口令，暂停、离线时不补念，恢复后重新发声',async t=>{
  const {tick,heard,audio,dialogue,game}=await stage(t,73);
  for(let i=0;i<=320;i++){
    if(i===50)audio.mix({voice:0});
    if(i===90){
      game.observeTotal(0,game.round);
      game.observeTotal(2000,game.round);
    }
    if(i===170)audio.mix({voice:80});
    const extra=i>=210&&i<250?{paused:true}:i>=250&&i<290?{source:{connected:false}}:{};
    tick(i,extra);
    if(i===70 || i===140 || i===235 || i===275)
      assert.equal(dialogue.offerLive({speaker:'一二',text:'欢迎来玩！',kind:'local',buffer:guest,room:!!game.lobby}),false);
  }
  const events=heard();
  for(const [a,b] of [[5.05,17],[21.05,29]]){
    assert.ok(!events.some(x=>x.start<b && x.end>a),'应保持静音 '+a+'–'+b);
  }
  for(const [a,b] of [[0,5],[17,20],[29,32]])
    assert.ok(events.some(x=>x.start>=a && x.start<b),'恢复后未发声 '+a+'–'+b);
});
