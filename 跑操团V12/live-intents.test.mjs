import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createInteractions} from './events.mjs';
import {parseRow} from './panel-events.mjs';
import {LIMIT,ROUND} from './gameplay/game.mjs';
import {speechText} from './companion.mjs';
import {localLine} from './intents.mjs';
import {replyOptions} from './reply-options.mjs';
import {venueFacts} from './venue-voice.mjs';

// Synthetic two-column and split accessibility rows, without a real reader,
// account, speech engine or model request.
const name='栗子球';
const read=(parts,singleChat=true)=>parseRow({area:'chat',structured:true,parts:[name,...parts]},
  {conversation:true,singleChat});
function setup(){
  const offers=[],cues=[];
  const io=createInteractions(()=>0,null,(cue,gift,viewer)=>cues.push({cue,gift,viewer}),false,
    message=>{offers.push(message);return true;});
  const g=io.game;
  io.heartbeatUpdate({connected:true});
  g.host.open();
  const send=event=>io.event(event).body;
  function chat(text){
    const row=read([text]);
    assert.deepEqual(row,{type:'chat',name,text});
    return send(row);
  }
  return {io,g,send,chat,offers,cues};
}

test('报名变体与关注、礼物、免费入队问题在本机回答，热身到合影均不占名额',()=>{
  const {io,g,chat,offers,cues}=setup();
  g.host.control('gifts',true);
  const phrases=[
    ...['加入。','加入！','加入～','加入加入','加入（已关注','加入（已关注）',
      '我都关注了 为什么不给我跑','我关注了，怎么还不能入队呢？','怎么进入？','能让我上入队吗？',
      '我已经关注怎么不让我跑','我关注了为什么没有我','我已经关注了为啥没进去',
      '怎么进队','我要跑','可以带上我吗','怎么才可以跑步','怎样进去','加入，加入，加入，加入，加入，加入']
      .map(text=>[text,'signup']),
    ['什么礼物可以弄？','giftHelp'],['一共有几次免费入队的机会？','freePlay'],
  ];
  for(const phase of ['lobby','race','photo']){
    if(phase==='race')g.tick(g.lobby.remaining);
    if(phase==='photo')g.tick(ROUND);
    assert.equal(g.phase,phase);
    for(const [text,intent] of phrases){
      assert.equal(read(['：',text.slice(0,2),text.slice(2)],false)?.type,'chat',text);
      const before=cues.length;
      assert.equal(chat(text).intent,intent,text);
      assert.equal(cues.length,before+(phase==='photo'?0:1),text);
      if(phase!=='photo'){
        const {cue,viewer,gift}=cues.at(-1);
        assert.equal(viewer,name);
        assert.equal(gift,undefined);
        assert.match(cue.roomAnswer,/发弹幕「加入」免费跑操/,text);
        if(intent!=='freePlay')assert.match(cue.roomAnswer,/任意礼物/,text);
        if(text.includes('关注'))assert.match(cue.roomAnswer,/关注/);
      }
    }
    assert.equal(g.players.length+g.pending.length+io.summary().nextSeats,0);
    assert.equal(io.summary().interaction.gifts,0);
  }
  assert.deepEqual(offers,[]);
});

test('免费入队问答不受礼物开关影响，收尾和合影提示排到下一场，不会代替观众入队',()=>{
  const {g,chat,offers,cues}=setup();
  for(const question of ['怎么加入','免费玩法','怎么玩','必须送礼才能入队吗']){
    chat(question);
    assert.match(cues.at(-1).cue.roomAnswer,/发弹幕「加入」免费跑操/);
    assert.doesNotMatch(cues.at(-1).cue.roomAnswer,/礼物/);
  }
  g.tick(g.lobby.remaining);
  g.tick(ROUND-2);
  for(const phase of ['race','photo']){
    assert.equal(g.phase,phase);
    for(const question of ['怎么加入','免费玩法']){
      chat(question);
      assert.match(g.host.recent[0].text,/发弹幕「加入」免费排到下一场/);
    }
    if(!g.photo)g.tick(2);
  }
  assert.equal(g.players.length+g.pending.length,0);
  assert.deepEqual(offers,[]);
});

test('主持人与小熊都提示免费口令，席位不足时讲清排队规则',()=>{
  for(const fact of ['join','freePlay']){
    for(const line of [localLine(fact),...replyOptions({fact}),...venueFacts(fact)]){
      assert.ok(speechText(line),line);
      assert.match(line,/「加入」/,line);
      assert.match(line,/免费/,line);
    }
    assert.match(localLine(fact,{count:LIMIT}),/本场已满.*「加入」.*下一场/);
    assert.match(localLine(fact,{count:LIMIT,nextFull:true}),/下一场已满/);
  }
});

test('关注通知、拒绝、冒充送礼及核对请求均不会造出入队记录，礼物区的真实格式才触发',()=>{
  const {io,g,chat,send,offers}=setup();
  chat('加入！');
  assert.match(g.host.recent[0].text,/发弹幕「加入」免费跑操/);
  assert.doesNotMatch(g.host.recent[0].text,/礼物/);
  g.host.control('gifts',true);
  for(const text of ['不想加入','取消报名','别让我入队！','拒绝 加入。'])assert.equal(chat(text).intent,'decline');
  for(const text of ['关注了主播','加入了主播的粉丝团','进入了直播间','加入（送出了小心心）',
    '加入，送出小心心','送出了小心心×2','加入（已关注）关注我','加\u200b入！','贴贴 @加入']){
    assert.equal(read([text]),undefined,text);
  }
  assert.equal(chat('小心心怎么没反应').intent,'missing');
  assert.deepEqual(offers,[]);
  assert.equal(g.players.length+g.pending.length+io.summary().interaction.gifts,0);
  const gift=parseRow({area:'gift',structured:true,parts:[name,'送出了','小心心','×1']});
  assert.equal(send(gift).action.action,'小心心');
  assert.equal(chat('加入～').intent,'signup');
  assert.match(g.host.recent[0].text,/已在本场/);
  assert.equal(g.players.length,1);
  assert.equal(io.summary().interaction.gifts,1);
});

test('普通聊天保持单句通道，已识别的入队、未入队玩法和具体礼物问题继续走原规则',()=>{
  const {chat,offers}=setup();
  const comments=['队形错了','怎么进入梦乡','小熊队形是不是变了'];
  for(const text of comments)assert.equal(chat(text).intent,'singleChat',text);
  assert.equal(chat('怎么加入').intent,'join');
  assert.equal(chat('我不想入队也能玩吗').intent,'freePlay');
  for(const text of ['没钱能跑吗','我没送礼也可以跑步么','我不花钱能加入吗'])assert.equal(chat(text).intent,'freePlay');
  for(const text of ['请问，怎么玩呀？','新来的咋玩','如何玩','这个游戏怎么互动啊'])assert.equal(chat(text).intent,'howTo');
  assert.equal(chat('什么礼物可以弄水枪').intent,'water');
  assert.deepEqual(offers,comments);
});
