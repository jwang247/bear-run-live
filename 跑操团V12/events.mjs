import {giftRule,receivedGift} from './gameplay/gifts.mjs';
import { runningOrder } from './gameplay/field.mjs';
import { createHash } from 'node:crypto';
import {publicName} from './gift-lines.mjs';
import {addressedRole} from './speech-balance.mjs';
import {LobbyGame} from './lobby.mjs';
import {nextTalk,talkKey} from './track-talk.mjs';
import { JOIN_TEXT, JUMP_TEXT, cleanChatText, cleanNickname } from './gameplay/game.mjs';
import { chatCandidate, classify, hostedCommand, isConversationTopic, silentComment } from './intents.mjs';
import {feedback,giftResult,actionReceipt,answer,viewerReply} from './hosted-chat.mjs';

const fields = new Set(['type', 'name', 'text', 'gift', 'count', 'id', 'uid', 'comboId']);
export const heartbeatMs = 10_000;
const recentIds = 20_000;
const maxCombos = 4096;
const comboLifetime = 60_000;
const identifier = value => Number.isSafeInteger(value) && value >= 0 ? String(value)
  : typeof value === 'string' && value.length <= 200 && !/[\p{Cc}\p{Cf}]/u.test(value)
    ? value.trim()
    : '';
const validRecord = value => value && typeof value === 'object' && !Array.isArray(value);
const fail = (status, error) => ({ status, body: { ok: false, error } });
const success = body => ({ status: 200, body: { ok: true, ...body } });

function remember(map, key, value, limit) {
  map.delete(key);
  map.set(key, value);
  if (map.size > limit) map.delete(map.keys().next().value);
}

export function createInteractions(clock = () => performance.now(), priorStats, onCue, preview=false, offerChat) {
  const game = new LobbyGame({preview,runningOrder});
  const seen = new Map();
  const greetings = new Map();
  const combos = new Map();
  let heartbeat;
  // Carry only numerical counters when replacing the renderer mid-show.
  // A normal launch does not receive any previous state.
  const metric=v=>Number.isSafeInteger(v) && v>0 ? v : 0;
  let total = metric(priorStats?.total);
  let lastAction = null;
  let readerHealth;
  const interaction={comments:0,gifts:0,ignored:0,failed:0};
  let lastHandledAt=null;
  const hearts={received:0,joined:0,queued:0,checkins:0,rejected:0};
  // Local, aggregate-only receipts. A reader match, a game decision and a
  // frame carrying the effect are distinct observations.
  const glasses={received:0,applied:0,queued:0,rejected:0,lastAt:null,lastResult:null,lastFrameAt:null};
  for(const k of Object.keys(hearts)) hearts[k]=metric(priorStats?.hearts?.[k]);

  const conversation=typeof onCue==='function';
  function notify(cue, localGift, addressee, viewerKey) {
    if(!conversation || (game.lobby && !localGift && !cue.roomAnswer && !cue.trackLine))return;
    // Narration must not block, disconnect the reader, or replay a gift.
    try {
      const accepted=onCue(cue,localGift,addressee,viewerKey);
      Promise.resolve(accepted).catch(()=>{});
      return accepted!==false;
    } catch { return false; }
  }
  function greet(uid,name,preferred) {
    const tag=game.round+':'+game.phase+':'+uid;
    if(game.paused||game.photo)return success({ignored:'greet_unavailable'});
    if((greetings.get(tag)??-Infinity)<=clock() && notify({topic:'greet',...(preferred?{preferred}:{})},{greet:true,name,uid}))
      remember(greetings,tag,clock()+20000,1024);
    return success({intent:'greet'});
  }

  function source() {
    if (!heartbeat) return { connected: false, reason: 'waiting', ageMs: null };
    const ageMs = Math.round(clock() - heartbeat.at);
    const fresh = clock() - heartbeat.at < heartbeatMs;
    return {
      connected: heartbeat.connected && fresh,
      reason: fresh ? (heartbeat.connected ? 'connected' : 'reported-offline') : 'expired',
      ageMs,
    };
  }

  function heartbeatUpdate(value) {
    if (!validRecord(value) || typeof value.connected !== 'boolean'
        || Object.keys(value).some(key => !['connected', 'reason'].includes(key))
        || ('reason' in value && (typeof value.reason !== 'string' || value.reason.length > 240))) {
      return fail(400, 'invalid_heartbeat');
    }
    // The observer may attach diagnostic text. Keep names and arbitrary text out of status.
    heartbeat = { at: clock(), connected: value.connected };
    return success({ source: source() });
  }

  function event(value) {
    const result=handle(value);
    const {ok,ignored}=result.body;
    if(!ok)interaction.failed++;
    else if(!ignored){
      interaction[value.type==='gift'?'gifts':'comments']++;
      lastHandledAt=clock();
      if(value.type==='chat')game.coach.react('chat');
    }else if(!['duplicate','unchanged_combo','silent'].includes(ignored))interaction.ignored++;
    // These actions already called TrackActivity.respond. A second heard()
    // here would immediately erase the heart over the cheering bear.
    if(ok&&!result.body.action?.queued&&!['duplicate','unchanged_combo','silent'].includes(ignored) &&
        !['play','campYi','campBu'].includes(result.body.intent))game.activities.heard();
    return result;
  }

  function hostedReply(command,text,special) {
    const {uid,name}=command;
    // A camp name or a cheer identifies the side, not the narrator.
    const preferred=['campYi','campBu'].includes(special?.action)||/^(一二|布布)(?:[派队]|加油(?!鸭))/u.test(text)?undefined:addressedRole(text);
    const respond=preferred?(input,...args)=>notify({...input,preferred},...args):notify;
    if(special?.action==='play'||text==='一二'||text==='布布'){
      const message=game.activities.respond(game,special?.cheer?special.cheer+'加油':text);
      if(message){
        if(game.host.notices.unclear)feedback(game,command,message);
        else viewerReply(game,command,message,respond,{fact:'freePlay',short:true});
        return success({intent:'play'});
      }
    }
    if(special?.action==='retired'){
      feedback(game,command,game.photo?'正在合影。':'操场上可以发「我在」查队。','help');
      return success({ignored:'retired_command'});
    }
    const intent=special?null:classify(text);
    if(intent==='greet'||special?.action==='sayHello'){
      const response=greet(uid,name,preferred);
      feedback(game,command,game.photo?'欢迎来看合影！':nextTalk(game,'greet'));
      return response;
    }
    let conversationKey=special?.action==='aside'?special.key:isConversationTopic(intent)?talkKey(intent,text):null;
    // Exact commands and the anchored local Q&A take priority. A broad
    // topic match can still carry details that a canned answer would miss.
    if(typeof offerChat==='function' && !game.photo && !special){
      const message=chatCandidate(text,intent);
      if(message){
        // Pass the screened display name separately from the message and
        // the deduplication key. Only the local narrator needs to read it.
        const accepted=offerChat(message,conversationKey,line=>feedback(game,{name},line),uid,name);
        if(accepted===true)return success({intent:'singleChat'});
        if(accepted===false)return success({ignored:'chat_busy'});
        // A screened question outside the local dictionary receives an
        // honest answer. Never use its text as a caption or a speech prompt.
        if(!intent)conversationKey='unmatched';
      }
    }
    if(!special && !intent && !conversationKey)return fail(422,'unsupported_command');
    if(conversationKey){
      const key=conversationKey;
      const line=nextTalk(game,key);
      if(!line)return fail(422,'unsupported_command');
      feedback(game,command,line);
      // The original topic-only mode never receives viewer text.
      if(!game.photo){
        const cue={trackLine:line};
        if(intent && !game.lobby){
          cue.topic=intent;
          if(key!==intent)cue.focus=key;
        }
        respond(cue,undefined,name,uid);
      }
      return success({intent:intent||key});
    }
    return success(answer(game,command,special?.action,intent,respond));
  }

  function handle(value) {
    if (!source().connected) return fail(409, 'source_offline');
    if (!validRecord(value) || !['chat', 'gift'].includes(value.type)
        || Object.keys(value).some(key => !fields.has(key))) {
      return fail(400, 'invalid_event');
    }
    const name = cleanNickname(value.name);
    const id = 'id' in value ? identifier(value.id) : null;
    const externalUid = 'uid' in value ? identifier(value.uid) : null;
    const comboId = 'comboId' in value ? identifier(value.comboId) : null;
    if (!name || id === '' || externalUid === '' || comboId === '') return fail(400, 'invalid_identity');
    if (id !== null && seen.has(id)) return success({ ignored: 'duplicate' });
    if(!game.host.ready || game.paused){
      if(id!==null)remember(seen,id,true,recentIds);
      return fail(409,'host_paused');
    }

    const uid = 'observer:' + createHash('sha256')
      .update(JSON.stringify(externalUid === null ? ['nickname', name] : ['uid', externalUid])).digest('hex');
    const command = { type: value.type, name:publicName(name).display, uid };
    let action;
    let comboKey;
    let cumulative;
    if (value.type === 'chat') {
      if (['gift', 'count', 'comboId'].some(key => key in value)) return fail(400, 'invalid_event');
      const text = cleanChatText(value.text);
      if (text && (/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value.text) ||
          text!==value.text.normalize('NFC').trim())) return fail(422,'unsupported_command');
      if(silentComment(text)){
        if(id!==null)remember(seen,id,true,recentIds);
        return success({ignored:'silent'});
      }
      const special=hostedCommand(text);
      if(special?.action==='freeJoin')action=command.text=JOIN_TEXT;
      else if(['jump','chant'].includes(special?.action))action=command.text=JUMP_TEXT;
      else{
        if(id!==null)remember(seen,id,true,recentIds);
        return hostedReply(command,text,special);
      }
    } else {
      if ('text' in value) return fail(400, 'invalid_event');
      const gift=receivedGift(value.gift)?.gift;
      if (!gift) return fail(422, 'unsupported_gift');
      action = gift;
      command.gift = gift;
      const quantity = value.count === undefined && comboId === null ? 1 : value.count;
      if (!Number.isSafeInteger(quantity) || quantity < 1) return fail(400, 'invalid_count');
      command.count = quantity;
      if (comboId !== null) {
        comboKey = JSON.stringify([uid, gift, comboId]);
        cumulative = quantity;
        const previous = combos.get(comboKey);
        if (previous && clock() - previous.at < comboLifetime) command.count -= previous.count;
        if (command.count < 1) {
          if (id !== null) remember(seen, id, true, recentIds);
          return success({ ignored: 'unchanged_combo' });
        }
      }
      if (command.count > 9999) return fail(400, 'invalid_count');
    }

    const result = game.dispatch(command);
    const {queued=false,returning=false}=result;
    if(command.gift==='墨镜'){
      glasses.received+=command.count;
      glasses.lastAt=Date.now();
      const decision=!result.ok?'rejected':queued?'queued':'applied';
      glasses[decision]+=command.count;
      glasses.lastResult=decision;
    }
    if(result.ignored){
      // Consume busy IDs now, so a later scan cannot replay them after landing.
      if(id!==null)remember(seen,id,true,recentIds);
      actionReceipt(game,command,result);
      return success({ignored:result.ignored});
    }
    if(command.gift==='小心心'){
      hearts.received+=command.count;
      if(!result.ok)hearts.rejected++;
      else if(queued)hearts.queued++;
      else if(returning)hearts.checkins++;
      else hearts.joined++;
    }
    if (!result.ok) {
      if(id!==null)remember(seen,id,true,recentIds);
      if(command.type==='gift'){
        game.host.attention('check');
        const reason=queued?'下场已满':'本场已满';
        feedback(game,command,reason+'，未生效，别重复送，请核实赠送记录','warn');
      }else feedback(game,command,result.message||'这个动作暂时无法完成','warn');
      return fail(422, 'action_rejected');
    }
    if (id !== null) remember(seen, id, true, recentIds);
    if (comboKey !== undefined) remember(combos, comboKey, { count: cumulative, at: clock() }, maxCombos);
    total++;
    lastAction = { type: value.type, action, ...(command.count && { count: command.count }), queued };
    if(command.text===JOIN_TEXT){
      if(queued || returning)feedback(game,command,result.message,'chat');
      else{
        game.activities.record(game,'join');
        viewerReply(game,command,result.message,notify,{kind:'join',short:true});
      }
      return success({action:lastAction});
    }
    // The game already owns the next-round reservation. Keep the counters
    // and duplicate protection, but never announce a place in the queue.
    if(queued)return success({action:lastAction});
    const highlight=command.gift ? (returning ? giftRule(command.gift)?.icon : 'join') : 'jump';
    if(highlight)game.activities.record(game,highlight);
    if(command.gift){
      feedback(game,command,giftResult(game,command,returning,result.roseThrows),'gift');
      if(game.host.gifts)game.coach.react(action==='小心心'?'heart':['墨镜','闪耀星辰'].includes(action)?'cheer':'gift');
    }else if(command.text===JUMP_TEXT){
      const line=value.text.trim().startsWith('一二一')?'一二一！小熊跟着跳！':'小熊跳起来啦！';
      viewerReply(game,command,line,notify,{short:true});
    }
    const effect=conversation && command.type==='gift' && giftRule(command.gift);
    if(conversation && command.type==='gift' && (!effect || result.roseThrows===0)){
      // The local voice can welcome a runner without exposing or
      // guessing the label of a non-menu gift or announcing a capped throw.
      notify({topic:'arrive'},{ordinary:true,name,uid,count:command.count,returning});
    }else if (effect) {
      const {topic}=effect;
      // Only the local narrator sees the nickname and the opaque dedup key.
      // Keep the model-facing topic an enum, even for repeated gifts.
      const localGift={name,uid,gift:command.gift,count:command.count,returning,
        ...(game.lobby?{variant:game.sequence}:{})};
      if (command.gift==='大啤酒') notify({fact:'beer'},localGift);
      else if (returning && command.gift==='小心心') notify({fact:'checkin'},localGift);
      else if (topic) notify({topic},localGift);
    }
    return success({ action: lastAction });
  }

  function summary() {
    return { source: source(), count: game.players.length, total, lastAction,hearts:{...hearts},
      room:game.roomInfo(),glasses:{...glasses,active:game.photo||game.lobby?0:game.effects.filter(e=>e.kind==='emperor'&&e.at<=game.now&&e.until>game.now).length},
      waiting:game.waitingList().size,
      ...game.nextInfo(),interaction:{...interaction,lastHandledMs:lastHandledAt===null?null:Math.max(0,Math.round(clock()-lastHandledAt))},
      ...(readerHealth ? {reader:{...readerHealth}} : {}),
      allowChatJoin:true, carryPlayers:false };
  }

  function restoreCounters(stats) {
    if (heartbeat || lastAction) throw new Error('Cannot restore an active reader');
    total=metric(stats?.total);
    for(const k of Object.keys(hearts)) hearts[k]=metric(stats?.hearts?.[k]);
  }
  function markFrame(){
    if(game.phase==='race' && game.effects.some(e=>e.kind==='emperor' && e.at<=game.now && e.until>game.now))glasses.lastFrameAt=Date.now();
  }
  return { game, heartbeatUpdate, event, summary, restoreCounters, markFrame, setReaderHealth(value){readerHealth=value;} };
}
