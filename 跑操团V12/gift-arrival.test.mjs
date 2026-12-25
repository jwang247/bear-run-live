import test from 'node:test';
import assert from 'node:assert/strict';
import {LobbyGame,WARMUP} from './lobby.mjs';
import {PHOTO,teamRules} from './gameplay/game.mjs';
import {runningOrder} from './gameplay/field.mjs';
import {teamScene} from './gameplay/paint.mjs';
import {drawGiftArrival,stageRect} from './gameplay/gift-arrival.mjs';
import {drawPowerTrails} from './gameplay/race-effects.mjs';
import {phoneCrop,giftPanel} from './gameplay/phone-stage.mjs';
import {campPanel} from './gameplay/host-display.mjs';

function scene(){
  const g=new LobbyGame({preview:true,runningOrder});
  const send=(gift,name='云朵',count=1)=>assert.equal(g.dispatch({type:'gift',gift,name,uid:name,count}).ok,true);
  const frame=()=>({...g.snapshot(),source:{preview:true,connected:true}});
  return {g,send,frame};
}

function canvas(){
  const labels=[],paint=new Set();
  let depth=0;
  return new Proxy({
    labels,paint,globalAlpha:1,get depth(){return depth;},
    save(){depth++;},restore(){assert.ok(--depth>=0);},
    stroke(){paint.add(this.strokeStyle);},fill(){paint.add(this.fillStyle);},
    createLinearGradient(){return {addColorStop(){}};},
    measureText(name){return {width:name.length*15};},
    fillText(s){labels.push(s);}
  },{get:(obj,k)=>obj[k]??((...args)=>{
    for(const n of args)if(typeof n==='number')assert.ok(Number.isFinite(n),String(k));
  })});
}

test('入场特写在内场上方，不占用口令或礼物板。热身只登记，暂停、重连核对和合照不画',t=>{
  globalThis.Path2D=class {};
  t.after(()=>delete globalThis.Path2D);
  const {g,send,frame}=scene();
  const crop=phoneCrop(9,20);
  assert.ok(stageRect.x>crop.left&&stageRect.x+stageRect.width<crop.right);
  assert.equal(stageRect.x*2+stageRect.width,540);
  assert.ok(campPanel.y+campPanel.h<stageRect.y&&stageRect.y+stageRect.height<giftPanel.y);
  send('墨镜');send('闪耀星辰','蜜糖');
  const c=canvas();
  assert.equal(drawGiftArrival(c,frame(),g.now),false);
  g.tick(WARMUP);g.tick(.5);
  const review={...frame(),host:{ready:true,gifts:true,reviewGifts:true}};
  for(const state of [{...frame(),paused:true},{...review,host:{...review.host,gifts:false}},
                     {...review,source:{connected:false}}]){
    assert.equal(drawGiftArrival(c,state,g.now),false);
  }
  assert.equal(drawGiftArrival(canvas(),review,g.now),true);
  assert.equal(drawGiftArrival(c,frame(),g.now),true);
  assert.equal(c.depth,0);
  for(const label of ['云朵','皇帝降临','一二队加速'])assert.ok(!c.labels.includes(label),label);
  for(const label of ['蜜糖','星耀超跑','布布队加速'])
    assert.ok(c.labels.includes(label),label);
  g.tick(59);
  assert.equal(drawGiftArrival(c,frame(),g.now),true);
  g.tick(.5);
  assert.equal(drawGiftArrival(c,frame(),g.now),false);
  assert.equal(g.course.bu.ride,0);
  send('鲜花','柚子');g.tick(1);
  assert.ok(drawGiftArrival(c,frame(),g.now));
  assert.ok(c.labels.includes('氮气爆发'));
  assert.equal(c.depth,0);
  g.event('photo');
  assert.deepEqual(frame().entrances,[]);
  assert.equal(drawGiftArrival(c,frame(),g.now),false);
  g.tick(PHOTO);
  assert.deepEqual(frame().entrances,[]);
});

test('跨队应援不改变效果归属，大啤酒换道后已启动的氮气仍归原跑道，连送不堆积特写',()=>{
  const {g,send,frame}=scene();
  g.camps.pick('云朵','bu');send('小心心');g.tick(WARMUP);
  g.camps.pick('云朵','yi');send('鲜花');g.tick(1);
  assert.equal(g.course.bu.nitro,5);
  assert.equal(g.course.yi.nitro,0);
  assert.equal(g.ids.get('云朵').camp,'bu');
  send('大啤酒');
  assert.equal(g.ids.get('云朵').camp,'yi');
  assert.equal(frame().entrances[0].camp,'bu');
  send('墨镜','阿吉');send('闪耀星辰','小树');send('闪耀星辰','小树');
  assert.deepEqual(frame().entrances.map(e=>e.name),['小树']);
  assert.equal(g.course.bu.nitro,5);
  assert.equal(frame().entrances[0].until-g.now,120);
  g.tick(120);assert.deepEqual(frame().entrances,[]);
});

test('最新特写跨队覆盖，鲜花结束后不重播仍在加速的龙轿，普通礼物不占特写',()=>{
  const {g,send,frame}=scene();
  g.tick(WARMUP);
  send('墨镜','小树');g.tick(13);
  assert.equal(frame().entrances[0].until-g.now,47);
  send('鲜花','阿吉');send('小心心','小树');send('玫瑰','小树');
  g.tick(5.5);
  assert.deepEqual(frame().entrances.map(e=>e.name),['阿吉']);
  assert.ok(Math.abs(frame().entrances[0].until-g.now-g.course.bu.nitro)<1e-8);
  g.tick(.5);
  assert.equal(g.course.yi.ride,41);
  assert.ok(Math.abs(g.course.bu.nitro-1.8)<1e-8);
  assert.ok(Math.abs(g.ids.get('阿吉').nitroUntil-g.now-1.8)<1e-8);
  g.tick(1.8);
  assert.deepEqual(frame().entrances,[]);
});

test('同队换座驾和连送按加速剩余计时，鲜花最多 18 秒，座驾共用 120 秒上限',()=>{
  const {g,send,frame}=scene();
  const left=()=>frame().entrances[0].until-g.now;
  g.camps.pick('小树','yi');g.camps.pick('阿吉','yi');g.tick(WARMUP);
  send('墨镜','小树');g.tick(15);send('闪耀星辰','阿吉');
  assert.equal(left(),105);
  assert.equal(left(),g.course.yi.ride);
  assert.deepEqual(frame().entrances.map(e=>e.name),['阿吉']);
  send('墨镜','小树',3);
  assert.equal(left(),120);
  assert.equal(frame().entrances[0].kind,'emperor');
  send('鲜花','阿吉');g.tick(2);send('鲜花','小树');
  assert.equal(left(),10);
  send('鲜花','阿吉',4);
  assert.equal(left(),18);
  assert.equal(left(),g.course.yi.nitro);
  g.tick(18);
  assert.deepEqual(frame().entrances,[]);
});

test('合照后只展示新一轮登记的加速礼物，热身不消耗特写时间',()=>{
  const {g,send,frame}=scene();
  g.tick(WARMUP);send('墨镜');g.event('photo');send('鲜花','阿吉');
  assert.deepEqual(frame().entrances,[]);
  g.tick(PHOTO);g.tick(WARMUP);
  assert.deepEqual(frame().entrances.map(e=>e.name),['阿吉']);
  assert.equal(frame().entrances[0].until-g.now,6);
  g.tick(6);assert.deepEqual(frame().entrances,[]);
});

test('氮气与座驾的轨迹沿各自赛道，在同队多人和两种弯道下随效果退出',()=>{
  for(const shape of ['oval','square']){
    const {g,send,frame}=scene();
    g.trackShape=shape;
    g.tick(WARMUP);
    for(let i=0;i<14;i++)send('小心心','同学'+i);
    send('鲜花');send('闪耀星辰','露露');send('墨镜','小米');
    for(const dt of [.2,1,2,2,6,51]){
      g.tick(dt);
      const s=frame(),c=canvas();
      const {group}=teamScene(s,s.now,s.front,new Map());
      drawPowerTrails(c,s,group,s.front,s.now);
      assert.equal(c.depth,0);
      assert.equal(c.paint.has('#00d2ea64'),g.elapsed<6);
      assert.equal(c.paint.has('#bb5bff64'),g.elapsed<60);
      assert.equal(c.paint.has('#ffac0e64'),g.elapsed<60);
    }
  }
});

test('美熊计特写跟随最近的展示者，展示结束后恢复未到期的坐骑特写',t=>{
  globalThis.Path2D=class {};
  t.after(()=>delete globalThis.Path2D);
  const {g,send,frame}=scene();
  const labels=()=>{
    const c=canvas();
    drawGiftArrival(c,frame(),g.now);
    assert.equal(c.depth,0);
    return c.labels;
  };
  g.camps.pick('云朵','yi');g.camps.pick('小桃','bu');
  send('墨镜');send('爱你哟','小桃');
  assert.deepEqual(labels(),[]);
  g.tick(WARMUP);g.tick(.3);
  assert.ok(labels().includes('闪亮登场'));
  assert.ok(!labels().includes('一二队看呆了'));
  g.tick(.5);
  for(const tag of ['小桃','美熊计','一二队看呆了'])assert.ok(labels().includes(tag),tag);
  send('爱你呦','云朵',10);
  g.tick(.9);
  for(const tag of ['云朵','布布队看呆了'])assert.ok(labels().includes(tag),tag);
  assert.ok(!labels().includes('皇帝降临'));
  g.tick(teamRules.magic.showSeconds-.91);
  for(const tag of ['云朵','美熊计','布布队看呆了'])assert.ok(labels().includes(tag),tag);
  g.tick(.01);
  assert.ok(g.course.bu.magic>0);
  assert.ok(labels().includes('皇帝降临'));
  assert.ok(!labels().includes('美熊计'));
  g.event('photo');assert.deepEqual(labels(),[]);
});
