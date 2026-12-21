import {games} from './gameplay/activities.mjs';

const pace={slow:['放慢脚步',.76],normal:['恢复常速',1],fast:['加快脚步',1.24]};
const wishes={slow:'慢走',normal:'常速',fast:'加速'};
const no=reason=>({ok:false,reason});

// One host per game. A connection is never an instruction to resume.
export class HostSession {
  constructor(game){
    this.game=game;
    this.ready=game.preview;
    this.manual=false;
    this.gifts=game.preview;
    this.mic=false;
    this.caution=false;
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
    this.notices={version:0,host:0,check:0};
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
    this.ready=this.mic=this.gifts=this.caution=false;
    this.game.paused=true;
    this.resetDisplay();
    this.reason=reason;
    if(reason==='closed'){
      this.recent.length=0;
      this.notices={version:0,host:0,check:0};
    }
    return {ok:true};
  }
  attention(key){
    if(!this.ready||!['host','check'].includes(key))return;
    this.notices[key]++;
    this.notices.version++;
  }
  vote(uid,key){
    if(!this.ready||!this.poll||this.game.phase!=='race')return '等教练发起步速投票。';
    const {byViewer,result}=this.poll;
    const previous=byViewer.get(uid);
    if(previous===key)return '已选'+wishes[key]+'，可以改票。';
    if(!previous&&byViewer.size>=5000)return '本轮投票人数已满。';
    if(previous)result[previous]--;
    byViewer.set(uid,key);
    result[key]++;
    return (previous?'改投':'已选')+wishes[key]+'，等教练发令。';
  }
  control(action,value){
    const g=this.game;
    if(action==='pause'||action==='close')return this.pause(action==='close'?'closed':'paused');
    if(!this.ready)return no('paused');
    if(action==='dismiss'){
      if(value!==this.notices.version)return no('stale');
      this.notices.host=this.notices.check=0;
    }else if(action==='mic' && typeof value==='boolean'){
      this.mic=value;
    }else if(action==='gifts' && !this.manual && typeof value==='boolean'){
      this.gifts=value;
    }else if(action==='depart'){
      if(!g.lobby)return no('stale');
      if(g.players.length===0)return no('empty');
      return g.depart('host');
    }else if(action==='activity' && g.lobby && Object.hasOwn(games,value)){
      g.activities.start(g.lobby,g.lobby.time,value);
    }else if(action==='poll' && g.phase==='race' && !this.poll){
      this.poll={byViewer:new Map(),result:{slow:0,normal:0,fast:0}};
    }else if(action==='pace' && g.phase==='race' && Object.hasOwn(pace,value)){
      const ballots=this.poll?.byViewer.size;
      if(this.poll)this.resetDisplay();
      this.pace=value;
      const [label,speed]=pace[value];
      g.paceFactor=speed;
      this.say((ballots?'收到 '+ballots+' 票 · ':'教练口令 · ')+label,{kind:'coach'});
    }else return no('unknown');
    return {ok:true};
  }
  next(){
    this.game.paceFactor=1;
    this.pace='normal';
    this.resetDisplay();
  }
  resetDisplay(){
    this.poll=null;
    this.skipped+=this.queue.length+(this.batch?.count??0);
    this.batch=null;
    this.queue.length=0;
    this.current=null;
  }
  // User IDs and message contents never enter the activity record. Only
  // short output prepared by game rules is retained, in this session.
  say(text,{kind='chat'}={}){
    if(!this.ready || typeof text!=='string' || !text.trim())return;
    const item={text:Array.from(text.trim()).slice(0,36).join(''),kind,seq:++this.seq};
    this.recent.unshift(item);
    if(this.recent.length>60)this.recent.pop();
    if(kind==='vote'&&this.current?.kind==='vote'&&!this.queue.length){
      this.show(item);
      return;
    }
    if(!this.current){this.show(item);return;}
    this.queue.push(item);
    // During a burst alternate a current result with a truthful batch count.
    // Count receipts, never infer a number of people or accepted transactions.
    if(!this.batch && this.queue.length<=3)return;
    const group=this.batch??={count:0,gift:0,join:0};
    const lead=this.queue.findLast(q=>q.kind==='gift'||q.kind==='join')??item;
    for(const q of this.queue){
      if(q===lead)continue;
      group.count++;
      if(q.kind==='gift'||q.kind==='join')group[q.kind]++;
    }
    this.queue=[lead];
  }
  show(item){
    this.current=item;
    if(item){this.receipts++;this.seconds=Math.max(2.3,Array.from(item.text).length*.136);}
  }
  tick(dt){
    if(!this.ready||!this.current)return;
    this.seconds-=dt;
    if(this.seconds>0)return;
    if(this.batch && (this.current.kind!=='batch'||!this.queue.length)){
      const {count,gift,join}=this.batch;
      this.batch=null;
      this.grouped+=count;
      const types=[join&&'报名 '+join,gift&&'礼物 '+gift].filter(Boolean);
      const text='合并 '+count+' 条回执'+(types.length?' · '+types.join(' / '):'，可发「我在」查队');
      this.show({text,kind:'batch',seq:this.seq});
    }else this.show(this.queue.shift()??null);
  }
  snapshot(){
    const {ready,manual,mic,gifts,pace,reason,current}=this;
    const poll=this.poll?{...this.poll.result}:null;
    return {ready,manual,mic,caution:this.caution,gifts:ready && !manual && gifts,pace,poll,paceFactor:this.game.paceFactor??1,reason,feedback:current};
  }
}
