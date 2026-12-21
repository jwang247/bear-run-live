import test from 'node:test';
import assert from 'node:assert/strict';
import {RunAudio} from './gameplay/sound.mjs';
import {coachTiming} from './gameplay/coach-cues.mjs';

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
  function frame(time,coach,patch={}){
    ctx.currentTime=time;
    audio.update({round:1,now:waiting?0:time,lobby:waiting?{time}:null,photoUntil:0,
      source:{connected:true,preview},host:{ready:true},feed:[],effects:[],coach,...patch});
  }
  return {audio,frame,starts};
}

for(const preview of [false,true])for(const waiting of [false,true]){
  test((preview?'试听':'正式')+' · '+(waiting?'热身':'跑步')+'全部熊爪动作静音，背景音乐、脚步和主游戏效果音保持原样',t=>{
    function simulate(withCoach){
      const {audio,frame,starts}=player(t,preview,waiting);
      for(const key of ['mouse','keycap','straw'])assert.ok(!Object.hasOwn(audio.bank,key));
      const names=new Map(Object.entries(audio.bank).map(([name,buffer])=>[buffer,name]));
      let seq=0,time=0;
      for(const [kind,{seconds}] of Object.entries(coachTiming)){
        seq++;
        for(let i=0;i<seconds*10;i++){
          const age=i/10;
          const coach=withCoach?{kind,seq,age}:null;
          const patch=waiting?{lobby:{time,hop:time>.1?{at:.1}:null}}:
            {feed:[{seq,sound:'heart',until:time+1}]};
          frame(time,coach,patch);
          frame(time,coach,patch);
          time+=.1;
        }
      }
      const effects=starts.filter(n=>n.next.next===audio.channels.effects);
      assert.ok(effects.length>0 && effects.every(n=>n.buffer===audio.bank.mallet));
      assert.ok(starts.some(n=>n.next.next===audio.bed));
      assert.equal(starts.some(n=>n.next.next===audio.channels.steps),!waiting);
      return starts.map(n=>[names.get(n.buffer),n.at,n.playbackRate.value,n.next.gain.value]);
    }
    assert.deepEqual(simulate(true),simulate(false));
  });
}
