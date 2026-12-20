// Offline only. No reader, default key provider, network or voice worker.
import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as settle} from 'node:timers/promises';
import {Companion,validInput,speechText,topics} from './companion.mjs';
import {Commentary} from './commentary.mjs';
import {venues} from './gameplay/venues.mjs';
import {Game,gifts} from './gameplay/game.mjs';
import {venueOptions,openingLines,venueFacts,venuePrompt,shapeOptions} from './venue-voice.mjs';
import {createInteractions} from './events.mjs';
import {giftLine} from './gift-lines.mjs';
import {Variety} from './variety.mjs';

const clip=Buffer.alloc(48044).toString('base64');
function setup(t,{key='beach',reply,render,mode='local'}={}){
  let now=0,connected=true;
  const requests=[],voices=[];
  const game=new Game({demo:false});
  game.venue=key;
  game.venueResult={venue:key,reason:'vote',count:3,total:5};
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
test('Four original sets of local scene, weather and chat lines are distinct, short and safe',()=>{
  const seen=new Set();
  for(const {key,name} of venues){
    assert.ok(venuePrompt(key).includes(name));
    for(const topic of ['scene','skySun','skyRain','skySnow','frontRow','backRow','music','relax','running','greet']){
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
  assert.ok(venueOptions('xmas','skySun').every(s=>!/太阳|阳光/.test(s)));
});
test('Opening describes the settled result, never duplicates changed votes or invents winners',async t=>{
  const f=setup(t,{mode:'ai'});
  f.game.lobby={venueVotes:{tulip:0,xmas:0,beach:0,snow:0}};
  for(const venue of ['snow','beach','beach'])f.narrator.cue({topic:'venueVote',venue,name:'隐私昵称'});
  f.at(8);assert.equal(await f.line(),null);assert.equal(f.voices.length,0);
  f.game.lobby=null;f.at(9);
  assert.match((await f.line()).text,/海边操场.*3票/);
  assert.equal(f.requests.length,0);
  assert.doesNotMatch(JSON.stringify([f.narrator.memory,f.narrator.info()]),/隐私昵称/);
  for(const sample of [
    {venue:'tulip',count:8,total:9,reason:'vote'},
    {venue:'beach',count:0,total:0,reason:'random'},
    {venue:'beach',count:4,total:5,reason:'tie'},
    {venue:'beach',count:-1,total:9,reason:'vote'},
    null,
  ])for(const line of openingLines('beach',sample))assert.doesNotMatch(line,/票|最高|第一/);
  for(const line of openingLines('beach',{venue:'beach',count:0,total:0,reason:'random'})){
    assert.match(line,/抽.*海边操场/);assert.ok(speechText(line));
  }
  for(const line of openingLines('beach',{venue:'beach',reason:'tie',count:2,total:4})){
    assert.match(line,/打平|并列/);assert.ok(speechText(line));
  }
});
test('Idle opportunities use local lines only, skip missed windows and never fire twice',async t=>{
  const f=setup(t,{mode:'ai'});
  f.at(5);assert.equal(await f.line(),null);
  f.narrator.voiceGap=2;f.at(7);assert.equal(await f.line(),null);
  f.narrator.voiceGap=7;
  for(const time of [10,62,124,188,254]){
    f.at(time);assert.equal((await f.line()).kind,'local');
    f.at(time+2);assert.equal(await f.line(),null);
  }
  assert.equal(f.voices.length,5);assert.equal(new Set(f.voices.map(v=>v[1])).size,5);
  assert.equal(f.requests.length,0);
  f.online(false);f.online(true);f.at(260);assert.equal(await f.line(),null);
  f.game.round++;f.game.venue='snow';f.at(6);assert.match((await f.line()).text,/雪地操场/);
  f.game.photoUntil=400;f.at(65);assert.equal(await f.line(),null);
});
test('A single optional mid-race aside describes only the local track and yields to questions',async t=>{
  for(const key of ['oval','square']){
    const f=setup(t,{mode:'ai'});
    f.game.trackShape=key;
    const options=shapeOptions(key);
    assert.equal(options.length,4);
    for(const line of options)assert.ok(speechText(line));
    f.at(61);assert.ok(!options.includes((await f.line()).text));
    f.at(123);assert.ok(options.includes((await f.line()).text));
    assert.equal(f.requests.length,0);
    f.at(132);assert.equal(await f.line(),null);
    f.at(150);f.narrator.cue({topic:'running'});await f.line();
    assert.doesNotMatch(JSON.stringify(f.requests),/trackShape|oval|square|圆角|椭圆/);
    const busy=setup(t);
    busy.game.trackShape=key;
    busy.at(117);busy.narrator.cue({fact:'weather'});await busy.line();
    busy.at(121);assert.equal(await busy.line(),null);
  }
  assert.deepEqual(shapeOptions('unknown'),[]);
});
test('Real local event flow counts the last vote once and reads back only the settled seats',async t=>{
  let narrator;
  const intake=createInteractions(()=>0,null,(v,gift)=>narrator.cue(v,gift),true);
  const g=intake.game;
  narrator=new Commentary({game:g,now:()=>g.now*1000,connected:()=>!g.lobby,
    voice:{async render(){return clip;},close(){}},api:{used:0,reply(){assert.fail('unexpected model request');}}});
  t.after(()=>narrator.close());
  narrator.setMode('local');
  intake.heartbeatUpdate({connected:true});
  for(const [name,text] of [['小甲','雪地'],['小甲','郁金香'],['小乙','郁金香']]){
    assert.ok(intake.event({type:'chat',name,text}).body.ok);
  }
  assert.equal(narrator.frame(),null);
  g.observeTotal(2000,g.round,'preview');g.tick(7);narrator.tick();await settle();
  assert.match(narrator.frame().text,/郁金香校园.*2票/);
  assert.doesNotMatch(JSON.stringify(narrator.frame()),/小甲|小乙/);
});
test('A real question takes an unpublished idle slot and does not interrupt an already playing gift',async t=>{
  let first=true;
  const gate=Promise.withResolvers();
  const f=setup(t,{render(){if(first){first=false;return gate.promise;}return clip;}});
  f.at(7);assert.equal(f.voices.length,1);
  assert.ok(f.narrator.cue({fact:'weather'}));
  gate.resolve(clip);
  assert.match((await f.line()).text,/天气|晴天/);
  f.at(10);
  f.narrator.cue({topic:'arrive'},{name:'花生',uid:'p',gift:'小心心',count:1});
  const thanks=await f.line();
  assert.match(thanks.text,/花生/);assert.match(thanks.text,/海边/);
  f.narrator.cue({fact:'missing'});assert.equal((await f.line()).seq,thanks.seq);
  f.at(12);assert.match((await f.line()).text,/核对|重复/);
  f.at(19);assert.equal(await f.line(),null);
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
  const questions=['duration','like','freePlay','leader','water','flower','hug','beer','giant','banana','emperor','car','holdYi','holdBu','photoHelp','jumpHelp','weather','capacity','duration','like','lapTotal','lapDuration','haltHelp','napHelp'];
  let sec=24;
  for(const fact of questions){
    f.at(sec);sec+=9;
    assert.ok(f.narrator.cue({fact}),fact);
    const line=await f.line();
    assert.equal(line?.kind,'local',fact);assert.ok(speechText(line.text),line.text);
    if(fact==='duration')assert.match(line.text,/5分钟.*8秒.*客厅/);
    if(fact==='like')assert.match(line.text,/客厅/);
    if(fact==='napHelp'||fact==='haltHelp')assert.doesNotMatch(line.text,/教练|四秒|叫醒/);
    if(fact==='lapTotal'||fact==='lapDuration')assert.doesNotMatch(line.text,/停|立正/);
  }
  assert.equal(f.requests.length,0);
  const c=new Variety(()=>0);
  c.note('一排小彩旗，像不像晾着的小手帕？');
  assert.ok(c.seen('一排小彩旗，像不像晾着的小手帕呀！'));
  for(const topic of Object.keys(topics))assert.ok(speechText(topics[topic][1]),topic);
});
