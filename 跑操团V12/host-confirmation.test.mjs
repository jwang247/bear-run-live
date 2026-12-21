import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
import {LIMIT,ROUND,WARMUP,PHOTO} from './gameplay/game.mjs';
import {venueFor} from './gameplay/venues.mjs';

const source=readFileSync(new URL('./host-desk.mjs',import.meta.url),'utf8');
const page=readFileSync(new URL('./stage-feed.html',import.meta.url),'utf8');
test('视频控制页不使用会阻塞画面采集的浏览器弹框',()=>{
  assert.doesNotMatch(source+page,/\b(?:alert|confirm|prompt)\s*\(/);
  assert.match(page,/<dialog id="deskConfirm"/);
  assert.match(page,/<button value="cancel" autofocus>/);
});

// Exercise the actual desk handlers with the same module bindings as the stage.
function desk(){
  const calls=[],elements=new Map();
  function el(id){
    if(!elements.has(id))elements.set(id,{
      dataset:{},contains:()=>true,setAttribute(){},replaceChildren(){},
      querySelector:()=>el('dismiss'),querySelectorAll:()=>[],
    });
    return elements.get(id);
  }
  const gifts=el('hostGifts'),dialog=el('deskConfirm');
  gifts.dataset.host='gifts';
  el('hostPanel').querySelectorAll=()=>[gifts];
  dialog.showModal=()=>{assert.ok(!dialog.open);dialog.open=true};
  const fetch=async(_,request)=>{
    const cmd=JSON.parse(request.body);
    if(cmd.action!=='log')calls.push(cmd);
    return {json:async()=>({ok:true,items:[]})};
  };
  const code=source.replace(/^import .*$/gm,'').replace('export function hostDesk','function hostDesk');
  const hostDesk=new Script(code+'\nhostDesk').runInNewContext({
    document:{getElementById:el,documentElement:{hasAttribute:()=>false}},
    fetch,AbortSignal,LIMIT,ROUND,WARMUP,PHOTO,venueFor,
  });
  const ui=hostDesk(()=>{});
  const frame={round:1,phase:'race',players:[],distance:0,elapsed:0,host:{ready:true,gifts:false}};
  const director={input:'panel',available:true,output:true,breaks:0,seq:0};
  ui.status({director});
  ui.frame(frame);
  return {calls,gifts,dialog,frame,director,ui,close(value){
    dialog.returnValue=value;dialog.open=false;dialog.onclose();
  }};
}
test('等待确认时可继续刷新画面，取消或 Esc 不开启，确认仅发送一次',()=>{
  const t=desk();
  t.gifts.onclick();
  assert.ok(t.dialog.open);
  for(let i=1;i<=60;i++)t.ui.frame({...t.frame,elapsed:i/10});
  assert.equal(t.calls.length,0);
  t.close('cancel');
  t.gifts.onclick();
  t.close('');
  assert.equal(t.calls.length,0);
  t.gifts.onclick();
  t.close('accept');
  t.dialog.onclose();
  assert.deepEqual(t.calls,[{action:'gifts',value:true,phase:'race',round:1}]);
});
test('切场、断流后恢复、已开启、名额已满时不沿用旧确认',()=>{
  for(const change of [{phase:'photo'},{round:2},{nextFull:true},{host:{ready:true,gifts:true}},null]){
    const t=desk();
    t.gifts.onclick();
    if(change)t.ui.frame({...t.frame,...change});
    else t.ui.status({director:{...t.director,breaks:1}});
    t.close('accept');
    assert.equal(t.calls.length,0);
  }
});
