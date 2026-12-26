import {SpeechBalance,addressedRole} from './speech-balance.mjs';
import {giftRule} from './gameplay/gifts.mjs';
import {createHash} from 'node:crypto';
import {Companion,topics,speechText,validFocus,oneSentence,validChatLine} from './companion.mjs';
import {LocalVoice} from './local-voice.mjs';
import {localLine,isFactIntent,isConversationTopic,singleMessage} from './intents.mjs';
import {addressed,giftLine,lobbyLine,publicName,GIFT_VARIANTS,GREET_VARIANTS} from './gift-lines.mjs';
import {replyOptions} from './reply-options.mjs';
import {Variety} from './variety.mjs';
import {approvedTalk,nextTalk,presenterAnswer} from './track-talk.mjs';
import {VenueMemory,isVenue,venueFacts,venueOptions} from './venue-voice.mjs';
import {raceRemaining} from './gameplay/game.mjs';
import {sharedAnswer} from './hosted-chat.mjs';
import {RaceCalls} from './race-calls.mjs';
import {welcomeAt} from './gameplay/beijing-clock.mjs';

// Keep one viewer reply in flight. It can be prepared during the current
// ambient line, but must leave time for WAV fetch, decoding and playback.
const playbackMargin=.85;
const smallTalk=new Set(['cheer','cute','slow','greet','thanks']);
const counters=new Set(['time','count','lapCount','jumpCount']);
const featuredGifts=new Set(['玫瑰','鲜花','抖音','加油鸭','爱你呦','墨镜','闪耀星辰']);
const durableGifts=new Set(['小心心','墨镜','闪耀星辰']);
const phase=g=>g.elapsed<12?'start':raceRemaining(g)<=14?'end':'running';
const secondsLeft=g=>Math.max(0,g.photo?g.photoUntil-g.now:g.lobby?.remaining??raceRemaining(g));
const graphemes=new Intl.Segmenter('zh',{granularity:'grapheme'});
const mergeMs=900, maxWaitMs=4500, maxViewers=64;

// Apply the address after selecting the reply. Only the local narrator sees
// the name, and captions keep the public spelling used by gift receipts.
function fitName(name,budget){
  let {display,voice}=publicName(name);
  if(Math.max(display.length,voice.length)>budget){
    // Keep the readable name when a group reply leaves only a few characters.
    const han=display.replace(/[^\u3400-\u9fff]/gu,'');
    const plain=han===voice?han:display.replace(/^[^\u3400-\u9fffA-Za-z0-9]+|[^\u3400-\u9fffA-Za-z0-9]+$/gu,'');
    ({display,voice}=publicName(plain||display));
    const parts=Array.from(graphemes.segment(display),x=>x.segment);
    while(parts.length && Math.max(display.length,voice.length)>budget){
      parts.pop();
      ({display,voice}=publicName(parts.join('')));
    }
  }
  return {display,voice};
}

function addressReply(name,body){
  const {voice}=publicName(name);
  if(body.startsWith(voice+'，'))body=body.slice(voice.length+1);
  return {...addressed(fitName(name,48-body.length-1),body),body};
}

// Don't join raw handles into a single nickname. Keep the public spelling
// and pronunciation separate, and keep room for the complete answer.
function addressGroup(members,body){
  if(members.size===1)return addressReply(members.values().next().value.name,body);
  const people=[];
  for(const {name} of members.values()){
    const who=fitName(name,6);
    if(!people.some(p=>p.display===who.display||p.voice===who.voice))people.push(who);
    if(people.length===3)break;
  }
  while(people.length){
    const suffix=people.length<members.size?'等'+members.size+'位':'';
    const prefix=key=>people.map(who=>who[key]).join('、')+suffix;
    const result=addressed({display:prefix('display'),voice:prefix('voice')},body);
    if(result.text.length<=48 && speechText(result.spoken))return result;
    people.pop();
  }
  return addressed(publicName('这几位朋友'),body);
}

export class Commentary {
  constructor({game,connected,now=Date.now,api=new Companion(),voice=new LocalVoice(),presenter=null}){
    Object.assign(this,{game,connected,now,api,voice,presenter});
    this.balance=new SpeechBalance(now);
    this.retryPresenterAt=0;
    this.lastRunCue=0;
    if(presenter?.dynamic && game.activities){
      this.calls=new RaceCalls();
      this.nextWelcome=game.now+60;
      game.activities.roleShares=()=>this.balance.share();
      game.activities.presenterShare=()=>this.canHost()?(this.balance.share()?.主持人 ?? .5):null;
    }
    this.mode='off';
    this.seq=0;
    this.stats={ai:0,local:0,voiced:0,discarded:0,reason:null,
      chats:0,fallbacks:0,chatAccepted:0,chatSkipped:0,groupReplies:0,groupViewers:0,lastChatTiming:null};
    this.recent=new Map();
    this.voiceGap=Infinity;
    this.variety=new Variety(now);
    this.memory=new VenueMemory();
  }
  warm(){
    this.voice.warm?.();
    if(this.voice.enabled!==false)this.presenter?.warm?.();
  }
  canHost(){
    return !!this.presenter?.dynamic && this.voice.enabled!==false &&
      this.presenter.ready!==false && this.now()>=this.retryPresenterAt;
  }
  progress(seq,seconds){
    if(!this.balance.progress(seq,seconds))return;
    // A follow-up needs an audible first turn, not just a scheduled subtitle.
    const current=this.current;
    if(current?.line.seq===seq && current.turn)current.turn.published=true;
  }
  speaker(job){
    if(job.duet)return job.duet.speaker;
    if(!this.presenter?.dynamic){
      return job.single && /^(一二|布布)/.test(job.message)?job.message.slice(0,2):this.seq%2?'布布':'一二';
    }
    const gift=job.gift?.gift;
    const preferred=gift==='天鹅之梦'?'一二':gift==='送你花花'?'布布':
      job.single?addressedRole(job.message):job.members?.size>1?null:job.preferred;
    const bias=featuredGifts.has(gift)||job.members?.size>1?3:job.single?1:0;
    // Very short action acknowledgements leave no recovery time for MLX.
    const urgent=job.short && !preferred;
    return this.balance.pick({preferred,bias,host:!urgent&&this.canHost()});
  }
  setMode(mode){
    if(mode===this.mode)return;
    this.mode=mode;
    this.clear();
    if(mode!=='off')this.warm();
  }
  clear(){
    this.calls?.reset(this.game);
    if(this.game.activities?.duet)this.game.activities.resetDuet();
    this.current=null;
    this.group=null;
    this.recent.clear();
    this.voiceGap=Infinity;
    if(this.job){
      this.job.expired=true;
      this.job.cancel?.abort();
      this.job.afterPlayback?.();
      // A cancelled worker cannot publish into a later session.
      this.job=null;
    }
  }
  close(){this.setMode('off');this.voice.close();this.presenter?.close?.();}
  blocked(){
    const g=this.game;
    return g.paused || !this.connected();
  }
  valid(token){
    const g=this.game;
    if(token.gift && !token.gift.greet && this.presenter?.dynamic){
      const position=giftRule(token.gift.gift)?.position;
      if(!g.host.gifts || g.host.notices.unclear ||
        (position && g[position]!==g.ids.get(token.gift.uid)?.id))return false;
    }
    if(token.duet){
      if(!g.activities.enabled||g.host.notices.unclear)return false;
      const live=token.duet.valid?token.duet.valid(g):g.activities.isCurrent(g,token.duet);
      if(!live)return false;
    }
    return !token.expired && this.mode!=='off' && !this.blocked() &&
      !!token.photo===!!g.photo && !!token.room===!!g.lobby && (!token.venue || token.venue===g.venue) &&
      g.round===token.round &&
      (!token.sky || token.sky===g.weather) && this.now()<token.until;
  }
  get busy(){return !!(this.job||this.current||this.group);}
  // Only idle dialogue can yield. A second viewer never joins a backlog.
  get viewerBusy(){
    return !!((this.job && !this.job.duet)||(this.current && !this.current.line.duet));
  }
  tick(){
    if(this.mode==='off')return;
    this.memory.sync(this.game);
    if(this.blocked()){
      if(this.busy||this.recent.size)this.clear();
      return;
    }
    if(this.job && !this.valid(this.job)){
      this.job.expired=true;
      this.job.cancel?.abort();
    }
    // New events invalidate only unpublished lines. Never cut a spoken
    // sentence because the weather, a hint or the ambient topic changed.
    if(this.current && !this.valid(this.current))this.current=null;
    if(!this.current || this.job?.expired)this.job?.afterPlayback?.();
    if(this.group)this.flushGroup();
  }
  // Keep just one short-lived set of viewers asking the same public
  // question. Never store raw messages or queue individual follow-ups.
  collect(job,uid){
    const now=this.now();
    const group=this.group??={...job,addressee:undefined,tag:undefined,
      members:new Map(),readyAt:now+mergeMs,until:now+maxWaitMs,needsPair:this.viewerBusy};
    if(group.fact!==job.fact || group.roomAnswer!==job.roomAnswer ||
       group.members.has(uid)||group.members.size>=maxViewers){
      this.stats.discarded++;
      return false;
    }
    group.until=now+maxWaitMs;
    group.members.set(uid,{name:job.addressee,tag:job.tag,expires:group.until});
    return true;
  }
  flushGroup(){
    const group=this.group,now=this.now();
    const valid=this.valid(group) && secondsLeft(this.game)>=1.5;
    const {members,fact,roomAnswer}=group;
    // Age each question separately so an older viewer's timeout never
    // takes the newest arrivals with it. Repeats can't extend the window.
    for(const [uid,member] of members){
      if(now<member.expires)break;
      members.delete(uid);
      this.stats.discarded++;
    }
    // A slow local voice can prepare one group as the current sentence
    // ends. Use measured synthesis time, never predict a playback cutoff.
    const canPrepare=members.size>1 && !this.job && this.current &&
      this.current.until-now<=Math.min(3000,this.current.prepareMs);
    if(valid && (now<group.readyAt || (this.viewerBusy && !canPrepare)))return;
    this.group=null;
    for(const uid of members.keys()){
      if(!valid || !sharedAnswer(this.game,fact,uid,roomAnswer)){
        members.delete(uid);
        this.stats.discarded++;
      }
    }
    if(members.size<(group.needsPair?2:1)){
      this.stats.discarded+=members.size;
      return;
    }
    for(const {tag} of members.values())this.recent.set(tag,now+6500);
    // Allow synthesis and the end of a playing duet after collection.
    group.until=now+(this.presenter?.dynamic?9000:6500);
    this.start(group);
  }
  info(){
    this.tick();
    const waiting=Number(!!this.job?.single && !this.job.published);
    const chat={chatWaiting:waiting,
      chatWithdrawn:Math.max(0,this.stats.chatAccepted-this.stats.chats-waiting),
      lastChatMs:this.lastChatAt==null?null:Math.max(0,this.now()-this.lastChatAt)};
    return {mode:this.mode,used:this.api.used,limit:null,
      busy:this.busy,pending:Number(!!this.group||!!this.job && (!this.current||this.current.line.duet)),...this.stats,...chat,
      ...(this.presenter?{presenterCues:this.presenter.count,dynamicPresenter:!!this.presenter.dynamic,
        presenterReady:this.canHost()||!!this.job?.renderingHost,share:this.balance.share()}:{})};
  }
  frame(){
    this.tick();
    return this.current?.line??null;
  }
  audio(seq){
    return String(this.frame()?.seq)===seq ? this.current?.bytes : null;
  }
  // One filtered message, no prior turns. Reject contention before any API call.
  single(message,key,publish,uid='',addressee){
    if(this.mode!=='chat'||!this.game.trackOnly)return;
    const g=this.game,now=this.now();
    const discard=()=>{
      this.stats.discarded++;
      this.stats.chatSkipped++;
      return false;
    };
    this.tick();
    if(this.viewerBusy||!message||singleMessage(message)!==message||typeof publish!=='function'||
       this.blocked()||g.photo||secondsLeft(g)<(g.lobby?4:2))return discard();
    const tag=g.round+':chat:'+createHash('sha256').update(JSON.stringify([uid,message])).digest('hex');
    for(const [k,end] of this.recent)if(end<=now)this.recent.delete(k);
    if(this.recent.has(tag))return discard();
    this.stats.chatAccepted++;
    this.start({single:true,message,key,publish,tag,addressee,round:g.round,room:!!g.lobby,
      until:now+14500});
    return true;
  }
  // Space greetings on the running game clock, but read the wall clock only
  // when the speaker is free. Never queue a time for later playback.
  welcome(){
    const g=this.game,a=g.activities;
    if(!this.calls||g.now<this.nextWelcome||g.lobby||g.elapsed<30||secondsLeft(g)<45||
       !a.enabled||a.active||a.highlight||a.since<2||g.now<a.raceQuietUntil||
       g.host.notices.unclear||this.voiceGap<6)return false;
    if(!this.canHost()&&!(g.preview&&this.voice.enabled===false))return false;
    const now=this.now(),minute=Math.floor(now/60000);
    // Leave room for synthesis and playback before the minute changes.
    if((minute+1)*60000-now<15000)return false;
    const turn={speaker:'主持人',text:welcomeAt(now),timeWelcome:true,
      valid:()=>Math.floor(this.now()/60000)===minute&&!this.calls.pending&&!this.group&&!a.active&&!a.highlight};
    this.nextWelcome=g.now+15; // Back off if the turn is cancelled during synthesis.
    a.resetDuet();
    this.start({duet:turn,round:g.round,until:now+6800});
    return true;
  }
  guide(){
    const g=this.game;
    if(this.mode==='off'||this.blocked()){
      this.calls?.reset(g);
      return;
    }
    // Keep watching changes of lead while a viewer has the mic. Only a
    // validated race result may use the eight-second group-photo window.
    this.calls?.observe(g);
    if(this.busy)return;
    if(this.calls?.pending){
      const call=this.calls.take(g);
      if(call && (this.canHost() || (g.preview&&this.voice.enabled===false))){
        g.activities.resetDuet();
        this.start({duet:call,photo:g.photo,round:g.round,until:this.now()+6800});
        return;
      }
      if(this.calls.pending)return;
    }
    const turn=g.activities?.duet;
    if(g.photo||turn?.offered)return;
    if(!turn){
      if(this.welcome())return;
      if(!this.presenter||this.voice.enabled===false)return;
      const now=this.now();
      if(this.presenter.dynamic){
        if(this.presenter.ready===false)this.presenter.warm?.();
        const running=!g.lobby && g.elapsed>=28 && raceRemaining(g)>24;
        // Reserve the common speech channel for conversation during a long race.
        if(running && (this.lastRunCue===g.round || (this.balance.share()?.主持人??0)>=.44))return;
        if(!running && (this.balance.share()?.主持人??0)>.55)return;
      }
      const clip=this.presenter.take(g,this.voiceGap,now);
      if(!clip)return;
      const {text,seconds,bytes}=clip,room=!!g.lobby;
      if(!room && g.elapsed>=28 && raceRemaining(g)>24)this.lastRunCue=g.round;
      // Reuse the ambient speech slot so a viewer can take the next turn.
      const line={speaker:'主持人',presenter:true,text,seconds,seq:++this.seq,kind:'local',duet:true,
        hasAudio:true,...(room?{room:true}:{})};
      this.balance.offer(line);
      this.current={round:g.round,room,line,bytes,prepareMs:0,until:now+(seconds+playbackMargin)*1000};
      this.stats.local++;
      this.stats.voiced++;
      g.activities.resetDuet();
      return;
    }
    turn.offered=true;
    const patience=turn.speaker==='主持人'?6800:4300;
    this.start({duet:turn,round:g.round,room:!!g.lobby,venue:g.venue,until:this.now()+patience});
  }
  cue(input,gift,addressee,viewerKey){
    const {topic,fact}=input??{},g=this.game;
    this.tick();
    // Only the rules engine supplies roomAnswer (fixed local text). Do
    // not reinterpret it as a model prompt or synthesize raw user input.
    const roomAnswer=!gift && fact ? input.roomAnswer : undefined;
    const trackLine=!gift && !fact && approvedTalk(input?.trackLine)?input.trackLine:null;
    const localChat=trackLine && !topic;
    const focus=trackLine && validFocus(topic,input.focus)?input.focus:null;
    if(roomAnswer && (!speechText(roomAnswer) || /\d{5}/.test(roomAnswer)))return false;
    if(this.mode==='off' || (!localChat && (fact ? !isFactIntent(fact) : !Object.hasOwn(topics,topic))))return false;
    const discard=()=>{this.stats.discarded++;return false;};
    if(gift?.queued)return false;
    const now=this.now(),round=g.round;
    const occupied=(gift||addressee) ? this.viewerBusy : this.busy;
    if((g.lobby && !gift && !roomAnswer && !localChat) || this.blocked() || g.photo || secondsLeft(g)<1.5)return discard();
    const share=addressee && !gift && !input.short && sharedAnswer(g,fact,viewerKey,roomAnswer);
    if(occupied && !share)return discard();
    const useful=!!fact || (isConversationTopic(topic) && !smallTalk.has(topic));
    // A repeated request from one person must not silence another viewer.
    // Don't retain the public name in the cooldown map.
    const target=addressee ? createHash('sha256').update(viewerKey||addressee).digest('hex')+':' : '';
    const tag=gift ? [round,g.lobby?'room':'race',gift.uid??gift.name,gift.greet?'hello':gift.gift].join(':')
      : round+(g.lobby?':room:':':cue:')+target+(roomAnswer||fact||topic||trackLine);
    const lifetime=roomAnswer&&input.short?4000:gift?.greet?8500:(gift || useful)?22000:10500;
    const job={round,room:!!g.lobby,tag,topic,fact,roomAnswer,preferred:input.preferred,short:!!input.short,venue:g.lobby?undefined:g.venue,gift:gift?{...gift}:null,sky:(topic==='scene'||fact==='weather'?g.weather:null),
      trackLine,focus,addressee:gift?undefined:addressee,until:now+lifetime};
    for(const [key,end] of this.recent)if(end<=now)this.recent.delete(key);
    // Gift deduplication and game effects belong to events.mjs. A fresh
    // gift may be thanked again once the microphone really is free.
    if(this.recent.has(tag) && !(gift&&!gift.greet&&giftRule(gift.gift)))return discard();
    if(share)return this.collect(job,viewerKey);
    this.start(job);
    return true;
  }
  start(job){
    // A direct reply or gift can win the mic during the collection
    // window. A single earlier question must never turn into a backlog.
    if(this.group && !job.duet)this.group.needsPair=true;
    if(job.tag)this.recent.set(job.tag,this.now()+(job.gift?.greet?20000:job.gift?4500:6500));
    // The local synthesizer is single-flight. Suppress an unfinished duet
    // and release its worker before giving it the viewer's sentence.
    const previous=this.job;
    if(previous){
      previous.expired=true;
      previous.cancel?.abort();
      previous.afterPlayback?.();
    }
    this.job=job;
    job.done=this.prepare(job,previous?.done).catch(()=>{this.stats.reason='unavailable';}).finally(()=>{
      if(this.job===job)this.job=null;
      this.tick();
    });
  }
  async prepare(job,draining){
    if(draining){
      await draining;
      if(!this.valid(job)){this.stats.discarded++;return;}
    }
    const {topic,fact,gift,roomAnswer}=job;
    const g=this.game;
    let speaker=this.speaker(job);
    const context=()=>({round:g.round,count:g.players.length,jumps:g.jumpsThisRound,previous:g.previousRace,
      seconds:secondsLeft(g),elapsed:g.elapsed,distance:g.distance,photo:g.photo,paused:g.paused,weather:g.weather});
    const personalized=isVenue(g.venue);
    const rules=personalized && fact ? venueFacts(fact) : [];
    const factsNow=()=>roomAnswer || (rules[0] ?? localLine(fact,context()));
    const original=fact && !gift ? factsNow() : null;
    const immediate=!gift && !roomAnswer && counters.has(fact);
    let captionOnly=false;
    let answer,modelMs;
    if(job.duet){
      answer={text:job.duet.text,source:'local'};
    }else if(job.single){
      const message=job.message;
      delete job.message;
      job.cancel=new AbortController();
      let reply;
      const requestedAt=this.now();
      try{reply=await this.api.chat(message,speaker,job.cancel.signal);}
      catch{reply={reason:'unavailable'};}
      modelMs=Math.max(0,Math.round(this.now()-requestedAt));
      delete job.cancel;
      if(!this.valid(job)){this.stats.discarded++;return;}
      if(reply?.source==='deepseek' && validChatLine(reply.text,message)){
        this.stats.reason=null;
        answer=reply;
      }else{
        this.stats.reason=reply?.reason??(reply?.error?'rate':'invalid');
        const local=oneSentence(nextTalk(g,job.key))||nextTalk(g,'unmatched');
        answer={text:local,source:'local'};
      }
    }else if(gift?.ordinary){
      const line=speaker==='主持人'?(gift.returning?'谢谢你，打卡成功！':'谢谢你，欢迎入队！'):
        gift.returning?'跑操打卡成功！':
        ['欢迎加入跑操！','小熊已经入队啦！','找到你的小熊了吗？'][this.variety.index('ordinary',3)];
      answer={...addressed(publicName(gift.name),line),source:'local'};
    }else if(gift?.greet){
      answer=lobbyLine(gift,this.variety.index('race/hello',GREET_VARIANTS));
    }else if(gift && job.room){
      const variant=gift.variant??(gift.gift==='小心心'?this.variety.index('lobby/小心心',GIFT_VARIANTS):0);
      if(speaker==='主持人' && gift.gift!=='小心心'){
        const body='谢谢你的'+gift.gift+'，已经登记啦！';
        answer=addressed(fitName(gift.name,47-body.length),body);
      }else answer=lobbyLine(gift,variant);
    }else if(gift){
      const past=!durableGifts.has(gift.gift) && this.voiceGap<4;
      const effectKey=gift.gift==='小心心' && gift.returning ? '打卡' : gift.gift;
      const variant=past?0:this.variety.index('effect/'+effectKey,GIFT_VARIANTS);
      answer=giftLine({...gift,past,venue:g.venue},variant,this.variety.index('wording',GIFT_VARIANTS));
    }else if(fact)answer={text:original,source:'local'};
    else if(job.trackLine && (!topic||this.mode!=='ai'))answer={text:job.trackLine,source:'local'};
    else if(this.mode==='ai'){
      // This is deliberately a fresh object, never the incoming event.
      const modelFields=personalized ? {venue:g.venue,angle:this.memory.repeated(g,topic)?'followup':'fresh'} : {};
      answer=await this.api.reply({topic,weather:g.weather,phase:phase(g),speaker,...modelFields,...(job.focus?{focus:job.focus}:{})});
      if(!this.valid(job)){this.stats.discarded++;return;}
      this.stats.reason=answer.reason??null;
      if(answer.error || (answer.source==='deepseek' && this.variety.seen(answer.text)))
        answer={text:topics[topic][1],source:'local'};
    }else answer={text:topics[topic][1],source:'local'};
    if(job.trackLine && answer.source==='local')answer={...answer,text:job.trackLine};
    // Don't read a recent local sentence aloud again when the deck wraps.
    // Keep its immediate visual response, and try the wider topic library.
    const repeat=job.trackLine && answer.source==='local' && this.variety.seen(answer.text);
    if(repeat && !topic){this.stats.discarded++;return;}
    if(!gift && !job.single && !job.duet && !immediate && !roomAnswer && (!job.trackLine || repeat) && answer.source==='local'){
      const relevant=fact ? rules : venueOptions(g.venue,topic,phase(g));
      let options=[...relevant,answer.text,...replyOptions({topic,fact},context())];
      if(rules.length || (personalized && topic==='scene'))options=relevant;
      const key=(relevant.length?g.venue+'/':'')+(fact?'fact/':'topic/')+(fact||topic);
      const choice=this.variety.choose(key,options.filter(speechText));
      if(choice)answer={...answer,text:choice};
      // Keep factual help available as text even if all voice variants were
      // just used. Repetitive small talk can quietly give way to the next cue.
      else if(fact || topic==='scene'){
        if(relevant.length)answer={...answer,text:relevant[0]};
        captionOnly=true;
      }
      else {this.stats.discarded++;return;}
    }
    if(!this.valid(job)||!answer){this.stats.discarded++;return;}
    // Don't turn a two-way question in the bears' local deck into a host prompt.
    if(speaker==='主持人' && !job.duet){
      const body=presenterAnswer(answer.text);
      if(body)answer={...answer,text:body};
      else speaker=this.balance.pick({host:false});
    }
    const kind=answer.source==='deepseek'?'ai':'local';
    const reply=job.members ? addressGroup(job.members,answer.text)
      : job.addressee ? addressReply(job.addressee,answer.text) : answer;
    const {text,spoken=text}=reply;
    if(!speechText(spoken)){this.stats.discarded++;return;}
    // Skip obviously late rule answers before occupying the one local
    // synthesizer. The exact duration is checked again against the WAV.
    if(job.members && secondsLeft(g)<playbackMargin+spoken.length*.18){
      this.stats.discarded+=job.members.size;
      return;
    }
    let audio;
    const renderAt=this.now();
    const synthesize=!immediate && !captionOnly && this.voice.enabled!==false;
    if(!synthesize && speaker==='主持人' && !job.duet?.race && !job.duet?.timeWelcome)speaker=this.balance.pick({host:false});
    if(synthesize && speaker==='主持人'){
      const remaining=()=>Math.min(job.until-this.now(),(secondsLeft(g)-playbackMargin)*1000);
      const timeoutMs=Math.floor(Math.min(job.duet?6500:9000,remaining()-100));
      job.cancel=new AbortController();
      job.renderingHost=true;
      try{
        if(timeoutMs>0 && this.canHost())
          audio=await this.presenter.render(spoken,this.voice,{timeoutMs,signal:job.cancel.signal});
      }catch{}finally{delete job.cancel;delete job.renderingHost;}
      if(!this.valid(job)){this.stats.discarded++;return;}
      if(!audio){
        // Never assign a character's scripted lines to a different speaker.
        // An unplayed, neutral answer can still be addressed by a bear.
        this.retryPresenterAt=this.now()+12000;
        if(job.duet || /我是主持人|我是教练|我来主持/u.test(spoken) || remaining()<1800){
          this.stats.discarded++;return;
        }
        speaker=this.balance.pick({host:false});
      }
    }
    if(synthesize && speaker!=='主持人'){
      try{audio=await this.voice.render(speaker,spoken);}catch{}
    }
    const prepareMs=this.now()-renderAt;
    // Keep the playing line and its WAV addressable until its natural end.
    // tick/clear also release this wait on expiry, pause or phase change.
    if(this.current && (this.current.line.duet||job.members) && this.valid(job)){
      await new Promise(resolve=>{job.afterPlayback=resolve;});
      delete job.afterPlayback;
    }
    if(!this.valid(job)||(!gift && fact && factsNow()!==original)||
       (job.members && [...job.members.keys()].some(uid=>!sharedAnswer(g,fact,uid,roomAnswer)))){
      this.stats.discarded+=job.members?.size??1;
      return;
    }
    const bytes=audio?Buffer.from(audio,'base64'):null;
    const seconds=bytes?(bytes.length-44)/48000:Math.min(6.5,Math.max(2.8,text.length*.19));
    if(synthesize && !bytes)this.stats.reason='voice';
    else if(bytes && this.stats.reason==='voice')this.stats.reason=null;
    // Recheck the remaining time after any handoff from the ambient line.
    const duration=seconds+playbackMargin;
    if(!Number.isFinite(seconds)||seconds<=0||duration>secondsLeft(g)||
        (job.duet?.timeWelcome && this.now()%60000+duration*1000>=60000)||
        (bytes && this.voiceGap<seconds+.15)){
      this.stats.discarded++;
      return;
    }
    const now=this.now();
    const line={speaker,text,kind,hasAudio:!!bytes,seconds,seq:++this.seq,
      ...(speaker==='主持人'?{presenter:true,dynamicPresenter:true}:{}),
      ...(job.duet?{duet:true}:{}),...(job.photo?{photo:true}:{}),...(immediate?{fact}:{}),...(job.room?{room:true}:{}),
      ...(gift?.greet?{welcome:true}:gift?{thanks:true}:{})};
    this.balance.offer(line);
    this.current={round:job.round,room:job.room,photo:job.photo,line,turn:job.duet,bytes,prepareMs,until:now+duration*1000};
    if(job.members?.size>1){
      this.stats.groupReplies++;
      this.stats.groupViewers+=job.members.size;
    }
    if(job.duet){
      job.duet.published=!this.presenter?.dynamic || this.voice.enabled===false;
      if(job.duet.race)g.activities.raceQuietUntil=g.now+18;
      if(job.duet.timeWelcome)this.nextWelcome=g.now+300;
    }
    else if(job.single){
      job.published=true;
      this.stats.chats++;
      this.lastChatAt=now;
      this.stats.lastChatTiming=kind==='ai' && bytes ? {modelMs,voiceMs:Math.max(0,Math.round(prepareMs))} : null;
      if(kind==='local')this.stats.fallbacks++;
      // The desk adds the sender itself. It should show the name just once.
      job.publish(reply.body??answer.text);
    }else if(!gift && !line.fact && !captionOnly)this.variety.note(answer.text);
    if(!gift && isConversationTopic(topic))this.memory.note(g,topic);
    if(!gift && (job.single || (kind==='ai' && topic!=='scene')))g.coach?.react('reply');
    this.stats[kind]++;
    if(bytes)this.stats.voiced++;
  }
}
