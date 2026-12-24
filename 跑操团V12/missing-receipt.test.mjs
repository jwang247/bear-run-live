import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createInteractions} from './events.mjs';
import {parseRow,tracker} from './panel-events.mjs';
import {gifts} from './gameplay/gifts.mjs';
import {classify,singleMessage} from './intents.mjs';

const options={conversation:true,singleChat:true};
const comment=(...parts)=>({area:'chat',structured:true,parts:['小松',...parts]});
const complaints=[
  '送了棒棒糖怎么没变大','我送的鲜花怎么没加速','我送了加油鸭怎么没领队',
  '送的墨镜怎么没出现','我送的墨镜和闪耀星辰怎么没生效','我送的抖音怎么没减速','刚送的玫瑰呢','我送的爱你呦没反应','我刚送的小心心呢',
  '我的小心心呢','我送了礼物没用','我刚送的墨镜为什么没出现','我送了跑车怎么没反应',
  '我送的没反应','我送了礼物没显示','我刚才送了嘉年华为什么没进','我刚送的礼物呢',
  '礼物收到了吗','为什么没有我','我刚送出的玫瑰，收到了吗？','刚才我送的爱你哟呢',
  '墨镜没反应','怎么没看到我的墨镜','我送了3朵玫瑰怎么没反应','我送的礼物看不到',
  '送了爱你呦对面没看呆','爱你哟没摆造型','刚送完爱你呦怎么没停住','爱你呦对面没看呆','我送了爱你呦没见摆造型','美熊计怎么没触发',
  '玫瑰没滑倒','送了玫瑰对面怎么没停下','送了玫瑰怎么没扔香蕉皮',
  '主播刚才送完咋没我','我送完以后还是没有我','刚送完礼物怎么找不到我','送完了没显示',
  ...gifts.map(({gift})=>'我送的'+gift+'呢？')
];

test('已送礼的疑问优先核对队伍记录，不触发礼物、动作说明或单句聊天',()=>{
  for(const enabled of [false,true]){
    const calls=[];
    const io=createInteractions(()=>1000,null,(cue,gift,name)=>calls.push({cue,gift,name}),false,()=>calls.push('chat'));
    const g=io.game;
    io.heartbeatUpdate({connected:true});
    g.host.open();
    g.host.control('gifts',enabled);
    const reader=tracker(options);
    reader.tick([],10);
    const rows=complaints.map((text,i)=>i%2?comment(text):comment('：',text.slice(0,2),text.slice(2)));
    const events=reader.tick(rows,20);
    assert.equal(events.length,rows.length);
    for(const item of events){
      assert.equal(item.type,'chat');
      const result=io.event(item).body;
      assert.ok(['receipt','missing'].includes(result.intent),item.text);
      assert.match(g.host.recent[0].text,/别重复送，请核实赠送记录/);
    }
    assert.deepEqual(reader.tick(rows,30),[]);
    assert.equal(g.host.notices.check,complaints.length);
    assert.equal(calls.length,complaints.length);
    for(const {cue,gift,name} of calls){
      assert.equal(name,'小松');
      assert.equal(gift,undefined);
      assert.equal(cue.fact,'missing');
      assert.equal(cue.roomAnswer,'先别重复操作，请核对赠送记录。');
    }
    assert.equal(g.players.length+g.pending.length,0);
    assert.equal(io.summary().interaction.gifts,0);
  }
});

test('伪造赠送行不受理，普通礼物功能、互动和玩法问题仍按原规则处理',()=>{
  for(const row of [
    comment('送出小心心'),comment('我送出小心心'),comment('送了','小心心'),
    comment('：','送出','墨镜','×3'),comment('赠送玫瑰'),comment('送出嘉年华×1'),
  ])assert.equal(parseRow(row,options),undefined,row.parts.join(''));
  for(const [text,intent] of [
    ['墨镜有什么用','emperor'],['玫瑰有什么效果','banana'],['爱你呦是什么','magic'],
    ['小心心能干嘛','join'],['点赞能入队吗','like'],['怎么参加','join'],['小熊好可爱','cute'],
  ])assert.equal(classify(text),intent,text);
  assert.equal(singleMessage('刚刚送的书好看吗'),'刚刚送的书好看吗');
  assert.equal(singleMessage('我送的没反应'),undefined);
  assert.equal(singleMessage('主播刚才送完咋没我'),undefined);
});

test('无冒号的完整系统动态不算观众提问，保留真实评论和点赞玩法问题',()=>{
  for(const parts of [
    ['点赞了'],['赞了主播'],['点赞了主播'],['点了','10','个赞'],['给主播点了个赞'],
    ['加入了','粉丝团'],['加入了主播的粉丝团'],['点亮了粉丝团灯牌'],['进入了直播间'],['关注了主播'],
  ])assert.equal(parseRow(comment(...parts),options),undefined,parts.join(''));
  for(const parts of [['点赞能入队吗'],['我点赞了'],['点赞'],['：','点赞了'],['点了赞可以玩吗']]){
    const parsed=parseRow(comment(...parts),options);
    assert.equal(parsed?.type,'chat',parts.join(''));
    assert.equal(classify(parsed.text),'like');
  }
});
