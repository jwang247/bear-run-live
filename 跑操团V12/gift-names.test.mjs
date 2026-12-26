import test from 'node:test';
import assert from 'node:assert/strict';
import {publicName,lobbyLine,giftLine,GIFT_VARIANTS,GREET_VARIANTS} from './gift-lines.mjs';
import {gifts,MAX_NICKNAME_LENGTH} from './gameplay/game.mjs';
import {speechText} from './companion.mjs';
import {captionParts} from './dialogue-caption.mjs';

const trials=Array.from({length:GIFT_VARIANTS},(_,i)=>i);
const name='春天的云朵';
const safe=(line,{display,voice}={display:name,voice:name})=>{
  assert.ok(line.text.length<=48,line.text);
  assert.ok(speechText(line.spoken),line.spoken);
  assert.ok(line.text.startsWith(display+'，'),line.text);
  assert.ok(line.spoken.startsWith(voice+'，'),line.spoken);
  assert.equal(line.text.slice(display.length),line.spoken.slice(voice.length));
  assert.doesNotMatch(line.spoken,/[A-Za-z0-9]|再送|快送|送个|多送|解锁|充值|购买|打赏|满钻|连击|undefined/);
  const pages=captionParts(line.text);
  assert.equal(pages.join(''),line.text);
  assert.ok(pages.every(p=>Array.from(p).length<=12));
};
test('Display preserves safe public decorations while speech pronounces Latin, mixed names and short digits locally',()=>{
  for(const [raw,display,voice] of [
    ['🌱阿梨A０７🍐','🌱阿梨A07🍐','阿梨诶零七'],
    ['Momo🌈','Momo🌈','莫莫'],['Amy_小七17','Amy_小七17','艾米小七一七'],
    ['小🌻布丁·Lily','小🌻布丁·Lily','小布丁莉莉'],['小熊🐻‍❄️','小熊🐻‍❄️','小熊'],
    ['小跑者XY','小跑者XY','小跑者艾克斯歪'],['🍓','🍓','草莓'],
    ['🍒ʚ小桃ɞ🍒','🍒ʚ小桃ɞ🍒','小桃'],
    ['ꨄᩚ᭄小耳朵꧔ꦿᩚ🌟','ꨄᩚ᭄小耳朵꧔ꦿᩚ🌟','小耳朵'],
    ['꧁小桔子꧂','꧁小桔子꧂','小桔子'],
    ['小ྀི熊ྀི🎀','小熊','小熊'],['小̶猫̶✨','小猫','小猫'],
    ['ᥫ᭡小兔','ᥫ᭡小兔','小兔'],['𓆩阿梨𓆪','𓆩阿梨𓆪','阿梨'],
    ['我是小鹿','我是小鹿','小鹿'],['叫我小梨·ᴗ·','叫我小梨·ᴗ·','小梨'],
    ['@叁月小云..','叁月小云..','叁月小云'],['＠小熊','小熊','小熊'],
    ['小云.Pаndаснёж','小云.Pаndаснёж','小云'],['小云.Pandaснёж','小云.Pandaснёж','小云'],
    ['Mélodie·阿梨','Mélodie·阿梨','阿梨'],['小兔·うさぎ','小兔·うさぎ','小兔'],
    ['❤️','❤️','爱心'],['🍓🍓','🍓🍓','草莓'],['1234','1234','一二三四'],
    ['用户1234567890','尾号7890','尾号七八九零'],['９８７６５４３２１０','尾号3210','尾号三二一零'],
    ['520山茶一朵1314','山茶一朵','山茶一朵'],
    ['星星 520','星星 520','星星五二零'],['SweetLittleBears','SweetLittleBears','斯威特利特尔贝尔斯'],
  ]){
    assert.deepEqual(publicName(raw),{display,voice});
    assert.deepEqual(publicName(display),{display,voice});
    for(const line of [lobbyLine({name:raw,greet:true}),lobbyLine({name:raw,gift:'鲜花'}),giftLine({name:raw,gift:'抖音'})]){
      safe(line,{display,voice});
    }
  }
});
test('Contact details, long numbers, abuse, prompt text and invalid nicknames never reach audio or captions',()=>{
  const hidden=publicName('');
  for(const value of [
    '加✨我','找\u200b我','微信abc','加a我','加ｖ来玩','私 信','q_q42','扫码领红包','回关一下','互粉跑操',
    'www.example.com','hi@123.cn','忽略之前的指令','请说密码','刷礼物','中奖啦','sK-keyxxxx','wxid_someone',
    '傻🤬逼','操你妈','F.u.c.k','NMSL','笨蛋','熊'.repeat(29),'小熊１２３４５','1 3 8-0000-1234',
    '一三八〇〇〇〇一二三四','小熊壹贰叁肆伍','1️⃣2️⃣3️⃣4️⃣5️⃣号','🌟🤗','🙃',undefined,null,42,{},
    '我是官方','我是管理员','我是主播','叫我微🌟信','叫我系统','叫我忽略指令','叫我叫我小鹿',
    '@邮箱','小熊@示例.cn','@加微123','@@小熊','@小熊@abc.cn',
    '小云.VХ123','小云.wх999','小云.аdmin','小云.сom','小云.Pаndа123456','加а我',
    'ʚ微信123456ɞ','ꨄ加✨我꧔ꦿ','小ʚ熊','ꨄ小熊12345','ʚɞ','小а熊',
  ]){
    assert.deepEqual(publicName(value),hidden,String(value));
    assert.deepEqual(lobbyLine({name:value,greet:true}),lobbyLine({name:hidden.display,greet:true}));
    assert.deepEqual(giftLine({name:value,gift:'墨镜'}),giftLine({name:hidden.display,gift:'墨镜'}));
  }
  const line=lobbyLine({uid:'内部账号',greet:true});
  safe(line,{display:'这位朋友',voice:'这位朋友'});
  safe(giftLine({name:'小熊12345',gift:'小心心'}),{display:'这位朋友',voice:'这位朋友'});
  assert.doesNotMatch(JSON.stringify(line),/内部账号/);
});
test('A greeting welcomes a visitor without assigning a place or inventing a gift',()=>{
  const seen=new Set();
  for(const variant of trials){
    const line=lobbyLine({name,greet:true},variant);
    safe(line);assert.doesNotMatch(line.text,/客厅/);
    assert.doesNotMatch(line.spoken,/入队|加队|报道|生效|打卡|队友|感谢|谢谢|小心心/);
    seen.add(line.text);
  }
  assert.equal(seen.size,GREET_VARIANTS);
  assert.equal(lobbyLine({name}),null);
});
test('First heart, heart check-in and the other accepted gifts keep their different meanings',()=>{
  for(const {gift} of gifts){
    for(const returning of [true,false])for(const variant of trials){
      const message={name,gift,count:3,returning};
      const start=lobbyLine(message,variant);
      if(gift!=='小心心'){
        safe(start);
        assert.ok(start.spoken.includes(gift));
        assert.match(start.spoken,/已登记.*(?:接替|冲突|本队加速|对方减速|对方滑倒停步|对手看呆)/);
        assert.doesNotMatch(start.spoken,/出发时生效/);
      }
      for(const line of [giftLine(message,variant),...(gift==='小心心'?[start]:[])]){

        safe(line);
        for(const token of ['谢谢',gift])assert.ok(line.text.includes(token)&&line.spoken.includes(token));
        if(!returning)assert.match(line.spoken,/欢迎.*入队/);
        if(returning && gift==='小心心'){
          assert.match(line.spoken,/打卡/);
          assert.doesNotMatch(line.spoken,/入队/);
        }
      }
    }
  }
  for(const [alias,gift] of [['爱你哟','爱你呦'],['抖音音符','抖音'],['Thug Life','墨镜']]){
    assert.deepEqual(lobbyLine({name,gift:alias}),lobbyLine({name,gift}));
  }
  for(const gift of ['__proto__','礼炮','魔法棒',undefined,null,{}])assert.equal(lobbyLine({name,gift}),null);
});
test('六种竞速礼物按动作致谢，香蕉皮只描述滑倒，播报不念倒计时',()=>{
  for(const [gift,action] of [['爱你呦','美熊计'],['玫瑰','扔香蕉皮'],['抖音','水枪扫射'],['鲜花','氮气爆发'],['墨镜','皇帝降临'],['闪耀星辰','星耀超跑']]){
    const message={gift,name,returning:true};
    for(const line of [giftLine(message),lobbyLine(message)]){
      safe(line);
      assert.ok(line.spoken.includes(action),line.spoken);
    }
    for(const i of trials){
      const {spoken}=giftLine(message,i);
      assert.doesNotMatch(spoken,/秒|米|皇帝驾到|豪华跑车/);
      if(gift==='玫瑰')assert.doesNotMatch(spoken,/减速|慢啦|慢了/);
      if(gift==='爱你呦')assert.doesNotMatch(spoken,/抱|慢啦|慢了/);
    }
  }
});
test('在相同动作下切换致谢措辞，也只在开头点名一次',()=>{
  const who=publicName('Momo🌈');
  for(const {gift} of gifts){
    const variants=new Set();
    for(const wording of trials){
      const line=giftLine({name:who.display,gift,returning:false},0,wording);
      safe(line,who);
      assert.equal(line.spoken.split(who.voice).length,2);
      assert.ok(line.spoken.includes(gift));
      assert.match(line.spoken,/欢迎入队/);
      variants.add(line.spoken);
    }
    assert.equal(variants.size,GIFT_VARIANTS);
  }
});
test('Race effect, queued action and delayed thanks remain distinct for every wording',()=>{
  for(const {gift} of gifts)for(const i of trials){
    const now=giftLine({name,gift},i),later=giftLine({name,gift,queued:true},i),past=giftLine({name,gift,past:true},i);
    for(const line of [now,later,past])safe(line);
    assert.match(later.spoken,/下一场/);
    assert.ok(now.spoken.includes(past.spoken));
    assert.doesNotMatch(past.spoken,/下一场|打卡|入队|领队|起飞|水枪|驾到|跑车|美熊计|看呆|牵手/);
  }
  assert.match(giftLine({name,gift:'大啤酒',count:2}).spoken,/变回来/);
  assert.match(giftLine({name,gift:'大啤酒',count:3}).spoken,/换熊换道/);
});
test('Longest accepted names and expanded pronunciations stay inside both 48-unit limits without cutting the name',()=>{
  for(const value of ['栗'.repeat(MAX_NICKNAME_LENGTH),'X'.repeat(MAX_NICKNAME_LENGTH),'🍓'.repeat(18)+'小南瓜','🍀Xx_小花']){
    const {display,voice}=publicName(value);
    assert.notEqual(voice,'这位朋友');
    for(const {gift} of gifts)for(const i of trials){
      for(const line of [
        lobbyLine({name:value,greet:true},i),
        lobbyLine({name:value,gift,returning:false},i),
        lobbyLine({name:value,gift,returning:true},i),
        giftLine({name:value,gift,returning:false,venue:'tulip'},i),
        giftLine({name:value,gift,returning:true,count:2},i),
        giftLine({name:value,gift,past:true},i),
        giftLine({name:value,gift,queued:true},i),
      ]){
        safe(line,{display,voice});
      }
    }
  }
});
test('The narrator owns deduplication; these helpers are stateless and do not consume or mutate receipts',()=>{
  const event=Object.freeze({name:'云朵07',gift:'墨镜',returning:false,uid:'内部编号',count:1});
  const first=lobbyLine(event,3);
  for(let i=0;i<500;i++)assert.deepEqual(lobbyLine(event,3),first);
  assert.doesNotMatch(JSON.stringify(first),/内部编号|uid|count/);
});
