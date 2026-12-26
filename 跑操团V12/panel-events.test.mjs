import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseRow,tracker} from './panel-events.mjs';
import {giftRule,gifts} from './gameplay/gifts.mjs';

const row=(parts,images=[])=>({area:'gift',structured:true,parts,images});
const chat={conversation:true,singleChat:true};
const expected=(gift,count=1)=>({type:'gift',name:'小叶',gift,count});

test('两栏评论不拿正文拼昵称，显式分隔符和完整单行仍能点名',()=>{
  const read=parts=>parseRow({area:'chat',structured:true,parts},chat);
  for(const parts of [['小叶','跳'],['小叶：','跳'],['小叶',':跳'],['小叶','：','跳'],['小叶：跳']]){
    assert.deepEqual(read(parts),{type:'chat',name:'小叶',text:'跳'});
  }
  for(const message of ['我想说：跳','我想说:一二好可爱']){
    const result=read(['小叶',message]);
    if(result)assert.deepEqual(result,{type:'chat',name:'小叶',text:message});
  }
});

test('等级列与昵称分离，带牌评论、无牌评论和真实礼物都属于同一个人',()=>{
  const name='小云102';
  const comment=(parts,images=[])=>({area:'chat',structured:true,parts,images});
  const answer={type:'chat',name,text:'加入。'};
  for(const mark of ['等级 22级','[等级12]','13级','荣誉等级12','抖音等级36','粉丝团 10级','粉丝牌 Lv.8','36','３６']){
    assert.deepEqual(parseRow(comment([mark,name,'：','加入。']),chat),answer,mark);
    assert.deepEqual(parseRow(comment([mark,name+'：','加入。']),chat),answer,mark);
    assert.deepEqual(parseRow(row([mark,name,'送出','小心心','x3']),chat),
      {type:'gift',name,gift:'小心心',count:3},mark);
  }
  const scan=tracker({seed:'badges',...chat});
  assert.deepEqual(parseRow(comment(['等级','12',name,'：','加入。']),chat),answer);
  scan.tick([]);
  const plain=comment([name,'：','加入。']);
  const ranked=comment(['36',...plain.parts],[0]);
  const [first]=scan.tick([plain]);
  assert.deepEqual(scan.tick([ranked]),[]);
  const [gift]=scan.tick([ranked,row(['36',name,'送出','纸飞机','x2'],[0])]);
  assert.equal(first.uid,gift.uid);
  assert.equal(gift.name,name);
  assert.equal(gift.count,2);
  const [increment]=scan.tick([ranked,row([name,'送出','纸飞机','x4'])]);
  assert.equal(increment.uid,first.uid);
  assert.equal(increment.count,2);
});

test('只去掉昵称前的等级图，正文表情、礼物图和数量仍按原下标对应',()=>{
  const parts=['13:14:15','等级图标','粉丝牌','小叶','：','布布加油','爱心'];
  const input={area:'chat',structured:true,parts,images:[1,2,6]};
  const original=structuredClone(input);
  assert.deepEqual(parseRow(input,chat),{type:'chat',name:'小叶',text:'布布加油[爱心]'});
  assert.deepEqual(input,original);
  assert.deepEqual(parseRow(row(['user-level-badge','小叶','送出','墨镜','墨镜图标','x6'],[0,4])),expected('墨镜',6));
  assert.deepEqual(parseRow(row(['badge','小叶','送出','纸飞机','gift-icon','x3'],[0,4])),expected('纸飞机',3));
  assert.equal(parseRow(row(['badge','小叶','送出','纸飞机','嘉年华','x3'],[0,4])),undefined);
  assert.deepEqual(parseRow(row(['36','小叶','送出','3个','鲜花'],[0])),expected('鲜花',3));
  assert.deepEqual(parseRow(row(['等级图标','小叶','墨镜','x2'],[0])),expected('墨镜',2));
});

test('无徽章的数字昵称、带数字的原名和正文中的等级文字均不删改',()=>{
  const read=(parts,images=[])=>parseRow({area:'chat',structured:true,parts,images},chat);
  for(const name of ['36','001','123456789','36小叶','小叶102','13级','LV.12','粉丝牌']){
    assert.deepEqual(read([name,'：','加入']),{type:'chat',name,text:'加入'});
    assert.deepEqual(parseRow(row([name,'送出','玫瑰','×4'])),{type:'gift',name,gift:'玫瑰',count:4});
  }
  assert.deepEqual(read(['36','加入']),{type:'chat',name:'36',text:'加入'});
  assert.deepEqual(read(['12','36','：','加入'],[0]),{type:'chat',name:'36',text:'加入'});
  assert.deepEqual(read(['36','小叶','加入'],[0]),{type:'chat',name:'小叶',text:'加入'});
  assert.deepEqual(read(['小叶','：','粉丝牌','怎么加入']),{type:'chat',name:'小叶',text:'粉丝牌怎么加入'});
  assert.deepEqual(read(['36','：','粉丝牌','怎么加入']),{type:'chat',name:'36',text:'粉丝牌怎么加入'});
  assert.equal(read(['管理员','：','加入']),undefined);
  assert.deepEqual(parseRow(row(['36','管理员','送出','小心心','x2'],[0])),{type:'gift',name:'管理员',gift:'小心心',count:2});
  assert.notEqual(read(['36','我想说：加入'])?.text,'加入');
  assert.notEqual(read(['36','小叶','加入'])?.name,'小叶');
  assert.notEqual(read(['36','小叶','：','送出','小心心'],[0])?.type,'gift');
});

test('专用礼物区的普通礼物保留名称和数量，开通聊天不会把模仿礼物的评论当成赠送',()=>{
  for(const [parts,label,count] of [
    [['小叶','送出','人气票','x1'],'人气票',1],
    [['小叶','送出 保时捷','×12'],'保时捷',12],
    [['等级 8','小叶','送出了','粉丝团灯牌'],'粉丝团灯牌',1],
    [['小叶 赠送了 嘉年华 ×2'],'嘉年华',2],
    [['小叶','送出','3个','纸飞机'],'纸飞机',3],
    [['小叶','投喂了','一份','抖音1号'],'抖音1号',1],
    [['小叶','送出','浪漫花园','连击','X','17'],'浪漫花园',17],
    [['小叶','送出','玫瑰花园','Ｘ３'],'玫瑰花园',3],
    [['小叶','送出','Hello Kitty','×9'],'Hello Kitty',9],
    [['小叶','送给主播','礼物：跑车','×9999'],'跑车',9999],
    [['小叶','嘉年华','x2'],'嘉年华',2],
  ]){
    assert.equal(giftRule(label),undefined);
    const input=row(parts);
    assert.deepEqual(parseRow(input,chat),expected(label,count),parts.join(' '));
    assert.notEqual(parseRow({...input,area:'chat'},chat)?.type,'gift');
  }
  assert.deepEqual(parseRow({area:'gift',parts:['小叶送出纸飞机×3']}),expected('纸飞机',3));
  assert.equal(parseRow({area:'gift',parts:['小叶','纸飞机','×3']}),undefined);
  assert.equal(parseRow({area:'other',parts:['小叶送出纸飞机×3']}),undefined);
});

test('独立礼物文字与图片一致时只记一次，图标占位、异名图片和混合行不猜测',()=>{
  for(const icon of ['gift-icon','礼物图片','纸飞机','纸飞机图标','礼物图标：纸飞机']){
    assert.deepEqual(parseRow(row(['小叶','送出','纸飞机',icon,'x2'],[3])),expected('纸飞机',2));
  }
  for(const entry of [
    row(['小叶','送出','gift-icon','x1'],[2]),
    row(['小叶','送出','礼物图标','x3'],[2]),
    row(['小叶','送出','[图片]','x1']),
    row(['小叶','送出','礼物图标：纸飞机','x1']),
    row(['小叶','送出','纸飞机','嘉年华','x1'],[3]),
    row(['小叶','送出','礼物图片','纸飞机']),
    row(['小叶','送出','墨镜','玫瑰','x2']),
    row(['小叶','送出','墨镜玫瑰']),
    row(['小叶','送出','Thuglife墨镜']),
    row(['小叶','送出','嘉年华','纸飞机']),
    row(['小叶','送出','嘉年华','小雨','送出','雪花']),
    row(['小叶：送出嘉年华×1']),
    row(['小叶','我送出了','嘉年华','x2']),
    row(['小叶','送出','系统通知']),
    row(['小叶','送出','关注了主播']),
    row(['小叶','送出','未识别礼物']),
    row(['小叶','送出','未知数量']),
    row(['小叶','送出','礼物未知']),
    row(['小叶','送出','待识别']),
    row(['小叶','送出','加载中']),
    row(['小叶','嘉年华']),
    row(['送出','嘉年华','x2']),
  ])assert.equal(parseRow(entry),undefined,entry.parts.join(' '));
});

test('不完整、矛盾或过大的数量不能变成礼物名或按单件入队',()=>{
  for(const body of ['飞机x','飞机×','飞机x?','飞机x未知','飞机x-1','飞机×0','飞机x1.5','飞机x10000',
    '飞机xN','飞机x一','飞机10个','飞机连击','飞机连击×未知','0个飞机','2个飞机×3','飞机×1×2','墨镜x未知','Thuglife×0']){
    assert.equal(parseRow(row(['小叶','送出',body])),undefined,body);
  }
  for(const amount of ['?','3','x','-1','x0','x10000','x未知','连击?']){
    assert.equal(parseRow(row(['小叶','送出','飞机',amount])),undefined,amount);
  }
});

test('原十二种特效、别名、拆分和无动词菜单格式继续按原规则解析',()=>{
  for(const {gift} of gifts){
    assert.deepEqual(parseRow(row(['小叶',gift])),expected(gift));
    assert.deepEqual(parseRow(row(['小叶','送出',...gift,'×8'])),expected(gift,8));
  }
  assert.deepEqual(parseRow(row(['小叶','送出','Thug','life','墨镜图标','x6'],[4])),expected('墨镜',6));
  assert.deepEqual(parseRow(row(['小叶','送出','一副墨镜'])),expected('墨镜'));
  assert.deepEqual(parseRow(row(['小叶','赠送','抖音音符','×2'])),expected('抖音',2));
  assert.deepEqual(parseRow(row(['小叶','送出','爱你哟'])),expected('爱你呦'));
});

for(const identified of [false,true])test((identified?'带节点标识':'无节点标识')+'的普通礼物，历史基线、累计连送和断线后都不重放',()=>{
  const scan=tracker({seed:'synthetic',...chat});
  const receipt=n=>({...row(['小叶','送出','嘉年华','×'+n]),...(identified?{ref:'-811.0'}:{})});
  assert.deepEqual(scan.tick([receipt(2)],10),[]);
  const [increment]=scan.tick([receipt(5)],20);
  assert.equal(increment.gift,'嘉年华');
  assert.equal(increment.count,3);
  assert.deepEqual(scan.tick([receipt(5)],30),[]);
  scan.reset();
  assert.deepEqual(scan.tick([receipt(5)],40),[]);
  const [next]=scan.tick([receipt(6)],50);
  assert.equal(next.count,1);
  assert.notEqual(next.id,increment.id);
  assert.equal(next.uid,increment.uid);
  assert.equal(scan.health.dispatched,2);
});

const macGift=(who,gift,count=1)=>row([who,'送出',gift,'×'+count]);
test('重连后的空扫描不能覆盖断线前的时间依据，跨午夜只补记可验证的新行',()=>{
  const scan=tracker({seed:'dated-gap',...chat});
  const at=new Date(2026,11,24,23,59,59,150).getTime();
  const stamp=(id,time)=>({...macGift('甲'+id,'小心心'),ref:'21.'+id,key:'time:'+time+':1'});
  scan.tick([],at-1000);
  scan.tick([stamp(1,'23:59:59')],at);
  scan.reset();scan.tick([],at+2100);
  const next=[stamp(2,'23:59:58'),stamp(3,'00:00:00'),stamp(4,'00:00:10')];
  assert.deepEqual(scan.tick(next,at+3000).map(i=>i.name),['甲3']);
  assert.equal(scan.health.gapRows,2);
  assert.deepEqual(scan.tick(next,at+3500),[]);
  assert.equal(scan.health.gapRows,2);
  scan.reset();scan.tick([],at+34000);
  assert.deepEqual(scan.tick([stamp(5,'00:00:34')],at+36000),[]);
  assert.equal(scan.health.gapRows,3);
});
test('未编号的礼物离屏超过九十秒，回看两屏旧记录再回到底部都不重发',()=>{
  const scan=tracker({seed:'gift-history',...chat});
  const h=macGift('测试甲','小心心'),d=macGift('测试甲','大啤酒'),w=macGift('测试甲','抖音');
  const latest=['玫瑰','小心心','鲜花'].map(name=>macGift('测试乙',name,2));
  scan.tick([],0);
  assert.deepEqual(scan.tick([h,d,h],1000).map(a=>a.gift),['小心心','大啤酒','小心心']);
  assert.deepEqual(scan.tick([d,h,w],1800).map(a=>a.gift),['抖音']);
  assert.deepEqual(scan.tick([w,h,h],2600).map(a=>a.gift),['小心心','小心心']);
  assert.equal(scan.tick(latest,3500).length,3);
  assert.deepEqual(scan.tick(latest,96000),[]);
  assert.deepEqual(scan.tick([d,h,w],590000),[]);
  assert.deepEqual(scan.tick([w,h,h],590860),[]);
  assert.deepEqual(scan.tick(latest,591700),[]);
  assert.equal(scan.health.dispatched,9);
  const added=[...latest,h];
  assert.deepEqual(scan.tick(added,592500).map(a=>a.gift),['小心心']);
  assert.deepEqual(scan.tick(added,593400),[]);
  assert.deepEqual(scan.tick([...latest,macGift('测试甲','小心心',3)],594200).map(a=>a.count),[2]);
});

test('无编号旧行重新露出不能触发道具，回到最新位置后仍能收到相同的新礼物',()=>{
  const scan=tracker({seed:'history-edge',...chat});
  const water=macGift('甲','抖音'),beer=macGift('乙','大啤酒'),heart=macGift('丙','小心心');
  scan.tick([water,beer,heart],0);
  assert.deepEqual(scan.tick([beer,heart],1000),[]);
  assert.deepEqual(scan.tick([beer,heart],120000),[]);
  assert.deepEqual(scan.tick([water,beer,heart],121000),[]);
  assert.deepEqual(scan.tick([],122000),[]);
  assert.deepEqual(scan.tick([beer,heart],123000),[]);
  assert.deepEqual(scan.tick([heart,water],124000).map(a=>a.gift),['抖音']);
  scan.reset();
  assert.deepEqual(scan.tick([water,beer,heart],125000),[]);
  assert.deepEqual(scan.tick([heart,water],126000),[]);
  assert.deepEqual(scan.tick([heart,macGift('甲','抖音',2)],127000).map(a=>a.count),[1]);
});

test('礼物区短暂缺行再恢复不重播，独立评论和带新节点的礼物不受影响',()=>{
  const scan=tracker({seed:'history-partial',...chat});
  const a=macGift('甲','小心心'),b=macGift('乙','抖音'),c=macGift('丙','小心心');
  const chatRow={area:'chat',structured:true,parts:['测试','：','一二加油']};
  scan.tick([a,b,c],0);
  assert.deepEqual(scan.tick([a,b],500),[]);
  assert.deepEqual(scan.tick([a,b,c],1500),[]);
  assert.deepEqual(scan.tick([b,c],2000),[]);
  assert.deepEqual(scan.tick([b,c],95000),[]);
  assert.deepEqual(scan.tick([a,b,c,chatRow],96000).map(e=>e.type),['chat']);
  assert.deepEqual(scan.tick([{...b,ref:'1007.2'}],97000).map(e=>e.gift),['抖音']);
});
