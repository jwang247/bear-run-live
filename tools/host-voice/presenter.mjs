import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {lstatSync,readdirSync,readFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {dirname,join} from 'node:path';
import {raceRemaining} from '../../跑操团V12/gameplay/game.mjs';
import {speechText} from '../../跑操团V12/companion.mjs';
import {personalVoice} from './personal-voice.mjs';

// Only the local profile selects a voice. Fixed cues and dynamic replies
// share the dialogue channel, never the studio's external audio route.
const lines=JSON.parse(readFileSync(new URL('./presenter-lines.json',import.meta.url),'utf8'));
const enabled=new URL('../../.mac-runtime/presenter-profile',import.meta.url);
const tempo=1.25;
const ffmpeg=fileURLToPath(new URL('../../.mac-runtime/ffmpeg',import.meta.url));
function pcm(bytes){
  return bytes.length>=44+48000/tempo && bytes.length<=8*48000+44 && bytes.length%2===0 &&
    bytes.toString('ascii',0,4)==='RIFF' && bytes.readUInt32LE(4)+8===bytes.length &&
    bytes.toString('ascii',8,16)==='WAVEfmt ' && bytes.readUInt32LE(16)===16 &&
    bytes.readUInt16LE(20)===1 && bytes.readUInt16LE(22)===1 && bytes.readUInt32LE(24)===24000 &&
    bytes.readUInt32LE(28)===48000 && bytes.readUInt16LE(32)===2 && bytes.readUInt16LE(34)===16 &&
    bytes.toString('ascii',36,40)==='data' && bytes.readUInt32LE(40)+44===bytes.length;
}
function wave(file){
  try{
    const s=lstatSync(file);
    if(s.isFile() && s.size<=8*48000+44){
      const bytes=readFileSync(file);
      if(pcm(bytes))return bytes;
    }
  }catch{} // Missing clips are optional.
}
function originals(profile){
  // Older installations kept the unmodified takes in a dated backup.
  try{
    const dirs=readdirSync(profile,{withFileTypes:true}).filter(d=>d.isDirectory()).map(d=>d.name);
    const folder='presenter-original-100';
    const backups=dirs.filter(name=>/^presenter-original-100-\d{8}$/.test(name));
    if(dirs.includes(folder))return join(profile,folder);
    if(backups.length===1)return join(profile,backups[0]);
  }catch{}
}
function prepare(raw,cached){
  // 24 kHz mono PCM16. A verified cache is already fast. Rebuild from the
  // untouched source only, once at startup, never in the audio callback.
  const frames=Math.round((raw.length-44)/2/tempo);
  if(cached && cached.length===44+2*frames)return cached;
  const data=execFileSync(ffmpeg,['-nostdin','-v','error','-threads','1','-filter_threads','1',
    '-f','s16le','-ar','24000','-ac','1','-i','pipe:0','-af','atempo='+tempo,'-f','s16le','pipe:1'],
    {input:raw.subarray(44),stdio:['pipe','pipe','ignore'],timeout:2500});
  // The last FFmpeg analysis window can end slightly before or after the target.
  if(!data.length || data.length%2 || Math.abs(data.length-2*frames)>48000*.045)return;
  const bytes=Buffer.concat([raw.subarray(0,44),data]);
  bytes.writeUInt32LE(bytes.length-8,4);
  bytes.writeUInt32LE(data.length,40);
  return bytes;
}
export function readClips(root){
  const bank={},source=originals(dirname(root));
  for(const [phase,texts] of Object.entries(lines)){
    bank[phase]=[];
    if(!source)continue;
    for(const text of texts){
      const name=createHash('sha256').update(text).digest('hex')+'.wav';
      const raw=wave(join(source,name));
      if(!raw)continue;
      try{
        const bytes=prepare(raw,wave(join(root,name)));
        if(bytes)bank[phase].push({text,bytes,seconds:(bytes.length-44)/48000});
      }catch{} // Never fall back to playing an unverified clip at 1x.
    }
  }
  return bank;
}
export function loadPresenter(){
  let profile;
  try{profile=readFileSync(enabled,'utf8').trim();}catch{return null;}
  if(!/^[0-9]{8}-[0-9]{4}$/.test(profile))return null;
  const clips=readClips(join(homedir(),'Library','Application Support','BearRun','host-voice',profile,'presenter-v1'));
  const voice=personalVoice(profile);
  if(!voice&&!Object.values(clips).some(pool=>pool.length))return null;
  return new Presenter(clips,voice);
}

// Offline preview only. Already retimed PCM never enters the 1.25x converter.
// Read only locally approved fixed lines. The manifest cannot supply a filename or speech.
const digest=value=>createHash('sha256').update(value).digest('hex');
export function previewPresenter(selection){
  if(!selection)return null;
  const dir=selection==='demo'?fileURLToPath(new URL('./preview-demo/',import.meta.url)):selection;
  const file=join(dir,'manifest.json');
  const stat=lstatSync(file);
  const invalid=()=>{throw Error('主持人试听包不完整或与当前台词不匹配，请检查版本。')};
  if(!stat.isFile()||stat.size>65536)invalid();
  const info=JSON.parse(readFileSync(file,'utf8'));
  if(info?.format!==1||info.tempo!==tempo||!Array.isArray(info.entries)||
     !info.entries.length||info.entries.length>Object.values(lines).flat().length)invalid();
  const bank=Object.fromEntries(Object.keys(lines).map(key=>[key,[]]));
  const seen=new Set();
  for(const entry of info.entries){
    if(!entry||!Object.hasOwn(lines,entry.stage)||seen.has(entry.id))invalid();
    const text=lines[entry.stage].find(t=>digest(t)===entry.id);
    if(!text)invalid();
    const bytes=wave(join(dir,digest(text)+'.wav'));
    if(!bytes||digest(bytes)!==entry.sha256||(bytes.length-44)/2!==entry.frames)invalid();
    seen.add(entry.id);
    bank[entry.stage].push({text,bytes,seconds:entry.frames/24000});
  }
  if(Object.values(bank).some(pool=>!pool.length))invalid();
  // Imported audio packs never authorize a personal model or arbitrary paths.
  return new Presenter(bank,selection==='demo'?'demo':null);
}

// Scene windows expire. A missed call never joins a backlog in the next phase.
function slot(g){
  if(g.lobby)return g.lobby.remaining>=12 ? ['warm',0] : null;
  const t=g.elapsed,left=raceRemaining(g);
  if(t<20)return ['start',0];
  if(left<=18 && left>=7)return ['finish',0];
  if(t>=28 && left>24)return ['run',Math.floor((t-28)/26)];
  return null;
}
export class Presenter {
  constructor(bank,engine=null){
    this.bank=bank;
    this.engine=engine;
    this.indices=new Map();
    this.count=0;
    this.lastAt=-Infinity;
  }
  get dynamic(){return !!this.engine;}
  get ready(){return this.engine==='demo'||!!this.engine?.ready;}
  warm(){this.engine?.warm?.();}
  close(){this.engine?.close?.();}
  async render(text,voice,options={}){
    if(!this.dynamic||voice?.enabled===false||options.signal?.aborted||
       !speechText(text)||!/[\u3400-\u9fff]/u.test(text)||/\d{5}/.test(text))return null;
    try{
      const audio=this.engine==='demo' ? await voice.render('主持人',text,options)
        : await this.engine.render(text,options);
      return options.signal?.aborted?null:audio;
    }catch{return null;}
  }
  take(g,gap,now){
    const a=g.activities;
    if(!a?.enabled||a.duet||a.active||a.highlight||a.since<1.35||
      !g.host.ready||g.host.notices.unclear||g.paused||g.photo||now-this.lastAt<13000)return null;
    const next=slot(g);
    if(!next)return null;
    const [phase,window]=next, key=[g.round,phase,window].join('/');
    const choices=this.bank[phase];
    if(!choices?.length||key===this.lastKey)return null;
    const i=this.indices.get(phase)??0;
    const clip=choices[i%choices.length];
    if(gap<clip.seconds+.15 || (g.lobby?.remaining??raceRemaining(g))<clip.seconds+1)return null;
    this.indices.set(phase,i+1);
    this.lastKey=key;
    this.lastAt=now;
    this.count++;
    return clip;
  }
}
