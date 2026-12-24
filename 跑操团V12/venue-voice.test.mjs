// Offline only. No reader, default key provider, network or voice worker.
import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as settle} from 'node:timers/promises';
import {Companion,validInput,speechText,topics} from './companion.mjs';
import {Commentary} from './commentary.mjs';
import {venues} from './gameplay/venues.mjs';
import {gifts,ROUND} from './gameplay/game.mjs';
import {venueOptions,venueFacts,venuePrompt} from './venue-voice.mjs';
import {LobbyGame} from './lobby.mjs';
import {giftLine} from './gift-lines.mjs';
import {Variety} from './variety.mjs';

const clip=Buffer.alloc(48044).toString('base64');
function setup(t,{key='beach',reply,render,mode='local'}={}){
  let now=0,connected=true;
  const requests=[],voices=[];
  const game=new LobbyGame({preview:true});
  game.venue=key;
  game.tick(game.lobby.remaining);
  const narrator=new Commentary({game,connected:()=>connected,now:()=>now,
    api:{get used(){return requests.length;},async reply(v){
      requests.push(v);
      return reply?reply(v):{source:'deepseek',text:'小耳朵跟着脚步晃起来啦！'};
    }},
    voice:{async render(s,text){voices.push([s,text]);return render?render(s,text):clip;},close(){}},
  });
  narrator.setMode(mode);
  t.after(()=>narrator.close());
  return {narrator,game,requests,voices,
    at(seconds){now=seconds*1000;game.elapsed=game.now=seconds;narrator.tick();},
    online(value){connected=value;narrator.tick();},
    async line(){await settle();return narrator.frame();},
  };
}
test('Four sets of scene and chat lines stay distinct and omit the retired weather ballot',()=>{
  const seen=new Set();
  for(const {key,name} of venues){
    assert.ok(venuePrompt(key).includes(name));
    for(const topic of ['scene','frontRow','backRow','music','relax','running','greet']){
      const lines=venueOptions(key,topic,'end');
      assert.ok(lines.length>=(topic==='scene'?9:1),key+' '+topic);
      for(const s of lines){
        assert.ok(speechText(s),s);assert.ok(!seen.has(s),s);seen.add(s);
        assert.doesNotMatch(s,/加速|送礼|付款|充值|倒计时|比赛|提速|中奖|入队成功/);
      }
    }
    for(const fact of ['duration','like','freePlay'])for(const text of venueFacts(fact))assert.ok(speechText(text));
    for(const {gift} of gifts)for(let variant=0;variant<8;variant++){
      const line=giftLine({name:'橘'.repeat(28),gift,venue:key},variant);
      assert.ok(line.text.includes(gift));assert.ok(speechText(line.spoken),line.spoken);
    }
  }
  assert.deepEqual(venueOptions('constructor','scene'),[]);
  for(const topic of ['skySun','skyRain','skySnow']){
    assert.equal(Object.hasOwn(topics,topic),false);
    for(const {key} of venues)assert.deepEqual(venueOptions(key,topic),[]);
  }
});
test('Every course stays silent through idle time, even after reconnect or a late start',async t=>{
  for(const {key} of venues){
    const f=setup(t,{key,mode:'ai'});
    for(const second of [0,9,60,75,122,153,179,180,360,540,684,ROUND-1]){
      f.at(second);assert.equal(await f.line(),null);
      f.online(false);f.online(true);
      assert.equal(await f.line(),null);
    }
    assert.deepEqual(f.requests,[]);
    assert.deepEqual(f.voices,[]);
  }
});

test('Model receives only enums, follows the same topic briefly and forgets it across rounds',async t=>{
  const f=setup(t,{mode:'ai'});
  for(const [time,round,angle] of [[28,1,'fresh'],[39,1,'followup'],[151,1,'fresh'],[30,2,'fresh']]){
    f.game.round=round;f.at(time);
    assert.ok(f.narrator.cue({topic:'running',name:'昵称甲',text:'原话不可发送'}));
    const answer=await f.line(),request=f.requests.at(-1);
    assert.equal(request.angle,angle);
    assert.deepEqual(Object.keys(request).sort(),['angle','phase','speaker','topic','venue','weather']);
    assert.ok(validInput(request));assert.equal(request.venue,'beach');
    if(time===39)assert.equal(answer.kind,'local');
  }
  assert.doesNotMatch(JSON.stringify([f.requests,f.narrator.memory,f.narrator.info()]),/昵称甲|原话不可发送/);
});
test('A stale AI reply cannot cross a lobby, venue, disconnect or new round',async t=>{
  for(const change of [f=>f.game.lobby={},f=>f.game.venue='xmas',f=>f.game.round++,f=>f.online(false)]){
    const gate=Promise.withResolvers(),f=setup(t,{mode:'ai',reply:()=>gate.promise});
    f.at(26);f.narrator.cue({topic:'running'});change(f);
    gate.resolve({source:'deepseek',text:'小熊在海边听海浪。'});
    assert.equal(await f.line(),null);assert.equal(f.voices.length,0);
  }
});
test('Offline request fixtures whitelist prompts and reject invented events and wrong scenery',async()=>{
  const requests=[];
  const v={topic:'scene',speaker:'一二',venue:'beach',weather:'sun',phase:'running',angle:'followup'};
  const fake=text=>new Companion({getKey:async()=>'offline-stub',send:async(_,opts)=>{
    requests.push(JSON.parse(opts.body).messages);
    return {ok:true,json:async()=>({choices:[{finish_reason:'stop',message:{content:text}}]})};
  }});
  for(const bad of [{name:'橘子'},{angle:'昵称'},{venue:'constructor'},{text:'观众原话'},{venue:'火星'}]){
    assert.equal((await fake('海浪').reply({...v,...bad})).error,'invalid');
  }
  assert.equal(requests.length,0);
  for(const line of ['海边加速啦！','海边投票赢了！','海边的缆车好高呀！','晴天的海边下雨啦！','海边比赛开始啦！','快送个礼物！','小耳朵真漂亮！']){
    assert.equal((await fake(line).reply(v)).reason,'invalid',line);
  }
  const result=await fake('帆船的白帆像不像纸飞机？').reply(v);
  assert.equal(result.source,'deepseek');
  assert.match(requests.at(-1)[1].content,/海边操场.*帆船.*刚聊过同类话题/);
  assert.doesNotMatch(JSON.stringify(requests),/橘子|观众原话|offline-stub/);
});
test('Run answers retain all locally grounded gift rules and avoid stale race-only instructions',async t=>{
  const f=setup(t,{mode:'ai'});
  const questions=['duration','like','freePlay','leader','water','flower','magic','beer','giant','banana','emperor','car','holdYi','holdBu','photoHelp','jumpHelp','weather','capacity','duration','like','lapTotal','lapDuration','haltHelp','napHelp'];
  let sec=24;
  for(const fact of questions){
    f.at(sec);sec+=6;
    assert.ok(f.narrator.cue({fact}),fact);
    const line=await f.line();
    assert.equal(line?.kind,'local',fact);assert.ok(speechText(line.text),line.text);
    if(fact==='duration')assert.match(line.text,/12分钟.*8秒.*起跑线/);
    if(fact==='lapDuration')assert.match(line.text,/36秒/);
    if(fact==='like')assert.match(line.text,/点赞/);
    assert.doesNotMatch(line.text,/客厅|两千赞|点赞达标|三人同选|三票|天气票/);
    if(fact==='weather')assert.match(line.text,/本场是晴天/);
    if(fact==='napHelp'||fact==='haltHelp')assert.doesNotMatch(line.text,/教练|四秒|叫醒/);
    if(fact==='lapTotal'||fact==='lapDuration')assert.doesNotMatch(line.text,/停|立正/);
  }
  assert.equal(f.requests.length,0);
  const c=new Variety(()=>0);
  c.note('一排小彩旗，像不像晾着的小手帕？');
  assert.ok(c.seen('一排小彩旗，像不像晾着的小手帕呀！'));
  for(const topic of Object.keys(topics))assert.ok(speechText(topics[topic][1]),topic);
});
