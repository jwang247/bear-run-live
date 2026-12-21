import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Dialogue} from './dialogue.mjs';
import {exchanges} from './dialogue-lines.mjs';
import {LobbyGame} from './lobby.mjs';

const games=['balloon','hide','pillow'];
const bank=exchanges.filter(x=>x.scene.startsWith('lobby-'));
test('客厅三组场景各有十四组双人对白，原跑步音轨不变、音频切片完整可听',()=>{
  const bytes=readFileSync(new URL('./dialogue.wav',import.meta.url));
  assert.equal(bytes.readUInt32LE(4),bytes.length-8);
  assert.equal(bytes.readUInt32LE(40),bytes.length-44);
  assert.equal(bytes.readUInt32LE(24),24000);
  assert.equal(createHash('sha256').update(bytes.subarray(44,11630662)).digest('hex'),
    '86e8302c5eb9db36b0b41ea78e8cd1a91a8395304635f13d488462a03c2b3756');
  const names=new Set();
  for(const kind of games)assert.equal(bank.filter(x=>x.scene==='lobby-'+kind).length,14);
  let previous=11630662;
  for(const {lines} of bank){
    assert.equal(lines.length,2);
    assert.deepEqual(new Set(lines.map(l=>l.speaker)),new Set(['一二','布布']));
    for(const {offset,duration,text,gesture} of lines){
      const start=44+Math.round(offset*48000),end=start+Math.round(duration*48000);
      assert.ok(start>=previous&&end<=bytes.length&&duration>1&&duration<3.5);
      assert.ok(text.length<=15 && !names.has(text),text);
      names.add(text);
      assert.ok(/^(wave|look|laugh|nod|cheer|surprise|shy|think|bounce|point)$/.test(gesture));
      let sum=0;
      for(let i=start;i<end;i+=2)sum+=bytes.readInt16LE(i)**2;
      const rms=Math.sqrt(sum/((end-start)/2))/32768;
      assert.ok(rms>.04&&rms<.24,text+' '+rms);
      previous=end;
    }
  }
});

function setup(){
  const starts=[],stops=[],volume=[];
  const ctx={currentTime:1,state:'running',
    createGain:()=>({connect(){},gain:{value:1,setTargetAtTime(){}}}),
    createBufferSource:()=>({connect(){},start(...v){starts.push(v);},stop(t){stops.push(t);}})};
  const audio={mode:'lobby',ctx,channels:{voice:{}},voiceUntil:0,
    bed:{gain:{cancelScheduledValues(){},setTargetAtTime(v){volume.push(v);}}}};
  const d=new Dialogue(audio,{}),g=new LobbyGame({demo:false});
  const tick=(dt=0,extra={})=>{
    g.tick(dt);
    ctx.currentTime+=dt;
    d.update({lobby:g.lobby,source:{connected:true},...extra},ctx.currentTime+.02,{});
    return d.caption();
  };
  return {d,g,ctx,starts,stops,volume,tick};
}
test('旧版客厅揭晓时只清理已结束的字幕尾帧，不打断已播完的声源',()=>{
  const {d,g,ctx,tick,stops}=setup();
  tick();tick(2.3);
  ctx.currentTime=d.active.end+.04;
  g.lobby.activity.done=true;
  tick();
  assert.equal(stops.length,0);
  assert.equal(d.caption(),null);
});
test('三分钟客厅持续对白，短句衔接揭晓，逐句动作、不抢转场',()=>{
  for(let trial=0;trial<6;trial++){
    const {d,g,starts,stops,tick}=setup();
    const heard=new Map();
    let singles=0,lines=0;
    let previous=null,previousProgress=0;
    for(let i=0;i<1800;i++){
      const caption=tick(i?.1:0);
      if(!caption)continue;
      assert.ok(caption.room && caption.ambient && caption.gesture);
      assert.ok(caption.progress>=0&&caption.progress<1);
      const single=d.active.scene==='bridge';
      if(!single){
        assert.equal(d.active.scene,'lobby-'+g.lobby.activity.kind);
        assert.ok(!g.lobby.activity.done);
      }
      if(previous!==caption.text){
        assert.ok(caption.progress<(single ? .18 : .13));
        lines++;
        if(single)singles++;
        else{
          assert.ok(i-(heard.get(caption.text)??-Infinity)>=375);
          heard.set(caption.text,i);
        }
      }else assert.ok(caption.progress>=previousProgress);
      previous=caption.text;previousProgress=caption.progress;
    }
    assert.ok(d.playCount>=18,d.playCount);
    assert.ok(heard.size>=34,heard.size);
    assert.ok(singles>0);
    assert.equal(lines,d.playCount*2+singles);
    assert.equal(stops.length,0);
    assert.equal(starts.length,lines);
    for(let i=1;i<starts.length;i++)
      assert.ok(starts[i][0]>=starts[i-1][0]+starts[i-1][2]+.25);
  }
});
test('真实来宾语音优先于双人对白，不排队，不串场，结束后还原背景音量',()=>{
  const {d,g,tick,stops,volume,starts}=setup();
  tick();tick(2.3);
  assert.equal(starts.length,2);
  assert.equal(d.liveBusy,false);
  const guest={room:true,kind:'local',speaker:'布布',text:'小鱼，欢迎来玩！',buffer:{duration:2.3},welcome:true};
  assert.ok(d.offerLive(guest));
  assert.equal(d.offerLive(guest),false);
  assert.equal(stops.length,2);
  assert.ok(stops.every(t=>t<starts[2][0]));
  const shown=tick(.15,{commentary:guest});
  assert.ok(shown.room && shown.welcome && !shown.ambient);
  assert.equal(shown.text,guest.text);
  assert.equal(tick(2.5),null);
  assert.deepEqual(volume.slice(-2),[.32,1]);
  g.lobby.receipt={at:g.lobby.time,text:'在这里！'};
  g.activities.start(g.lobby,g.lobby.time,'hide');tick();
  tick(2.6);assert.equal(starts.length,5);
  assert.equal(d.active.scene,'lobby-hide');
  tick(2.2);assert.equal(starts.length,5);
  g.activities.finish(g.lobby.activity,g.lobby.time);
  assert.equal(tick(.1),null);
  assert.equal(stops.length,4);
  assert.equal(volume.at(-1),1);
});
test('活动切换、断开、静音和暂停立即清空表演，重新接通后不补念',()=>{
  for(const action of ['activity','offline','volume','pause']){
    const {d,g,tick,stops,starts}=setup();
    tick();tick(2.3);assert.ok(tick(.3)?.ambient);
    if(action==='volume')d.setVolume(0);
    if(action==='activity')g.activities.start(g.lobby,g.lobby.time,'pillow');
    assert.equal(tick(.1,action==='offline'?{source:{connected:false}}:action==='pause'?{paused:true}:{}),null);
    assert.equal(stops.length,2);
    assert.equal(tick(.1),null);
    assert.equal(starts.length,2);
    assert.equal(d.liveBusy,false);
  }
});
