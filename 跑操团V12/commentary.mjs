import {giftRule} from './gameplay/gifts.mjs';
import {createHash} from 'node:crypto';
import {Companion,topics,speechText,validFocus,oneSentence,validChatLine} from './companion.mjs';
import {LocalVoice} from './local-voice.mjs';
import {localLine,isFactIntent,isConversationTopic,singleMessage} from './intents.mjs';
import {giftLine,lobbyLine,publicName,GIFT_VARIANTS,GREET_VARIANTS} from './gift-lines.mjs';
import {replyOptions} from './reply-options.mjs';
import {Variety} from './variety.mjs';
import {approvedTalk,nextTalk} from './track-talk.mjs';
import {VenueMemory,isVenue,venueFacts,venueOptions} from './venue-voice.mjs';
import {ROUND} from './gameplay/game.mjs';

// Reserve the entire microphone from generation to the natural end of playback.
// Allow for a stage snapshot, the local WAV fetch, decoding and Web Audio start.
const playbackMargin=.85;
const smallTalk=new Set(['cheer','cute','slow','greet','thanks']);
const counters=new Set(['time','count','lapCount','jumpCount']);
const durableGifts=new Set(['小心心','墨镜','闪耀星辰']);
const sky={skySnow:'snow',skySun:'sun',skyRain:'rain'};
const phase=g=>g.elapsed<12?'start':g.elapsed>=ROUND-14?'end':'running';
const secondsLeft=g=>Math.max(0,g.lobby?.remaining??(ROUND-g.elapsed));
const graphemes=new Intl.Segmenter('zh',{granularity:'grapheme'});

// Personalize only after the model has answered. Captions keep the public
// spelling, while the local synthesizer uses the same pronunciation as gifts.
function addressReply(name,body){
  let {display,voice}=publicName(name);
  if(body.startsWith(voice+'，'))body=body.slice(voice.length+1);
  // Both the audio worker and the caption player accept 48 UTF-16 units.
  // Preserve the complete answer and re-screen any shortened nickname.
  const budget=48-body.length-1;
  if(Math.max(display.length,voice.length)>budget){
    const parts=Array.from(graphemes.segment(display),x=>x.segment);
    while(parts.length && Math.max(display.length,voice.length)>budget){
      parts.pop();
      ({display,voice}=publicName(parts.join('')));
    }
  }
  return {text:display+'，'+body,spoken:voice+'，'+body,body};
}

export class Commentary {
  constructor({game,connected,now=Date.now,api=new Companion(),voice=new LocalVoice()}){
    Object.assign(this,{game,connected,now,api,voice});
    this.mode='off';
    this.seq=0;
    this.stats={ai:0,local:0,voiced:0,discarded:0,reason:null,
      chats:0,fallbacks:0,chatAccepted:0,chatSkipped:0};
    this.recent=new Map();
    this.voiceGap=Infinity;
    this.variety=new Variety(now);
    this.memory=new VenueMemory();
  }
  setMode(mode){
    if(mode===this.mode)return;
    this.mode=mode;
    this.clear();
    if(mode!=='off')this.voice.warm?.();
  }
  clear(){
    if(this.game.activities?.duet)this.game.activities.resetDuet();
    this.current=null;
    this.recent.clear();
    this.voiceGap=Infinity;
    if(this.job){
      this.job.expired=true;
      this.job.cancel?.abort();
      // A cancelled worker cannot publish into a later session.
      this.job=null;
    }
  }
  close(){this.setMode('off');this.voice.close();}
  blocked(){
    const g=this.game;
    return g.paused || !this.connected();
  }
  valid(token){
    const g=this.game;
    if(token.duet && (token.duet!==g.activities.duet || !g.activities.enabled ||
       g.host.notices.unclear || g.host.poll?.byViewer.size))return false;
    return !token.expired && this.mode!=='off' && !this.blocked() &&
      !g.photo && !!token.room===!!g.lobby && (!token.venue || token.venue===g.venue) &&
      g.round===token.round &&
      (!token.sky || token.sky===g.weather) && this.now()<token.until;
  }
  get busy(){return !!(this.job||this.current);}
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
  }
  info(){
    this.tick();
    const waiting=Number(!!this.job?.single && !this.current);
    const chat={chatWaiting:waiting,
      chatWithdrawn:Math.max(0,this.stats.chatAccepted-this.stats.chats-waiting),
      lastChatMs:this.lastChatAt==null?null:Math.max(0,this.now()-this.lastChatAt)};
    return {mode:this.mode,used:this.api.used,limit:null,
      busy:this.busy,pending:Number(!!this.job&&!this.current),...this.stats,...chat};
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
    if(this.busy||!message||singleMessage(message)!==message||typeof publish!=='function'||
       this.blocked()||g.photo||secondsLeft(g)<(g.lobby?4:2))return discard();
    const tag=g.round+':chat:'+createHash('sha256').update(JSON.stringify([uid,message])).digest('hex');
    for(const [k,end] of this.recent)if(end<=now)this.recent.delete(k);
    if(this.recent.has(tag))return discard();
    this.stats.chatAccepted++;
    this.start({single:true,message,key,publish,tag,addressee,round:g.round,room:!!g.lobby,
      until:now+14500});
    return true;
  }
  guide(){
    const g=this.game,turn=g.activities?.duet;
    if(!turn||turn.offered||this.busy||this.mode==='off'||this.blocked())return;
    turn.offered=true;
    this.start({duet:turn,round:g.round,room:!!g.lobby,venue:g.venue,until:this.now()+4300});
  }
  cue(input,gift,addressee){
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
    if(this.busy || (g.lobby && !gift && !roomAnswer && !localChat) || this.blocked() || g.photo || secondsLeft(g)<1.5)return discard();
    const useful=!!fact || (isConversationTopic(topic) && !smallTalk.has(topic)) || !!sky[topic];
    // Asking how to sign up and actually signing up share the same intent
    // but require different responses. Suppress only identical fixed lines.
    const tag=gift ? [round,g.lobby?'room':'race',gift.uid??gift.name,gift.greet?'hello':gift.gift].join(':')
      : round+(g.lobby?':room:':':cue:')+(roomAnswer||fact||topic||trackLine);
    const lifetime=roomAnswer&&input.short?4000:gift?.greet?8500:(gift || (useful && !sky[topic]))?22000:10500;
    const job={round,room:!!g.lobby,tag,topic,fact,roomAnswer,venue:g.lobby?undefined:g.venue,gift:gift?{...gift}:null,sky:sky[topic]??(topic==='scene'||fact==='weather'?g.weather:null),
      trackLine,focus,addressee:trackLine && topic && this.mode==='ai'?addressee:null,until:now+lifetime};
    for(const [key,end] of this.recent)if(end<=now)this.recent.delete(key);
    // Gift deduplication and game effects belong to events.mjs. A fresh
    // gift may be thanked again once the microphone really is free.
    if(this.recent.has(tag) && !(gift&&!gift.greet&&giftRule(gift.gift)))return discard();
    this.start(job);
    return true;
  }
  start(job){
    if(job.tag)this.recent.set(job.tag,this.now()+(job.gift?.greet?20000:job.gift?4500:6500));
    this.job=job;
    this.prepare(job).catch(()=>{this.stats.reason='unavailable';}).finally(()=>{
      if(this.job===job)this.job=null;
      this.tick();
    });
  }
  async prepare(job){
    const {topic,fact,gift,roomAnswer}=job;
    const g=this.game;
    const speaker=job.duet?.speaker ?? (job.single && /^(一二|布布)/.test(job.message)?job.message.slice(0,2):this.seq%2?'布布':'一二');
    const context=()=>({round:g.round,count:g.players.length,jumps:g.jumpsThisRound,previous:g.previousRace,
      seconds:secondsLeft(g),distance:g.distance,photo:g.photo,paused:g.paused,weather:g.weather});
    const personalized=isVenue(g.venue);
    const rules=personalized && fact ? venueFacts(fact) : [];
    const factsNow=()=>roomAnswer || (rules[0] ?? localLine(fact,context()));
    const original=fact && !gift ? factsNow() : null;
    const immediate=!gift && !roomAnswer && counters.has(fact);
    let captionOnly=false;
    let answer;
    if(job.duet){
      answer={text:job.duet.text,source:'local'};
    }else if(job.single){
      const message=job.message;
      delete job.message;
      job.cancel=new AbortController();
      let reply;
      try{reply=await this.api.chat(message,speaker,job.cancel.signal);}
      catch{reply={reason:'unavailable'};}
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
      const {display,voice}=publicName(gift.name);
      const line=gift.returning?'跑操打卡成功！':
        ['欢迎加入跑操！','小熊已经入队啦！','找到你的小熊了吗？'][this.variety.index('ordinary',3)];
      answer={text:display+'，'+line,spoken:voice+'，'+line,source:'local'};
    }else if(gift?.greet){
      answer=lobbyLine(gift,this.variety.index('race/hello',GREET_VARIANTS));
    }else if(gift && job.room){
      const variant=gift.variant??(gift.gift==='小心心'?this.variety.index('lobby/小心心',GIFT_VARIANTS):0);
      answer=lobbyLine(gift,variant);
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
      if(g.venue==='xmas' && topic==='skySun')options=[...relevant,'晴天票凑齐啦，夜空里的星灯还亮着呢！'];
      const key=(relevant.length?g.venue+'/':'')+(fact?'fact/':'topic/')+(fact||topic);
      const choice=this.variety.choose(key,options.filter(speechText));
      if(choice)answer={...answer,text:choice};
      // Keep factual help available as text even if all voice variants were
      // just used. Repetitive small talk can quietly give way to the next cue.
      else if(fact || sky[topic] || topic==='scene'){
        if(relevant.length)answer={...answer,text:relevant[0]};
        captionOnly=true;
      }
      else {this.stats.discarded++;return;}
    }
    if(!this.valid(job)||!answer){this.stats.discarded++;return;}
    const kind=answer.source==='deepseek'?'ai':'local';
    const addressed=job.addressee && (job.single || kind==='ai') ? addressReply(job.addressee,answer.text) : null;
    const text=addressed?.text??answer.text;
    const spoken=gift?answer.spoken:addressed?.spoken??text;
    if(!speechText(spoken)){this.stats.discarded++;return;}
    let audio;
    if(!immediate && !captionOnly){
      try{audio=await this.voice.render(speaker,spoken);}catch{}
    }
    if(!this.valid(job)||(!gift && fact && factsNow()!==original)){this.stats.discarded++;return;}
    const bytes=audio?Buffer.from(audio,'base64'):null;
    const seconds=bytes?(bytes.length-44)/48000:Math.min(6.5,Math.max(2.8,text.length*.19));
    if(!immediate && !captionOnly && !bytes)this.stats.reason='voice';
    // Do not hold a clip waiting for a gap, or start a line across a boundary.
    const duration=seconds+playbackMargin;
    if(!Number.isFinite(seconds)||seconds<=0||duration>secondsLeft(g)||
        (bytes && this.voiceGap<seconds+.15)){
      this.stats.discarded++;
      return;
    }
    const now=this.now();
    const line={speaker,text,kind,hasAudio:!!bytes,seconds,seq:++this.seq,
      ...(job.duet?{duet:true}:{}),...(immediate?{fact}:{}),...(job.room?{room:true}:{}),
      ...(gift?.greet?{welcome:true}:gift?{thanks:true}:{})};
    this.current={round:job.round,room:job.room,line,bytes,until:now+duration*1000};
    if(job.duet)job.duet.published=true;
    else if(job.single){
      this.stats.chats++;
      this.lastChatAt=now;
      if(kind==='local')this.stats.fallbacks++;
      // The desk adds the sender itself. It should show the name just once.
      job.publish(addressed?.body??answer.text);
    }else if(!gift && !line.fact && !captionOnly)this.variety.note(answer.text);
    if(!gift && isConversationTopic(topic))this.memory.note(g,topic);
    if(!gift && (job.single || (kind==='ai' && topic!=='scene')))g.coach?.react('reply');
    this.stats[kind]++;
    if(bytes)this.stats.voiced++;
  }
}
