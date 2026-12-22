const pace={slow:.76,normal:1,fast:1.24};
export const POLL_AT=60, POLL_FOR=15;
const wishes={slow:'慢走',normal:'常速',fast:'加速'};
const maxPendingReceipts=3;
const no=reason=>({ok:false,reason});

// One automatic session per game. The director owns recovery decisions.
export class HostSession {
  constructor(game){
    this.game=game;
    this.ready=game.preview;
    this.gifts=game.preview;
    this.reason=this.ready?'ready':'waiting';
    this.pace='normal';
    this.seq=0;
    this.queue=[];
    this.recent=[];
    this.current=null;
    this.seconds=0;
    this.skipped=0;
    this.grouped=0;
    this.batch=null;
    this.notices={version:0,check:0,unclear:0};
    this.poll=null;
    this.receipts=0;
    game.paused=!this.ready;
  }
  open(){
    if(this.reason==='closed')return no('closed');
    this.ready=true;
    this.game.paused=false;
    this.reason='ready';
    return {ok:true};
  }
  pause(reason='paused'){
    if(this.reason==='closed')return no('closed');
    this.ready=this.gifts=false;
    this.game.paused=true;
    this.resetDisplay();
    this.reason=reason;
    if(reason==='closed'){
      this.recent.length=0;
      this.notices={version:0,check:0,unclear:0};
    }
    return {ok:true};
  }
  attention(key,count=1){
    if(!this.ready||!['check','unclear'].includes(key))return;
    this.notices[key]+=count;
    this.notices.version++;
  }
  get pollSeconds(){
    return this.poll?Math.ceil(POLL_AT+POLL_FOR-this.game.elapsed-1e-8):0;
  }
  get pollClosed(){
    // A pause clears an open ballot. It doesn't reopen on resume.
    return !this.poll && !this.game.lobby && this.game.elapsed>=POLL_AT-1e-8;
  }
  paceReply(currentOnly=false){
    const {lobby,photo,elapsed}=this.game;
    if(lobby)return '热身中，开跑'+POLL_AT+'秒后投步速，持续'+POLL_FOR+'秒。';
    if(photo)return '本场跑完啦，下场开跑'+POLL_AT+'秒后投步速。';
    const speed=wishes[this.pace];
    if(currentOnly)return '现在的步速是'+speed+'。';
    if(this.poll)return '提问时投票还剩'+this.pollSeconds+'秒，结束后确定步速。';
    if(this.pollClosed)return '本场投票已结束，现在是'+speed+'，下场再投吧！';
    return '提问时离步速投票还有'+Math.ceil(POLL_AT-elapsed)+'秒。';
  }
  vote(uid,key){
    if(!this.ready||!this.poll||!Object.hasOwn(pace,key))return this.paceReply();
    const {byViewer,result}=this.poll;
    const previous=byViewer.get(uid);
    if(previous===key)return '已选'+wishes[key]+'，可以改票。';
    if(!previous&&byViewer.size>=5000)return '本轮投票人数已满。';
    if(previous)result[previous]--;
    byViewer.set(uid,key);
    result[key]++;
    return (previous?'改投':'已选')+wishes[key]+'，计时结束自动结算。';
  }
  control(action,value){
    const g=this.game;
    if(action==='pause'||action==='close')return this.pause(action==='close'?'closed':'paused');
    if(!this.ready)return no('paused');
    if(action==='dismiss'){
      if(value!==this.notices.version)return no('stale');
      this.notices.check=this.notices.unclear=0;
    }else if(action==='guide'&&typeof value==='boolean'){
      g.activities.enabled=value;
      g.activities.reset();
    }else if(action==='gifts' && typeof value==='boolean'){
      this.gifts=value;
    }else return no('unknown');
    return {ok:true};
  }
  startVote(){
    this.game.activities.active=null;
    this.poll={byViewer:new Map(),result:{slow:0,normal:0,fast:0}};
  }
  finishVote(){
    if(!this.poll)return;
    const {result,byViewer}=this.poll;
    this.poll=null;
    this.queue=this.queue.filter(item=>item.kind!=='vote');
    if(this.current?.kind==='vote'||this.current?.kind==='help')this.current=null;
    const total=byViewer.size, best=Math.max(...Object.values(result));
    const winners=Object.keys(result).filter(k=>result[k]===best);
    if(winners.length===1)this.pace=winners[0];
    this.game.paceFactor=pace[this.pace];
    const choice=wishes[this.pace], tied=total>0&&winners.length>1;
    const label=total?(tied?'平票，保持':'投票结果 · '):'无人投票，保持';
    this.say(label+choice,{kind:'coach',decision:{...result,total,choice,tied}});
  }
  next(){
    this.game.paceFactor=1;
    this.pace='normal';
    this.resetDisplay();
  }
  resetDisplay(){
    this.game.activities.reset();
    this.game.coach.reset();
    this.poll=null;
    this.skipped+=this.queue.length+(this.batch?.count??0);
    this.batch=null;
    this.queue.length=0;
    this.current=null;
  }
  // User IDs and message contents never enter the activity record. Only
  // short output prepared by game rules is retained, in this session.
  say(text,{kind='chat',decision}={}){
    if(!this.ready || typeof text!=='string' || !text.trim())return;
    const item={text:Array.from(text.trim()).slice(0,36).join(''),kind,seq:++this.seq};
    if(kind==='coach'&&decision)item.decision=decision;
    this.recent.unshift(item);
    if(this.recent.length>60)this.recent.pop();
    if(kind==='coach'){
      if(!this.current || this.current.kind==='coach')this.show(item);
      else {
        this.queue=[item,...this.queue.filter(q=>q.kind!=='coach')];
        if(this.queue.length>maxPendingReceipts)this.#groupReceipts();
      }
      return;
    }
    if(kind==='vote'&&this.current?.kind==='vote'&&!this.queue.length){
      this.show(item);
      return;
    }
    if(!this.current){this.show(item);return;}
    this.queue.push(item);
    if(this.batch || this.queue.length>maxPendingReceipts)this.#groupReceipts();
  }
  // Keep a pace decision at the front, even when it arrives at a full
  // queue. Count only receipts, never people or accepted transactions.
  #groupReceipts(){
    const group=this.batch??={count:0,gift:0,join:0};
    const coach=this.queue.find(q=>q.kind==='coach');
    const lead=this.queue.findLast(q=>q.kind==='gift'||q.kind==='join')??this.queue.at(-1);
    for(const q of this.queue){
      if(q===lead||q===coach)continue;
      group.count++;
      if(q.kind==='gift'||q.kind==='join')group[q.kind]++;
    }
    this.queue=coach?[coach,lead]:[lead];
  }
  show(item){
    this.current=item;
    if(item){this.receipts++;this.seconds=Math.max(2.3,Array.from(item.text).length*.136);}
  }
  tick(dt){
    if(!this.ready||!this.current)return;
    this.seconds-=dt;
    if(this.seconds>0)return;
    if(this.batch && this.queue[0]?.kind!=='coach' && (this.current.kind!=='batch'||!this.queue.length)){
      const {count,gift,join}=this.batch;
      this.batch=null;
      this.grouped+=count;
      const types=[join&&'报名 '+join,gift&&'礼物 '+gift].filter(Boolean);
      const text='合并 '+count+' 条回执'+(types.length?' · '+types.join(' / '):'，可发「我在」查队');
      this.show({text,kind:'batch',seq:this.seq});
    }else this.show(this.queue.shift()??null);
  }
  snapshot(){
    const {ready,gifts,pace,reason,current}=this;
    const poll=this.poll?{...this.poll.result}:null;
    return {ready,pollSeconds:this.pollSeconds,gifts:ready && gifts,reviewGifts:this.notices.unclear>0,
      guide:this.game.activities.enabled,pace,poll,paceFactor:this.game.paceFactor??1,reason,feedback:current};
  }
}
