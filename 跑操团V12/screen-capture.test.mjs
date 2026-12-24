import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stageMedia} from './game.mjs';
import {Script} from 'node:vm';
import {captionLabel,drawPhotoCaption} from './dialogue-caption.mjs';

const page=readFileSync(new URL('./stage-feed.html',import.meta.url),'utf8');
const source=page.slice(page.indexOf('let screenWindow, screenVideo'),page.indexOf('function controls(){'));

test('热身和跑操只画一层气泡，合影字幕单独显示，互动重连继续显示，画面断开后两层都不显示',()=>{
  const drawSource=page.match(/^function draw\(frameIndex\b[\s\S]*?^}/m)?.[0];
  assert.ok(drawSource,'未找到舞台绘制函数');
  const line={speaker:'布布',kind:'ai',text:'松露，跟上队伍啦！',progress:.5};
  const text=[];
  const ctx=new Proxy({fillText:s=>text.push(s),globalAlpha:1},{get:(o,k)=>o[k]??(()=>{})});
  let painted;
  const state={source:{connected:true},phase:'lobby',lobby:{remaining:25},now:5};
  const draw=new Script(drawSource+'\ndraw').runInNewContext({
    stageMedia,state,performance:{now:()=>5},received:5,painted:0,sampleAt:0,displayTime:()=>5,outputFresh:()=>true,
    sound:{dialogue:{caption:()=>line}},captionLabel,drawPhotoCaption,canvas:{getContext:()=>ctx},
    paint:(frame,time,bubble)=>{painted={frame,bubble}},
  });
  state.host={ready:true};
  for(const [connected,reconnecting,visible] of [[true,false,true],[false,true,true],[false,false,false]]){
    state.source={connected,reconnecting};
    for(const phase of ['lobby','race','photo']){
      state.phase=phase;
      state.lobby=phase==='lobby'?{remaining:25}:null;
      state.album=phase==='photo'?{}:null;
      state.photoUntil=phase==='photo'?13:0;
      text.length=0;
      draw();
      const photo=visible&&phase==='photo';
      assert.equal(!!painted.frame.photoCaption,photo);
      assert.deepEqual(text,photo?[line.text,'AI',line.speaker]:[]);
      if(!visible||photo)assert.equal(painted.bubble,null);
      else assert.deepEqual({...painted.bubble},{speaker:line.speaker,label:'AI',text:line.text});
    }
  }
});

// Execute the real popup handlers without a browser, audio device or live stage.
function fixture(){
  const elements={},el=id=>elements[id]??={checked:false};
  const stream=Object.freeze({}),gains=[],outputs=new Set(),flv={};
  const meter={connect(node){outputs.add(node);return node},disconnect(node){outputs.delete(node)}};
  meter.connect(flv);
  const ctx={currentTime:1,state:'running',destination:{},createGain(){
    const gain={value:1,setValueAtTime(v){this.value=v},setTargetAtTime(v){this.value=v},cancelScheduledValues(){}};
    const node={gain,connect(out){this.out=out;return out},disconnect(){this.out=null}};
    gains.push(node);
    return node;
  }};
  let popup;
  const window={addEventListener(){},open(){
    const video={style:{},plays:0,paused:true,
      set muted(value){assert.equal(value,true);this.silent=value},
      async play(){this.plays++;this.paused=false},
    };
    const doc={body:{style:{},replaceChildren(child){assert.equal(child,video)}},
      createElement(tag){assert.equal(tag,'video');return video}};
    popup={document:doc,video,closed:false,focus(){},
      addEventListener(name,fn){this['on'+name]=fn},
      close(){if(!this.closed){this.closed=true;this.onpagehide?.()}}};
    return popup;
  }};
  const api=new Script(source+'\n({prepareMonitor,releaseMonitor,closeScreen})').runInNewContext({
    window,el,ctx,recorder:{stream},screen:{availWidth:1920,availHeight:1080},
  });
  const toggle=el('monitorSound');
  return {gains,stream,toggle,ctx,outputs,flv,
    start(){api.prepareMonitor(ctx,meter);return gains.at(-1)},
    open(){el('openScreen').onclick();return popup},
    listen(value){toggle.checked=value;toggle.onchange({target:toggle})},
    stop(){api.closeScreen();api.releaseMonitor()},
  };
}

test('窗口声音只切换监听增益，纯画面视频保持静音且不重播，原编码音轨仍连接',()=>{
  const t=fixture(),node=t.start(),{video}=t.open();
  assert.equal(node.gain.value,0);
  assert.equal(node.out,t.ctx.destination);
  for(const enabled of [true,false,true,false]){
    t.listen(enabled);
    assert.equal(node.gain.value,Number(enabled));
    assert.equal(video.silent,true);
    assert.equal(video.srcObject,t.stream);
    assert.equal(video.plays,1);
    assert.equal(video.paused,false);
    assert.deepEqual(t.outputs,new Set([t.flv,node]));
  }
  assert.equal(t.gains.length,1);
});

test('手关纯画面立即静音，重开不叠音，停源再启动不沿用上次监听',()=>{
  const t=fixture(),node=t.start(),first=t.open();
  t.listen(true);
  first.close();
  assert.equal(node.gain.value,0);
  assert.equal(t.toggle.checked,false);
  const next=t.open();
  assert.notEqual(next,first);
  assert.equal(t.gains.length,1);
  t.listen(true);
  assert.equal(node.gain.value,1);
  t.stop();
  assert.equal(next.closed,true);
  assert.ok(!node.out);
  assert.ok(t.outputs.has(t.flv));
  const fresh=t.start();
  assert.notEqual(fresh,node);
  assert.equal(fresh.gain.value,0);
  assert.equal(t.toggle.checked,false);
});
