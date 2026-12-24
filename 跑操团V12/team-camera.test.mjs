import test from 'node:test';
import assert from 'node:assert/strict';
import {LobbyGame,WARMUP} from './lobby.mjs';
import {LAP,LIMIT,CAMP_GOAL,CAMP_SECONDS,CAMP_EXTRA_METERS,LAP_METERS} from './gameplay/game.mjs';
import {runningOrder,track} from './gameplay/field.mjs';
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
  test(shape+' · 队首过线时队尾不裁切，双列缩短队伍后镜头随动拉近',()=>{
    const zoom=[];
    for(const n of [0,5,8,10,18,LIMIT]){
      const g=game(shape,n);
      g.tick(8);
      const s=snapshot(g),slots=new Map();
      let camera,sum=0;
      const frames=LAP*45;
      for(let i=0;i<frames+1;i++){
        const front=(s.front+i/frames)%1;
        const {group}=teamScene(s,s.now+i/45,front,slots);
        assert.equal(group.length,n+6);
        const next=teamCamera(group,camera,1/45);
        allInFrame(group,next);
        if(camera){
          assert.ok(Math.abs(next.scale-camera.scale)<.01);
          const a=group[0],ds=next.scale-camera.scale;
          assert.ok(Math.hypot(next.x-camera.x+a.x*ds,next.y-camera.y+a.y*ds)<4);
        }
        camera=next;sum+=next.scale;
      }
      zoom.push(sum/(frames+1));
    }
    const [empty,five,eight,ten,eighteen,full]=zoom;
    assert.ok(empty>1 && empty>five && five>eight);
    // Four viewers per team occupy six single-file slots including escorts.
    // The fifth viewer opens a second file, so both teams fit at a closer zoom.
    assert.ok(ten>eight && ten>eighteen && eighteen>full);
  });

  test(shape+' · 牵手、龙轿、跑车、看呆、氮气、变大及水枪按实际动作取景',()=>{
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

test('手机跟拍给两派队尾各留出一个普通跟跑位，直道、过弯和跨线时都能看见',()=>{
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
        if(!n&&!lead)assert.ok(camera.scale<=1.05);
        for(const camp of ['yi','bu']){
          const tail=group.filter(a=>a.p.camp===camp).reduce((a,b)=>a.p.row>b.p.row?a:b);
          // Project a full single-file stride along the track, including
          // the far side of the finish line and the inside of tight turns.
          const pt=track(front,tail.p.row+.72,tail.p.lane,shape);
          const x=camera.x+pt.x*camera.scale,y=camera.y+pt.y*camera.scale;
          assert.ok(Math.min(x-left,right-x,y-top,bottom-y)>=24);
        }
      }
    }
  }
});

test('放大跑道后，直道和弯道上两位队长仍带着原大小的队伍通过',()=>{
  for(const shape of ['square','oval']){
    const s=snapshot(game(shape,0));
    for(const phase of [.075,.325,.575,.825]){
      const {group}=teamScene(s,s.now,phase,new Map());
      const camera=teamCamera(group);
      allInFrame(group,camera);
      // A proportionately stretched team would zoom back out to ~0.85.
      assert.ok(camera.scale>.94 && camera.scale<=1.04);
      for(const camp of ['yi','bu']){
        const runners=group.filter(a=>a.p.camp===camp).sort((a,b)=>a.p.row-b.p.row);
        const [first,second]=runners.slice(1);
        assert.ok(Math.abs(second.p.row-first.p.row-.72*198/328)<1e-8);
        const separation=Math.hypot(first.x-second.x,first.y-second.y);
        assert.ok(separation>36 && separation<88);
      }
    }
  }
});

test('两侧直道都多露出一点内场，不挤占外侧队员和队尾的位置',()=>{
  const {left,right}=teamFrame;
  for(const shape of ['oval','square'])for(const front of [.25,.75]){
    const group=[.25,1.75].map((lane,id)=>({p:{id},...track(front,0,lane,shape),size:42,
      trail:track(front,1,lane,shape)}));
    const camera=teamCamera(group);
    allInFrame(group,camera);
    const centre=track(front,0,1,shape);
    const shift=camera.x+centre.x*camera.scale-(left+right)/2;
    assert.ok((front===.25?shift:-shift)>14 && Math.abs(shift)<26);
    for(const {trail} of group){
      const x=camera.x+trail.x*camera.scale;
      assert.ok(Math.min(x-left,right-x)>33);
    }
  }
});

test('队尾新增留白时镜头逐帧后移，不瞬间拉远，也不改变小熊位置',()=>{
  const a={p:{id:1},x:240,y:310,size:32},b={p:{id:2},x:400,y:310,size:32};
  const start=teamCamera([a,b]);
  const group=[{...a,trail:{x:100,y:310}},b];
  const first=teamCamera(group,start,1/45),end=teamCamera(group);
  assert.ok(start.scale>first.scale && first.scale>end.scale);
  const screenX=cam=>cam.x+cam.scale*a.x;
  assert.ok(screenX(first)>screenX(start) && screenX(first)<screenX(end));
  allInFrame(group,first);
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
