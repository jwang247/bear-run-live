import test from 'node:test';
import assert from 'node:assert/strict';
import {gifts,giftRule,giftImages,giftForQuestion} from './gameplay/gifts.mjs';
import {track} from './gameplay/field.mjs';
import {LobbyGame,WARMUP} from './lobby.mjs';
import {ROUND,PHOTO,LAP} from './gameplay/game.mjs';
import {venues} from './gameplay/venues.mjs';
import {createStage} from './stage-feed.mjs';

test('All eight courses stay fixed through warmup, running and the photo. Next round skips the previous venue.',()=>{
  for(const [i,v] of venues.entries()){
    for(const shape of ['oval','square']){
      const samples=[i/venues.length,shape==='oval'?.4999:.5,0,.8];
      let n=0;
      const g=new LobbyGame({random:()=>samples[n++],preview:true});
      g.tick(WARMUP-1);
      assert.equal(g.phase,'lobby');
      assert.equal(g.venue,v.key);
      assert.equal(g.roomInfo().trackShape,shape);
      assert.equal(g.depart('host').ok,true);
      assert.equal(n,2);
      g.tick(LAP);
      assert.ok(Math.abs(g.distance-1)<1e-6);
      g.dispatch({type:'weather',value:'rain'});
      g.tick(ROUND-LAP);
      assert.equal(g.phase,'photo');
      assert.equal(g.snapshot().album.trackShape,shape);
      assert.equal(g.snapshot().album.venue,v.key);
      assert.equal(n,2);
      g.tick(PHOTO);
      assert.equal(n,4);
      assert.notEqual(g.venue,v.key);
      assert.equal(g.trackShape,'square');
    }
  }
});
for(const shape of ['oval','square']){
  test(shape+' · 4096 samples per lane stay continuous, centred on the lane, and clear of the menu',()=>{
    let min=Infinity,max=0;
    const steps=4096;
    for(const lane of [-.5,0,.3,1,1.7,2,2.5]){
      let prev=track(0,0,lane,shape);
      for(let i=1;i<=steps;i++){
        const u=i/steps,p=track(u,0,lane,shape),opposite=track(u-.5,0,lane,shape);
        assert.ok(p.x>=14.999 && p.x<=525.001 && p.y>=154.49 && p.y<=877.51);
        assert.ok(Math.abs(opposite.x+p.x-540)<1e-6 && Math.abs(opposite.y+p.y-1032)<1e-6);
        // Check both visible rounded cards, including their corner arcs.
        // The transparent corners of the rectangular cache are not objects.
        for(const [x,y,w,h,r] of [[156,328,228,50,24],[150,449,240,247,19]]){
          const dx=Math.max(0,Math.abs(p.x-x-w/2)-(w/2-r));
          const dy=Math.max(0,Math.abs(p.y-y-h/2)-(h/2-r));
          const distance=Math.hypot(dx,dy)-r;
          assert.ok(distance>(lane===2.5?3:17),'clear of infield cards');
        }
        const d=Math.hypot(p.x-prev.x,p.y-prev.y);
        assert.ok(d>0 && d<1,'no teleports or stalls');
        if(lane===1){min=Math.min(d,min);max=Math.max(d,max);}
        if(shape==='square'){
          const r=74+34*(1-lane),a=235-40*lane,b=516-177-43*(lane+.5);
          const dx=Math.max(0,Math.abs(p.x-270)-a+r),dy=Math.max(0,Math.abs(p.y-516)-b+r);
          assert.ok(Math.abs(Math.hypot(dx,dy)-r)<1e-6,'on the painted roundRect');
        }
        prev=p;
      }
    }
    assert.ok(max/min<1.01,'middle lane maintains uniform speed');
  });
}

test('Preview serves the module graph and cannot output a live stream',async()=>{
  const stage=createStage({preview:true});
  await new Promise(resolve=>stage.server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+stage.server.address().port;
  try{
    const visited=new Set();
    async function walk(url){
      if(visited.has(url))return;
      visited.add(url);
      const res=await fetch(url);assert.equal(res.status,200,url);
      const code=await res.text();
      for(const [,dep] of code.matchAll(/^import\s+[^;\n]+?\s+from\s*['"](.+?)['"]/gm)){
        const to=new URL(dep,url);assert.equal(to.origin,base);await walk(to.href);
      }
    }
    await walk(base+'/');
    assert.ok(visited.has(base+'/gifts.mjs'));
    assert.equal(new Set(gifts.map(rule=>rule.icon)).size,12);
    for(const rule of gifts){
      assert.equal(giftRule(rule.gift),rule);
      assert.equal(giftForQuestion(rule.question),rule);
      const path=giftImages[rule.icon];
      const response=await fetch(base+'/'+path);
      assert.ok(response.ok,path);
      assert.match(response.headers.get('content-type'),/^image\//);
      assert.ok((await response.arrayBuffer()).byteLength>0);
    }
    for(const f of ['paint','preview-audio','background','sound','host-display','dialogue','field','winter-art','summer-art','venues'])
      assert.ok(visited.has(base+'/'+f+'.mjs'),f);
    for(const path of ['room.mjs','activity-board.mjs','room-rides.mjs','venue-board.mjs',
      'venue-music.mjs','dialogue-lines.mjs','dialogue.wav','audio/yi.wav']){
      assert.equal(visited.has(base+'/'+path),false);
      assert.equal((await fetch(base+'/'+path)).status,404,path);
    }
    for(const p of ['stage.flv','event','source','frame','stop','scene'])assert.equal((await fetch(base+'/'+p)).status,403);
    const s=await (await fetch(base+'/status')).json();
    assert.equal(s.encoder,null);assert.equal(s.commentary.used,0);assert.equal(s.preview,true);
  }finally{await stage.stop();}
});
