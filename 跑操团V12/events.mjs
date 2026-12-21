import { runningOrder } from './gameplay/field.mjs';
import { createHash } from 'node:crypto';
import {lobbyLine,publicName} from './gift-lines.mjs';
import {LobbyGame} from './lobby.mjs';
import {nextTalk,talkKey} from './track-talk.mjs';
import {venueChoice} from './gameplay/venues.mjs';
import {playCommand} from './gameplay/activities.mjs';
import { JUMP_TEXT, canonicalGift, cleanChatText, cleanNickname, gifts, skies } from './gameplay/game.mjs';
import { classify, hostedCommand, isConversationTopic, singleMessage } from './intents.mjs';
import {feedback,waitingList,signupResult,giftResult,actionReceipt,answer} from './hosted-chat.mjs';

const knownGifts = new Set(gifts.map(({ gift }) => gift));
const skyTopics = {sun:'skySun',rain:'skyRain',snow:'skySnow'};
const giftTopics = new Map([
  ['小心心','arrive'], ['棒棒糖','giant'], ['玫瑰','banana'], ['鲜花','lift'],
  ['加油鸭','lead'], ['爱你呦','cuddle'], ['天鹅之梦','together'], ['送你花花','together'],
  ['抖音','spray'], ['墨镜','parade'], ['闪耀星辰','ride'],
]);
const fields = new Set(['type', 'name', 'text', 'gift', 'count', 'id', 'uid', 'comboId']);
const heartbeatMs = 10_000;
const recentIds = 20_000;
const maxCombos = 4096;
const comboLifetime = 60_000;
const clean = (value, limit) => typeof value === 'string'
  ? Array.from(value.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, '').trim()).slice(0, limit).join('')
  : '';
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

export function createInteractions(clock = () => performance.now(), priorStats, onCue, preview=false, hosted=false, offerChat) {
  const game = new LobbyGame({ preview, hosted, demo: false, allowChatJoin: hosted, carryPlayers: false, runningOrder });
  const seen = new Map();
  const greetings = new Map();
  let helloCount=0;
  const combos = new Map();
  let heartbeat;
  // Carry only numerical counters when replacing the renderer mid-show.
  // A normal launch does not receive any previous state.
  const metric=v=>Number.isSafeInteger(v) && v>0 ? v : 0;
  let total = metric(priorStats?.total);
  let lastAction = null;
  let lastPairHint = -Infinity;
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
    // A vote holds until another result, or until this race ends. Do not
    // override a manual weather change made after the vote.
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
    if(!conversation || (game.lobby && !localGift && !cue.roomAnswer && !cue.trackLine && cue.topic!=='venueVote'))return;
    // Narration must not block, disconnect the reader, or replay a gift.
    try { Promise.resolve(onCue(cue,localGift)).catch(()=>{}); } catch {}
  }
  function visit(uid,name) {
    if(game.trackOnly || !game.lobby || game.paused || game.ids.has(uid))return;
    const {display}=publicName(name);
    if(display!=='这位朋友')game.riders.visit(uid,display,game.lobby.time);
  }
  function respond(intent,uid,id,name) {
    if (id!==null) remember(seen,id,true,recentIds);
    if(intent==='greet'){
      const tag=game.round+':'+game.phase+':'+uid;
      if(game.paused||game.photo)return success({ignored:'greet_unavailable'});
      if(game.lobby)visit(uid,name);
      if((greetings.get(tag)??-Infinity)>clock())return success({intent:'greet'});
      remember(greetings,tag,clock()+20000,1024);
      const greeting={greet:true,name,uid,variant:helloCount++};
      if(game.lobby && !game.trackOnly){
        game.lobby.hello={name:publicName(name).display,text:lobbyLine(greeting,greeting.variant).text,at:game.lobby.time};
      }
      notify({topic:'greet'},greeting);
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
    } else {
      notify(isConversationTopic(intent) ? {topic:intent} : {fact:intent});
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
    return success({ source: source() });
  }

  function event(value) {
    const result=handle(value);
    if(hosted){
      const {ok,ignored}=result.body;
      if(!ok)interaction.failed++;
      else if(!ignored){
        interaction[value.type==='gift'?'gifts':'comments']++;
        lastHandledAt=clock();
      }else if(!['duplicate','unchanged_combo','chat_off'].includes(ignored))interaction.ignored++;
    }
    return result;
  }

  function hostedReply(command,text,special) {
    const {uid,name}=command;
    const intent=special?null:classify(text);
    if(intent==='greet'||special?.action==='sayHello'){
      const response=respond('greet',uid,null,name);
      feedback(game,command,game.photo?'欢迎来看合影！':nextTalk(game,'greet'));
      return response;
    }
    if(!game.lobby && Object.hasOwn(skyTopics,intent)){
      const response=respond(intent,uid,null,name);
      const reason=response.body.ignored;
      const receipt=reason==='already_voted'?'这轮已投过天气票':
        reason?'等下一场开跑再选天气':ballot[intent]?skies[intent]+'已有'+ballot[intent]+'票，三票切换':'已切换为'+skies[intent];
      feedback(game,command,receipt,reason?'warn':'chat');
      return response;
    }
    const conversationKey=special?.action==='aside'?special.key:isConversationTopic(intent)?talkKey(intent,text):null;
    // All game commands, factual questions and greetings stay on their
    // original local paths. Only a published answer creates a chat receipt.
    if(offerChat && !game.photo && !['remember','schedule'].includes(conversationKey) &&
        (conversationKey || (!special && !intent))){
      const message=singleMessage(text);
      if(message){
        const accepted=offerChat(message,conversationKey,line=>feedback(game,{name},line));
        if(accepted===true)return success({intent:'singleChat'});
        if(accepted===false)return success({ignored:'chat_busy'});
        if(!special && !intent && !game.host.manual)return success({ignored:'chat_off'});
      }
    }
    if(!special && !intent)return fail(422,'unsupported_command');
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
      return success({intent:intent||special.key});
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
    if(hosted && (!game.host.ready || game.paused)){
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
      if ((conversation||hosted) && text && (/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value.text) ||
          text!==value.text.normalize('NFC').trim())) return fail(422,'unsupported_command');
      const special=hosted?hostedCommand(text):null;
      const venue=game.trackOnly?null:venueChoice(text);
      if(venue){
        if(id!==null)remember(seen,id,true,recentIds);
        const ballot=game.voteVenue(uid,venue);
        if(!ballot.ignored){
          visit(uid,name);
          notify({topic:'venueVote',venue});
        }
        return success(ballot);
      }
      if((game.trackOnly||game.lobby) && playCommand(text)){
        if(id!==null)remember(seen,id,true,recentIds);
        if(game.trackOnly){
          feedback(game,command,game.photo?'正在合影。':'操场上可以发「我在」查队。','help');
          return success({ignored:'retired_command'});
        }
        const result=game.dispatch({...command,text});
        if(result.ok && !result.ignored)visit(uid,name);
        return success(result);
      }
      const pair=/^(取消贴贴$|贴贴(?=\s|@|＠|$)|同意(?=\s|@|＠|$))/.exec(text)?.[0];
      if(hosted){
        if(special?.action==='signup')action=command.text='加入';
        else if(['jump','chant'].includes(special?.action))action=command.text=JUMP_TEXT;
        else if(pair){
          if(game.lobby||game.photo){
            if(id!==null)remember(seen,id,true,recentIds);
            feedback(game,command,'开跑后才可以贴贴','warn');
            return success({ignored:'race_only'});
          }
          action=pair;
          command.text=text;
        }else{
          if(id!==null)remember(seen,id,true,recentIds);
          return hostedReply(command,text,special);
        }
      }else if(game.lobby&&text!==JUMP_TEXT){
        if(id!==null)remember(seen,id,true,recentIds);
        const intent=classify(text);
        if(intent==='greet')return respond(intent,uid,null,name);
        if(intent && !['find','join','jump','like'].includes(intent))visit(uid,name);
        return success({ignored:'race_only'});
      }else{
        action = text===JUMP_TEXT || text==='定位小熊' || (!conversation && text==='找我') ? text : pair;
        if (!action) {
          const intent=conversation && classify(value.text);
          if (intent && intent!=='jump' && intent!=='find') return respond(intent,uid,id,name);
          return fail(422, 'unsupported_command');
        }
        command.text = text==='定位小熊' ? '找我' : text;
      }
    } else {
      if ('text' in value) return fail(400, 'invalid_event');
      const gift = canonicalGift(clean(value.gift, 32));
      if (!knownGifts.has(gift)) return fail(422, 'unsupported_gift');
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

    const queued = command.text!==JUMP_TEXT && game.queueForNext(uid,command.type,command.gift,command.text,command.count);
    // A photo can already contain a free sign-up or a preserved ride.
    const returning = queued
      ? waitingList(game).has(uid) || game.remainingRides().has(game.ids.get(uid)?.id)
      : game.ids.has(uid);
    const result = game.dispatch(command);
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
      if(hosted)actionReceipt(game,command,result);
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
      if(hosted){
        if(id!==null)remember(seen,id,true,recentIds);
        if(command.type==='gift'){
          game.host.attention('check');
          const reason=queued?'下场已满':'本场已满';
          feedback(game,command,reason+'，未生效，别重复送，请找主持核实','warn');
        }else feedback(game,command,result.message||'这个动作暂时无法完成','warn');
        return fail(422,'action_rejected');
      }
      // A rejected invitation used to vanish without any explanation. Only
      // display fixed game copy, never the received comment or an unknown name.
      if (value.type==='chat' && ['贴贴','同意'].includes(action) && !queued &&
          game.now-lastPairHint>=4 && (game.ids.has(uid) || !game.invites.length)) {
        const hint = !game.ids.has(uid) ? '贴贴需要双方都在本场队伍里'
          : result.message==='请输入另一位在场观众的完整昵称' ? '请核对本场队员的完整昵称'
          : result.message;
        const recent=game.feed[0];
        if (!recent || recent.until<=game.now || ['weather','sleep','whistle'].includes(recent.sound)) {
          lastPairHint = game.now;
          game.note(hint,'pop',3.5);
        }
      }
      return fail(422, 'action_rejected');
    }
    if (id !== null) remember(seen, id, true, recentIds);
    if(command.text===JUMP_TEXT)visit(uid,name);
    if (comboKey !== undefined) remember(combos, comboKey, { count: cumulative, at: clock() }, maxCombos);
    total++;
    lastAction = { type: value.type, action, ...(command.count && { count: command.count }), queued };
    if(hosted){
      if(command.gift)feedback(game,command,giftResult(game,command,queued,returning),'gift');
      else if(command.text==='加入'){
        feedback(game,command,signupResult(game,command,queued,returning),'join');
        if(!queued&&!returning)notify({fact:'join',roomAnswer:game.lobby?'报名成功，等教练发令！':'新队员加入啦，跟上小熊！'});
      }else if(command.text===JUMP_TEXT){
        feedback(game,command,value.text.trim().startsWith('一二一')?'一二一！小熊跟着跳！':'小熊跳起来啦！');
      }else feedback(game,command,action==='取消贴贴'?'回到队伍啦！':game.ids.get(uid)?.mate?'牵手成功，一起跑！':'已邀请，等对方同意');
    }
    if (conversation && command.type==='gift') {
      const topic=giftTopics.get(command.gift);
      // Only the local narrator sees the nickname and the opaque dedup key.
      // Keep the model-facing topic an enum, even for repeated gifts.
      const localGift={name,uid,gift:command.gift,count:command.count,queued,returning,
        ...(game.lobby?{variant:game.sequence}:{})};
      if (queued) notify({fact:'nextRound'},localGift);
      else if (command.gift==='大啤酒') notify({fact:'beer'},localGift);
      else if (returning && command.gift==='小心心') notify({fact:'checkin'},localGift);
      else if (topic) notify({topic},localGift);
    }
    return success({ action: lastAction });
  }

  function summary() {
    return { source: source(), count: game.players.length, total, lastAction,hearts:{...hearts},
      room:game.roomInfo(),glasses:{...glasses,active:game.photo||game.lobby?0:game.effects.filter(e=>e.kind==='emperor'&&e.at<=game.now&&e.until>game.now).length},
      waiting:waitingList(game).size,
      ...(hosted?{...game.nextInfo(),interaction:{...interaction,lastHandledMs:lastHandledAt===null?null:Math.max(0,Math.round(clock()-lastHandledAt))}}:{}),
      ...(readerHealth ? {reader:{...readerHealth}} : {}),
      allowChatJoin: game.allowChatJoin, carryPlayers: game.carryPlayers };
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
