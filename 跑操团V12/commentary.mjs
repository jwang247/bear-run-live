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
import {ROUND,PHOTO} from './gameplay/game.mjs';

// One voice at a time. Prepare the next line near the end of the current
// clip, and use its actual duration to find a gap in the running count.
const smallTalk=new Set(['cheer','cute','slow','greet','thanks']);
const counters=new Set(['time','count','lapCount','jumpCount']);
const durableGifts=new Set(['小心心','墨镜','闪耀星辰']);
const sky={skySnow:'snow',skySun:'sun',skyRain:'rain'};
const phase=g=>g.elapsed<12?'start':g.elapsed>=ROUND-14?'end':'running';
const secondsLeft=g=>Math.max(0,g.lobby?.remaining??(ROUND-g.elapsed));
export class Commentary {
  constructor({game,connected,now=Date.now,api=new Companion(),voice=new LocalVoice()}){
    Object.assign(this,{game,connected,now,api,voice});
    this.mode='off';
    this.seq=0;
    this.stats={ai:0,local:0,voiced:0,discarded:0,reason:null,
      merged:0,chats:0,fallbacks:0,chatAccepted:0,chatSkipped:0};
    this.recent=new Map();
    this.pending=[];
    this.voiceGap=Infinity;
    this.variety=new Variety(now);
    this.memory=new VenueMemory();
    this.consecutiveGifts=0;
  }
  setMode(mode){
    if(mode===this.mode)return;
    this.mode=mode;
    this.clear();
    if(mode!=='off')this.voice.warm?.();
  }
  clear(){
    this.current=null;
    this.prepared=null;
    this.pending.length=0;
    this.recent.clear();
    this.consecutiveGifts=0;
    this.voiceGap=Infinity;
    if(this.job){
      this.job.expired=true;
      this.job.cancel?.abort();
      // The worker may finish asynchronously. Detach its expired output
      // immediately so the desk shows an empty queue during takeover.
      this.job=null;
    }
  }
  close(){this.setMode('off');this.voice.close();}
  blocked(){
    const g=this.game;
    return g.paused || g.host?.mic || !this.connected();
  }
  valid(token){
    const g=this.game;
    if(token.guide && (token.guide!==g.activities.active || !token.guide.voice ||
       g.host.caution||g.host.notices.unclear||g.host.poll||g.host.current))return false;
    return !token.expired && this.mode!=='off' && !this.blocked() &&
      !g.photo && !!token.room===!!g.lobby && (!token.venue || token.venue===g.venue) &&
      g.round===token.round &&
      (!token.sky || token.sky===g.weather) && this.now()<token.until;
  }
  tick(){
    if(this.mode==='off')return;
    const g=this.game,now=this.now();
    this.memory.sync(g);
    if(this.blocked()){
      if(this.pending.length||this.job||this.prepared||this.current||this.recent.size)this.clear();
      return;
    }
    if(this.job && !this.valid(this.job)){
      this.job.expired=true;
      this.job.cancel?.abort();
    }
    if(this.current && !this.valid(this.current))this.current=null;
    if(this.prepared && !this.valid(this.prepared)){
      this.prepared=null;
      this.stats.discarded++;
    }
    // Only explicitly accepted next-race gifts may survive a photo.
    for(let i=this.pending.length-1;i>=0;i--){
      const j=this.pending[i];
      // Portrait arrivals belong to the next scene. Resolve the scene
      // only after the next course exists.
      if(j.queued && j.round===g.round){j.room=!!g.lobby;j.queued=false;}
      if(now>=j.until || j.round<g.round || (j.round===g.round &&
         (g.photo || !!j.room!==!!g.lobby || (j.sky && j.sky!==g.weather)))){
        this.pending.splice(i,1);
        this.stats.discarded++;
      }
    }
    if(this.prepared && !this.current){
      const p=this.prepared;
      p.availableAt??=now;
      // If the gap is too short for too long, give the viewer a caption.
      // A pause, lost connection or change of race still invalidates the line.
      if(p.bytes && this.voiceGap<p.line.seconds+.15 && now-p.availableAt<6700 &&
         p.until-now>350 && secondsLeft(g)>p.line.seconds+.7)return;
      this.prepared=null;
      if(p.stillTrue && !p.stillTrue()){this.stats.discarded++;}
      else {
        const line={...p.line,seq:++this.seq};
        if(p.single){
          this.stats.chats++;
          this.lastChatAt=now;
          if(line.kind==='local')this.stats.fallbacks++;
          p.publish(line.text);
        }else if(!p.gift && !line.fact && !p.captionOnly)this.variety.note(line.text);
        if(!p.gift && isConversationTopic(p.topic))this.memory.note(g,p.topic);
        this.current={round:p.round,room:p.room,venue:p.venue,sky:p.sky,tag:p.tag,line,bytes:p.bytes,guide:p.guide,until:now+line.seconds*1000+420};
        // Animate only on publication. Expired jobs, gift thanks and ambient
        // scene narration never look like a chat response.
        if(!p.gift && (p.single || (line.kind==='ai' && p.topic!=='scene')))g.coach?.react('reply');
        this.stats[line.kind]++;
        if(p.bytes)this.stats.voiced++;
      }
    }
    if(this.job || this.prepared || g.photo ||
       (this.current && this.current.until-now>4800) || secondsLeft(g)<1.5)return;
    if(!this.pending.length)return;
    const runnable=j=>j.round===g.round;
    const waiting=this.pending.filter(runnable);
    const gift=waiting.find(j=>j.gift && !j.gift.greet) ?? waiting.find(j=>j.gift);
    const question=waiting.find(j=>!j.gift);
    const next=question && (this.consecutiveGifts>=2 || question.fact==='missing' ||
      now-question.since>=5200) ? question : gift||question;
    if(!next)return;
    if(counters.has(next.fact) && this.current)return;
    this.pending.splice(this.pending.indexOf(next),1);
    this.start(next);
  }
  info(){
    this.tick();
    // A prepared line may still own its worker until the next microtask.
    const waiting=this.pending.filter(j=>j.single).length+Number(!!(this.prepared||this.job)?.single);
    const chat={chatWaiting:waiting,
      chatWithdrawn:Math.max(0,this.stats.chatAccepted-this.stats.chats-waiting),
      lastChatMs:this.lastChatAt==null?null:Math.max(0,this.now()-this.lastChatAt)};
    return {mode:this.mode,used:this.api.used,limit:null,
      busy:!!(this.job||this.prepared||this.current||this.pending.length),
      pending:this.pending.length+Number(!!this.prepared)+Number(!!this.job && !this.prepared),...this.stats,...chat};
  }
  frame(){
    this.tick();
    return this.current?.line??null;
  }
  audio(seq){
    return String(this.frame()?.seq)===seq ? this.current?.bytes : null;
  }
  // Only an explicitly selected chat desk offers viewer text. Keep a tiny
  // live queue, discard late answers, and never include a prior exchange.
  single(message,key,publish,uid=''){
    if(this.mode!=='chat'||!this.game.trackOnly)return;
    const g=this.game,now=this.now();
    const discard=(handoff=false)=>{
      this.stats.discarded++;
      this.stats.chatSkipped++;
      if(handoff)g.host?.attention('chat');
      return false;
    };
    if(!message||singleMessage(message)!==message||typeof publish!=='function'||
       this.blocked()||g.photo||secondsLeft(g)<(g.lobby?4:2))return discard(true);
    const tag=g.round+':chat:'+createHash('sha256').update(JSON.stringify([uid,message])).digest('hex');
    for(const [k,end] of this.recent)if(end<=now)this.recent.delete(k);
    if(this.recent.has(tag)||this.job?.tag===tag||this.prepared?.tag===tag||
       this.current?.tag===tag||this.pending.some(j=>j.tag===tag))return discard();
    const occupied=this.prepared||this.job;
    if(this.pending.filter(j=>!j.gift).length+Number(!!occupied&&!occupied.gift)>=3)return discard(true);
    this.stats.chatAccepted++;
    this.pending.push({single:true,message,key,publish,tag,round:g.round,room:!!g.lobby,
      since:now,until:now+14500});
    this.tick();
    return true;
  }
  // A game instruction never consumes a chat slot or goes to the cloud.
  // The exact active card must still be visible when its audio arrives.
  guide(){
    const g=this.game,a=g.activities?.active;
    if(!a?.voice||a.offered||a.age>1||!speechText(a.voice)||this.mode==='off'||
       this.blocked()||g.host.current||g.host.caution||g.host.poll||g.host.notices.unclear||
       this.current||this.job||this.prepared||this.pending.length)return;
    a.offered=true;
    this.start({guide:a,round:g.round,room:!!g.lobby,tag:'activity',
      since:this.now(),until:this.now()+4300});
  }
  cue(input,gift){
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
    // A long effect can be reserved before the finish. Announce the
    // reservation now, not as an effect currently happening on the track.
    const reserved=!!(gift?.queued && !g.lobby && !g.photo && secondsLeft(g)>=6);
    const now=this.now(),queued=!!gift?.queued&&!reserved,round=g.round+Number(queued);
    if((g.lobby && !gift && !roomAnswer && !localChat) || this.blocked() || (!queued && (g.photo || secondsLeft(g)<1.5)))return discard();
    const useful=!!fact || (isConversationTopic(topic) && !smallTalk.has(topic)) || !!sky[topic];
    // Asking how to sign up and actually signing up share the same intent
    // but require different responses. Suppress only identical fixed lines.
    const tag=gift ? [round,reserved?'reservation':g.lobby||queued?'room':'race',gift.uid??gift.name,gift.greet?'hello':gift.gift].join(':')
      : round+(g.lobby?':room:':':cue:')+(roomAnswer||fact||topic||trackLine);
    const lifetime=roomAnswer&&input.short?4000:gift?.greet?8500:gift ? 22000+(queued?(PHOTO+2)*1000:0) : useful && !sky[topic]?22000:10500;
    const job={round,room:!!g.lobby,queued,tag,topic,fact,roomAnswer,venue:queued||g.lobby?undefined:g.venue,gift:gift?{...gift}:null,sky:sky[topic]??(topic==='scene'||fact==='weather'?g.weather:null),
      trackLine,focus,reserved,since:now,until:now+lifetime};
    for(const [key,end] of this.recent)if(end<=now)this.recent.delete(key);
    // Event IDs and cumulative gift counts have already been deduplicated
    // by events.mjs. Don't lose a subsequent gift from the same viewer.
    // Only group pending speech for the same gift in the same scene.
    if(gift && !gift.greet && giftRule(gift.gift)){
      const batch=this.pending.find(j=>j.round===round && j.room===job.room &&
        j.queued===queued && j.reserved===reserved && !j.gift?.greet && j.gift?.gift===gift.gift);
      if(batch){
        batch.units=(batch.units??batch.gift.count??1)+(gift.count??1);
        this.stats.merged++;
        return true;
      }
    }else if(this.recent.has(tag) || this.job?.tag===tag || this.prepared?.tag===tag || this.current?.tag===tag)return discard();
    const same=this.pending.find(j=>j.tag===tag);
    if(same){
      if(gift&&!gift.greet)same.gift.count+=gift.count;
      return discard();
    }
    if(!gift && !useful){
      if(this.job || this.prepared || this.current || this.pending.length || !this.valid(job))return discard();
      this.start(job);
      return true;
    }
    const occupied=this.prepared||this.job;
    // Do not let a stream of hellos occupy slots needed for actual gifts.
    if(gift?.greet && this.pending.some(j=>j.gift?.greet))return discard();
    const slots=this.pending.filter(j=>!!j.gift===!!gift).length+Number(!!occupied && !!occupied.gift===!!gift);
    if(slots >= (gift?6:3))return discard();
    this.pending.push(job);
    this.tick();
    return true;
  }
  start(job){
    this.recent.set(job.tag,this.now()+(job.gift?.greet?20000:job.gift?4500:6500));
    this.consecutiveGifts=job.gift?this.consecutiveGifts+1:0;
    this.job=job;
    this.prepare(job).catch(()=>{this.stats.reason='unavailable';}).finally(()=>{
      if(this.job===job)this.job=null;
      this.tick();
    });
  }
  async prepare(job){
    const {topic,fact,gift,roomAnswer}=job;
    const g=this.game;
    const speaker=job.single && /^(一二|布布)/.test(job.message)?job.message.slice(0,2):this.seq%2?'布布':'一二';
    const context=()=>({round:g.round,count:g.players.length,jumps:g.jumpsThisRound,previous:g.previousRace,
      seconds:secondsLeft(g),distance:g.distance,photo:g.photo,paused:g.paused,weather:g.weather});
    const personalized=isVenue(g.venue);
    const rules=personalized && fact ? venueFacts(fact) : [];
    const factsNow=()=>roomAnswer || (rules[0] ?? localLine(fact,context()));
    const original=fact && !gift ? factsNow() : null;
    const immediate=!gift && !roomAnswer && counters.has(fact);
    let captionOnly=false;
    let answer;
    if(job.guide){
      answer={text:job.guide.voice,source:'local'};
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
        const local=oneSentence(nextTalk(g,job.key))||nextTalk(g,'askHost');
        if(!job.key)g.host.attention('chat');
        answer={text:local,source:'local'};
      }
    }else if(gift?.ordinary){
      const {display,voice}=publicName(gift.name);
      const line=job.reserved?'下一场已为你留位。':gift.returning?'跑操打卡成功！':
        ['欢迎加入跑操！','小熊已经入队啦！','找到你的小熊了吗？'][this.variety.index('ordinary',3)];
      answer={text:display+'，'+line,spoken:voice+'，'+line,source:'local'};
    }else if(job.reserved){
      const {display,voice}=publicName(gift.name);
      const line=who=>(job.units?'':who+'，')+gift.gift+'已排到下一场。';
      answer={text:line(display),spoken:line(voice),source:'local'};
    }else if(job.units){
      const n=job.units<=9999 ? job.units+(gift.gift==='小心心'?'颗':'份') : '';
      const text='收到'+n+gift.gift+'，谢谢支持！';
      answer={text,spoken:text,source:'local'};
    }else if(gift?.greet){
      answer=lobbyLine(gift,this.variety.index('race/hello',GREET_VARIANTS));
    }else if(gift && job.room){
      const variant=gift.variant??(gift.gift==='小心心'?this.variety.index('lobby/小心心',GIFT_VARIANTS):0);
      answer=lobbyLine(gift,variant);
    }else if(gift){
      // In a burst keep the sender and gift, but leave the effect to the
      // animation so a waiting question can be heard before the next count.
      const past=gift.queued || (!!this.current && this.pending.length>0) || (!durableGifts.has(gift.gift) &&
        (this.now()-job.since>2500 || this.voiceGap<4 || !!this.current));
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
    if(!gift && !job.single && !job.guide && !immediate && !roomAnswer && (!job.trackLine || repeat) && answer.source==='local'){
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
    const spoken=gift?answer?.spoken:answer?.text;
    if(!this.valid(job)||!speechText(spoken)){this.stats.discarded++;return;}
    const kind=answer.source==='deepseek'?'ai':'local';
    let audio;
    if(!immediate && !captionOnly){
      try{audio=await this.voice.render(speaker,spoken);}catch{}
    }
    if(!this.valid(job)||(!gift && fact && factsNow()!==original)){this.stats.discarded++;return;}
    const bytes=audio?Buffer.from(audio,'base64'):null;
    const seconds=bytes?(bytes.length-44)/48000:Math.min(6.5,Math.max(2.8,answer.text.length*.19));
    if(!immediate && !captionOnly && !bytes)this.stats.reason='voice';
    const line={speaker,text:answer.text,kind,hasAudio:!!bytes,seconds,
      ...(immediate?{fact}:{}),...(job.room?{room:true}:{}),...(gift?.greet?{welcome:true}:gift?{thanks:true}:{})};
    this.prepared={...job,gift:!!gift,line,bytes,captionOnly,
      stillTrue:!gift && fact && !immediate ? ()=>factsNow()===original : null};
  }
}
