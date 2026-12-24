import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {albumTeams,drawAlbum} from './gameplay/race-album.mjs';
import {photoCam,phoneCrop} from './gameplay/phone-stage.mjs';
import {LIMIT,standings} from './gameplay/game.mjs';

globalThis.Path2D=class {};
after(()=>{delete globalThis.Path2D;delete globalThis.document;});

function render(album){
  const labels=[],crowns=[],stack=[];
  let origin={x:0,y:0};
  const c=new Proxy({
    save(){stack.push(origin);},restore(){origin=stack.pop();},
    translate(x,y){origin={x:origin.x+x,y:origin.y+y};},
    createLinearGradient(){return {addColorStop(){}};},
    measureText(s){return {width:parseFloat(this.font.split(' ')[1])*Array.from(s).length};},
    fill(){if(this.fillStyle==='#ffdd36')crowns.push(origin);},
    fillText(value,x,y,width){
      const size=parseFloat(this.font.split(' ')[1]);
      labels.push({value,left:x-width/2,right:x+width/2,top:y-size/2,bottom:y+size/2});
    },
  },{get:(obj,k)=>obj[k]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>c})};
  drawAlbum(album);
  assert.equal(stack.length,0);
  const crop=phoneCrop(9,20);
  for(const [i,label] of labels.entries()){
    const {left,right,top,bottom}=label;
    assert.ok(photoCam.x+photoCam.scale*left>crop.left);
    assert.ok(photoCam.x+photoCam.scale*right<crop.right);
    assert.ok(top>52&&bottom<740&&top<bottom);
    for(let j=0;j<i;j++){
      const other=labels[j];
      assert.ok(left>=other.right || right<=other.left || top>=other.bottom || bottom<=other.top,
        label.value+' / '+other.value);
    }
  }
  return {labels,crowns,text:labels.map(l=>l.value).join('')};
}

function photo(nYi,nBu,yi=8000,bu=7984){
  const players=[];
  for(let i=0;i<Math.max(nYi,nBu);i++){
    for(const camp of ['yi','bu']){
      if(i>=(camp==='yi'?nYi:nBu))continue;
      players.push({camp,id:players.length+1,name:(camp==='yi'?'白熊':'棕熊')+i+'🐾'});
    }
  }
  return {round:3,laps:20,jumps:17,venue:'tulip',players,
    camps:standings({yi:{meters:yi,votes:0},bu:{meters:bu,votes:300}})};
}

test('分队合影以冲线成绩排序，胜队每只小熊戴皇冠，落后队单列',()=>{
  for(const [yi,bu,key,title] of [[8000,7984,'yi','一二队获胜！'],[7999.85,8000,'bu','布布队获胜！']]){
    const album=photo(3,2,yi,bu),{text,crowns,labels}=render(album);
    const [leader,other]=albumTeams(album);
    assert.equal(leader.key,key);
    assert.ok(text.includes(title));
    assert.ok(text.includes(yi===8000?'领先 16 米':'领先 不足 1 米'));
    assert.ok(text.includes('冠军')&&text.includes('亚军'));
    assert.equal(crowns.length,3+leader.players.length); // portrait, rank, captain and viewers
    assert.ok(crowns.every(c=>c.y>=leader.y && c.y<leader.y+leader.height));
    assert.ok(crowns.some(c=>c.x===70 && c.y<leader.y+23));
    const captain=labels.find(l=>l.value==='队长·'+(key==='yi'?'一二':'布布'));
    assert.ok(crowns.some(c=>c.x===(captain.left+captain.right)/2 && c.y>leader.y+45 && c.y<captain.top));
    assert.ok(text.includes('观众入队 5 人')&&text.includes('跟跑 3 人')&&text.includes('跟跑 2 人'));
    for(const side of [leader,other]){
      assert.deepEqual(side.players,album.players.filter(p=>p.camp===side.key));
    }
  }
});

test('并列、提前合影和没有成绩的旧照片都不分胜负，不按票数颁奖',()=>{
  for(const album of [photo(0,0,8000,8000),photo(3,1,810,703),{round:1,players:[]}]){
    const {text,crowns}=render(album);
    assert.equal(crowns.length,0);
    assert.doesNotMatch(text,/冠军|亚军|领先|获胜/);
    if(album.camps?.finished)assert.match(text,/同时冲线 · 平局/);
    else assert.doesNotMatch(text,/平局|并列|冲线/);
  }
});

test('空队、单人、悬殊人数及满员时保留全部昵称，图卡不侵入字幕、倒计时或裁切区',()=>{
  for(const n of [0,1,2,7,13,25,26,37,50,LIMIT]){
    for(const other of [0,LIMIT-n]){
      const album=photo(n,other);
      if(album.players.length)album.players[0].name='小熊'.repeat(13)+'🧸🫶';
      const {labels,crowns}=render(album);
      assert.equal(crowns.length,3+n);
      const teams=albumTeams(album);
      assert.ok(crowns.every(c=>c.y>=teams[0].y && c.y<teams[1].y));
      for(const side of teams){
        const names=labels.filter(l=>l.top>side.y+45&&l.bottom<side.y+side.height);
        const captain=side.players.length?'队长·'+(side.key==='yi'?'一二':'布布'):'';
        assert.equal(names.map(l=>l.value).join(''),captain+side.players.map(p=>p.name).join(''));
      }
    }
  }
});
