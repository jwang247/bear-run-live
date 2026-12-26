import test from 'node:test';
import assert from 'node:assert/strict';
import {LobbyGame,WARMUP} from './lobby.mjs';
import {LAP,LIMIT,CAMP_GOAL,CAMP_SECONDS,CAMP_EXTRA_METERS,LAP_METERS} from './gameplay/game.mjs';
import {runningOrder,track,trackCenterY,isOnCampTrack} from './gameplay/field.mjs';
import {giftPanel,joinPanel} from './gameplay/phone-stage.mjs';
import {stageRect} from './gameplay/gift-arrival.mjs';
import {drawBadges} from './gameplay/nametags.mjs';
import {teamCamera,teamFrame,visibleTeamArea} from './gameplay/team-camera.mjs';
import {drawTeam,teamScene,raceFrame} from './gameplay/paint.mjs';

function game(trackShape,n,gifts=[]){
  const g=new LobbyGame({preview:true,random:()=>0,runningOrder});
  g.trackShape=trackShape;
  for(let i=0;i<n;i++){
    const result=g.dispatch({type:'gift',gift:gifts[i]??'小心心',name:'跑操小伙伴'+i,uid:'test-'+i});
    assert.ok(result.ok);
  }
  g.tick(WARMUP);
  return g;
}
const snapshot=g=>({...g.snapshot(),source:{connected:true,preview:true}});

function setLead(s,meters){
  s.camps.yi.meters=Math.max(0,meters);
  s.camps.bu.meters=Math.max(0,-meters);
}

function allInFrame(group,camera){
  const {left,right,top,bottom}=visibleTeamArea(camera);
  for(const a of group){
    const w=a.half??a.size*.54,h=a.h??a.size*.6;
    assert.ok(a.x-w>=left && a.x+w<=right && a.y-h>=top && a.y+h<=bottom,
      'runner '+a.p.id+' outside team frame');
  }
}

test('一二派与布布派的领跑、星标跟跑和观众在同一帧平滑交换前后',()=>{
  const g=game('oval',2),slots=new Map();
  g.tick(5);
  for(const side of ['yi','bu']){
    for(let i=0;i<CAMP_GOAL;i++)g.camps.pick('支持者',side);
    for(let i=0;i<360;i++){
      g.tick(1/45);
      const s=snapshot(g),{group}=teamScene(s,s.now,s.front,slots);
      const row=id=>group.find(a=>a.p.id===id).p.row;
      const delta=(s.camps.yi.meters-s.camps.bu.meters)*20/LAP_METERS;
      for(const [yi,bu] of [[-1,-2],[-3,-4],[1,2]]){
        assert.ok(Math.abs(row(bu)-row(yi)-delta)<1e-7);
      }
      // The same lag applies to the whole file, without smoothing it twice.
      for(const a of group){
        const point=track(s.front,a.p.row,a.p.lane);
        assert.ok(Math.hypot(a.x-point.x,a.y-point.y)<1e-6);
      }
    }
    assert.equal(g.snapshot().camps.lead,side==='yi'?'yi':null);
    g.tick(4);
  }
});

test('两派并排时分居内外道，冲刺后同一条弯道上的领跑熊明显拉开',()=>{
  for(const shape of ['oval','square']){
    const g=game(shape,0),s=snapshot(g);
    const captains=direction=>{
      setLead(s,direction*2*CAMP_EXTRA_METERS);
      return runningOrder(s).team.filter(p=>p.pacer);
    };
    const [yi,bu]=captains(0);
    assert.equal(yi.row,bu.row);
    assert.ok(yi.lane===.25 && bu.lane===1.75);
    for(const direction of [-1,1]){
      const [left,right]=captains(direction);
      assert.ok((right.row-left.row)*direction>=1.6);
      for(let i=0;i<96;i++){
        const distance=([a,b])=>{
          const x=track(i/96,a.row,a.lane,shape),y=track(i/96,b.row,b.lane,shape);
          return Math.hypot(x.x-y.x,x.y-y.y);
        };
        assert.ok(distance([left,right])>distance([yi,bu])+30);
      }
    }
  }
});

test('新画面跟随后台圈速，刷新运行中的旧场次也不会改变每帧位移',()=>{
  const g=game('oval',0);
  const fresh=snapshot(g);
  assert.equal(fresh.lapSeconds,36);
  const legacy={...fresh,remaining:600};
  delete legacy.lapSeconds;
  for(const [s,seconds] of [[fresh,36],[legacy,30],[{...legacy,lapSeconds:30},30]]){
    const frame=raceFrame(s,s.now+.1);
    assert.ok(Math.abs(frame.distance-.1/seconds)<1e-9);
    for(const side of ['yi','bu']){
      assert.ok(Math.abs(frame.camps[side].meters-40/seconds)<1e-9);
      assert.equal(s.camps[side].meters,0);
    }
    assert.equal(frame.remaining,s.remaining-.1);
  }
});

test('10 Hz 快照之间补齐阵营位移，应援反超时落后队伍也不会倒退',()=>{
  const g=game('oval',2),slots=new Map();
  for(let i=0;i<CAMP_GOAL;i++)g.camps.pick('v','yi');
  g.tick(CAMP_SECONDS);
  assert.equal(g.snapshot().camps.gap,16);
  for(let i=0;i<2*CAMP_GOAL;i++)g.camps.pick('v','bu');
  const previous=new Map();
  for(let packet=0;packet<165;packet++){
    const s=snapshot(g);
    for(let i=0;i<6;i++){
      const frame=raceFrame(s,s.now+i/60),{front}=frame;
      const {order}=teamScene(frame,frame.now,front,slots);
      for(const p of order.team){
        const position=front-p.row/20;
        if(previous.has(p.id)){
          const step=(position-previous.get(p.id)+1)%1;
          assert.ok(step>0 && step<.001,step);
        }
        previous.set(p.id,position);
      }
    }
    g.tick(.1);
  }
  assert.equal(g.snapshot().camps.lead,'bu');
  assert.equal(g.snapshot().camps.gap,16);
});

test('任一派冲线时队长准确压线，有领队或被套圈也按各自赛程定位',()=>{
  for(const shape of ['oval','square'])for(const key of ['yi','bu']){
    const g=game(shape,1,['加油鸭']);
    for(let i=0;i<26*CAMP_GOAL;i++)g.camps.pick('x',key);
    g.tick(g.remaining-.04);
    const s=snapshot(g),frame=raceFrame(s,s.now+.1);
    assert.equal(frame.camps.winner,key);
    assert.equal(frame.camps.gap,416);
    const {group}=teamScene(frame,frame.now,frame.front,new Map());
    for(const a of group.filter(a=>a.p.pacer)){
      const lane=a.p.lane,meters=frame.camps[a.p.camp].meters;
      const point=track(meters/LAP_METERS,0,lane,shape);
      assert.ok(Math.hypot(a.x-point.x,a.y-point.y)<1e-6);
      if(a.p.camp===key)assert.ok(Math.abs(a.x-270)<1e-6);
    }
    g.tick(.1);
    assert.equal(frame.camps.winner,g.album.camps.winner);
    assert.equal(frame.camps.gap,g.album.camps.gap);
  }
});

test('两派同时加速时并排提频，只有领跑熊带拖尾，结束后恢复普通步频',()=>{
  const g=game('square',2),slots=new Map();
  g.tick(5);
  for(const side of ['yi','bu'])for(let i=0;i<CAMP_GOAL;i++)g.camps.pick('支持者',side);
  const scene=()=>{
    const s=snapshot(g);
    return teamScene(s,s.now,s.front,slots).group;
  };
  g.tick(1);
  const active=scene();
  const captains=active.filter(a=>a.boostAngle!=null);
  assert.deepEqual(captains.map(a=>a.p.id),[-1,-2]);
  assert.equal(captains[0].p.row,captains[1].p.row);
  for(const a of active.filter(a=>a.p.camp))assert.ok(Number.isFinite(a.strideTime));
  g.tick(CAMP_SECONDS);
  assert.ok(scene().every(a=>a.strideTime==null&&a.boostAngle==null));
});

test('牵手换到对应队长的跑道和熊形，加油鸭在自己阵营最前且不移动冲线位置',()=>{
  const g=game('square',3,['送你花花','天鹅之梦','加油鸭']);
  for(const offset of [-1,0,1]){
    const s=snapshot(g);
    setLead(s,offset*CAMP_EXTRA_METERS);
    const {team}=runningOrder(s),get=id=>team.find(p=>p.id===id);
    for(const [captain,mate] of [[-1,2],[-2,1]]){
      assert.equal(get(captain).mate,mate);
      assert.equal(get(captain).row,get(mate).row);
      assert.equal(get(captain).camp,get(mate).camp);
      assert.equal(get(captain).white,get(mate).white);
      if(get(captain).camp===get(3).camp)assert.ok(get(captain).row>get(3).row);
    }
    assert.equal(Math.sign(get(-2).row-get(-1).row),offset);
  }
});

test('全景放大后单列队长和队员清晰，两组牵手并排绕一圈也留在取景框内',()=>{
  for(const shape of ['oval','square'])for(const weather of ['sun','snow']){
    const normal=game(shape,2),paired=game(shape,2,['天鹅之梦','送你花花']);
    normal.tick(10);paired.tick(10);
    const s={...snapshot(normal),weather},t={...snapshot(paired),weather};
    const {group}=teamScene(s,s.now,0,new Map());
    for(const {p,size} of group)assert.equal(size,(weather==='sun'?69:65)+(p.pacer?12:0));
    for(let i=0;i<360;i++){
      const scene=teamScene(t,t.now,i/360,new Map());
      allInFrame(scene.group,teamCamera());
      const four=scene.group.filter(a=>a.p.mate);
      assert.equal(four.length,4);
      for(const [j,a] of four.entries())for(const b of four.slice(j+1))
        assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>(a.size+b.size)*.41);
    }
  }
});

test('两派人数悬殊或满员时领取独立位置，弯道上不挤出画面',()=>{
  for(const shape of ['oval','square']){
    const g=game(shape,LIMIT);
    g.tick(8);
    const s=snapshot(g);
    for(const yi of [0,1,18,25,49,LIMIT])for(const offset of [-1,0,1]){
      s.players=s.players.map((p,i)=>({...p,camp:i<yi?'yi':'bu'}));
      setLead(s,offset*CAMP_EXTRA_METERS);
      for(const front of [0,.08,.215,.53,.62,.95]){
        const {group}=teamScene(s,s.now,front,new Map());
        assert.equal(group.length,LIMIT+6);
        allInFrame(group,teamCamera(group));
        for(let i=1;i<group.length;i++)for(let j=0;j<i;j++){
          const a=group[i],b=group[j];
          assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>31);
        }
      }
    }
  }
});

test('满员单派冲刺时同道队员避开陪跑，队尾不追上加油鸭领队',()=>{
  for(const shape of ['oval','square'])for(const rides of [[],['墨镜','闪耀星辰']]){
    const g=game(shape,LIMIT,['加油鸭',...rides]);
    g.tick(6);
    const s=snapshot(g);
    assert.equal(s.leader,1);
    for(const side of ['yi','bu'])for(const offset of [-1,-.5,0,.5,1]){
      for(const p of s.players)p.camp=side;
      for(let sample=0;sample<48;sample++){
        setLead(s,offset*CAMP_EXTRA_METERS);
        const {team}=runningOrder(s,sample/48);
        assert.equal(team.length,LIMIT+6);
        assert.ok(team.every(p=>p.camp==='yi'?p.lane<1:p.lane>1));
        const points=team.map(p=>track(sample/48,p.row,p.lane,shape));
        for(let i=1;i<points.length;i++)for(let j=0;j<i;j++){
          const dx=points[i].x-points[j].x,dy=points[i].y-points[j].y;
          assert.ok(dx*dx+dy*dy>31*31);
        }
      }
    }
  }
});

for(const shape of ['oval','square']){
  test(shape+' · 整圈不裁切，增加观众、换队形及冲线时画面位置和比例不变',()=>{
    const initial=teamCamera([]);
    for(const n of [0,5,8,10,18,LIMIT]){
      const g=game(shape,n);
      g.tick(8);
      const s=snapshot(g),slots=new Map();
      let camera;
      const frames=LAP*45;
      for(let i=0;i<frames+1;i++){
        const front=(s.front+i/frames)%1;
        const {group}=teamScene(s,s.now+i/45,front,slots);
        assert.equal(group.length,n+6);
        const next=teamCamera(group,camera,1/45);
        allInFrame(group,next);
        assert.deepEqual(next,initial);
        camera=next;
      }
    }
  });

  test(shape+' · 牵手、龙轿、跑车、看呆、氮气、变大及水枪固定取景',()=>{
    const g=game(shape,9,['天鹅之梦','送你花花','墨镜','闪耀星辰','鲜花','棒棒糖','抖音','爱你呦']);
    const slots=new Map();
    let camera;
    const seen=new Set();
    for(let i=0;i<200;i++){
      g.tick(.04);
      const s=snapshot(g);
      const {group}=teamScene(s,s.now,s.front,slots);
      for(const a of group){
        if(a.feature)seen.add(a.feature);
        if(a.charmed)seen.add('magic');
      }
      camera=teamCamera(group,camera,.04);
      allInFrame(group,camera);
    }
    assert.deepEqual(seen,new Set(['magic','emperor','tycoon']));
  });
}

test('全员长昵称沿弯道和直道移动，名牌不进入提示区、礼物板或手机裁切区',()=>{
  const {left,right,top,bottom}=teamFrame;
  const g=game('square',LIMIT);
  g.tick(8);
  const s=snapshot(g),slots=new Map();
  for(const front of [0,.08,.28,.53,.67,.94]){
    const scene=teamScene(s,s.now,front,slots);
    const camera=teamCamera(scene.group);
    let scale=camera.scale,count=0;
    const stack=[];
    const c=new Proxy({
      save(){stack.push(scale);},restore(){scale=stack.pop();},
      scale(n){scale*=n;},
      measureText(value){return {width:value.length*12};},
      roundRect(x,y,w,h){
        assert.ok(camera.x+x*scale>=left-1e-6 && camera.x+(x+w)*scale<=right+1e-6);
        assert.ok(camera.y+y*scale>=top-1e-6 && camera.y+(y+h)*scale<=bottom+1e-6);
        count++;
      }
    },{get:(o,k)=>o[k]??(()=>{})});
    drawTeam(c,s,s.now,scene,()=>{},camera);
    assert.equal(count,LIMIT+6);
    assert.equal(stack.length,0);
  }
});

test('全景下两派队尾在直道、过弯和跨线时均保留安全距离',()=>{
  const {left,right,top,bottom}=teamFrame;
  for(const shape of ['oval','square'])for(const n of [0,3,8,10,LIMIT]){
    const g=game(shape,n);
    g.tick(8);
    const s=snapshot(g);
    for(const lead of [0,32,-96]){
      setLead(s,lead);
      const slots=new Map();
      let camera;
      for(let i=0;i<180;i++){
        const front=i/180;
        const {group}=teamScene(s,s.now+i*LAP/180,front,slots);
        camera=teamCamera(group,camera,LAP/180);
        assert.equal(group.length,n+6);
        assert.deepEqual(camera,teamCamera([]));
        for(const camp of ['yi','bu']){
          const tail=group.filter(a=>a.p.camp===camp).reduce((a,b)=>a.p.row>b.p.row?a:b);
          // Project a full single-file stride along the track, including
          // the far side of the finish line and the inside of tight turns.
          const pt=track(front,tail.p.row+.72,tail.p.lane,shape);
          const x=camera.x+pt.x*camera.scale,y=camera.y+pt.y*camera.scale;
          assert.ok(Math.min(x-left,right-x,y-top,bottom-y)>=13);
        }
      }
    }
  }
});

test('固定全景下小队的队员留出名牌间距',()=>{
  for(const shape of ['square','oval']){
    const s=snapshot(game(shape,0));
    for(const phase of [.075,.325,.575,.825]){
      const {group}=teamScene(s,s.now,phase,new Map());
      const camera=teamCamera(group);
      allInFrame(group,camera);
      assert.deepEqual(camera,teamCamera([]));
      for(const camp of ['yi','bu']){
        const runners=group.filter(a=>a.p.camp===camp).sort((a,b)=>a.p.row-b.p.row);
        const [first,second]=runners.slice(1);
        assert.ok(Math.abs(second.p.row-first.p.row-1.45*198/328)<1e-8);
        const separation=Math.hypot(first.x-second.x,first.y-second.y);
        assert.ok(separation*camera.scale>25 && separation*camera.scale<75);
      }
    }
  }
});

test('内场礼物板与跑道同心，特写和礼物板在两种场地都不占用赛道',()=>{
  const {x,y,scale}=teamCamera();
  assert.equal(giftPanel.x+giftPanel.width/2,x+270*scale);
  assert.equal(giftPanel.y+giftPanel.height/2,y+trackCenterY*scale);
  for(const shape of ['oval','square']){
    assert.ok(joinPanel.y+joinPanel.height<giftPanel.y);
    assert.ok(giftPanel.y+giftPanel.height<stageRect.y);
    for(const rect of [giftPanel,stageRect,joinPanel]){
      for(const dx of [0,rect.width])for(const dy of [0,rect.height]){
        const px=(rect.x+dx-x)/scale,py=(rect.y+dy-y)/scale;
        for(const camp of ['yi','bu'])assert.equal(isOnCampTrack(px,py,shape,camp),false);
      }
    }
    const {left,right,top,bottom}=teamFrame;
    for(let i=0;i<1440;i++){
      const pt=track(i/1440,0,-.5,shape);
      assert.ok(x+pt.x*scale>=left && x+pt.x*scale<=right);
      assert.ok(y+pt.y*scale>=top && y+pt.y*scale<=bottom);
    }
  }
});

test('空画面、过时镜头和队尾变化均不能平移或拉远镜头',()=>{
  const group=[{p:{id:1},x:240,y:310,size:32,trail:{x:100,y:310}}];
  const previous={x:-97,y:232,scale:1.04};
  const initial=teamCamera([]);
  for(const dt of [0,1/45,.25,5])assert.deepEqual(teamCamera(group,previous,dt),initial);
  allInFrame(group,initial);
});

test('近景中两个相邻队员的名牌之间看得见跑道',()=>{
  const badges=[];
  const c=new Proxy({
    measureText(value){return {width:value.length*12};},
    roundRect(x,y,w,h){badges.push({x,y,w,h});}
  },{get:(o,k)=>o[k]??(()=>{})});
  const tags=['晴天','小云'].map((name,i)=>({name,id:i+1,x:220+i*32,top:300,bottom:340,camp:'yi'}));
  drawBadges(c,tags,[],teamFrame,1.3);
  assert.equal(badges.length,2);
  const [a,b]=badges.sort((a,b)=>a.x-b.x);
  assert.ok(b.x-a.x-a.w>=5 || Math.abs(b.y-a.y)>=a.h+5);
});
