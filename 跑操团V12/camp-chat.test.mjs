import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as settle} from 'node:timers/promises';
import {createInteractions} from './events.mjs';
import {parseRow} from './panel-events.mjs';
import {hostedCommand} from './intents.mjs';
import {Commentary} from './commentary.mjs';
import {PHOTO,ROUND,WARMUP} from './gameplay/game.mjs';

function scene(onCue){
  const cues=[],offers=[];
  const io=createInteractions(()=>0,null,onCue??((cue,gift,name)=>cues.push({cue,gift,name})),
    false,text=>{offers.push(text);return true;});
  io.heartbeatUpdate({connected:true});
  const g=io.game;
  g.host.open();
  const chat=(text,uid='tea',id)=>{
    const cut=text.codePointAt(0)>0xffff?2:1;
    const chunks=/\s/u.test(text[cut])?[text]:[text.slice(0,cut),text.slice(cut)];
    const row=parseRow({area:'chat',structured:true,parts:['小茶','：',...chunks]},
      {conversation:true,singleChat:false});
    assert.equal(row?.text,text);
    return io.event({...row,uid,...(id?{id}:{})}).body;
  };
  const count=(key='votes')=>{
    const {yi,bu}=g.camps.snapshot();
    return [yi[key],bu[key]];
  };
  return {io,g,chat,cues,offers,count,last:()=>g.host.recent[0].text};
}

test('加油每条一票，同条重读不加票，换派不撤票，问加速不会代投或入队',()=>{
  const {io,g,chat,cues,offers,count,last}=scene();
  assert.equal(g.host.gifts,false);
  assert.equal(chat('一二加油','a','first').intent,'campYi');
  assert.equal(cues[0].name,'小茶');
  assert.equal(cues[0].gift,undefined);
  assert.doesNotMatch(cues[0].cue.roomAnswer,/礼物|跟跑|入队/);
  assert.equal(chat('布布加油','a','first').ignored,'duplicate');
  chat('布布加油！','b');
  assert.deepEqual(count(),[1,1]);
  chat('哪派领先');
  assert.match(last(),/热身.*一起出发/);
  chat('一二加油','a','second');
  assert.match(last(),/还差8票/);
  assert.deepEqual(count('members'),[1,1]);
  g.tick(WARMUP);g.tick(60);
  assert.equal(chat('加速','a').intent,'campHelp');
  assert.deepEqual(count(),[2,1]);
  chat('布布加油!','a');
  chat('布布加油','a');
  assert.deepEqual(count(),[2,3]);
  assert.deepEqual(count('members'),[0,2]);
  assert.equal(chat('我是哪派','a').intent,'campStatus');
  assert.match(last(),/支持的是布布派/);
  assert.equal(chat('哪派人多').intent,'campMembers');
  assert.match(last(),/一二派0人，布布派2人/);
  assert.equal(chat('主持人，哪派领先？').intent,'campLead');
  assert.match(last(),/两派并跑/);
  assert.equal(cues.at(-1).cue.preferred,'主持人');
  assert.equal(chat('哪派票多').intent,'campVotes');
  assert.match(last(),/一二派2票，布布派3票/);
  assert.equal(g.players.length+g.pending.length+io.summary().interaction.gifts,0);
  assert.deepEqual(offers,[]);
});

test('同人每十条加油触发一次加速，热身蓄力，不逐条重复欢迎',()=>{
  const {g,chat,cues,count,last}=scene();
  for(let i=1;i<=20;i++){
    assert.equal(chat('一二加油','a',i).intent,'campYi');
    assert.deepEqual(count(),[i,0]);
    assert.deepEqual(count('boost'),[Math.floor(i/10)*8,0]);
    assert.deepEqual(count('members'),[1,0]);
    assert.equal(cues.length,1+Math.floor(i/10));
  }
  assert.equal(g.snapshot().activity.target,-1);
  assert.match(last(),/一二派.*10票.*开跑.*加速/);
  g.tick(WARMUP);
  assert.deepEqual(count('boost'),[16,0]);
  for(let i=0;i<10;i++)chat('布布加油','b');
  assert.match(last(),/布布派.*10票.*加速/);
  assert.deepEqual(count('boost'),[16,8]);
  chat('布布加油','b');
  assert.equal(chat('应援还差几票加速').intent,'campProgress');
  assert.match(last(),/一二派还差10票，布布派还差9票/);
});

test('旧口令和问法给出新玩法说明，寻物、比心、普通鼓劲和点名都不投票',()=>{
  const {g,chat,offers,count,last}=scene();
  for(const text of ['怎么加入阵营','怎么换派','我可以免费应援吗','加入一二派？','主持人，加入布布派',
    '一二派','布布派','我选一二派','支持布布派','一二加油？','主持人，布布加油']){
    assert.equal(chat(text).intent,'campHelp',text);
    assert.match(last(),/一二加油.*布布加油.*免费应援/);
  }
  assert.equal(chat('加入一二派能跟跑吗').intent,'campRunner');
  assert.match(last(),/不会生成跟跑小熊/);
  assert.equal(chat('应援怎么玩').intent,'campRules');
  assert.match(last(),/重复投.*10票.*8秒/);
  assert.equal(chat('不要加入一二派').intent,'decline');
  g.tick(WARMUP);
  for(const text of ['加油','一二比个心','找找','一二','布布'])chat(text);
  assert.deepEqual(count(),[0,0]);
  assert.equal(g.players.length,0);
  assert.deepEqual(offers,[]);
});

test('整句加油兼容常用表情、空格和队名，不走模型，重复事件只投一次',()=>{
  const {g,chat,cues,offers,count}=scene();
  g.tick(WARMUP);
  const cheers=[
    ['campYi',['一二加油❤️','[比心]一 二 队 加油！','一二　加 油[鼓掌]','💪🏽一二派加油🫶🏼','一二 加油！！！']],
    ['campBu',['布布 加油','布 布加 油👍','布布派加油','布布队加油！','🌟 布布 加油 [爱心]']]
  ];
  let n=0;
  for(const [action,messages] of cheers)for(const message of messages){
    const id='vote'+(++n);
    assert.equal(chat(message,id,id).intent,action,message);
    assert.equal(chat(message,id,id).ignored,'duplicate');
  }
  assert.deepEqual(count(),[5,5]);
  assert.equal(g.players.length,0);
  assert.equal(cues.length,10);
  assert.ok(cues.every(({cue})=>!cue.preferred));
  assert.deepEqual(offers,[]);
});

test('两队都接受队名后逗号、末尾语气词和常用正向表情，每条只加一票',()=>{
  const {chat,count,offers}=scene();
  let seq=0;
  for(const [team,action] of [['布布','campBu'],['一二','campYi']]){
    for(const cheer of ['，加油！','队, 加油呀！','派，加油啦','加油啊.','加油.',
      '加油[送心]','加油[爱你]','加油[握拳]','加油[心动]','加油[加油加油]']){
      const text=team+cheer,id='new'+(++seq);
      assert.equal(chat(text,'a',id).intent,action,text);
      assert.equal(chat(text,'a',id).ignored,'duplicate');
    }
  }
  assert.deepEqual(count(),[10,10]);
  assert.deepEqual(offers,[]);
});

test('口令只兼容紧跟在表情后的变体选择符',()=>{
  for(const icon of ['⚡\ufe0f','⛽\ufe0e','💪\ufe0f','👍\ufe0f','❤️']){
    assert.equal(hostedCommand('布布加油'+icon)?.action,'campBu',icon);
    assert.equal(hostedCommand(icon+'一二加油')?.action,'campYi',icon);
  }
  for(const text of ['布\ufe0f布加油','一二加油\ufe0e','布布加油👎\ufe0f','一二加油？⚡\ufe0f']){
    assert.ok(!['campYi','campBu'].includes(hostedCommand(text)?.action),text);
  }
});

test('引用、问句、否定、并列和礼物名称即使有装饰也不投票',()=>{
  const {io,g,count}=scene();
  g.tick(WARMUP);
  for(const text of ['“一二加油”','发「布布加油」','一二队加油？','布布加油❓','一二加油？❤️',
    '布布加油会换道吗','一二加油吗','一二加油[不要]','不要布布加油','一二加油👎',
    '给一二加油','布布加油鸭','一二加油布布加油','一二加油！一二加油！','一二加油[布布]','一二[加油]',
    '布布，加油呀？','一二加油啦吗','一二，加油鸭','布布,加油呀呀','布布，加油加油','布布，加油！布布，加油！',
    '一二加油呀，布布加油啦','「布布，加油呀！」','不要布布，加油呀','一二加油[不要]','布布[加油加油]',
    '布布[加油]啊','[握拳][加油]','[一二]加油','布布[爱你]加[油]']){
    io.event({type:'chat',name:'小茶',uid:'a',text});
    assert.deepEqual(count(),[0,0],text);
  }
  assert.equal(g.players.length,0);
});

test('入场前可以选队，跟跑后加油只投票，票数不同也能同时冲线，换场清零',()=>{
  const {io,g,chat,count,last}=scene();
  g.host.control('gifts',true);
  const gift=(uid,gift)=>io.event({type:'gift',uid,gift,name:'小茶'}).body;
  gift('a','小心心');
  assert.deepEqual(count(),[0,0]);
  chat('我在哪个阵营','a');
  assert.match(last(),/还没选派/);
  chat('布布加油','a');
  assert.match(last(),/投给布布派.*仍跟着一二派/);
  for(let i=0;i<2;i++)chat('布布加油','a');
  chat('一二加油','b');
  gift('b','纸飞机');
  assert.deepEqual(g.players.map(p=>p.camp),['yi','yi']);
  chat('一二加油','a');
  assert.deepEqual(g.players.map(p=>p.camp),['yi','yi']);
  assert.deepEqual(count('members'),[2,0]);
  g.tick(WARMUP);g.tick(ROUND);
  chat('一二加油','a');
  assert.match(last(),/正在合影/);
  chat('哪派赢了');
  assert.match(last(),/同时冲线.*打平/);
  assert.deepEqual(count(),[2,3]);
  g.tick(PHOTO);
  assert.deepEqual(count(),[0,0]);
  assert.deepEqual(count('members'),[0,0]);
});

test('解说按实际进度报差距，冲刺结束后仍领先，追平和反超随时更新',()=>{
  const {g,chat,last}=scene();
  const cheer=who=>{for(let i=0;i<10;i++)chat(who+'加油');};
  g.tick(WARMUP);
  assert.equal(chat('加速能多跑多少米').intent,'campBoost');
  assert.match(last(),/8秒.*16米.*保留/);
  assert.equal(chat('比赛怎么赢').intent,'campRules');
  assert.match(last(),/先跑完20圈/);
  cheer('一二');g.tick(.1);
  chat('谁在前面');assert.match(last(),/一二派领先不到1米/);
  g.tick(30);
  chat('一二领先多少米');assert.match(last(),/一二派领先约16米/);
  cheer('布布');g.tick(8);
  chat('哪队领先');assert.match(last(),/两派并跑/);
  cheer('布布');g.tick(8);
  chat('现在差几米');assert.match(last(),/布布派领先约16米/);
  g.tick(g.remaining);
  chat('谁赢了');assert.match(last(),/布布派先冲线.*16米/);
  chat('跑了多久');assert.match(last(),/约717秒/);
  g.tick(PHOTO);
  chat('上场谁赢了');assert.match(last(),/上场布布派获胜.*20圈/);
});

test('提前合影只记录现有进度，不报比赛胜负',()=>{
  const {g,chat,last}=scene();
  g.tick(WARMUP);
  for(let i=0;i<10;i++)chat('一二加油');
  g.tick(8);g.event('photo');
  chat('谁赢了');
  assert.match(last(),/提前合影.*没有决出胜负/);
  g.tick(PHOTO);
  chat('上场回顾');assert.match(last(),/提前合影/);
});

test('询问跟跑或应援时说明两者，旧礼物问法仍可用，提问不改投票',()=>{
  const {io,g,chat,count,last}=scene();
  g.host.control('gifts',true);
  chat('一二加油','a');
  chat('我是哪派','a');
  assert.match(last(),/支持的是一二派.*没有跟跑小熊/);
  io.event({type:'gift',uid:'a',gift:'送你花花',name:'小茶'});
  for(const q of ['我是哪派','我的小熊在哪条跑道','我跟着谁跑']){
    assert.equal(chat(q,'a').intent,'campStatus');
    assert.match(last(),/支持的是一二派.*跟着布布派跑/);
  }
  for(const text of ['怎么换道','怎么换队','一二加油能换熊吗','加油会松手吗']){
    assert.equal(chat(text,'a').intent,'campLane');
    assert.match(last(),/加油只投票.*大啤酒.*牵手/);
  }
  for(const q of ['大啤酒','怎么换性别','换熊换道']){
    assert.equal(chat(q,'a').intent,'beer');
    assert.match(last(),/换熊换道/);
  }
  assert.deepEqual(count(),[1,0]);
});

test('主持通道先念昵称，忙时照常计票且不补排语音',async t=>{
  let n;
  const {g,chat,count}=scene((...args)=>n.cue(...args));
  const heard=[];
  n=new Commentary({game:g,now:()=>0,connected:()=>true,api:{used:0},
    voice:{async render(_,text){heard.push(text);return Buffer.alloc(44+48000).toString('base64');},close(){}}});
  t.after(()=>n.close());
  n.setMode('local');
  chat('一二加油','a');chat('布布加油','b');
  await settle();
  assert.equal(heard.length,1);
  assert.match(heard[0],/^小茶，你为一二派投了一票/);
  assert.doesNotMatch(heard[0],/还差/);
  assert.deepEqual(count(),[1,1]);
});
