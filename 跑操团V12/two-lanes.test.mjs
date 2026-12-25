import test from 'node:test';
import assert from 'node:assert/strict';
import {LobbyGame,WARMUP} from './lobby.mjs';
import {LIMIT,ROUND,PHOTO,teamRules} from './gameplay/game.mjs';
import {track,trackBounds,trackLayer,runningOrder} from './gameplay/field.mjs';
import {teamScene,startingLine} from './gameplay/paint.mjs';
import {venues} from './gameplay/venues.mjs';
import {campStyle} from './gameplay/nametags.mjs';

const shapes=['oval','square'];
const snap=g=>({...g.snapshot(),source:{connected:true,preview:true}});
const gift=(g,uid,gift='小心心')=>g.dispatch({type:'gift',name:uid,uid,gift});
function checkTeam(team){
  for(const p of team){
    assert.ok(p.camp==='yi' || p.camp==='bu');
    assert.equal(p.white,p.camp==='yi');
    assert.ok(p.white ? p.lane>-.5 && p.lane<1 : p.lane>1 && p.lane<2.5);
  }
}

test('所有场地只铺两层跑道，共用中央一条分界线',t=>{
  const fills=[],paths=[],translations=[];
  let edge=[];
  const c=new Proxy({
    translate(x,y){translations.push([x,y]);},
    beginPath(){edge=[];},
    ellipse(x,y,rx){edge.push(rx);},
    roundRect(x,y,w){edge.push(w/2);},
    createLinearGradient(){return {stops:[],addColorStop(_,color){this.stops.push(color);}};},
    fill(rule){
      if(rule!=='evenodd')return;
      fills.push(this.fillStyle.stops);
      paths.push([...new Set(edge)]);
    }
  },{get:(o,k)=>o[k]??(()=>{})});
  const previous=globalThis.document;
  t.after(()=>{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;});
  globalThis.document={createElement:()=>({getContext:()=>c})};
  for(const venue of venues)for(const shape of shapes){
    fills.length=paths.length=translations.length=0;
    trackLayer(venue,shape,campStyle);
    assert.deepEqual(fills,[campStyle.yi.road,campStyle.bu.road]);
    assert.deepEqual(paths,[[436,328],[328,220]]);
    assert.deepEqual(translations[0],[172,115]);
  }
});

test('外圈扩大到 872，内场净宽 440，两派各宽 108，终点箭头和弯道不裁切',()=>{
  assert.equal(trackBounds.width,trackBounds.right-trackBounds.left);
  assert.equal(trackBounds.height,trackBounds.bottom-trackBounds.top);
  for(const shape of shapes){
    const width=lane=>track(.25,0,lane,shape).x-track(.75,0,lane,shape).x;
    const height=lane=>track(.5,0,lane,shape).y-track(0,0,lane,shape).y;
    assert.ok(track(0,0,-.5,shape).y-14>=trackBounds.top);
    assert.ok(track(.5,0,-.5,shape).y+5<=trackBounds.bottom);
    assert.equal(width(2.5),440);
    assert.equal(height(2.5),shape==='oval'?798:724);
    assert.equal(width(-.5),872);
    assert.equal(height(-.5),shape==='oval'?1230:1156);
    for(const lane of [-.5,1]){
      assert.equal(width(lane)-width(lane+1.5),216);
      assert.equal(height(lane)-height(lane+1.5),216);
      assert.equal(track(0,0,lane,shape).x,270);
    }
  }
});

test('扩大中线半径不加宽弯道，两条道在同一进度的边界间距一致',()=>{
  for(const shape of shapes){
    let min=Infinity,max=0;
    for(let i=0;i<4096;i++){
      const [outer,divider,inner]=[-.5,1,2.5].map(lane=>track(i/4096,0,lane,shape));
      const gap=p=>Math.hypot(p.x-divider.x,p.y-divider.y);
      assert.ok(Math.abs(gap(outer)-gap(inner))<1e-6);
      min=Math.min(min,gap(outer));
      max=Math.max(max,gap(outer));
    }
    assert.ok(Math.abs(min-108)<1e-6);
    // The pre-expansion rounded corners use a 79.2 px radius offset.
    const corner=79.2+Math.SQRT2*(108-79.2);
    assert.ok(Math.abs(max-(shape==='square'?corner:108))<.001);
  }
});

test('每场开局始终三白对三棕，陪跑改名不换形，冲刺和满员不借道',()=>{
  for(const trackShape of shapes){
    const g=new LobbyGame({preview:true,runningOrder});
    g.trackShape=trackShape;
    for(let round=0;round<3;round++){
      const check=s=>{
        const {team}=runningOrder(s);
        checkTeam(team);
        assert.equal(team.length,6);
        for(const [camp,lane] of [['yi',.25],['bu',1.75]]){
          const side=team.filter(p=>p.camp===camp);
          assert.equal(side.length,3);
          assert.ok(side.every(p=>p.lane===lane));
          assert.equal(side.filter(p=>p.pacer).length,1);
        }
      };
      check(startingLine(snap(g)));
      g.tick(WARMUP);check(snap(g));
      g.tick(ROUND);g.tick(PHOTO);
    }
    const s=snap(g);
    for(let count=1;count<=LIMIT;count++)for(const camp of ['yi','bu']){
      s.players=Array.from({length:count},(_,i)=>({id:i+1,camp,white:camp!=='yi'}));
      for(const lead of [-1,0,1]){
        s.camps.yi.meters=32*Math.max(0,lead);
        s.camps.bu.meters=32*Math.max(0,-lead);
        const {team}=runningOrder(s,.23);
        checkTeam(team);
        assert.equal(team.length,count+6);
        assert.ok(team.filter(p=>p.id>0).every(p=>p.camp===camp));
      }
    }
  }
});

test('每派两只陪跑计入队列，4 位观众单列、5 位双列，换派后分别重排',()=>{
  const g=new LobbyGame({preview:true,runningOrder});
  const add=(uid,camp)=>{
    g.camps.pick(uid,camp);
    assert.ok(gift(g,uid).ok);
  };
  const check=(yi,bu)=>{
    const {team}=runningOrder(snap(g));
    checkTeam(team);
    for(const [camp,count] of [['yi',yi],['bu',bu]]){
      const pack=team.filter(p=>!p.pacer && p.camp===camp);
      assert.equal(pack.filter(p=>p.companion).length,2);
      assert.equal(pack.length,count+2);
      const columns=Map.groupBy(pack,p=>p.lane);
      assert.deepEqual([...columns.values()].map(col=>col.length),count===5?[4,3]:[6]);
      for(const p of pack)assert.equal(p.packed,count===5);
    }
  };
  for(const camp of ['yi','bu'])for(let i=0;i<4;i++)add(camp+i,camp);
  check(4,4);
  add('小叶','yi');
  check(5,4);
  g.tick(WARMUP);
  g.camps.pick('小叶','bu');
  check(5,4);
  gift(g,'小叶','大啤酒');
  check(4,5);
  g.camps.pick('小叶','yi');
  check(4,5);
  gift(g,'小叶','大啤酒');
  check(5,4);
});

test('同一个昵称频繁换派，旧位置不会带着新熊形穿过另一条跑道',()=>{
  for(const shape of shapes){
    const g=new LobbyGame({preview:true,runningOrder});
    g.trackShape=shape;
    gift(g,'星星');g.tick(WARMUP);g.tick(4);
    const slots=new Map();
    for(const side of ['yi','bu','yi','bu','yi']){
      if(g.players[0].camp!==side)gift(g,'星星','大啤酒');
      for(const dt of [0,.016,.12,.25]){
        g.tick(dt);
        const s=snap(g);
        const {group,order}=teamScene(s,s.now,s.front,slots);
        checkTeam(order.team);
        const a=group.find(a=>a.p.id===1);
        assert.equal(a.p.camp,side);
        const pos=track(s.front,a.p.row,side==='yi'?.25:1.75,shape);
        assert.ok(Math.hypot(pos.x-a.x,pos.y-a.y)<1e-6);
      }
    }
  }
});

test('美熊计先展示送礼者，再让对面全队看向它并原地停住，保留领队与队形',()=>{
  for(const camp of ['yi','bu'])for(const shape of shapes){
    const g=new LobbyGame({preview:true,runningOrder});
    g.trackShape=shape;
    g.camps.pick('小晴',camp);
    gift(g,'小晴');gift(g,'糖豆','加油鸭');
    g.tick(WARMUP);g.tick(6);
    const slots=new Map();
    const team=()=>{const s=snap(g);return teamScene(s,s.now,s.front,slots).group};
    const before=team();
    gift(g,'小晴','爱你呦');
    g.tick(.1);
    const reveal=team();
    assert.equal(reveal.filter(a=>a.showingOff).length,1);
    assert.equal(reveal.find(a=>a.showingOff).p.name,'小晴');
    assert.ok(reveal.every(a=>!a.charmed));
    g.tick(teamRules.magic.windup);
    const during=team();
    const star=during.find(a=>a.showingOff);
    assert.equal(during.length,8);
    g.tick(.5);
    const later=team();
    for(const a of during){
      const old=before.find(q=>q.p.id===a.p.id);
      assert.equal(a.charmed,a.p.camp!==camp);
      assert.equal(a.p.lane,old.p.lane);
      if(a.charmed){
        assert.equal(a.pose,'stand');
        if(Math.abs(star.x-a.x)>1)assert.equal(a.dir,Math.sign(star.x-a.x));
        const b=later.find(q=>q.p.id===a.p.id);
        assert.ok(Math.hypot(b.x-a.x,b.y-a.y)<1e-6);
      }
    }
    assert.equal(g.leader,g.ids.get('糖豆').id);
    assert.equal(during.filter(a=>a.charmed).length,4);
    const {showSeconds,seconds,windup}=teamRules.magic;
    g.tick(showSeconds-.6-windup-.01);
    assert.equal(team().find(a=>a.showingOff).p.name,'小晴');
    g.tick(.01);
    const afterShow=team();
    assert.ok(afterShow.every(a=>!a.showingOff));
    assert.equal(afterShow.filter(a=>a.charmed).length,4);
    g.tick(seconds+windup-showSeconds);
    assert.ok(team().every(a=>!a.charmed && !a.showingOff && a.pose==='run'));
  }
});

test('双方同时看呆时跳跃请求不空记，解除后可以重新起跳',()=>{
  const g=new LobbyGame({preview:true,runningOrder});
  g.camps.pick('小晴','yi');g.camps.pick('豆豆','bu');
  gift(g,'小晴');gift(g,'豆豆');
  g.tick(WARMUP);g.tick(2);
  gift(g,'小晴','爱你呦');gift(g,'豆豆','爱你呦');
  g.tick(teamRules.magic.windup);
  assert.equal(g.jumpOnce().ignored,'jump_unavailable');
  assert.equal(g.jumpsThisRound,0);
  g.tick(teamRules.magic.seconds);
  assert.ok(g.jumpOnce().ok);
  assert.equal(g.jumpsThisRound,1);
});

test('全景单列六名队员与队长拉开至约 5.4/20 圈，最紧的弯道仍留有空间',()=>{
  for(const shape of shapes){
    const g=new LobbyGame({preview:true,runningOrder});
    g.trackShape=shape;
    for(let i=0;i<8;i++)gift(g,'队员'+i);
    const s=snap(g);
    for(const camp of ['yi','bu']){
      const file=runningOrder(s).team.filter(p=>p.camp===camp);
      assert.equal(file.length,7);
      const span=file.at(-1).row-file[0].row;
      assert.ok(span>5.3 && span<=5.4);
      for(let i=0;i<256;i++){
        const pts=file.map(p=>track(i/256,p.row,p.lane,shape));
        for(let j=1;j<pts.length;j++){
          assert.ok(Math.hypot(pts[j].x-pts[j-1].x,pts[j].y-pts[j-1].y)>=(j===1?50:36));
        }
      }
    }
  }
});

test('直道每派宽 108 逻辑像素，两列中心相隔 54，放大的单列熊在分列后给相邻队员留出空间',()=>{
  for(const shape of shapes){
    const g=new LobbyGame({preview:true,runningOrder});
    g.trackShape=shape;
    const pair=i=>{
      for(const camp of ['yi','bu']){
        const uid=camp+i;
        g.camps.pick(uid,camp);
        gift(g,uid);
      }
    };
    for(let i=0;i<4;i++)pair(i);
    g.tick(WARMUP);g.tick(6);
    const frame=()=>teamScene(snap(g),g.now,.25,new Map()).group;
    const single=frame().filter(a=>!a.p.pacer);
    pair(4);g.tick(6);
    const both=frame().filter(a=>!a.p.pacer);
    for(const before of single){
      const after=both.find(a=>a.p.id===before.p.id);
      assert.equal(before.size,g.weather==='sun'?69:65);
      assert.equal(after.size,g.weather==='sun'?53:52);
      assert.ok(after.size<54 && after.p.packed);
    }
    for(const [side,edge] of [['yi',-.5],['bu',1]]){
      const x=lane=>track(.25,0,lane,shape).x;
      const files=[...new Set(both.filter(a=>a.p.camp===side).map(a=>x(a.p.lane)))].sort((a,b)=>b-a);
      assert.equal(x(edge)-x(edge+1.5),108);
      assert.equal(files[0]-files[1],54);
      assert.equal(x(edge)-files[0],27);
      assert.equal(files[1]-x(edge+1.5),27);
    }
  }
});

test('内道双列通过起跑线前后，队员坐标连续且在数值范围内',()=>{
  for(const shape of shapes){
    const g=new LobbyGame({preview:true,runningOrder});
    g.trackShape=shape;
    for(let i=0;i<5;i++){
      g.camps.pick('蓝'+i,'bu');
      gift(g,'蓝'+i);
    }
    g.tick(WARMUP);g.tick(10);
    const s=snap(g);
    const slots=new Map();
    const line=runningOrder(s).team.find(p=>p.id===-2).row/20;
    let previous;
    for(const dx of [-1e-7,-Number.EPSILON/4,0,1e-7]){
      const {group}=teamScene(s,g.now,line+dx,slots);
      for(const [i,a] of group.entries()){
        assert.ok(Number.isFinite(a.x)&&Number.isFinite(a.y));
        if(previous)assert.ok(Math.hypot(previous[i].x-a.x,previous[i].y-a.y)<.001);
      }
      previous=group;
    }
  }
});
