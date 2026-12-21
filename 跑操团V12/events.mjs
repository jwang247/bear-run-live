import {giftRule,receivedGift} from './gameplay/gifts.mjs';
import { runningOrder } from './gameplay/field.mjs';
import { createHash } from 'node:crypto';
import {publicName} from './gift-lines.mjs';
import {LobbyGame} from './lobby.mjs';
import {nextTalk,talkKey} from './track-talk.mjs';
import { JUMP_TEXT, cleanChatText, cleanNickname, skies } from './gameplay/game.mjs';
import { classify, hostedCommand, isConversationTopic, silentComment, singleMessage } from './intents.mjs';
import {feedback,giftResult,actionReceipt,answer} from './hosted-chat.mjs';

const skyTopics = {sun:'skySun',rain:'skyRain',snow:'skySnow'};
const fields = new Set(['type', 'name', 'text', 'gift', 'count', 'id', 'uid', 'comboId']);
const heartbeatMs = 10_000;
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
  const voters=new Set();
  const ballot={sun:0,rain:0,snow:0};
  let race=game.round, skyBeforeVote, chosenSky;
  function clearBallot() {
    voters.clear();
    ballot.sun=ballot.rain=ballot.snow=0;
  }
  function resetVotes() {
    clearBallot();
    // A weather vote holds until the next result or the end of this race.
    if (chosenSky && game.weatherMode===chosenSky) {
      game.weatherMode=skyBeforeVote;
      if (!game.photo) game.updateSky();
    }
    skyBeforeVote=chosenSky=undefined;
    race=game.round;
  }
  function votes() {
    source();
    return {...ballot};
  }
  function notify(cue, localGift) {
    if(!conversation || (game.lobby && !localGift && !cue.roomAnswer && !cue.trackLine))return;
    // Narration must not block, disconnect the reader, or replay a gift.
    try { Promise.resolve(onCue(cue,localGift)).catch(()=>{}); } catch {}
  }
  function respond(intent,uid,name) {
    if(intent==='greet'){
      const tag=game.round+':'+game.phase+':'+uid;
      if(game.paused||game.photo)return success({ignored:'greet_unavailable'});
      if((greetings.get(tag)??-Infinity)>clock())return success({intent:'greet'});
      remember(greetings,tag,clock()+20000,1024);
      notify({topic:'greet'},{greet:true,name,uid});
    }else if (Object.hasOwn(skyTopics,intent)) {
      if (game.photo || game.paused) return success({ignored:'vote_unavailable'});
      if (voters.has(uid)) return success({ignored:'already_voted'});
      voters.add(uid);
      if (++ballot[intent]===3) {
        if (!chosenSky || chosenSky!==game.weatherMode) skyBeforeVote=game.weatherMode;
        chosenSky=intent;
        game.dispatch({type:'weather',value:intent});
        game.weatherPicks++;
        clearBallot();
        notify({topic:skyTopics[intent]});
      }
    }
    return success({intent});
  }

  function source() {
    if (!heartbeat) return { connected: false, reason: 'waiting', ageMs: null };
    const ageMs = Math.round(clock() - heartbeat.at);
    const fresh = clock() - heartbeat.at < heartbeatMs;
    if (race!==game.round || ((!fresh || !heartbeat.connected || game.photo) && (voters.size || chosenSky))) resetVotes();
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
    // A stale interval may have gone unobserved while the computer slept.
    if (heartbeat && clock()-heartbeat.at>=heartbeatMs) resetVotes();
    heartbeat = { at: clock(), connected: value.connected };
    if(!value.connected)game.coach.reset();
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
    if(ok&&!result.body.action?.queued&&!['duplicate','unchanged_combo','silent'].includes(ignored) && result.body.intent!=='play')game.activities.heard();
    return result;
  }

  function hostedReply(command,text,special) {
    const {uid,name}=command;
    if(special?.action==='play'||text==='一二'||text==='布布'){
      const message=game.activities.respond(game,special?.cheer?special.cheer+'加油':text);
      if(message){
        feedback(game,command,message);
        if(!game.photo&&!game.host.notices.unclear){
          notify({fact:'freePlay',roomAnswer:message,short:true});
        }
        return success({intent:'play'});
      }
    }
    if(special?.action==='retired'){
      feedback(game,command,game.photo?'正在合影。':'操场上可以发「我在」查队。','help');
      return success({ignored:'retired_command'});
    }
    const intent=special?null:classify(text);
    if(intent==='greet'||special?.action==='sayHello'){
      const response=respond('greet',uid,name);
      feedback(game,command,game.photo?'欢迎来看合影！':nextTalk(game,'greet'));
      return response;
    }
    if(!game.lobby && Object.hasOwn(skyTopics,intent)){
      const response=respond(intent,uid,name);
      const reason=response.body.ignored;
      const receipt=reason==='already_voted'?'这轮已投过天气票':
        reason?'等下一场开跑再选天气':ballot[intent]?skies[intent]+'已有'+ballot[intent]+'票，三票切换':'已切换为'+skies[intent];
      feedback(game,command,receipt,reason?'warn':'chat');
      return response;
    }
    let conversationKey=special?.action==='aside'?special.key:isConversationTopic(intent)?talkKey(intent,text):null;
    // All game commands, factual questions and greetings stay on their
    // original local paths. Only a published answer creates a chat receipt.
    if(typeof offerChat==='function' && !game.photo && !['remember','schedule'].includes(conversationKey) &&
        (conversationKey || (!special && !intent))){
      const message=singleMessage(text);
      if(message){
        const accepted=offerChat(message,conversationKey,line=>feedback(game,{name},line),uid);
        if(accepted===true)return success({intent:'singleChat'});
        if(accepted===false){
          // An occupied voice queue must not silence an on-topic local
          // response. A repeated cloud request still remains suppressed.
          if(conversationKey){
            const line=nextTalk(game,conversationKey);
            if(line){
              feedback(game,command,line);
              return success({intent:conversationKey});
            }
          }
          return success({ignored:'chat_busy'});
        }
        // A screened question outside the local dictionary receives an
        // honest answer. Never use its text as a caption or a speech prompt.
        if(!special && !intent)conversationKey='unmatched';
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
        notify(cue);
      }
      return success({intent:intent||key});
    }
    return success(answer(game,command,special?.action,intent,notify));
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
      // Only jumps reach the simulation. Sign-ups and locations stay
      // on the local rules path and cannot add or reserve a runner.
      if(['jump','chant'].includes(special?.action))action=command.text=JUMP_TEXT;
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
    // The game already owns the next-round reservation. Keep the counters
    // and duplicate protection, but never announce a place in the queue.
    if(queued)return success({action:lastAction});
    if(command.gift){
      feedback(game,command,giftResult(game,command,returning),'gift');
      if(game.host.gifts)game.coach.react(action==='小心心'?'heart':['墨镜','闪耀星辰'].includes(action)?'cheer':'gift');
    }else if(command.text===JUMP_TEXT){
      feedback(game,command,value.text.trim().startsWith('一二一')?'一二一！小熊跟着跳！':'小熊跳起来啦！');
    }
    const effect=conversation && command.type==='gift' && giftRule(command.gift);
    if(conversation && command.type==='gift' && !effect){
      // The local voice can welcome a runner without exposing or
      // guessing the label of a non-menu gift.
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
      allowChatJoin:false, carryPlayers:false };
  }

  function restoreCounters(stats) {
    if (heartbeat || lastAction) throw new Error('Cannot restore an active reader');
    total=metric(stats?.total);
    for(const k of Object.keys(hearts)) hearts[k]=metric(stats?.hearts?.[k]);
  }
  function markFrame(){
    if(game.phase==='race' && game.effects.some(e=>e.kind==='emperor' && e.at<=game.now && e.until>game.now))glasses.lastFrameAt=Date.now();
  }
  return { game, heartbeatUpdate, event, summary, votes, resetVotes, restoreCounters, markFrame, setReaderHealth(value){readerHealth=value;} };
}
