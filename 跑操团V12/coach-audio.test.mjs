import test from 'node:test';
import assert from 'node:assert/strict';
import {RunAudio,defaults} from './gameplay/sound.mjs';

// Record actual sample buffers, routing and Web Audio start/stop times.
// No audio device, music download, model or running stage is required.
function player(t,preview=false,waiting=false){
  const starts=[];
  const node=()=>({connect(next){this.next=next;return next}});
  const param=()=>({value:1,setValueAtTime(v){this.value=v},setTargetAtTime(v){this.value=v},cancelScheduledValues(){}});
  const ctx={
    state:'running',currentTime:0,destination:{},
    createBuffer(_,n,rate){
      const data=new Float32Array(n);
      return {duration:n/rate,getChannelData:()=>data};
    },
    createGain:()=>({...node(),gain:param()}),
    createDynamicsCompressor:()=>({...node(),threshold:{},knee:{},ratio:{},attack:{},release:{}}),
    createBufferSource:()=>({...node(),playbackRate:param(),
      start(at){this.at=at;starts.push(this)},stop(at){this.stopped=at}})
  };
  const audio=new RunAudio(ctx);
  t.after(()=>audio.dispose());
  const names=['mouse','keycap','straw'];
  const taps=()=>starts.filter(n=>names.some(k=>n.buffer===audio.bank[k]));
  function frame(time,coach,patch={}){
    ctx.currentTime=time;
    audio.update({round:1,now:waiting?0:time,lobby:waiting?{time}:null,photoUntil:0,
      source:{connected:true,preview},host:{ready:true},feed:[],effects:[],coach,...patch});
  }
  return {audio,taps,frame,starts};
}

for(const preview of [false,true])for(const waiting of [false,true]){
  test((preview?'试听':'正式')+' · '+(waiting?'起跑线':'跑道')+'动作按游戏时间发声，重复帧不重复播放',t=>{
    const {audio,frame,taps}=player(t,preview,waiting);
    let seq=0;
    for(const [kind,key,times] of [
      ['heart','mouse',[.19]],['gift','mouse',[.16,.39]],['chat','keycap',[.24,.39,.54]],
      ['reply','keycap',[.24,.39,.54,.69,.84,1.09]],['drink','straw',[.91]],['cheer',null,[]],['pointer',null,[]]
    ]){
      const before=taps().length,base=seq*1.6;
      seq++;
      for(let i=0;i<16;i++){
        const age=i/10;
        frame(base+age,{kind,seq,age});
        frame(base+age,{kind,seq,age});
      }
      const notes=taps().slice(before);
      assert.deepEqual(notes.map(n=>Math.round((n.at-base)*1000)),times.map(x=>x*1000),kind);
      for(const source of notes){
        assert.equal(source.buffer,audio.bank[key]);
        assert.equal(source.next.next,audio.channels.effects);
        const data=source.buffer.getChannelData(0);
        const peak=data.reduce((max,v)=>Math.max(max,Math.abs(v)),0)*source.next.gain.value*defaults.effects/100;
        assert.ok(peak>.003&&peak<.115,kind+' peak '+peak);
      }
      if(kind==='reply')assert.ok(notes.at(-1).playbackRate.value<notes[0].playbackRate.value);
      if(kind==='drink')assert.ok(notes[0].buffer.duration<=.59);
    }
  });
}

test('失联、暂停、主持人讲话、合影立即停吸管声，恢复不补播旧序号',t=>{
  const {frame,taps}=player(t);
  let seq=0;
  for(const patch of [{source:{connected:false}},{host:{ready:false}},{paused:true},{host:{ready:true,mic:true}},{photoUntil:99}]){
    const base=seq++,drink={kind:'drink',seq,age:.83};
    frame(base,drink);
    const sip=taps().at(-1);
    assert.equal(taps().length,seq);
    frame(base+.13,{...drink,age:.96},patch);
    assert.ok(sip.stopped<=base+.152);
    frame(base+.2,drink);
    assert.equal(taps().length,seq);
  }
});

test('后续动作接替、取消、效果音静音均撤回待播按键，保留背景和脚步',t=>{
  const {audio,frame,taps,starts}=player(t);
  const reply={kind:'reply',seq:1,age:.15};
  frame(0,reply);
  frame(.04,{kind:'cheer',seq:2,age:0});
  assert.ok(taps()[0].stopped<taps()[0].at);
  frame(.1,reply);
  assert.equal(taps().length,1);
  frame(.2,{...reply,seq:3});
  frame(.22,null);
  assert.ok(taps()[1].stopped<taps()[1].at);
  frame(.3,{...reply,seq:4});
  audio.mix({effects:0});
  assert.ok(taps()[2].stopped<taps()[2].at);
  frame(.4,{...reply,seq:5});
  audio.mix({effects:defaults.effects});
  frame(.5,{...reply,seq:5,age:.30});
  frame(.6,{...reply,seq:6,sound:false});
  assert.equal(taps().length,3);
  assert.ok(starts.filter(n=>!taps().includes(n)).every(n=>n.stopped===undefined));
  frame(.7,{...reply,seq:7});
  assert.equal(taps().length,4);
});

test('跳过失效的按键，迟到的首帧和旧帧不会把打字声挤成一串',t=>{
  const {frame,taps}=player(t,true,true);
  const reply={kind:'reply',seq:1};
  for(const age of [.45,.45,.77,.35,.99,1.18])frame(age,{...reply,age});
  assert.deepEqual(taps().map(n=>Math.round(n.at*1000)),[540,840,1090]);
});
