import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createInteractions} from './events.mjs';
import {parseRow} from './panel-events.mjs';
import {classify,hostedCommand,localLine} from './intents.mjs';
import {approvedTalk} from './track-talk.mjs';

const row=text=>parseRow({area:'chat',structured:true,parts:['小榛','：',text]},
  {conversation:true,singleChat:true});
function session(offerChat){
  const cues=[];
  const io=createInteractions(()=>1000,null,cue=>cues.push(cue),false,offerChat);
  const g=io.game;
  io.heartbeatUpdate({connected:true});
  g.host.open();
  g.tick(g.lobby.remaining);assert.equal(g.phase,'race');
  let n=0;
  const chat=text=>{
    const item=row(text);
    assert.equal(item?.type,'chat',text);
    return io.event({...item,id:String(++n)}).body;
  };
  return {io,g,cues,chat};
}

test('寻物与天气问法优先解释规则，不开题、不改天气、不触发加入或调用模型',()=>{
  const {io,g,chat}=session(()=>assert.fail('规则问题不外发'));
  for(const [action,query,answer] of [
    ['seekHelp',['找找怎么玩','我也可以找星星吗','请问，怎么才能玩寻物呀？','那个图标要在哪找','没入队也能找爱心吗','找图标要发什么'],/一二.*布布/],
    ['weatherHelp',['我没进队能投票吗','要几个人才能下雪','我这个没进队的能投票吗','换天气要多少票？','没入队可以投下雨吗','还差几票才能换成晴天'],/三人/],
  ])for(const text of query){
    assert.deepEqual(hostedCommand(text),{action},text);
    assert.equal(chat(text).intent,action,text);
    assert.match(g.host.recent[0].text,answer);
  }
  assert.equal(g.activities.active,null);
  assert.equal(g.players.length,0);
  assert.deepEqual(io.votes(),{rain:0,sun:0,snow:0});
  assert.equal(classify('怎么找我的那只小熊'),'findHelp');
  assert.doesNotMatch(localLine('count',{count:0}),/热身/);
  assert.equal(chat('下雪').intent,'snow');
  assert.equal(io.votes().snow,1);
  assert.equal(chat('找找').intent,'play');
  assert.equal(g.activities.active.kind,'seek');
});

test('明确的比心动作请求只给指定小熊应援，礼物名或复述不触发动作',()=>{
  const {g,chat,io}=session(()=>assert.fail('应援不外发'));
  for(const [text,cheer] of [
    ['比个心','布布'],['布布能不能给我比个心','布布'],['一二，给我比一个心吧！','一二'],['小白熊比个心','一二'],
  ]){
    assert.deepEqual(hostedCommand(text),{action:'play',cheer});
    assert.equal(chat(text).intent,'play');
    assert.equal(g.activities.active.target,cheer==='一二'?-1:-2);
  }
  for(const text of ['比心','布布比心','送出比心','我没送比心','比个心有什么用','不想让你比个心','他说比个心','一二和布布比个心']){
    assert.notEqual(hostedCommand(text)?.action,'play',text);
    assert.notEqual(row(text)?.type,'gift',text);
  }
  assert.equal(row('比心'),undefined);
  assert.equal(io.summary().interaction.gifts,0);
  assert.equal(g.players.length,0);
});

test('不同日常表达能匹配本机话题且解说只使用词库里的句子',()=>{
  const {chat,g,cues,io}=session();
  for(const text of [
    '头一回刷到小熊啦','我刚好刷到这里','一二喜欢哪种颜色呀','你们平时最爱啥颜色',
    '今天上课差点迟到了','最近工作压力很大','我肚子饿扁了','跑完步我们去吃饺子吧',
    '小熊想不想吃蛋糕呀','布布会讲冷笑话吗','说个段子呗','你们能唱首歌吗',
    '这曲子好好听','小熊喜欢听哪种歌呢','两只熊谁最爱赖床呀','小熊的跑鞋从哪买的',
  ]){
    const before=cues.length;
    assert.ok(chat(text).intent,text);
    assert.equal(cues.length,before+1,text);
    const line=cues.at(-1).trackLine;
    assert.ok(approvedTalk(line),text);
    assert.ok(g.host.recent[0].text.endsWith(line),text);
    assert.ok(!JSON.stringify(cues.at(-1)).includes('小榛'));
  }
  assert.equal(g.players.length,0);
  assert.equal(io.summary().interaction.gifts,0);
});
