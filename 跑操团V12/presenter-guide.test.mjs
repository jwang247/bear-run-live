import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cpSync,readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Presenter,previewPresenter} from '../tools/host-voice/presenter.mjs';
import {LobbyGame,WARMUP} from './lobby.mjs';
import {ROUND} from './gameplay/game.mjs';
import {Commentary} from './commentary.mjs';

const clip=text=>({text,seconds:3,bytes:Buffer.alloc(144044)});
const bank={warm:[clip('热身啦！')],start:[clip('出发啦！')],run:[clip('慢慢来。'),clip('加油！')],finish:[clip('冲刺啦！')]};
function scene(t){
  let now=0,up=true;
  const game=new LobbyGame({preview:true});
  const presenter=new Presenter(bank),a=game.activities;
  const n=new Commentary({game,presenter,connected:()=>up,now:()=>now,api:{used:0},voice:{close(){}}});
  t.after(()=>n.close());
  n.setMode('local');
  function step(s){now+=s*1000; game.tick(s); n.tick();a.advance(game,Math.min(s,1.5),!n.busy);n.guide();return n.frame();}
  return {game,n,a,step,disconnect:()=>{up=false;}};
}
test('主持人按热身、起跑、跑操、冲刺接话，不跨场补播',t=>{
  const {game,n,step}=scene(t);
  const line=step(1.5);
  assert.equal(line?.speaker,'主持人');
  assert.equal(line.text,bank.warm[0].text);
  assert.equal(line.room,true);
  assert.equal(line.duet,true);
  assert.equal(n.audio(String(line.seq)),bank.warm[0].bytes);
  assert.equal(step(14),null);
  step(WARMUP-game.lobby.time);
  assert.equal(step(1.5)?.text,bank.start[0].text);
  assert.equal(step(31)?.text,bank.run[0].text);
  assert.equal(step(24)?.text,bank.run[1].text);
  assert.equal(step(180-game.elapsed)?.text,bank.run[0].text);
  assert.equal(step(60)?.text,bank.run[1].text);
  assert.equal(step(ROUND-game.elapsed-12)?.text,bank.finish[0].text);
  assert.equal(step(12.5),null);
  assert.equal(n.info().presenterCues,7);
  assert.equal(n.info().used,0);
});
test('应援带来提前冲线时，主持人按实时剩余时间安排冲刺语音',t=>{
  const {game,step}=scene(t);
  for(let i=0;i<50;i++)game.camps.pick('tea','yi');
  step(WARMUP);
  assert.ok(Math.abs(game.remaining-(ROUND-7.2))<1e-8);
  assert.equal(step(game.remaining-12)?.text,bank.finish[0].text);
});

test('关闭闲聊、活动、核对礼物、剩余时长不足、解说繁忙时均让出话筒',t=>{
  const {game:g,a,n,step}=scene(t);
  a.enabled=false;
  assert.equal(step(2),null);
  a.enabled=true;
  a.since=2;
  n.voiceGap=1;
  n.guide();assert.equal(n.frame(),null);
  n.voiceGap=20;
  g.host.notices.unclear=1;
  n.guide();assert.equal(n.frame(),null);
  g.host.notices.unclear=0;
  a.pick();
  n.guide();assert.equal(n.frame(),null);
  a.active=null;
  n.group={};
  n.guide();assert.equal(n.current,null);
  n.group=null;
  n.guide();assert.equal(n.frame()?.speaker,'主持人');
});
test('断线清空正在播的主持人，关闭解说不启动',t=>{
  const {n,step,disconnect}=scene(t);
  n.setMode('off');assert.equal(step(2),null);
  n.setMode('local');assert.equal(step(2)?.speaker,'主持人');
  disconnect();
  assert.equal(n.frame(),null);
  assert.equal(n.audio('1'),null);
});

test('跨机试听包只在开启试听后串场，四阶段使用预处理音频的实际帧数',t=>{
  assert.equal(previewPresenter(),null);
  const {n,step}=scene(t);
  n.presenter=previewPresenter('demo');
  for(const stage of ['warm','start','run','finish']){
    const pool=n.presenter.bank[stage];
    assert.equal(pool.length,1);
    assert.equal(pool[0].seconds,(pool[0].bytes.length-44)/48000);
  }
  n.voice.enabled=false;
  assert.equal(step(1.5),null);
  assert.equal(n.presenter.count,0);
  n.voice.enabled=true;
  const cue=step(.25);
  assert.equal(cue?.speaker,'主持人');
  assert.equal(n.audio(String(cue.seq)),n.presenter.bank.warm[0].bytes);
  assert.equal(n.info().used,0);
});

test('跨机试听包拒绝错版、重复、伪造路径和音频变动',t=>{
  const dir=mkdtempSync(join(tmpdir(),'bear-preview-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  cpSync(new URL('../tools/host-voice/preview-demo/',import.meta.url),dir,{recursive:true});
  const file=join(dir,'manifest.json'),manifest=JSON.parse(readFileSync(file));
  const [first,...others]=manifest.entries;
  assert.ok(previewPresenter(dir));
  for(const patch of [{tempo:1},{entries:others},{entries:[first,...manifest.entries]},
      {entries:[{...first,id:'../test'},...others]},{entries:[{...first,frames:42},...others]}]){
    writeFileSync(file,JSON.stringify({...manifest,...patch}));
    assert.throws(()=>previewPresenter(dir),/试听包/);
  }
  writeFileSync(file,JSON.stringify(manifest));
  const path=join(dir,first.id+'.wav'),audio=readFileSync(path);
  audio[200]^=1;
  writeFileSync(path,audio);
  assert.throws(()=>previewPresenter(dir),/试听包/);
});
