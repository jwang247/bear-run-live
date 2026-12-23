// The player reports cumulative AudioContext time, including partial playback on
// mute. Keep only numeric sequence IDs, roles and timings, never viewer text.
const targets = {'主持人':.5,'一二':.25,'布布':.25};
const roles = Object.keys(targets);
const horizon = 600_000;

export class SpeechBalance {
  constructor(now){
    this.now=now;
    this.pending=new Map();
    this.history=[];
  }
  prune(now){
    for(const [seq,clip] of this.pending)if(now>clip.until)this.pending.delete(seq);
    while(this.history.length && this.history[0].end<=now-horizon)this.history.shift();
  }
  offer({seq,speaker,seconds,hasAudio}){
    if(!hasAudio || !Object.hasOwn(targets,speaker) || !Number.isFinite(seconds) || seconds<=0)return;
    const now=this.now();
    this.prune(now);
    this.pending.set(seq,{speaker,seconds,played:0,until:now+seconds*1000+5000});
  }
  progress(seq,seconds){
    const now=this.now();
    this.prune(now);
    const clip=this.pending.get(seq);
    if(!clip || !Number.isFinite(seconds) || seconds<=clip.played || seconds>clip.seconds+.05)return false;
    // Out-of-order callbacks or multiple previews cannot count one line twice.
    const played=Math.min(seconds,clip.seconds);
    if(played<=clip.played)return false;
    const delta=played-clip.played;
    clip.played=played;
    this.history.push({speaker:clip.speaker,end:now,delta});
    return true;
  }
  totals(){
    const now=this.now();
    this.prune(now);
    const seconds={'主持人':0,'一二':0,'布布':0};
    for(const {speaker,end,delta} of this.history)
      seconds[speaker]+=Math.min(delta,(end-now+horizon)/1000);
    return seconds;
  }
  share(){
    const seconds=this.totals(),sum=roles.reduce((n,k)=>n+seconds[k],0);
    return sum ? Object.fromEntries(roles.map(k=>[k,seconds[k]/sum])) : null;
  }
  pick({preferred,host=true,bias=0}={}){
    if(preferred==='一二'||preferred==='布布'||(host && preferred==='主持人'))return preferred;
    const seconds=this.totals();
    // Compare the deficit in seconds after a typical short answer. An event
    // preference is a small tie-break, never a quota or an extra line.
    const sum=roles.reduce((n,k)=>n+seconds[k],0)+3.5;
    const score=k=>targets[k]*sum-seconds[k]+(k==='主持人'?bias:0);
    let winner=host?'主持人':'一二';
    for(const k of ['一二','布布'])if(score(k)>score(winner))winner=k;
    return winner;
  }
}

// Keep this routing hint independent of AI input. A person can ask about a
// bear without addressing it; a paired name or chant has no single addressee.
export function addressedRole(text){
  if(typeof text!=='string' || /^(一二和?布布|布布和?一二|一二一)/u.test(text))return;
  const name=/^(主持人|教练|一二|布布)/u.exec(text)?.[1];
  return name==='教练'?'主持人':name;
}
