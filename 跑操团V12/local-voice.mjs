import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { speechText } from './companion.mjs';

const root = fileURLToPath(new URL('./', import.meta.url));
const mac = process.platform === 'darwin';
const python = mac ? join(root, '..', '.mac-runtime', 'python3') : join(root, '..', 'runtime', 'python', 'python.exe');

// A single, private pipe handles one utterance at a time. Neither the speaker nor
// its line is ever part of a command line, filename, environment or log.
export class LocalVoice {
  #proc;
  #pending;
  #closed = false;
  #timeout;
  constructor({timeoutMs = 9_000} = {}) {
    this.#timeout = timeoutMs;
  }
  get busy() { return !!this.#pending; }
  #finish(audio) {
    const request = this.#pending;
    if (!request) return;
    this.#pending = null;
    clearTimeout(request.timer);
    request.resolve(audio);
  }
  #drop(proc) {
    if (!proc || this.#proc !== proc) return;
    this.#proc = null;
    proc.stdin.destroy();
    proc.stdout.destroy();
    if (proc.pid > 0 && proc.exitCode === null && !proc.killed) proc.kill();
    this.#finish(null);
  }
  #launch() {
    const env = {};
    for (const k of ['SystemRoot','WINDIR','TEMP','TMP','LOCALAPPDATA','USERPROFILE']) {
      if (process.env[k]) env[k] = process.env[k];
    }
    if(mac) {
      env.PATH='/usr/bin:/bin';
      env.VECLIB_MAXIMUM_THREADS='1';
      env.OPENBLAS_NUM_THREADS='1';
    } else env.PATH = join(process.env.SystemRoot || 'C:\\Windows', 'System32');
    const proc = spawn(python, ['-I','-B','-u','-X','utf8',join(root,'speak.py')], {
      cwd:root, stdio:['pipe','pipe','ignore'], shell:false, windowsHide:true, env,
    });
    this.#proc = proc;
    const drop = () => this.#drop(proc);
    proc.on('error',drop).once('close',drop);
    proc.stdin.on('error',drop);
    proc.stdout.on('error',drop).setEncoding('ascii');
    let received = '';
    proc.stdout.on('data',chunk => {
      if (this.#proc !== proc) return;
      if (!this.#pending || received.length + chunk.length > 1_100_000) return drop();
      received += chunk;
      if (!received.includes('\n')) return;
      const wav = received.trimEnd();
      received = '';
      if (!wav) return this.#finish(null);
      if (!wav.startsWith('UklGR') || wav.includes('\n')) return drop();
      const bytes = Buffer.from(wav,'base64');
      if (bytes.length < 44 || bytes.toString('ascii',8,12) !== 'WAVE' ||
          bytes.readUInt32LE(4)+8 !== bytes.length) return drop();
      this.#finish(wav);
    });
    return proc;
  }
  warm(){
    // Start loading the offline model alongside the encoder, without sending
    // a line to the speech pipe or spending an API request.
    if(!this.#closed && !this.#proc && (mac || process.env.LOCALAPPDATA)){
      try{this.#launch();}catch{}
    }
  }
  async render(speaker,text,{timeoutMs=this.#timeout,signal}={}) {
    if (this.#closed || this.busy || (!mac && !process.env.LOCALAPPDATA) ||
        signal?.aborted || !Number.isFinite(timeoutMs) || timeoutMs<=0 ||
        !['一二','布布','主持人'].includes(speaker) || !speechText(text) ||
        !/[\u3400-\u9fff]/u.test(text) || /\d{5}/.test(text)) return null;
    try {
      const proc = this.#proc ?? this.#launch();
      return await new Promise(resolve => {
        // Drain an in-flight preview job before the next bear uses the same
        // pipe. An expired request can never deliver audio to a later job.
        this.#pending = {resolve:wav=>resolve(signal?.aborted?null:wav),
          timer:setTimeout(() => this.#drop(proc), Math.min(timeoutMs,this.#timeout))};
        proc.stdin.write(JSON.stringify({speaker,text})+'\n','utf8');
      });
    } catch {
      this.#drop(this.#proc);
      return null;
    }
  }
  close() {
    this.#closed = true;
    this.#drop(this.#proc);
  }
}
