import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {tracker} from './panel-events.mjs';
import {createInteractions} from './events.mjs';

const reader=()=>tracker({seed:'camp-panel',conversation:true,singleChat:true});
const row=(...parts)=>({area:'chat',structured:true,parts});
const cheer=(name='阿茶',text='一二加油')=>row(name,'：',text);
const stamped={
  Windows:(r,clock,i)=>({...r,key:'time:'+clock+':'+i}),
  Mac:(r,clock)=>row(clock,...r.parts)
};

for(const [system,stamp] of Object.entries(stamped)){
  test(system+' 分片表情、空格应援可连续计票，重读不算新票，票到十时仍保持原跟跑熊',()=>{
    const scan=reader(),io=createInteractions(()=>0,null,()=>{},false,()=>true);
    io.heartbeatUpdate({connected:true});
    io.game.host.open();
    io.game.host.control('gifts',true);
    scan.tick([]);
    const now='17:05:09';
    const [first]=scan.tick([stamp(row('小熊','：','一','二 加','油❤️'),now,0)]);
    assert.equal(io.event(first).body.intent,'campYi');
    assert.ok(io.event({type:'gift',name:first.name,uid:first.uid,gift:'小心心'}).body.ok);
    const runner=structuredClone(io.game.players[0]);
    const batch=Array.from({length:10},(_,i)=>stamp(row('小熊','：','布布',' 队 加 ','油','[加油]'),now,i));
    for(const vote of scan.tick(batch))assert.equal(io.event(vote).body.intent,'campBu');
    assert.deepEqual(scan.tick(batch),[]);
    assert.deepEqual(io.game.players,[runner]);
    const {bu}=io.game.camps.snapshot();
    assert.equal(bu.votes,10);
    assert.equal(bu.boost,8);
  });

  test(system+' 同秒多条同名应援只发新增行，滚动改行号、重读和重连不重放',()=>{
    const scan=reader();
    const at=(rows,clock='17:05:09')=>rows.map((r,i)=>stamp(r,clock,i));
    const read=rows=>scan.tick(rows);
    const other=cheer('小叶','布布加油'),a=cheer(),b=cheer('阿茶','布布加油');
    const baseline=at([other,a]);
    assert.deepEqual(read(baseline),[]);
    const added=read(at([other,a,a,b,a]));
    assert.deepEqual(added.map(e=>e.text),['一二加油','布布加油','一二加油']);
    assert.equal(new Set(added.map(e=>e.uid)).size,1);
    assert.deepEqual(read(at([other,a,a,b,a])),[]);
    assert.deepEqual(read(at([a,a,b,a])),[]);
    assert.deepEqual(read(at([a,b,a])),[]);
    const following=[...at([a,b,a]),...at([a,a],'17:05:10')];
    const next=read(following);
    assert.deepEqual(next.map(e=>e.text),['一二加油','一二加油']);
    assert.equal(new Set([...added,...next].map(e=>e.id)).size,5);
    assert.deepEqual(read(at([a,a],'17:05:10')),[]);
    scan.reset();
    assert.deepEqual(read(at([a,a,a],'17:05:10')),[]);
    assert.deepEqual(read(at([a,a,a],'17:05:10')),[]);
  });
}

test('评论正文中的图片表情只接受明确标记的常用图标，不能把相同的文字、提问或未知图片删掉',()=>{
  const scan=reader(),io=createInteractions(()=>0,null,()=>{},false,()=>true);
  io.heartbeatUpdate({connected:true});
  io.game.host.open();
  scan.tick([]);
  const rows=[
    {...row('桃桃','：','一二 加油','爱心'),images:[3]},
    {...row('桃桃','：','玫瑰','布布 加油'),images:[2]},
    row('桃桃','：','一二 加油','爱心'),
    {...row('桃桃','：','一二 加油','问号'),images:[3]},
    {...row('桃桃','：','布布 加油','badge'),images:[3]}
  ];
  for(const event of scan.tick(rows))io.event(event);
  const {yi,bu}=io.game.camps.snapshot();
  assert.deepEqual([yi.votes,bu.votes],[1,1]);
  assert.equal(io.game.players.length,0);
});

test('无时钟面板逐行新增十次应援，重复扫描同一行不重放，点赞通知不计入',()=>{
  const scan=reader(),input=[],events=[];
  scan.tick([],0);
  for(let i=0;i<10;i++){
    input.push(row('阿茶','给主播点了1个赞'),cheer());
    const delta=scan.tick(input,200*i+1);
    assert.deepEqual(delta.map(e=>[e.type,e.name,e.text]),[['chat','阿茶','一二加油']]);
    events.push(...delta);
    assert.deepEqual(scan.tick(input,200*i+2),[]);
  }
  assert.equal(new Set(events.map(e=>e.id)).size,10);
  assert.equal(new Set(events.map(e=>e.uid)).size,1);
  assert.deepEqual(scan.tick(input.slice(-6),3000),[]);
});

test('只放开同秒应援增量，普通聊天和跳跃口令仍按原规则去重',()=>{
  const scan=reader();
  scan.tick([]);
  const batch=['加速','加速','小熊跳一下','小熊跳一下','布布加油！','布布加油！']
    .map((text,i)=>stamped.Windows(cheer('阿茶',text),'17:05:09',i));
  assert.deepEqual(scan.tick(batch).map(e=>e.text),['加速','小熊跳一下','布布加油！','布布加油！']);
  assert.deepEqual(scan.tick(batch),[]);
});

function windowKeys(pages){
  const bin=fileURLToPath(new URL('./StudioPanel-v8.exe',import.meta.url));
  return execFileSync(bin,['--chat-window-fixture'],{
    input:JSON.stringify(pages)+'\n',encoding:'utf8',windowsHide:true,timeout:5000
  }).trim().split(/\r?\n/u).map(line=>JSON.parse(line));
}

test('同一人连续发应援，末尾固定进场提示不占用新票的位置', {skip:process.platform!=='win32'},()=>{
  const scan=reader();
  const pages=[['a'],['a','b'],['a','b','c'],['b','c','d'],['c','d','e']];
  const keys=windowKeys(pages.map(nodes=>[...nodes,'notice']));
  const io=createInteractions(()=>0,null,()=>{},false,()=>true);
  io.heartbeatUpdate({connected:true});
  io.game.host.open();
  scan.tick([]);
  for(const ids of keys){
    const view=ids.map((cheerKey,i)=>({...(
      i===ids.length-1?row('小树','来了'):row('6','@叁月小云..','：','一二加油')
    ),cheerKey}));
    const added=scan.tick(view);
    assert.equal(added.length,1);
    assert.equal(io.event(added[0]).body.intent,'campYi');
    assert.deepEqual(scan.tick(view),[]);
  }
  assert.equal(io.game.camps.snapshot().yi.votes,5);
  assert.equal(io.game.camps.snapshot().yi.members,1);
  assert.ok(io.game.host.recent[0].text.startsWith('叁月小云'));
});

test('同秒的应援优先使用正文位置，只有时间列的旧面板仍按原规则去重',()=>{
  const scan=reader();
  const page=start=>Array.from({length:5},(_,i)=>({
    ...stamped.Windows(cheer(),'17:05:09',i),cheerKey:'row-'+(start+i)
  }));
  scan.tick(page(0));
  assert.equal(scan.tick(page(1)).length,1);
  assert.equal(scan.tick(page(3)).length,2);
  assert.deepEqual(scan.tick(page(3)),[]);
  assert.deepEqual(scan.tick(page(1)),[]);
  const legacy=reader();
  const oldPage=start=>page(start).map(({cheerKey,...rest})=>rest);
  legacy.tick(oldPage(0));
  assert.deepEqual(legacy.tick(oldPage(1)),[]);
});

test('Windows 固定到场通知上方五行同人连发，逐行或两行滚动都计满二十票',
  {skip:process.platform!=='win32'},()=>{
  for(const step of [1,2]){
    const scans=[];
    const add=(last,delta,prefix='msg')=>scans.push({delta,nodes:[
      ...Array.from({length:5},(_,i)=>prefix+(last-4+i)),'arrival'
    ]});
    add(5,5);
    for(let last=5;last<20;){
      const next=Math.min(20,last+step);
      add(next,next-last);
      add(next,0); // reread without scrolling
      if(last===9){
        add(last,0); // scroll back, then forward through the same five rows
        add(next,0);
      }
      last=next;
    }
    add(20,0,'repaint');
    add(20,0,'repaint');
    const keys=windowKeys(scans.map(s=>s.nodes));
    for(const timed of [false,true]){
      const scan=reader(),io=createInteractions(()=>0,null,()=>{},false,()=>true);
      io.heartbeatUpdate({connected:true});
      io.game.host.open();
      scan.tick([]);
      const ids=new Set(),senders=new Set();
      for(const [i,nodes] of keys.entries()){
        const page=nodes.map((cheerKey,j)=>{
          const item=j===5?row('小树','进入直播间'):
            {...row('36','阿茶102','：','一二加油'),images:[0]};
          return {...(timed?stamped.Windows(item,'17:05:09',j):item),cheerKey};
        });
        const delta=scan.tick(page);
        assert.equal(delta.length,scans[i].delta,'step '+step+', timed '+timed+', scan '+i);
        for(const event of delta){
          assert.equal(event.name,'阿茶102');
          assert.equal(io.event(event).body.intent,'campYi');
          ids.add(event.id);senders.add(event.uid);
        }
        assert.deepEqual(scan.tick(page),[]);
      }
      assert.equal(ids.size,20);
      assert.equal(senders.size,1);
      const {yi,bu}=io.game.camps.snapshot();
      assert.deepEqual([yi.votes,yi.boost,bu.votes],[20,16,0]);
    }
  }
});

test('Windows 同名连发十条，三行无时钟窗口逐条滚动，重扫和整页重绘不加票',
  {skip:process.platform!=='win32'},()=>{
  const pages=[];
  for(let i=1;i<=10;i++){
    const ids=Array.from({length:Math.min(3,i)},(_,j)=>'node'+(Math.max(1,i-2)+j));
    pages.push(ids,ids);
  }
  const keys=windowKeys([...pages,['new1','new2','new3'],['new2','new3','new4']]);
  const io=createInteractions(()=>0,null,()=>{},false,()=>true);
  io.heartbeatUpdate({connected:true});
  io.game.host.open();
  for(const [camp,text] of [['bu','布布加油'],['yi','一二加油']]){
    const scan=reader(),page=ids=>ids.map(cheerKey=>({...cheer('阿茶',text),cheerKey}));
    scan.tick([]);
    for(const [i,ids] of keys.slice(0,21).entries()){
      const delta=scan.tick(page(ids));
      assert.equal(delta.length,i<20&&i%2===0?1:0,'scan '+i);
      for(const event of delta)assert.equal(io.event(event).body.ok,true);
    }
    const result=io.game.camps.snapshot()[camp];
    assert.equal(result.votes,10);
    assert.equal(result.boost,8);
    assert.deepEqual(scan.tick(page(keys.at(-2))),[]);
    assert.equal(scan.tick(page(keys.at(-1))).length,1);
    scan.reset();
    assert.deepEqual(scan.tick(page(keys.at(-1))),[]);
  }
});

test('Windows 旧行回滚、非应援文字和无节点退回原去重规则',{skip:process.platform!=='win32'},()=>{
  const keys=windowKeys([['a','b','c'],['b','c','d'],['a','b','c'],['b','c','d'],[null,null]]);
  assert.deepEqual(keys[0],keys[2]);
  assert.deepEqual(keys[1],keys[3]);
  assert.deepEqual(keys[4],['','']);
  assert.deepEqual(windowKeys([[null,null]])[0],[null,null]);
  for(const text of ['布布加油','小熊跳一下','加速']){
    const scan=reader(),page=i=>keys[i].map(cheerKey=>({...cheer('阿茶',text),cheerKey}));
    assert.deepEqual(scan.tick(page(0)),[]);
    assert.equal(scan.tick(page(1)).length,text==='布布加油'?1:0);
    assert.deepEqual(scan.tick(page(2)),[]);
    assert.deepEqual(scan.tick(page(3)),[]);
    assert.deepEqual(scan.tick(page(4)),[]);
  }
});

test('有时间列、昵称后连冒号、表情冗余选择符的完整口令可通过真实面板解析',()=>{
  const scan=reader();
  scan.tick([]);
  const rows=[
    {...row('17:00:00','小北','：','布布，加油！','送心'),images:[4]},
    {...row('小西：','一二加油','爱心'),images:[2]},
    cheer('小东','布布加油⚡️'),cheer('小南','一二加油👍️'),
    cheer('拒绝','布\u200b布加油⚡️'),cheer('拒绝','一二加油？⚡️'),
    cheer('拒绝','一二加油\ufe0f'),cheer('拒绝','布布加油👎️'),
    row('拒绝：','布布加油','送心')
  ];
  const io=createInteractions(()=>0,null,()=>{},false,()=>true);
  io.heartbeatUpdate({connected:true});io.game.host.open();
  for(const event of scan.tick(rows))io.event(event);
  const {bu,yi}=io.game.camps.snapshot();
  assert.deepEqual([bu.votes,yi.votes],[2,2]);
  assert.deepEqual(scan.tick(rows),[]);
});
