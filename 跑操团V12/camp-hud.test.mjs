import assert from 'node:assert/strict';
import test,{after} from 'node:test';
import {createTrackHud,voteFeedback} from './gameplay/track-hud.mjs';
import {campPanel,leadPanel,photoResult} from './gameplay/host-display.mjs';
import {standings,LAP_METERS,WARMUP} from './gameplay/game.mjs';
import {LobbyGame} from './lobby.mjs';
import {teamFrame} from './gameplay/team-camera.mjs';
import {giftPanel,phoneCrop,photoCam} from './gameplay/phone-stage.mjs';

globalThis.Path2D=class {};
after(()=>{delete globalThis.Path2D});
const frame={
  source:{connected:true},host:{ready:true,gifts:false},
  players:[],elapsed:60,now:60,photoUntil:0
};
const tally=(yi,bu,a=0,b=0,white=0,brown=0)=>standings({
  yi:{members:yi?1:0,votes:yi,boost:a,meters:white},bu:{members:bu?1:0,votes:bu,boost:b,meters:brown}
});

// Bound each text slot in screen coordinates, including the photo transform.
function capture(state,photo=false,travel=2.3){
  let transform=photo?{...photoCam}:{x:0,y:0,scale:1};
  const stack=[],lines=[];
  const c=new Proxy({
    save(){stack.push({...transform});},
    restore(){transform=stack.pop();},
    translate(x,y){transform.x+=x*transform.scale;transform.y+=y*transform.scale;},
    scale(k){transform.scale*=k;},
    fillText(value,x,y,width){
      const {x:dx,y:dy,scale}=transform;
      const size=parseFloat(c.font.split(' ')[1]);
      const left=c.textAlign==='left'?x:x-width/2;
      lines.push({value,left:dx+left*scale,right:dx+(left+width)*scale,
        top:dy+(y-size/2)*scale,bottom:dy+(y+size/2)*scale});
    }
  },{get:(obj,k)=>obj[k]??(()=>{})});
  if(photo)photoResult(c,state,state.now);
  else createTrackHud()(c,state,travel,state.now,{speaker:'主持人',text:'这场大家跑得真快。'});
  assert.equal(stack.length,0);
  return lines;
}

function checkSlots(board){
  const crop=phoneCrop(9,20);
  for(const [i,line] of board.entries()){
    assert.ok(line.left>=crop.left&&line.right<=crop.right,line.value);
    for(const other of board.slice(i+1))
      assert.ok(line.left>=other.right||line.right<=other.left||line.top>=other.bottom||line.bottom<=other.top,
        line.value+' / '+other.value);
  }
}

function readLead(lines){
  const strip=lines.filter(l=>l.top>teamFrame.bottom&&l.bottom<campPanel.y);
  assert.ok(strip.every(l=>l.top>=leadPanel.y && l.bottom<=leadPanel.y+leadPanel.h));
  checkSlots(strip);
  return strip.map(l=>l.value).join('');
}

test('应援显示口令、总票和本轮进度，双派加速与解说可同时展示',()=>{
  for(const [yi,bu,a,b] of [[0,0,0,0],[9,1,0,0],[10,13,7.8,3.01],[12345,87654,16,.1]]){
    const lines=capture({...frame,camps:tally(yi,bu,a,b)});
    for(const value of ['6只小熊一起跑','这场大家跑得真快。','未开启礼物，暂勿送礼']){
      assert.ok(lines.some(l=>l.value===value),value);
    }
    const board=lines.filter(l=>l.top>campPanel.y&&l.bottom<giftPanel.y);
    const side=(command,votes,seconds)=>[votes+'票','发弹幕',command,
      ...(seconds?['加速'+Math.ceil(seconds)+'秒']:[]),votes%10+'/10'];
    assert.deepEqual(board.map(l=>l.value),[...side('一二加油',yi,a),...side('布布加油',bu,b),
      '免费应援','10票加速','可重复发']);
    checkSlots(board);
  }
});

test('热身满票显示蓄力，断线暂停时不提示加油，旧版没有阵营字段不补比分',()=>{
  const warm={...frame,lobby:{remaining:10},camps:tally(21,3,16,0)};
  const labels=capture(warm).map(l=>l.value);
  assert.ok(labels.includes('蓄力16秒')&&labels.includes('1/10')&&labels.includes('3/10'));
  assert.ok(!labels.includes('加速16秒'));
  for(const patch of [{source:{connected:false}},{paused:true}]){
    const lines=capture({...warm,...patch});
    assert.ok(lines.some(l=>l.value==='应援暂停'));
    assert.ok(lines.some(l=>l.value==='21票'));
    assert.ok(!lines.some(l=>/发弹幕|免费应援|加油$|蓄力/.test(l.value)));
  }
  for(const camps of [undefined,{yi:{members:1},bu:{members:2}}]){
    assert.ok(!capture({...frame,camps}).some(l=>/免费弹幕|NaN|undefined/.test(l.value)));
  }
});

test('赛中领先按实时米数显示，未攒满十票的票数差不产生领先，终点不多报一圈',()=>{
  for(const [yi,bu,status,lap,left] of [[400,400,'两队并跑','2/20圈',7600],[416,400,'一二领先16米','2/20圈',7584],
    [400,400.2,'布布领先不足1米','2/20圈',7600],[400,832,'布布领先432米','3/20圈',7168],
    [5200,3189,'一二领先2011米','14/20圈',2800],
    [8000,7999.99,'一二领先不足1米','最后一圈',0]]){
    const lines=capture({...frame,camps:tally(10,19,0,0,yi,bu),remaining:1.9},false,Math.max(yi,bu)/LAP_METERS);
    const top=lines.filter(l=>l.top>78&&l.bottom<139);
    assert.deepEqual(top.map(l=>l.value),['一二布布跑操团','6只小熊一起跑',lap,'距终点',String(left),'米']);
    assert.equal(readLead(lines),status);
    checkSlots(top);
  }
});

test('冲刺翻牌按领先队距离进入第16圈，最后400米换成最后一圈，字幕和进度同屏',()=>{
  for(const [m,lapText] of [[5999.9,['15/20圈']],[6000,['冲刺','16/20圈']],[7599.99,['冲刺','19/20圈']],
    [7600,['最后一圈']],[7999.99,['最后一圈']]]){
    const lines=capture({...frame,camps:tally(10,0,0,0,m,m-16)},false,m/LAP_METERS);
    const top=lines.filter(l=>l.top>78&&l.bottom<139);
    assert.deepEqual(top.map(l=>l.value),['一二布布跑操团','6只小熊一起跑',...lapText,
      '距终点',String(Math.ceil(8000-m)),'米']);
    assert.equal(readLead(lines),'一二领先16米');
    assert.ok(lines.some(l=>l.value==='这场大家跑得真快。'));
    checkSlots(top);
  }
});

test('应援加速、暂停、追平和反超时，距终点取实际领先队的累计里程',()=>{
  const game=new LobbyGame({preview:true});
  const cheer=(side,count)=>{for(let i=0;i<count;i++)game.camps.pick('豆豆',side);};
  const distance=()=>{
    const state={...game.snapshot(),source:{connected:true}};
    const labels=capture(state,false,state.distance).map(l=>l.value);
    return labels[labels.indexOf('距终点')+1];
  };
  game.tick(WARMUP);cheer('yi',10);game.tick(8);
  assert.equal(distance(),'7896');
  game.host.pause('paused');game.tick(5);
  assert.equal(distance(),'7896');
  game.host.open();cheer('bu',20);game.tick(8);
  assert.equal(distance(),'7807');
  game.tick(8);
  assert.equal(game.camps.snapshot().lead,'bu');
  assert.equal(distance(),'7702');
});

test('双熊标题不随比赛切换或最长赛况移动，长屏满员时计时和应援也有独立空间',()=>{
  const state={...frame,players:Array(51).fill({}),camps:tally(380,0,88,0,3300,2180)};
  let brand;
  for(const patch of [{lobby:{remaining:3},paused:true},{lobby:{remaining:1}},{},{paused:true}]){
    const lines=capture({...state,...patch},false,8.25);
    const title=lines.find(l=>l.value==='一二布布跑操团');
    assert.ok(title&&title.top>78&&title.bottom<111);
    brand??=title;
    assert.deepEqual(title,brand);
    assert.ok(lines.some(l=>l.value==='57只小熊一起跑'));
    if(!patch.lobby)assert.equal(readLead(lines),'一二领先1120米');
    const panel=lines.filter(l=>l.top<144);
    assert.ok(panel.every(l=>l.top>78&&l.bottom<139));
    checkSlots(panel);
  }
});

test('合影按封存的冲线结果显示双方米数，计票不判胜负，手动提前合影不判冲线',()=>{
  for(const [yi,bu,result] of [[8000,8000,'两队同时冲线'],[8000,7984,'一二率先冲线'],
    [7999.99,8000,'布布率先冲线'],[1100,800,'提前合影']]){
    const album={players:[],camps:tally(10,19,0,0,yi,bu)};
    const lines=capture({...frame,album,camps:tally(6,6),photoCaption:true},true);
    const board=lines.filter(l=>l.top>85&&l.bottom<photoCam.y+52*photoCam.scale);
    assert.deepEqual(board.map(l=>l.value),['一二队',Math.floor(yi)+'米','布布队',Math.floor(bu)+'米',result]);
    checkSlots(board);
    assert.ok(!lines.some(l=>l.value.includes('免费发弹幕')));
    if(result==='提前合影')assert.ok(!lines.some(l=>/冲线|获胜|赢得|完成跑操/.test(l.value)));
  }
});

test('领先米数和应援条分开缓存，改变距离不重画两边的头像',t=>{
  const original=globalThis.document;
  t.after(()=>{if(original)globalThis.document=original;else delete globalThis.document;});
  let draws=0,changes=0;
  const c=new Proxy({fillText(label){if(label==='一二加油')draws++;if(label.endsWith('领先')||label==='两队并跑')changes++;}},
    {get:(obj,key)=>obj[key]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>c})};
  const paint=createTrackHud();
  for(const [votes,boost,lobby,expected] of [
    [10,8,{},1],[10,8,null,2],[10,7.99,null,2],[10,7.15,null,2],
    [11,7.15,null,3],[11,7,null,4],[11,6.75,null,4],[11,0,null,5]
  ]){
    paint(c,{...frame,lobby:lobby&&{remaining:1},camps:tally(votes,0,boost,0)},1,1);
    assert.equal(draws,expected);
  }
  changes=0;
  for(const [yi,bu,expected] of [[20,19,1],[20.2,19,1],[22,19,2],[22,22,3],[22,24,4]]){
    paint(c,{...frame,camps:tally(11,0,0,0,yi,bu)},1,1);
    assert.equal(draws,5);
    assert.equal(changes,expected);
  }
});

test('新弹幕按两派分别弹出真实增量，跨十票高亮，入场、重连、跨场都不补放',()=>{
  const feedback=voteFeedback();
  const step=(t,yi,bu,round=1,mode='open')=>{
    const labels=[];
    const c=new Proxy({
      fillText(value,x,y,max){
        assert.ok(y>teamFrame.bottom && y<giftPanel.y);
        assert.ok(x-max/2>=54 && x+max/2<=486);
        labels.push([value,c.fillStyle]);
      }
    },{get:(o,key)=>o[key]??(()=>{})});
    feedback(c,{round,camps:tally(yi,bu)},t,mode);
    return labels;
  };
  assert.deepEqual(step(1,9,4),[]);
  assert.deepEqual(step(1.1,10,7),[['+1','#6e3608'],['+3','white']]);
  assert.deepEqual(step(1.6,10,7),[['+1','#6e3608'],['+3','white']]);
  assert.deepEqual(step(2,10,7),[]);
  assert.deepEqual(step(2.1,11,7,1,'paused'),[]);
  assert.deepEqual(step(2.2,13,7),[]);
  assert.deepEqual(step(2.3,14,7),[['+1','white']]);
  assert.deepEqual(step(2.4,16,7,2),[]);
  assert.deepEqual(step(.1,16,7,3,'warm'),[]);
  assert.deepEqual(step(.2,16,8,3,'warm'),[['+1','white']]);
  assert.deepEqual(step(0,16,8,3),[]);
});
