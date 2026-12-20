// Rebuild only the lobby section of the local speech bank. No server, network
// or viewer data are used. Run with the project Node in this directory.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {LocalVoice} from './local-voice.mjs';

// First speaker, their gesture and line, then the other bear's reply.
const pairs={
  balloon:[
    ['布布','surprise','一二，我踩不到地啦！','bounce','别怕，我踮脚接你！'],
    ['一二','look','上面的风大不大？','laugh','把我的刘海吹没啦！'],
    ['布布','wave','楼下的小白熊，你好！','point','你低头，咱俩就差一点！'],
    ['一二','think','你怎么比气球还轻？','shy','早饭只吃了半块饼。'],
    ['布布','look','这儿能看见沙发顶！','surprise','有我丢的袜子吗？'],
    ['一二','point','咱们玩空中接力吧！','surprise','先把我接下来呀！'],
    ['布布','think','要是飞到海边呢？','cheer','那我带着泳圈来接你！'],
    ['一二','wave','想下来，就喊救布布！','nod','救布布！我先喊一遍！'],
    ['布布','shy','我有一点点怕高。','nod','看着我，慢慢呼气。'],
    ['一二','look','布布，你在上面做啥？','laugh','给天花板量身高呀！'],
    ['布布','surprise','我能不能变成一朵云？','laugh','嗯，一朵巧克力味的！'],
    ['一二','cheer','再飞高点就能摘星星！','point','摘两颗，咱俩一人一颗！'],
    ['布布','look','咦，我的影子好小。','laugh','它在地上等你回来呢！'],
    ['一二','bounce','我跳起来能碰到你吗？','cheer','再来一次，碰个爪！'],
  ],
  hide:[
    ['一二','look','奇怪，布布去哪儿啦？','shy','我不在这儿哦！'],
    ['布布','shy','忍住，千万别打喷嚏！','look','谁在跟鼻子说话呀？'],
    ['一二','point','谁看见圆圆的耳朵了？','surprise','哎呀，耳朵收不回去！'],
    ['布布','laugh','你找不到我的！','think','那我先把饼干吃掉喽？'],
    ['一二','think','要不要给我一点提示？','laugh','我藏在客厅里面呀！'],
    ['布布','shy','肚子，你先别叫。','look','刚才谁在咕噜咕噜？'],
    ['一二','wave','布布，出来吃蛋糕啦！','surprise','什么口味？哎呀，说漏嘴了！'],
    ['布布','think','我藏得像不像空气？','laugh','哪有会偷笑的空气呀？'],
    ['一二','look','放大镜，帮我找找看。','shy','可别把我放得太大呀！'],
    ['一二','point','猜到就把地方说出来！','laugh','小声点，我可听得见！'],
    ['布布','nod','这回我一点也不动。','look','那刚才是谁在眨眼睛？'],
    ['一二','think','我该先找哪边呢？','wave','我替你数，左边，右边！'],
    ['布布','surprise','呀，脚底有点儿痒！','cheer','让我听听哪儿在挠痒痒！'],
    ['一二','laugh','找到你就轮到我藏啦！','think','那我得先借你的放大镜！'],
  ],
  pillow:[
    ['一二','cheer','我的小花枕头准备好啦！','bounce','我的紫色枕头也来啦！'],
    ['布布','think','咱们比谁的枕头软？','shy','那我得先睡一觉。'],
    ['一二','point','枕头拿稳，别抱着睡啦！','shy','我只闭一只眼睛。'],
    ['布布','cheer','看我的枕头飞船！','wave','收到，沙发机场欢迎你！'],
    ['一二','laugh','猜猜枕头里装了啥？','think','是不是昨晚的好梦？'],
    ['布布','wave','喊布布，我就扔枕头！','cheer','喊一二，我就接招！'],
    ['一二','look','怎么有点想打哈欠？','laugh','这是我的瞌睡战术！'],
    ['布布','surprise','要是羽毛飞出来呢？','cheer','咱们就在客厅看雪！'],
    ['一二','think','打完枕头谁来收拾？','nod','我捡枕头，你捡笑声！'],
    ['布布','point','你的小花枕头借我玩玩！','nod','好呀，拿紫色的来换！'],
    ['一二','bounce','左边躲，右边躲！','laugh','你这是在跳舞吧？'],
    ['布布','shy','我能抱着枕头跑步吗？','laugh','跑一圈就睡着啦！'],
    ['一二','wave','准备接一朵小花！','surprise','这么大一朵呀！'],
    ['布布','think','枕头大战最怕什么？','laugh','最怕妈妈喊睡觉！'],
  ],
};
const wave=new URL('./dialogue.wav',import.meta.url);
const index=new URL('./dialogue-lines.mjs',import.meta.url);
const existing=await readFile(wave);
const source=await readFile(index,'utf8');
const marker='// Local lobby recordings. Original WAV bytes: ';
const base=source.split(marker)[0];
const original=source.includes(marker)?Number(source.split(marker)[1].split(/\r?\n/)[0]):existing.length;
assert.ok(Number.isSafeInteger(original)&&original>44&&original<=existing.length);
function verify(bytes){
  assert.equal(bytes.toString('ascii',0,4),'RIFF');
  assert.equal(bytes.toString('ascii',8,16),'WAVEfmt ');
  assert.equal(bytes.readUInt16LE(20),1);
  assert.equal(bytes.readUInt16LE(22),1);
  assert.equal(bytes.readUInt32LE(24),24000);
  assert.equal(bytes.readUInt16LE(34),16);
  assert.equal(bytes.toString('ascii',36,40),'data');
  assert.equal(bytes.length,bytes.readUInt32LE(40)+44);
}
verify(existing);
const chunks=[existing.subarray(0,original)], records=[];
const silence=Buffer.alloc(3840);
let length=original;
const voice=new LocalVoice({timeoutMs:30000});
try{
  for(const [kind,bank] of Object.entries(pairs)){
    for(const [first,a,x,b,y] of bank){
      const lines=[];
      for(const [speaker,gesture,text] of [[first,a,x],[first==='一二'?'布布':'一二',b,y]]){
        assert.ok(text.length<=15,text);
        const encoded=await voice.render(speaker,text);
        assert.ok(encoded,'Failed local voice '+text);
        const bytes=Buffer.from(encoded,'base64');
        verify(bytes);
        const samples=bytes.subarray(44);
        const offset=(length-44)/48000,duration=samples.length/48000;
        assert.ok(duration>.45&&duration<5,text);
        lines.push({speaker,text,gesture,offset,duration});
        chunks.push(samples,silence);
        length+=samples.length+silence.length;
      }
      records.push({scene:'lobby-'+kind,lines});
    }
    console.log(kind,bank.length,'pairs ready');
  }
}finally{voice.close();}
const output=Buffer.concat(chunks);
output.writeUInt32LE(output.length-8,4);
output.writeUInt32LE(output.length-44,40);
verify(output);
const additions=records.map(pair=>'  '+JSON.stringify(pair)+',').join('\n');
// Until all synthesis succeeds, neither production file is touched.
await writeFile(wave,output);
await writeFile(index,base+marker+original+'\nexchanges.push(\n'+additions+'\n);\n');
console.log(records.length,'lobby pairs',Math.round((length-original)/48000),'seconds');
// Keep the short transitions and extra race dialogue in the same WAV bank.
await import('../tools/build-extra-voice.mjs');
