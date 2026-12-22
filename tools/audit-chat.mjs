// Run from the package root: node path/to/audit.mjs. Offline synthetic inputs only.
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {setImmediate as settle} from 'node:timers/promises';
import assert from 'node:assert/strict';
const dir=pathToFileURL(resolve('跑操团V12')+'/');
const load=file=>import(new URL(file+'.mjs',dir));
const {createInteractions}=await load('events'),{parseRow}=await load('panel-events');
const {Companion}=await load('companion'),{Commentary}=await load('commentary');
const {seeded}=await load('gameplay/field');
const {WARMUP,ROUND,PHOTO}=await load('gameplay/game');
const actions=['怎么加入','我在','我累了','小熊跳一下','还有几圈','有多少人','还剩多久','怎么换性别','谁是领队','怎么牵手','报名','什么跑道'];
const notices=['你好','布布你好','哈喽','早上好','晚上好','你好呀','+小心心','+墨镜','+玫瑰','+抖音','+棒棒糖','+送你花花'];
const talk=['小熊真可爱','加油呀','刚下班好累','布布好萌','冲呀','我今天加班了','一二好可爱','加油加油','我下班啦','小熊好可爱','好棒','打工人来啦'];
const free=['布布几岁了','一二最爱吃什么','那你吃什么馅的','你们认识多久了','谁给你买的鞋','我今天生日','能给我唱生日歌吗','小熊会游泳吗','你明天还来不来','你还记得我吗','刚才你问我的那件事','我选后面那个'];
const mixes={actions,notices,talk,free};
const mixed=actions.flatMap((_,i)=>[actions[i],notices[i],talk[i],free[i]]);
async function run(list,race,interval,mode='ai'){
 Math.random=seeded(812324);
 const rows=[],played=[],requests=[],attempts=[];
 let ms=40000,voice,seq=0,generated=0;
 const now=()=>ms;
 const api=new Companion({now,getKey:async()=>'offline-fixture',send:async(_,req)=>{
   requests.push(JSON.parse(req.body).messages[1].content);
   return {ok:false,status:503};
 }});
 const old=api.reply.bind(api);api.reply=async v=>{attempts.push(v.topic);return old(v)};
 const io=createInteractions(now,null,(...args)=>voice.cue(...args),false,(...args)=>voice.single(...args)),game=io.game;
 const wav=Buffer.alloc(44+48000*2).toString('base64');
 voice=new Commentary({game,now,connected:()=>io.summary().source.connected,api,
 voice:{render:async()=>wav,close(){}}});voice.setMode(mode);
 io.heartbeatUpdate({connected:true});game.host.open();game.host.control('gifts',true);
 game.dispatch({type:'gift',name:'试跑员',uid:'seed',gift:'小心心'});
 if(race)game.tick(WARMUP);
 assert.equal(game.phase,race?'race':'lobby');
 const start=ms;
 async function wait(dt){
   for(let i=0;i<dt*4;i++){
     ms+=250;io.heartbeatUpdate({connected:true});game.tick(.25);voice.tick();await settle();
     const line=voice.frame();if(line && seq!==line.seq){seq=line.seq;played.push({text:line.text,audio:line.hasAudio});}
   }
 }
 for(const [i,prompt] of list.entries()){
   const gift=prompt.startsWith('+'),name='测试'+(i+1);
   const row={area:gift?'gift':'chat',structured:true,parts:gift?[name,'送出',prompt.slice(1),'x1']:[name,'：',prompt]};
   const item=parseRow(row,{conversation:true,singleChat:true}),before=game.host.seq;
   const b=item?io.event({...item,id:'evt'+i,uid:'u'+i}).body:null;
   const reply=game.host.seq>before?game.host.recent[0].text.split(' · ').slice(1).join(' · '):'';
   if(game.host.seq>before)generated++;
   rows.push({prompt,parsed:!!item,reply,intent:b?.intent??b?.ignored??b?.error??''});
   await wait(interval);
 }
 await wait(24);
 assert.equal(requests.length,api.used);
 // The slow fixture spans more than one round. Verify each clock against
 // the elapsed time instead of assuming the warm-up or race never ends.
 const duration=WARMUP+ROUND+PHOTO;
 const elapsed=(race?WARMUP:0)+(ms-start)/1000;
 const pos=elapsed%duration;
 assert.equal(game.round,1+Math.floor(elapsed/duration));
 assert.equal(game.phase,pos<WARMUP?'lobby':pos<WARMUP+ROUND?'race':'photo');
 const summary={endRound:game.round,endPhase:game.phase,n:list.length,parsed:rows.filter(r=>r.parsed).length,receipts:generated,uniqueReceipts:new Set(rows.map(r=>r.reply).filter(Boolean)).size,
  topics:attempts.length,wouldSend:api.used,lines:played.length,hasAudio:played.filter(l=>l.audio).length,skip:voice.info().discarded};
 const c=voice.info();
 Object.assign(summary,{accepted:io.summary().interaction.comments+io.summary().interaction.gifts,
   chatAccepted:c.chatAccepted,published:c.chats,localFallbacks:c.fallbacks,
   chatSkipped:c.chatSkipped,chatWithdrawn:c.chatWithdrawn,chatWaiting:c.chatWaiting,
   displayed:game.host.receipts,grouped:game.host.grouped});
 assert.equal(c.chatAccepted,c.chats+c.chatWaiting+c.chatWithdrawn);
 voice.close();
 return {summary,rows,played,attempts};
}
const result={};
for(const mode of ['local','chat'])for(const interval of [5,1])result[mode+interval]=await run(mixed,true,interval,mode);
for(const race of [false,true])for(const interval of [5,1])result[(race?'running':'ready')+interval]=await run(mixed,race,interval);
for(const [name,group] of Object.entries(mixes))result[name]=await run(group,true,5);
result.talkLocal=await run(talk,true,5,'local');
result.cute=await run(['小熊真可爱','布布好萌','一二好可爱','小熊好可爱','好乖呀','真漂亮','小熊好萌','一二好可爱'],true,9,'local');
result.unseen=await run(['布布今年多大啦','小白熊会游泳吗','今天是我的生日','你明天还播吗','第一次来好紧张','我刚跑完三公里','小熊你喜欢什么颜色','第一次见你们','今晚几点下播','怎么跑这么久','明天就要考试了','我今天没考好'],true,5);
result.fresh=await run(['小熊跑多久了','今天有点烦','我家也有一只小熊','布布等一下我','你俩谁跑得快','我想加入怎么弄','一二好可爱呀','下班终于能休息啦','我想看布布跳舞','你们听得到吗','跑完能一起拍照吗','晚安小熊'],true,5);
console.log(JSON.stringify(result,null,2));
