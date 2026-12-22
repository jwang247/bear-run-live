import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Dialogue} from './dialogue.mjs';
import {captionLabel} from './dialogue-caption.mjs';
import {RunAudio} from './gameplay/sound.mjs';

const presenter={speaker:'主持人',kind:'local',duet:true,text:'大家跟上节奏！',buffer:{duration:1.5}};
const bear={speaker:'一二',kind:'local',text:'跟上啦！',buffer:{duration:.8}};

// Keep the real voice bus, dialogue clock and music automation. No hardware or fetch.
function player(t){
  const starts=[];
  const link={connect(node){this.target=node;return node},disconnect(){}};
  const param=()=>({
    value:1,targets:[],
    setValueAtTime(value,at){this.value=value;this.targets.push({value,at})},
    setTargetAtTime(value,at){this.targets.push({value,at})},
    cancelScheduledValues(at){this.targets=this.targets.filter(item=>item.at<at)}
  });
  const ctx={
    currentTime:10,state:'running',destination:{},
    createBuffer(_,len,rate){return {duration:len/rate,getChannelData:()=>new Float32Array(len)}},
    createGain:()=>({...link,gain:param()}),
    createDynamicsCompressor:()=>({...link,threshold:{},knee:{},ratio:{},attack:{},release:{}}),
    createBufferSource(){return {...link,playbackRate:param(),
      start(at){this.at=at;starts.push(this)},stop(at){this.stopAt=at??ctx.currentTime}}}
  };
  const audio=new RunAudio(ctx);
  audio.bed.gain.targets.length=0; // Ignore the initial reset in RunAudio's constructor.
  const dialogue=audio.dialogue=new Dialogue(audio);
  const update=patch=>dialogue.update({source:{connected:true},host:{ready:true},
    elapsed:12,distance:0,players:[],...patch},ctx.currentTime);
  audio.mode='run';
  update();
  t.after(()=>audio.dispose());
  return {ctx,audio,dialogue,starts,update,bed:audio.bed.gain};
}

test('主持人串场使用语音总线，按音频时钟显示字幕并降低和恢复背景音乐',t=>{
  const {ctx,audio,dialogue:d,starts,bed}=player(t);
  assert.equal(d.offerLive(presenter),true);
  assert.equal(starts.length,1);
  const [source]=starts;
  assert.equal(source.buffer,presenter.buffer);
  assert.equal(source.target.target.target,audio.channels.voice);
  assert.equal(d.caption(),null);
  const end=source.at+presenter.buffer.duration;
  const [down,up]=bed.targets;
  assert.ok(down.value>0 && down.value<1 && down.at<=source.at);
  assert.ok(up.value===1 && up.at>=end);
  ctx.currentTime=source.at+.2;
  const caption=d.caption();
  assert.equal(caption.speaker,presenter.speaker);
  assert.equal(caption.text,presenter.text);
  assert.equal(caption.kind,'local');
  assert.equal(caption.duet,true);
  assert.equal(captionLabel(caption),'');
  ctx.currentTime=end+.01;
  assert.equal(d.caption(),null);
  assert.equal(d.liveBusy,false);
});

test('主持人拒绝无声、无效音频、非本机和非串场请求，不留字幕或降音',t=>{
  const {ctx,dialogue:d,starts,bed}=player(t);
  for(const patch of [{buffer:null},{buffer:undefined},{buffer:{duration:0}},
    {buffer:{duration:NaN}},{kind:'ai'},{kind:'other'},{duet:false},{duet:undefined}]){
    assert.equal(d.offerLive({...presenter,...patch}),false,JSON.stringify(patch));
  }
  ctx.currentTime+=.2;
  assert.equal(d.liveBusy,false);
  assert.equal(d.caption(),null);
  assert.equal(starts.length,0);
  assert.deepEqual(bed.targets,[]);
});

test('主持人和双熊互不抢话，双熊仍可播放本机问答和 AI 回复',t=>{
  const {ctx,dialogue:d,starts,update}=player(t);
  for(const line of [presenter,bear,{...bear,speaker:'布布',kind:'ai'}]){
    update();
    const count=starts.length;
    assert.equal(d.offerLive(line),true);
    ctx.currentTime+=.2;
    assert.equal(d.liveBusy,true);
    assert.equal(d.caption().speaker,line.speaker);
    assert.equal(d.offerLive(presenter),false);
    assert.equal(d.offerLive(bear),false);
    assert.equal(starts.length,count+1);
    ctx.currentTime+=line.buffer.duration;
  }
  update();
  assert.equal(d.offerLive({...bear,buffer:null}),true);
  ctx.currentTime+=.2;
  assert.equal(captionLabel(d.caption()),'问答');
  assert.equal(d.liveBusy,false);
});

for(const reason of ['语音静音','解说静音','停止','断线','暂停']){
  test(reason+'时立即停止主持人串场，恢复后不补播',t=>{
    const {ctx,audio,dialogue:d,starts,update,bed}=player(t);
    assert.equal(d.offerLive(presenter),true);
    ctx.currentTime+=.2;
    if(reason==='语音静音')audio.mix({voice:0});
    if(reason==='解说静音')d.setVolume(0);
    if(reason==='停止')audio.stop();
    if(reason==='断线')update({source:{connected:false}});
    if(reason==='暂停')update({paused:true});
    assert.equal(d.liveBusy,false);
    assert.equal(d.caption(),null);
    assert.ok(starts[0].stopAt<=ctx.currentTime+.05);
    assert.equal(bed.targets.at(-1).value,1);
    assert.ok(bed.targets.at(-1).at<=ctx.currentTime);
    assert.equal(d.offerLive(presenter),false);
    audio.mode='run';
    audio.mix({voice:82});
    d.setVolume(88);
    ctx.currentTime+=.1;
    update();
    assert.equal(starts.length,1);
    assert.equal(d.caption(),null);
    assert.equal(d.offerLive(bear),true);
  });
}
