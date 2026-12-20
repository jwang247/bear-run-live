// Append race banter and short transitions to the existing offline speech bank.
// Run this after rebuilding the lobby. Requires the bundled local voice runtime.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {LocalVoice} from '../跑操团V12/local-voice.mjs';
import {speechText} from '../跑操团V12/companion.mjs';

const chat=[
  ['布布，鞋里藏了什么？','一颗想跟我跑的小石子。'],
  ['一二，你怎么不喘呀？','我趁你说话的时候喘啦！'],
  ['咱俩谁的步子大？','你迈一步，我偷偷迈两步。'],
  ['我能给跑道起个名吗？','叫它绕一绕，怎么样？'],
  ['你跑步还带着勺子？','万一路过一碗小馄饨呢？'],
  ['我的耳朵怎么一颠一颠的？','它俩也在学你跑步呀！'],
  ['布布，告诉你个小秘密。','凑近点，风也在偷听呢！'],
  ['一二，你最喜欢哪一段？','你等我跟上的那一段。'],
  ['跑步的时候能唱歌吗？','你唱前半句，我接后半句！'],
  ['我想给你画张像。','那你得画好多条腿啦！'],
  ['今天谁负责认路呀？','跟着这条线，总能回家。'],
  ['一二，咱们跑去哪里呀？','跑到晚饭刚好出锅！'],
  ['你怎么一直抿着嘴？','我怕笑起来喝一肚子风。'],
  ['我数着数着，数到哪儿啦？','数到一二，就轮到我啦！'],
  ['你听，鞋底在说什么？','左边说走，右边说好！'],
  ['跑完能借我一下肩膀吗？','两边都借你，挑个舒服的。'],
  ['布布，你口袋里叮当响。','是两颗糖在赛跑呢！'],
  ['一二，你的鞋带谁系的？','我自己呀，打了个蝴蝶结！'],
  ['如果咱俩是两列小火车呢？','那拐弯的时候要呜一声！'],
  ['你说蜗牛也会跑操吗？','会呀，它还背着更衣室呢！'],
  ['咱们给这一圈盖个章吧？','用我的小爪印，行不行？'],
  ['跑完你想喝点什么？','一杯水，里面泡两片柠檬！'],
  ['风把我的话吹走啦！','没事，我这边听得清清楚楚。'],
  ['一二，你会倒着数吗？','三，二，一！哎，怎么又出发啦？'],
  ['你猜我现在想吃什么？','别说了，我都闻到烤红薯啦！'],
  ['我想把这段路折起来。','装进口袋，明天接着跑？'],
  ['布布，今天的袜子配套吗？','一只小鱼，一只小猫，正合适！'],
  ['咱俩跑得这么齐，像什么？','像一双会拐弯的小筷子！'],
  ['累了你就跟我说一声哦。','那我先把这一声存起来。'],
  ['一二，明天还来吗？','来呀，老地方，等你一起！'],
];
const small=[
  ['好呀！','nod'],['嘿嘿！','laugh'],
  ['瞧瞧！','look'],['来啦！','wave'],
  ['真好！','shy'],['好嘞！','nod'],
  ['看这里！','point'],['我在呢！','wave'],
  ['笑一笑！','laugh'],['一起呀！','cheer'],
  ['布布呀！','look'],['一二呀！','wave'],
  ['真开心呀！','bounce'],['我也开心！','laugh'],
  ['慢慢来哦。','nod'],['不着急呀。','shy'],
  ['凑近一点！','wave'],['瞅一眼嘛！','look'],
  ['小爪挥挥！','wave'],['打个招呼！','cheer'],
  ['耳朵竖起来！','surprise'],['听一听呀！','look'],
  ['咱俩一起吧！','cheer'],['陪着你呢！','nod'],
];
const stage=new URL('../跑操团V12/',import.meta.url);
const wave=new URL('dialogue.wav',stage), index=new URL('dialogue-lines.mjs',stage);
const input=await readFile(wave), src=await readFile(index,'utf8');
const marker='// Extra race recordings. Original WAV bytes: ';
const [base,extra]=src.split(marker);
const original=extra===undefined ? input.length : Number(extra.split(/\r?\n/)[0]);
assert.ok(Number.isSafeInteger(original)&&original>44&&original<=input.length);
assert.ok(!base.includes('export const bridges='));
assert.equal(chat.length,30);
assert.equal(small.length,24);
const all=[...chat.flat(),...small.map(([text])=>text)];
assert.equal(new Set(all).size,all.length);
for(const text of all)assert.ok(speechText(text)&&text.length<=16&&!base.includes(JSON.stringify(text)),text);
function check(w){
  assert.equal(w.toString('ascii',0,4),'RIFF');
  assert.equal(w.toString('ascii',8,16),'WAVEfmt ');
  assert.equal(w.readUInt32LE(4),w.length-8);
  assert.equal(w.readUInt16LE(20),1);
  assert.equal(w.readUInt16LE(22),1);
  assert.equal(w.readUInt32LE(24),24000);
  assert.equal(w.readUInt16LE(34),16);
  assert.equal(w.toString('ascii',36,40),'data');
  assert.equal(w.readUInt32LE(40),w.length-44);
}
// Preserve the onset and breath. Trim only quiet 5 ms blocks below -48 dBFS.
function clip(bytes){
  check(bytes);
  const pcm=bytes.subarray(44);
  let first=Infinity,last=0;
  for(let i=0;i<pcm.length;i+=240){
    const end=Math.min(i+240,pcm.length);
    let sum=0;
    for(let j=i;j<end;j+=2)sum+=pcm.readInt16LE(j)**2;
    if(sum/((end-i)/2)>130**2){first=Math.min(first,i);last=end;}
  }
  assert.ok(last>first);
  const part=Buffer.from(pcm.subarray(Math.max(0,first-1200),Math.min(pcm.length,last+2400)));
  for(let n=0;n<96;n++)for(const i of [2*n,part.length-2-2*n]){
    part.writeInt16LE(Math.round(part.readInt16LE(i)*n/96),i);
  }
  return part;
}
check(input);
const chunks=[input.subarray(0,original)], silence=Buffer.alloc(3840);
const voice=new LocalVoice({timeoutMs:30000});
let length=original;
const names=['一二','布布'];
async function record(speaker,text,gesture){
  const encoded=await voice.render(speaker,text);
  assert.ok(encoded,'Speech failed for '+text);
  const part=clip(Buffer.from(encoded,'base64'));
  const offset=(length-44)/48000,duration=part.length/48000;
  assert.ok(duration>.2&&duration<5,text);
  chunks.push(part,silence);
  length+=part.length+silence.length;
  return {speaker,text,offset,duration,...(gesture?{gesture}:{})};
}
const records=[],bridges=[];
try{
  for(const [i,[text,gesture]] of small.entries())bridges.push(await record(names[i%2],text,gesture));
  console.log('Short clips ready',bridges.map(l=>l.duration.toFixed(2)).join(', '));
  for(const [i,[x,y]] of chat.entries()){
    const lines=[await record(names[i%2],x),await record(names[1-i%2],y)];
    records.push({scene:'chat',lines});
    if(records.length%5===0)console.log(records.length,'pairs ready');
  }
}finally{voice.close();}
const output=Buffer.concat(chunks);
output.writeUInt32LE(output.length-8,4);
output.writeUInt32LE(output.length-44,40);
check(output);
assert.ok(output.length<36*1024*1024);
assert.ok(output.subarray(44,original).equals(input.subarray(44,original)));
const rows=bank=>bank.map(entry=>'  '+JSON.stringify(entry)+',').join('\n');
const addition=marker+original+'\nexchanges.push(\n'+rows(records)+'\n);\nexport const bridges=[\n'+rows(bridges)+'\n];\n';
assert.ok((await readFile(wave)).equals(input)&&await readFile(index,'utf8')===src,'Speech bank changed during build.');
await writeFile(wave,output);
await writeFile(index,base+(base.endsWith('\n')?'':'\n')+addition);
console.log('Appended',records.length,'pairs and',bridges.length,'transitions. WAV bytes:',output.length);
