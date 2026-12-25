const maxPendingReceipts=3;
const no=reason=>({ok:false,reason});
const emptyNotices=()=>({version:0,check:0,unclear:0,gap:0,missed:0});

// One automatic session per game. The director owns recovery decisions.
export class HostSession {
  constructor(game){
    this.game=game;
    this.ready=game.preview;
    this.gifts=game.preview;
    this.reason=this.ready?'ready':'waiting';
    this.seq=0;
    this.queue=[];
    this.recent=[];
    this.current=null;
    this.seconds=0;
    this.skipped=0;
    this.grouped=0;
    this.batch=null;
    this.notices=emptyNotices();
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
      this.notices=emptyNotices();
    }
    return {ok:true};
  }
  attention(key,count=1){
    if(!this.ready||!['check','unclear','gap','missed'].includes(key))return;
    this.notices[key]+=count;
    this.notices.version++;
  }
  control(action,value){
    const g=this.game;
    if(action==='pause'||action==='close')return this.pause(action==='close'?'closed':'paused');
    if(!this.ready)return no('paused');
    if(action==='dismiss'){
      if(value!==this.notices.version)return no('stale');
      this.notices={...emptyNotices(),version:value};
    }else if(action==='guide'&&typeof value==='boolean'){
      g.activities.enabled=value;
      g.activities.reset();
    }else if(action==='gifts' && typeof value==='boolean'){
      this.gifts=value;
    }else return no('unknown');
    return {ok:true};
  }
  resetDisplay(){
    this.game.activities.reset();
    this.game.coach.reset();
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
    if(!this.current){this.show(item);return;}
    this.queue.push(item);
    if(this.batch || this.queue.length>maxPendingReceipts)this.#groupReceipts();
  }
  // Count only receipts, never people or accepted transactions.
  #groupReceipts(){
    const group=this.batch??={count:0,gift:0,join:0};
    const lead=this.queue.findLast(q=>q.kind==='gift'||q.kind==='join')??this.queue.at(-1);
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
    const {ready,gifts,reason,current}=this;
    return {ready,gifts:ready && gifts,reviewGifts:this.notices.unclear>0,
      guide:this.game.activities.enabled,reason,feedback:current};
  }
}
