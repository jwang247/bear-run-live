// The Mac window owns one offline worker. It never opens an audio device.
// Keep generated audio in memory and keep all speech out of argv and logs.
import {spawn} from 'node:child_process';
import {accessSync,constants,lstatSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const worker=fileURLToPath(new URL('./personal_voice.py',import.meta.url));
const model='Qwen3-TTS-12Hz-0.6B-Base-4bit';
export function personalVoice(profile){
  if(process.platform!=='darwin'||!/^[0-9]{8}-[0-9]{4}$/.test(profile))return null;
  const dir=join(homedir(),'Library','Application Support','BearRun');
  const ref=join(dir,'host-voice',profile),runtime=join(dir,'host-runtime');
  const python=join(runtime,'venv','bin','python');
  try{
    if(!lstatSync(ref).isDirectory()||!lstatSync(join(ref,'reference.wav')).isFile()||
       !lstatSync(join(ref,'reference.txt')).isFile()||
       !lstatSync(join(runtime,model,'model.safetensors')).isFile())return null;
    accessSync(python,constants.X_OK);
    accessSync(new URL('../../.mac-runtime/ffmpeg',import.meta.url),constants.X_OK);
  }catch{return null;}
  return new PersonalVoice(()=>spawn(python,['-I','-B','-u','-X','utf8',worker],{
    stdio:['pipe','pipe','ignore'],shell:false,
    env:{HOME:homedir(),PATH:'/usr/bin:/bin',VECLIB_MAXIMUM_THREADS:'1',OPENBLAS_NUM_THREADS:'1'}
  }),profile);
}

function validWav(encoded){
  if(!encoded.startsWith('UklGR')||!/^[A-Za-z0-9+/]+=*$/.test(encoded))return false;
  const b=Buffer.from(encoded,'base64');
  return b.length>=44+4800&&b.length<=44+48000*16&&b.length%2===0&&
    b.toString('ascii',0,4)==='RIFF'&&b.readUInt32LE(4)+8===b.length&&
    b.toString('ascii',8,16)==='WAVEfmt '&&b.readUInt32LE(16)===16&&
    b.readUInt16LE(20)===1&&b.readUInt16LE(22)===1&&b.readUInt32LE(24)===24000&&
    b.readUInt32LE(28)===48000&&b.readUInt16LE(32)===2&&b.readUInt16LE(34)===16&&
    b.toString('ascii',36,40)==='data'&&b.readUInt32LE(40)+44===b.length;
}

export class PersonalVoice {
  #proc;
  #loaded=false;
  #pending;
  #timer;
  #retryAt=0;
  #failures=0;
  #profile;
  #open;
  constructor(open,profile){
    this.#open=open;
    this.#profile=profile;
  }
  get ready(){return this.#loaded&&!this.#pending&&Date.now()>=this.#retryAt;}
  #backoff(){
    this.#retryAt=Date.now()+Math.min(120_000,5000*2**Math.min(5,this.#failures++));
  }
  #stop(failed){
    const child=this.#proc;
    this.#proc=null;
    this.#loaded=false;
    clearTimeout(this.#timer);
    this.#pending?.finish(null);
    this.#pending=null;
    if(failed)this.#backoff();
    if(child){
      child.stdin.destroy();
      child.stdout.destroy();
      if(child.pid&&child.exitCode===null)child.kill('SIGKILL');
    }
  }
  close(){
    this.#stop(false);
    this.#failures=this.#retryAt=0;
  }
  warm(){
    if(this.#proc||Date.now()<this.#retryAt)return;
    try{
      const child=this.#proc=this.#open();
      const fail=()=>{if(this.#proc===child)this.#stop(true);};
      child.on('error',fail).once('close',fail);
      child.stdin.on('error',fail);
      child.stdout.on('error',fail).setEncoding('ascii');
      this.#timer=setTimeout(fail,90_000);
      let line='';
      child.stdout.on('data',chunk=>{
        if(this.#proc!==child)return;
        line+=chunk;
        if(line.length>1_100_000)return fail();
        if(!line.includes('\n'))return;
        if(line.indexOf('\n')!==line.length-1)return fail();
        const output=line.slice(0,-1);
        line='';
        clearTimeout(this.#timer);
        if(!this.#loaded){
          if(output!=='READY')return fail();
          this.#loaded=true;
          return;
        }
        const request=this.#pending;
        if(!request||output&&!validWav(output))return fail();
        this.#pending=null;
        if(!request.canceled){
          if(output)this.#failures=this.#retryAt=0;
          else this.#backoff();
          request.finish(output||null);
        }
      });
      child.stdin.write(this.#profile+'\n');
    }catch{this.#stop(true);}
  }
  async render(text,{timeoutMs=9000,signal}={}){
    if(signal?.aborted||!Number.isFinite(timeoutMs)||timeoutMs<=0)return null;
    this.warm();
    if(!this.ready)return null; // Startup and busy workers must never block the bears.
    const ms=Math.min(9000,Math.ceil(timeoutMs));
    const child=this.#proc;
    return new Promise(resolve=>{
      const cancel=()=>{
        request.canceled=true;
        request.finish(null);
      };
      const request=this.#pending={finish:value=>{
        clearTimeout(soft);
        signal?.removeEventListener('abort',cancel);
        resolve(value);
      }};
      signal?.addEventListener('abort',cancel,{once:true});
      // On cancellation, drain this response before recycling the pipe.
      // Only tear down MLX if the worker misses the cooperative deadline.
      const soft=setTimeout(()=>{this.#backoff();cancel();},ms);
      this.#timer=setTimeout(()=>this.#stop(true),ms+3500);
      try{child.stdin.write(JSON.stringify({text,ms})+'\n');}
      catch{this.#stop(true);}
    });
  }
}
