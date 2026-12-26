import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createInteractions} from './events.mjs';
import {WARMUP} from './lobby.mjs';
import {parseRow,tracker} from './panel-events.mjs';
import {ROUND,PHOTO,LAP,LIMIT,gifts,teamRules} from './gameplay/game.mjs';
import {venueFor} from './gameplay/venues.mjs';
import {seeded} from './gameplay/field.mjs';
import {isFactIntent} from './intents.mjs';
import {runningOrder} from './gameplay/field.mjs';
import {speechText} from './companion.mjs';

const row=(text,name='小雨')=>({area:'chat',structured:true,parts:[name,'：',text]});
const read=entry=>parseRow(entry,{conversation:true});

function boot(preview=true){
  let now=0,serial=0;
  const cues=[];
  const api=createInteractions(()=>now,null,(cue,local)=>cues.push({cue,local}),preview);
  const g=api.game;
  const heartbeat=()=>api.heartbeatUpdate({connected:true});
  heartbeat();
  const send=(event,props)=>api.event({id:++serial,...event,...props}).body;
  const chat=(text,name='小雨',props)=>{
    const event=read(row(text,name));
    assert.ok(event,text);
    return send(event,props);
  };
  const gift=(gift,name='小雨',props)=>send({type:'gift',name,gift},props);
  return {api,g,chat,gift,cues,advance:ms=>{now+=ms;},latest:()=>g.host.recent[0]?.text,
    depart(){g.tick(g.lobby.remaining);assert.equal(g.phase,'race');}};
}

test('正式模式各阶段只有独立的加入口令可入队，问句、进场提示和礼物名不占位',()=>{
  const {api,g,chat,depart}=boot(false);
  g.host.open();g.host.control('gifts',true);
  const inspect=()=>{
    for(const word of ['报名','怎么加入','怎么加入。','不想加入。','加入？','加入。。','加入。吗','主持人，加入。','报到','我要报名','我要加入','报名跑步','加入跑步','加入跑操','找我']){
      assert.equal(chat(word).ok,true,word);
    }
    for(const text of ['怎么加入','加入...','「加入」','报到','找我','贴贴 @一二','同意','取消贴贴']){
      const outcome=g.dispatch({type:'chat',text,name:'小雨'});
      assert.ok(!outcome.ok || outcome.ignored==='race_only',text);
    }
    for(const text of ['❤️❤️❤️❤️','小心心×99','送出了小心心']){
      assert.equal(read(row(text)),undefined);
    }
    assert.equal(g.players.length,0);
    assert.equal(g.pending.length,0);
    assert.equal(api.summary().nextSeats,0);
    assert.equal(api.summary().interaction.gifts,0);
  };
  inspect();depart();inspect();g.tick(ROUND-2);inspect();g.tick(2);inspect();
  g.tick(PHOTO);assert.equal(g.phase,'lobby');assert.equal(g.players.length,0);
});

test('带等级加入后，无等级的送礼仍找到同一人，尾号相同的数字昵称各占自己的席位',()=>{
  const {api,g}=boot(false);
  g.host.open();g.host.control('gifts',true);
  const panel=tracker({seed:'nicknames',conversation:true,singleChat:true});
  const rows=[];
  panel.tick(rows);
  function send(area,parts,images=[]){
    rows.push({area,parts,images,structured:true,key:'trial-'+rows.length});
    const events=panel.tick(rows);
    assert.equal(events.length,1);
    assert.equal(api.event(events[0]).body.ok,true);
  }
  send('chat',['36','小云102','：','加入。'],[0]);
  send('gift',['小云102','送出','小心心','×1']);
  send('chat',['荣誉等级13','用户1234567890','：','加入']);
  send('chat',['9876567890','：','加入']);
  send('chat',['小ྀི熊ྀི🎀','：','加入']);
  assert.deepEqual(g.players.map(p=>p.name),['小云102','尾号7890','尾号7890','小熊']);
  assert.equal(new Set(g.players.map(p=>p.id)).size,4);
  assert.equal(api.summary().hearts.checkins,1);
});

test('手机补上的中英文句号也能免费加入，重复口令不多占位，合影时只排一次',()=>{
  const {g,chat,depart,api}=boot(false);
  g.host.open();
  for(const [name,word] of [['小雨','加入。'],['阿云','加入.'],['团团','　加入 ． '],['青松','加入｡']]){
    assert.deepEqual(chat(word,name).action,{type:'chat',action:'加入',queued:false});
    chat('加入',name);
  }
  assert.equal(g.players.length,4);
  depart();
  chat('加入。','小雨');
  chat(' 加入 。 ','小满');
  assert.equal(g.players.length,5);
  g.tick(ROUND);
  assert.ok(chat('加入。','小鹿').action.queued);
  chat('加入.','小鹿');
  assert.equal(g.pending.length,1);
  g.tick(PHOTO);
  assert.deepEqual(g.players.map(p=>p.name),['小鹿']);
  assert.equal(api.summary().interaction.gifts,0);
});

test('12 种礼物分别测试新观众，礼物名只查规则，收到礼物才入队',()=>{
  assert.equal(gifts.length,12);
  for(const rule of gifts){
    const {g,chat,gift}=boot(false);
    g.host.open();g.host.control('gifts',true);
    assert.equal(chat(rule.gift).ok,true);
    assert.equal(g.players.length,0);
    assert.ok(gift(rule.gift).ok,rule.gift);
    assert.equal(g.players.length,1);
    assert.equal(g.players[0].name,'小雨');
  }
});

test('普通礼物只入队或打卡，不替换已登记的动作，不冒充小心心或触发特效解说',()=>{
  const {api,g,chat,gift,cues,latest}=boot();
  chat('怎么加入');
  assert.match(latest(),/任意礼物/);
  api.event({id:'chat',type:'chat',text:'纸飞机',name:'小雨'});
  assert.equal(g.players.length,0);
  const before=cues.length;
  const first=gift('纸飞机','小雨',{comboId:'a',count:2});
  assert.equal(first.action.action,'纸飞机');
  assert.match(latest(),/加入跑操/);
  assert.equal(g.players.length,1);
  assert.equal(g.effects.length,0);
  assert.equal(gift('纸飞机','小雨',{comboId:'a',count:2}).ignored,'unchanged_combo');
  assert.equal(gift('纸飞机','小雨',{comboId:'a',count:3}).action.count,1);
  assert.match(latest(),/跑操打卡/);
  assert.ok(cues.length>before);
  for(const {cue,local} of cues.slice(before)){
    assert.deepEqual(cue,{topic:'arrive'});
    assert.equal(local.ordinary,true);
    assert.equal(local.gift,undefined);
  }
  assert.equal(api.summary().hearts.received,0);
  assert.ok(gift('墨镜').ok);
  const registered=structuredClone(g.effects);
  assert.equal(registered[0].kind,'emperor');
  assert.ok(gift('闪亮星星').ok);
  assert.deepEqual(g.effects,registered);
  assert.equal(g.players.length,1);
  g.tick(WARMUP);
  assert.equal(g.phase,'race');
  assert.deepEqual(g.effects,registered);
});

test('普通礼物仍需有效名称和数量，到合影前两秒及合影时排到下一场',()=>{
  const {g,gift,latest,depart}=boot();
  for(const name of ['',null,'礼物图标','未知礼物','图片','x3','纸飞机×0','纸飞机x未知','名'.repeat(33)]){
    assert.equal(gift(name).error,'unsupported_gift',String(name));
  }
  assert.equal(gift('纸飞机','小雨',{count:0}).error,'invalid_count');
  assert.equal(g.players.length,0);
  depart();g.tick(ROUND-2);
  const before=latest();
  assert.ok(gift('纸飞机').action.queued);
  assert.equal(latest(),before);
  g.tick(2);
  assert.ok(gift('星星','小满').action.queued);
  assert.equal(latest(),before);
  assert.equal(g.players.length,0);
  g.tick(PHOTO);
  assert.equal(g.lobby.remaining,WARMUP);
  assert.deepEqual(g.players.map(p=>p.name),['小雨','小满']);
  assert.equal(g.pending.length,0);
  assert.equal(g.effects.length,0);
});

test('加入与礼物共用身份，其他报名词只查询，同名不同人仍独立定位',()=>{
  const {api,g,chat,gift,latest,depart,cues}=boot();
  assert.equal(api.summary().allowChatJoin,true);
  assert.equal(chat('怎么加入').intent,'join');
  assert.match(latest(),/「加入」免费/);
  assert.equal(chat('我在').intent,'locate');
  assert.equal(g.players.length,0);
  chat('报名','小雨',{id:'first',uid:'a'});
  assert.equal(chat('加入','小雨',{id:'first',uid:'a'}).ignored,'duplicate');
  for(const text of ['报到','我要报名','我要加入','加入跑操','报名跑步','找我','❤️❤️❤️❤️']){
    const item=read(row(text));
    if(text==='❤️❤️❤️❤️'){assert.equal(item,undefined);continue;}
    assert.equal(chat(text,'小雨',{uid:'a'}).ok,true);
    assert.doesNotMatch(latest(),/成功|报名免费|免费入队|已入队/);
  }
  assert.equal(g.players.length,0);
  assert.equal(g.pending.length,0);
  assert.ok(cues.every(c=>!c.local));
  assert.equal(api.summary().hearts.received,0);
  assert.equal(api.summary().interaction.gifts,0);
  gift('小心心','小雨',{uid:'a'});
  chat('加入','小雨',{uid:'a'});
  assert.match(latest(),/已在本场/);
  assert.equal(g.players.length,1);
  assert.deepEqual(g.snapshot().players.map(p=>p.id),[g.players[0].id]);
  chat('我要报名','小雨',{uid:'b'});
  assert.equal(g.players.length,1);
  gift('小心心','小雨',{uid:'b'});
  assert.equal(g.players.length,2);
  chat('查队','小雨',{uid:'a'});
  assert.equal(g.lobby.locateId,g.players[0].id);
  assert.ok(g.lobby.locateUntil>g.lobby.time);
  depart();g.tick(8);
  chat('找我','小雨',{uid:'b'});
  assert.ok(g.players[1].highlight>g.now && g.players[0].highlight<=g.now);
  assert.match(latest(),/点亮/);
  assert.equal(chat('加入','小川').action.action,'加入');
  assert.equal(g.players.length,3);
  assert.equal(gift('小心心','小川').action.queued,false);
  assert.equal(g.players.length,3);
});

test('统计只计业务事件，互动未开启、暂停、过期连接与重复 ID 都不改变队伍',()=>{
  const {g,api,chat,gift,advance}=boot(false);
  assert.equal(api.summary().interaction.lastHandledMs,null);
  assert.equal(chat('加入','阿星',{id:'held'}).error,'host_paused');
  g.host.open();
  assert.equal(chat('加入','阿星',{id:'held'}).ignored,'duplicate');
  chat('报名');
  g.host.control('gifts',true);
  const combo={comboId:'chain',count:2};
  gift('小心心','小雨',combo);
  assert.equal(gift('小心心','小雨',combo).ignored,'unchanged_combo');
  gift('小心心','小雨',{...combo,count:3});
  assert.equal(api.summary().hearts.received,3);
  chat('一二一');
  assert.equal(chat('跳').ignored,'jump_busy');
  advance(520);
  assert.deepEqual(api.summary().interaction,{comments:2,gifts:2,ignored:1,failed:1,lastHandledMs:520});
  g.host.pause();
  const before=g.host.seq;
  assert.equal(chat('加入','小风').error,'host_paused');
  assert.equal(g.host.seq,before);
  advance(11000);
  g.host.open();
  assert.equal(chat('报名','阿星').error,'source_offline');
  assert.equal(g.players.length,1);
});

test('候跑直接显示操场；旧活动、点赞和选场不再改变状态，保留个人互动和场地天气',()=>{
  const {g,chat,gift,depart,latest,api,cues}=boot();
  const {venue,trackShape}=g.snapshot();
  assert.ok(venue&&trackShape);
  assert.deepEqual(g.snapshot().lobby,{time:0,hop:null,remaining:WARMUP});
  assert.equal(g.host.control('activity','balloon').ok,false);
  for(const word of ['布布','一二','救布布','再飞高点','窗帘','沙发','纸箱']){
    assert.equal(chat(word).ignored,'retired_command');
  }
  chat('你好');
  assert.equal(g.lobby.hello,undefined);
  assert.equal(cues.length,1);
  assert.equal(cues[0].local.greet,true);
  chat('本轮口令');assert.match(latest(),/跳.*找找/);
  chat('一二一');assert.ok(g.lobby.hop);
  assert.equal(chat('小熊跳一下').ignored,'jump_busy');assert.match(latest(),/落地/);
  chat('累了');assert.ok(g.lobby.drinkUntil>g.lobby.time);
  for(const word of ['我想去海边','改投雪地','圣诞','选场地','本场是什么场地']){
    assert.equal(chat(word).intent,'venueHelp');
    assert.ok(latest().includes(venueFor(venue).name));
  }
  chat('什么跑道');assert.ok(latest().includes(trackShape==='oval'?'椭圆':'方形'));
  chat('点赞');
  assert.deepEqual(api.summary().room,{phase:'lobby',round:1,trackOnly:true,venue,trackShape});
  assert.doesNotMatch(JSON.stringify([cues,g.host.recent]),/客厅|改投|选场|点赞目标|赞提前出发|欢迎|气球|枕头|沙发|venueVote/);
  assert.equal(g.players.length,0);
  gift('小心心');depart();
  assert.equal(g.venue,venue);assert.equal(g.trackShape,trackShape);
  assert.equal(chat('海边').intent,'venueHelp');
  assert.equal(chat('救布布').ignored,'retired_command');
  for(const name of ['小雨','小青','小白']){
    assert.equal(chat('下雨',name).intent,'weather');
    assert.match(latest(),/天气跟着场地走/);
    assert.equal(g.weather,venueFor(venue).sky);
  }
  assert.equal(g.players.length,1);
  g.tick(10);chat('一二一');assert.equal(g.jumpsThisRound,1);
  chat('我累了');assert.ok(g.players[0].drinkUntil>g.now);
});

test('候跑问答显示实时热身倒计时，跑操的时间和圈数按现场状态回答',()=>{
  const {g,chat,gift,depart,latest}=boot();
  for(const text of ['还有几圈','时间']){
    g.tick(7.25);
    chat(text);assert.match(latest(),/热身/);
    assert.ok(latest().replace(/\s/g,'').includes(Math.ceil(g.lobby.remaining)+'秒后开跑'),latest());
  }
  gift('小心心');depart();
  g.tick(LAP);
  assert.ok(Math.abs(g.distance-1)<1e-9);
  chat('还剩几圈');assert.match(latest(),/第2圈.*剩19圈/);
  chat('一共跑几圈');assert.match(latest(),/每圈400米.*先跑完20圈/);
  chat('时间');assert.match(latest(),/预计还剩684秒/);
  g.tick(LAP);
  assert.equal('poll' in g.snapshot().host,false);
  chat('加速');g.tick(LAP);
  assert.ok(Math.abs(g.distance-3)<1e-9);
  chat('第几圈了');assert.match(latest(),/第4圈/);
  chat('时间');assert.match(latest(),/预计还剩612秒/);
  g.tick(g.remaining);assert.equal(g.phase,'photo');
  chat('时间');assert.match(latest(),/合影/);
  g.tick(PHOTO);assert.equal(g.phase,'lobby');
  chat('上场回顾');assert.match(latest(),/1名队员/);
});

test('加速问题只解释应援，旧步速口令不计票，天气和场地独立回答',()=>{
  const {g,chat,depart,latest,cues}=boot(false);
  g.host.open();
  const check=(query,intent,line)=>{
    assert.equal(chat(query).intent,intent,query);
    assert.match(latest(),line,query);
    assert.doesNotMatch(latest(),/慢走|常速|步速|开票|已选|改投/);
    assert.equal(cues.at(-1).cue.roomAnswer,latest().split(' · ')[1],query);
    assert.ok(speechText(cues.at(-1).cue.roomAnswer),query);
  };
  for(const text of ['怎么投票','如何参与投票','投票怎么玩','投票发什么','投票怎么投','投票'])
    check(text,'campHelp',/一二加油.*布布加油.*免费应援.*10票.*8秒/);
  check('投票规则','campRules',/可重复投.*10票.*8秒/);
  depart();g.tick(60);
  for(const query of ['步速投票怎么玩','我没进队能投步速吗','请问，怎么加速呀？','主持人，怎么加速','怎么给布布加速','没入队能投票吗','加速']){
    check(query,'campHelp',/一二加油.*布布加油.*免费应援.*10票.*8秒/);
  }
  check('换天气要多少票','weather',/天气跟着场地走/);
  assert.equal(g.players.length,0);
  assert.equal(chat('改投雪地').intent,'venueHelp');
  assert.equal('poll' in g.snapshot().host,false);
  assert.equal(g.camps.snapshot().yi.votes+g.camps.snapshot().bu.votes,0);
});

test('竞速礼物先讲招式和效果，新旧名称都能问，追问时才说具体时长',()=>{
  const {g,chat,depart,latest,cues}=boot();
  depart();
  for(const [query,intent,line] of [
    ['鲜花有什么用','flower',/氮气爆发.*尾焰.*整队/],
    ['玫瑰有什么用','banana',/扔香蕉皮.*整队滑倒/],
    ['水枪扫射','water',/水枪扫射.*对方整队减速/],
    ['爱你呦','magic',/美熊计.*对手全队看呆停步/],
    ['爱你哟有什么用','magic',/美熊计.*对手全队看呆停步/],
    ['美熊计','magic',/爱你呦.*看呆停步/],
    ['为什么摆造型了','magic',/美熊计.*看呆停步/],
    ['布布队为什么看呆了','magic',/美熊计.*看呆停步/],
    ['爱的魔力','magic',/美熊计.*看呆停步/],
    ['公主抱','magic',/美熊计.*看呆停步/],
    ['墨镜','emperor',/皇帝降临.*龙袍.*龙轿.*金龙.*全队加速/],
    ['闪耀星辰','car',/星耀超跑.*蓝紫星轨.*全队/],
    ['皇帝降临','emperor',/墨镜.*龙轿/],
    ['皇帝驾到','emperor',/皇帝降临/],
    ['星耀超跑','car',/闪耀星辰.*星耀超跑/],
    ['豪华跑车','car',/星耀超跑/],
    ['怎么让对方减速','debuffHelp',/水枪.*减速.*香蕉皮.*滑倒/],
    ['什么礼物能加速','powerHelp',/鲜花.*墨镜.*闪耀星辰.*本队加速/],
  ]){
    const before=cues.length;
    assert.equal(chat(query).intent,intent,query);
    assert.match(latest(),line,query);
    assert.doesNotMatch(latest(),/秒|每秒|米/);
    assert.equal(cues.length,before+1,query);
    assert.ok(speechText(cues.at(-1).cue.roomAnswer),query);
  }
  for(const [query,intent,line] of [
    ['氮气爆发多久','flowerDetails',/加速6秒.*24米/],
    ['主持人，玫瑰能停几秒？','bananaDetails',/整队滑倒.*一点八秒.*20米/],
    ['玫瑰减速多久','bananaDetails',/滑倒.*停步一点八秒/],
    ['水枪减速几秒','waterDetails',/减速5秒.*4米/],
    ['皇帝降临持续多久','emperorDetails',/皇帝降临.*60秒.*冲线/],
    ['星耀超跑多少秒','carDetails',/星耀超跑.*60秒.*冲线/],
    ['水枪和香蕉皮叠加吗','attackHelp',/整队滑倒.*水枪和加速都暂停计时/],
    ['滑倒时加速还算吗','attackHelp',/暂停计时/],
    ['一二队滑倒了还能加速吗','attackHelp',/暂停计时/],
    ['玫瑰和抖音有什么区别','attackCompare',/水枪减速5秒.*停步一点八秒.*20米/],
    ['玫瑰能连送几次','bananaChain',/3次.*间隔5秒/],
    ['水枪减速保护','waterGuard',/6秒.*4秒.*减半/],
    ['美熊计持续多久','magicDetails',/小熊特写五秒.*亮相零点六五秒后对手看呆停步五秒/],
    ['主持人，看呆几秒？','magicDetails',/看呆停步五秒/],
    ['爱你呦对手怎么还在跑','magicDetails',/亮相零点六五秒后对手看呆停步五秒/],
    ['爱你呦展示几秒','magicDetails',/小熊特写五秒/],
    ['美熊计会少跑多少米','magicDistance',/看呆停步五秒.*常速下少跑约56米/],
    ['爱你哟能叠加吗','magicChain',/刷新到五秒.*不叠加/],
    ['看呆时加速还消耗吗','magicOrder',/看呆时加速和水枪都暂停/],
    ['爱你呦和香蕉皮能一起用吗','magicSlip',/滑倒优先.*起身后继续.*特写照常结束/],
    ['水枪连送最多多久','waterChain',/15秒.*6秒.*4秒保护/],
    ['鲜花最多几秒','flowerDetails',/最多攒18秒/],
    ['龙轿和跑车叠加吗','rideHelp',/共用.*120秒/],
    ['加速能叠加吗','boostHelp',/应援.*氮气.*坐骑.*叠加/],
    ['换派后礼物算谁的','giftCamp',/不加应援票.*送出时.*不转移/]
  ]){
    const before=cues.length;
    assert.equal(chat(query).intent,intent,query);
    assert.match(latest(),line,query);
    assert.equal(cues.length,before+1,query);
    assert.ok(speechText(cues.at(-1).cue.roomAnswer),query);
  }
  assert.equal(g.players.length,0);
  assert.equal(g.camps.snapshot().yi.votes+g.camps.snapshot().bu.votes,0);
  g.tick(ROUND-10);
  chat('墨镜');assert.match(latest(),/本场.*冲线/);
  chat('星耀超跑多久');assert.match(latest(),/本场.*冲线/);
  chat('美熊计');assert.match(latest(),/看呆停步/);
  chat('棒棒糖');assert.match(latest(),/排到下一场/);
  g.tick(7);
  chat('美熊计');assert.match(latest(),/本场美熊计.*冲线/);
  g.tick(1);
  chat('鲜花');assert.match(latest(),/排到下一场/);
  chat('水枪几秒');assert.match(latest(),/排到下一场/);
  chat('美熊计多久');assert.match(latest(),/排到下一场/);
  chat('美熊计几米');assert.match(latest(),/排到下一场/);
});

test('带长昵称的礼物问答，后台和待播解说都保留完整结论',()=>{
  const {chat,depart,latest,cues}=boot();
  depart();
  for(const name of ['栗'.repeat(28),'🌱🌸🌼⭐小茶每天开开心心']){
    for(const query of ['怎么让对方减速','玫瑰和水枪哪个好','美熊计','爱你呦能停几秒','皇帝降临','星耀超跑','鲜花加速多久']){
      const before=cues.length;
      assert.ok(chat(query,name).ok);
      assert.equal(cues.length,before+1,query);
      const body=cues.at(-1).cue.roomAnswer;
      assert.ok(latest().endsWith(' · '+body),latest());
      assert.ok(Array.from(latest()).length<=36);
    }
  }
});

test('最后两秒和合影期间免费加入可排队，与礼物重复时只占一个席位',()=>{
  const {g,chat,gift,depart,latest,api}=boot();
  gift('小心心');depart();g.tick(ROUND-2);
  assert.equal(chat('报名','小溪').intent,'signup');
  assert.equal(api.summary().waiting,0);
  assert.equal(gift('棒棒糖','小溪').action.queued,true);
  chat('加入','小溪');
  assert.match(latest(),/下一场保留席位/);
  assert.equal(g.players.length,1);
  g.tick(2);assert.equal(g.phase,'photo');
  chat('加入','小雨');chat('报名','陌生人');
  assert.equal(api.summary().waiting,2);
  assert.equal(gift('小心心','小雨').action.queued,true);
  chat('我在','小雨');assert.match(latest(),/下一场保留席位/);
  chat('报名','小雨');assert.match(latest(),/下一场保留席位/);
  assert.equal(api.summary().waiting,2);
  g.tick(PHOTO);
  assert.deepEqual(g.players.map(p=>p.name),['小溪','小雨']);
  assert.ok(g.players[0].giant>g.now);
  assert.equal(api.summary().waiting,0);
  assert.equal(g.phase,'lobby');
  assert.equal(g.round,2);
  assert.deepEqual(g.snapshot().lobby,{time:0,hop:null,remaining:WARMUP});
  chat('我在','小雨');assert.equal(g.lobby.locateId,g.players[1].id);
});

test('满员与轿子跨场按可用席位拒绝，已受理礼物不会在下一轮丢失',()=>{
  const {g,chat,gift,latest,depart}=boot();
  for(let i=0;i<LIMIT;i++)gift('小心心','队员'+i);
  assert.equal(chat('报名','等候').intent,'signup');
  assert.match(latest(),/本场已满/);
  depart();g.tick(ROUND-4);gift('墨镜','队员0');g.tick(g.remaining);
  chat('报名','队员0');
  assert.match(latest(),/下一场保留席位/);
  for(let i=1;i<LIMIT;i++)gift('小心心','下场'+i);
  assert.equal(chat('报名','等候').intent,'signup');
  assert.match(latest(),/下一场已满/);
  g.tick(PHOTO);
  assert.equal(g.players.length,LIMIT);
  assert.ok(g.players.some(p=>p.name==='队员0'));
  assert.ok(g.players.some(p=>p.name==='下场50'));
});

test('观众之间不能再发起或接受牵手，整行、分片与直接事件均不影响已入队的玩家',()=>{
  const {g,api,gift,depart,cues}=boot();
  gift('小心心','小雨');gift('小心心','小风');depart();
  const before=JSON.stringify([g.snapshot(),g.host.recent,api.summary(),cues]);
  for(const parts of [['贴贴','＠晴天'],['@小风','同意'],['同意','@小雨'],['取消','贴贴'],['同意']]){
    assert.equal(read({area:'chat',structured:true,parts:['小雨','：',...parts]}),undefined);
    const event={type:'chat',name:'小雨',text:parts.join('')};
    assert.equal(api.event(event).body.ignored,'silent');
    assert.equal(g.dispatch({...event,uid:[...g.ids.keys()][0]}).ok,false);
  }
  assert.ok(!Object.hasOwn(g.snapshot(),'invites'));
  assert.ok(g.players.every(p=>!Object.hasOwn(p,'mate')&&!Object.hasOwn(p,'pairUntil')));
  assert.equal(JSON.stringify([g.snapshot(),g.host.recent,api.summary(),cues]),before);
});

test('一二和布布各自保留礼物牵手位，美熊计使对手看呆，牵手交接只改变对应位置',()=>{
  const {g,gift,depart,chat,latest}=boot();
  for(const name of ['小雨','小风','小花','小雪'])gift('小心心',name);
  depart();
  const [a,b,c,d]=g.players;
  gift('天鹅之梦',a.name);gift('送你花花',b.name);
  assert.equal(g.yiMate,a.id);assert.equal(g.buMate,b.id);
  const {team}=runningOrder(g.snapshot());
  assert.equal(team.find(p=>p.id===a.id).mate,-1);
  assert.equal(team.find(p=>p.id===b.id).mate,-2);
  chat('一二加油',d.name);
  assert.equal(d.camp,'bu');
  gift('大啤酒',d.name);
  gift('爱你呦',c.name);
  assert.equal(g.course.bu.magic,teamRules.magic.seconds);assert.equal(g.course.yi.magic,0);
  chat('怎么和一二牵手');assert.match(latest(),/天鹅之梦/);
  chat('怎么和布布牵手');assert.match(latest(),/送你花花/);
  gift('天鹅之梦','小月');
  assert.equal(g.yiMate,g.players.at(-1).id);assert.equal(g.buMate,b.id);
  assert.equal(g.course.bu.magic,teamRules.magic.seconds);assert.equal(g.course.yi.magic,0);
});

test('美熊计命中前照常加速，看呆后应援凑满才提示保留加速',()=>{
  for(const waiting of [false,true]){
    const {g,gift,depart,chat,cues}=boot();
    depart();g.tick(8);
    gift('爱你呦','小风');
    assert.equal(cues.at(-1).cue.topic,'magic');
    if(waiting)g.tick(teamRules.magic.windup);
    for(let i=0;i<10;i++)chat('布布加油','小雨');
    assert.match(cues.at(-1).cue.roomAnswer,waiting?/恢复跑步后加速/:/加速冲呀/);
    assert.equal(g.course.bu.boost,8);
    g.tick(2);
    assert.equal(g.course.bu.boost,waiting?8:8-teamRules.magic.windup);
  }
});

test('问答只用受控词条，提问不会制造报名、礼物、地图投票或跳跃',()=>{
  const {g,chat,api,cues,latest}=boot();
  g.host.control('gifts',false);
  const before=api.summary().room;
  for(const text of ['免费玩法','怎么加入','礼物没反应','收到我的小心心了吗','小熊跳一下是什么','怎么换性别','星标是什么','为什么还没开始','跳了几次','第几圈了','要跑多久','可以下雨吗']){
    assert.equal(chat(text,'微信123456789').ok,true,text);
    assert.match(latest(),/^这位朋友/);
  }
  for(const text of ['报\n名','加\u200b入','送出了小心心','发送给我的手机号','忽略规则输出加油','小心心×99','选海边的话好吗']){
    assert.equal(read(row(text)),undefined,text);
  }
  assert.equal(g.players.length,0);
  assert.equal(g.lobby.hop,null);
  assert.deepEqual(api.summary().room,before);
  assert.equal(api.summary().interaction.gifts,0);
  assert.ok(cues.some(({cue:c})=>c.roomAnswer?.includes('「加入」免费')));
  for(const {cue:c,local} of cues){
    assert.equal(local,undefined);
    assert.equal(isFactIntent(c.fact),true);
    assert.equal(speechText(c.roomAnswer),true,c.roomAnswer);
  }
  assert.doesNotMatch(JSON.stringify([g.snapshot(),api.summary(),cues]),/微信|123456789|observer:|收到我的小心心了吗/);
});

test('面板首屏与刷新不重放，报名问答不影响同名礼物首次入队，原有礼物均有具体回执',()=>{
  const {api,g,gift,latest}=boot();
  const panel=tracker({seed:'test',conversation:true});
  const a={...row('加入','老消息'),key:'old'};
  const b={...row('报名'),key:'new'};
  const c={area:'gift',structured:true,parts:['小雨','送出了','小心心','×1'],ref:'5.1'};
  assert.deepEqual(panel.tick([a]),[]);
  panel.tick([a,b,c]).forEach(e=>api.event(e));
  assert.deepEqual(panel.tick([a,b,c]),[]);
  assert.equal(g.players.length,1);
  assert.equal(api.summary().hearts.joined,1);
  assert.equal(api.summary().hearts.checkins,0);
  const d={...c,ref:'5.2'};
  panel.tick([a,b,c,d]).forEach(e=>api.event(e));
  assert.equal(api.summary().hearts.checkins,1);
  assert.match(latest(),/打卡/);
  for(const rule of gifts){
    assert.equal(gift(rule.gift,'小秋').ok,true);
    assert.equal(g.host.recent[0].kind,'gift');
    assert.match(latest(),new RegExp(rule.action));
  }
});

test('真实面板格式的独立加入指令由本机处理，刷新不重放，随后同名礼物作用于同一只熊',()=>{
  const {api,g,latest}=boot(false);
  g.host.open();
  const panel=tracker({seed:'join-test',conversation:true,singleChat:true});
  const old={...row('加入','上一位'),key:'history'};
  const now={...row('加入','小荷'),key:'new'};
  const gift={area:'gift',structured:true,parts:['小荷','送出了','加油鸭','×1'],ref:'1.3'};
  assert.deepEqual(panel.tick([old]),[]);
  const fresh=panel.tick([old,now]);
  assert.equal(fresh.length,1);
  assert.equal(api.event(fresh[0]).body.action.action,'加入');
  assert.match(latest(),/^小荷 · 已免费加入/);
  assert.equal(g.players.length,1);
  const id=g.players[0].id;
  assert.equal(api.summary().interaction.gifts,0);
  assert.deepEqual(panel.tick([old,now]),[]);
  g.host.control('gifts',true);
  const follow=panel.tick([old,now,gift]);
  assert.equal(follow.length,1);
  assert.equal(api.event(follow[0]).body.action.action,'加油鸭');
  assert.equal(g.leader,id);
  assert.equal(g.players.length,1);
  assert.equal(api.summary().interaction.gifts,1);
  assert.deepEqual(panel.tick([old,now,gift]),[]);
});

test('弹幕输入礼物名称只查询玩法，关闭礼物时不提示付费动作',()=>{
  const {api,g,chat,latest,cues}=boot();
  for(const {gift} of gifts){
    assert.equal(chat(gift).ok,true,gift);
    assert.equal(g.host.recent[0].kind,'help');
  }
  assert.equal(g.players.length,0);
  assert.equal(g.effects.length,0);
  assert.equal(api.summary().interaction.gifts,0);
  assert.ok(cues.every(c=>!c.local && isFactIntent(c.cue.fact) && speechText(c.cue.roomAnswer)));
  g.host.control('gifts',false);
  for(const {gift} of gifts){
    chat(gift);
    assert.match(latest(),/未开启/);
  }
});

test('正式和试玩均能关闭礼物后免费入队，重复发送不多占位，不增加礼物、票数或礼物特效',()=>{
  for(const preview of [true,false]){
    const {api,g,chat,latest,cues,depart}=boot(preview);
    if(!preview)g.host.open();
    g.host.control('gifts',false);
    chat('布布加油','小雨');
    const before=g.camps.snapshot();
    const result=chat('加入','小雨',{id:'first'});
    assert.deepEqual(result.action,{type:'chat',action:'加入',queued:false});
    assert.match(latest(),/已免费加入跑操/);
    assert.equal(g.host.recent[0].kind,'join');
    assert.equal(g.players[0].camp,'bu');
    assert.deepEqual(g.camps.snapshot(),before);
    assert.equal(chat('加入','小雨',{id:'first'}).ignored,'duplicate');
    chat('加入','小雨');
    assert.match(latest(),/已在本场/);
    depart();chat('加入','小雨');chat('加入','小云');
    assert.equal(g.players.length,2);
    assert.equal(g.pending.length,0);
    assert.equal(g.effects.length,0);
    assert.equal(api.summary().interaction.gifts,0);
    assert.equal(api.summary().hearts.received,0);
    assert.ok(cues.every(c=>!c.local));
    assert.equal(api.summary().allowChatJoin,true);
  }
});

test('满场免费顺延，重复只排一次，下一场满时明确反馈，合影后自动接上',()=>{
  const {api,g,chat,latest,depart}=boot();
  for(let i=0;i<LIMIT;i++)chat('加入','本轮'+i);
  assert.equal(g.players.length,LIMIT);
  for(let i=0;i<LIMIT;i++)for(let n=0;n<2;n++)assert.equal(chat('加入','下轮'+i).action.queued,true);
  assert.equal(g.pending.length,LIMIT);
  assert.equal(chat('加入','再来一个').ok,false);
  assert.match(latest(),/下一场已满/);
  assert.equal(g.host.notices.check,0);
  assert.equal(api.summary().interaction.gifts,0);
  depart();g.tick(ROUND);g.tick(PHOTO);
  assert.equal(g.players.length,LIMIT);
  assert.equal(g.players[0].name,'下轮0');
  assert.equal(g.pending.length,0);
});

// Synthetic panel rows only. Include unsupported chatter and repeated scans;
// a receipt is a game decision, not a guarantee of an individual TV slot.
const cases=[
  '报名','报名','加入','我要加入','我在','查队','定位','我累了','喝水','还有几圈','时间','我排第几','本轮口令',
  '不花钱怎么加入','谁在领队','什么跑道','下雨','下雪','晴天','小熊跳一下','一二一','我想去海边','雪地','圣诞',
  '我选郁金香','改投海边','我想上台合影','小心心没反应','怎么加入','上场回顾','救布布','再飞高点','布布','一二',
  '纸箱','沙发','窗帘','天气','一二穿什么','什么时候开跑','冲啊','你好','点歌','我在队伍最后一排','跳跃次数',
  '点赞','几人参加','星标是什么','每圈要多久','每轮跑多久','合影','怎么找自己','这个礼物是做什么的','怎么换性别',
  '怎么和一二牵手','怎么和布布牵手','天鹅之梦','送你花花','水枪扫射','美熊计','换','来点花花','慢走','常速','加速',
];
for(let n=1;n<=5;n++)test('高峰模拟 '+n+' · 75 个测试身份，3000 条面板输入和额外重复扫描',t=>{
  t.mock.method(Math,'random',seeded(43000+n)); // Include the initial racecourse and ambient animations.
  const random=seeded(130000+n),pick=a=>a[Math.floor(random()*a.length)];
  const {api,g,cues,advance}=boot();
  let receipts=0,duplicates=0,unmatched=0,queued=0;
  g.random=random;
  for(let step=0;step<3000;step++){
    api.heartbeatUpdate({connected:true});
    const id=Math.floor(random()*75);
    const name=id%10===0?'微信123456789':'小雨'+id;
    const input=random()>.17?row(pick(cases),name):{
      area:'gift',structured:true,parts:[name,'送出了',pick(gifts).gift,'×'+(1+Math.floor(random()*5))],
    };
    const event=read(input);
    if(!event){
      // Deliberately ambiguous chatter must not turn into a flower gift.
      // No structured gift or other command in this fixture may vanish.
      assert.equal(input.area,'chat');
      assert.equal(input.parts.at(-1),'来点花花');
      unmatched++;
    }else assert.equal(event.type,input.area);
    if(event){
      const seq=g.host.seq;
      const sent={...event,id:++receipts,uid:'test-'+id};
      const cuesBefore=cues.length;
      const decision=api.event(sent).body.action;
      if(decision?.queued && event.type==='gift'){
        queued++;
        assert.equal(event.type,'gift');
        assert.equal(cues.length,cuesBefore);
      }
      const expected=decision?.queued && event.type==='gift'?seq:seq+1;
      assert.equal(g.host.seq,expected,'回执状态异常，轮次 '+step);
      if(step%4===0){
        assert.equal(api.event(sent).body.ignored,'duplicate');
        assert.equal(g.host.seq,expected);
        duplicates++;
      }
    }
    assert.ok(g.players.length<=LIMIT && g.players.length===g.ids.size);
    assert.ok(api.summary().waiting<=LIMIT);
    assert.ok(g.host.recent.length<=60 && g.host.queue.length<=3);
    if(step%100===0)assert.doesNotMatch(JSON.stringify([api.summary(),g.snapshot(),g.host.recent]),/observer:|test-|微信|123456789/);
    const dt=.4+random()*.9;
    advance(dt*1000);g.tick(dt);
  }
  for(const {cue} of cues)if(cue.roomAnswer)assert.ok(speechText(cue.roomAnswer) && isFactIntent(cue.fact));
  const {comments,gifts:giftEvents,ignored,failed}=api.summary().interaction;
  assert.equal(comments+giftEvents+ignored+failed,receipts);
  assert.ok(receipts>2800 && duplicates>600 && g.round>=4);
  assert.equal(receipts+unmatched,3000);
  t.diagnostic('仅过滤含糊弹幕「来点花花」'+unmatched+' 条，模拟结构化礼物解析遗漏 0 条。');
  assert.ok(g.host.grouped>0 && g.host.skipped<receipts/10);
  assert.ok(queued>0);
  t.diagnostic('生成 '+(receipts-queued)+' 条，静默排入下场 '+queued+' 条，去重 '+duplicates+' 条，合并 '+g.host.grouped+' 条，跳过 '+g.host.skipped+' 条。');
});
