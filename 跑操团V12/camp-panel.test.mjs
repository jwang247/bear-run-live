import test from 'node:test';
import assert from 'node:assert/strict';
import {tracker} from './panel-events.mjs';

const reader=()=>tracker({seed:'camp-panel',conversation:true,singleChat:true});
const row=(...parts)=>({area:'chat',structured:true,parts});
const cheer=(name='阿茶',text='一二加油')=>row(name,'：',text);
const stamped={
  Windows:(r,clock,i)=>({...r,key:'time:'+clock+':'+i}),
  Mac:(r,clock)=>row(clock,...r.parts)
};

for(const [system,stamp] of Object.entries(stamped)){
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
