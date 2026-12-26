import {giftRule,receivedGift,gifts} from './gameplay/gifts.mjs';
import {createHash, randomUUID} from 'node:crypto';
import {JUMP_TEXT, cleanChatText, cleanNickname, stripUnsafeText} from './gameplay/game.mjs';
import {chatCandidate, cheerEmote, classify, hostedCommand, silentComment} from './intents.mjs';
const clean = value => typeof value === 'string' ? stripUnsafeText(value.replace(/[\r\n\t\u2028\u2029]+/gu,' ')).trim() : '';
const hash = value => createHash('sha256').update(value).digest('hex').slice(0,28);
const ignored = /^(?:展示本场直播的(?:礼物|评论互动)消息|互动消息|说点什么.*|发送|系统消息|系统通知|平台公告|进入直播间|关注了主播|赞了主播|管理员|礼物消息|评论消息|全部消息)$/u;
const metadata=/^(?:\d{1,2}:\d{2}(?::\d{2})?|(?:粉丝团|粉丝|等级|Lv\.?|LV\.?)\s*\d{1,3}|房管|管理员|主播|铁粉|粉丝牌|直播间管理员)$/u;
// Some clients expose activity notices as a sender followed by a status.
// Only discard exact, unpunctuated notices. A real question stays in chat.
const activityNotice=/^(?:(?:给主播|为主播)?(?:点?赞了(?:主播)?|点了(?:\d{1,8})?个?赞)|加入了(?:主播的?)?粉丝团|点亮了(?:粉丝团)?灯牌|进入了?直播间|关注了主播)$/u;
function panelName(value) {
  const name=cleanNickname(value);
  return name && !ignored.test(name) && !/[:：\r\n]/u.test(name)?name:'';
}
const giftVerb = /^(?:给主播送出了?|赠送了?|送出了?|送给主播|送了|投喂了?)/u;
const giftLine = /^(.+?)\s*(?:给\s*主播\s*送\s*出\s*了?|赠\s*送\s*了?|送\s*出\s*了?|送\s*给\s*主播|送\s*了|投\s*喂\s*了?)\s*(.+)$/u;
const giftText = value => value.replace(/\s+/gu,'')
  .replace(/[！-～]/g, char=>String.fromCharCode(char.charCodeAt(0)-0xfee0));

function giftDetails(value, afterVerb) {
  let body=giftText(value);
  if(afterVerb) body=body.replace(/^(?:给主播|主播)?[:]?/u,'');
  body=body.replace(/^礼物:?/u,'').replace(/thuglife/iu,'墨镜');
  // The dedicated gift panel can prefix the unit or put an explicit
  // quantity after the name. Never infer an amount from an arbitrary number.
  if(afterVerb)body=body.replace(/^一副墨镜$/u,'墨镜')
    .replace(/^(\d{1,4})副墨镜$/u,'$1个墨镜')
    .replace(/^墨镜(\d{1,4})(?:副|个)$/u,'墨镜×$1')
    .replace(/^墨镜([xX×✕*]\d{1,4})连击$/u,'墨镜$1');
  const amount=body.match(/^(?:(一[份束只朵]|\d{1,4}[个份支朵瓶根发枚辆颗束只]?))?(.+?)(?:(?:连击[xX×✕*]?|[xX×✕*])(\d{1,4})[个份支朵瓶根发枚辆颗束只]?)?$/u);
  if(!amount || (amount[1] && amount[3])) return;
  const gift=giftRule(amount[2])?.gift;
  if(!gift)return;
  let count=1;
  if(amount[1] && !amount[1].startsWith('一')) count=Number.parseInt(amount[1],10);
  if(amount[3]) count=Number(amount[3]);
  if(count<1||count>9999) return;
  return {gift,count};
}

function parseGiftRow(row, parts, line) {
  // The collector marks fragments from a row in the dedicated gift area as structured.
  // An exact gift field in such a row can be present even when the verb is an inaccessible icon.
  const firstName=parts.length>1 && row.structured && parts[0]==='管理员' && giftVerb.test(giftText(parts[1]))
    ? parts[0] : parts.length>1 ? panelName(parts[0]) : '';
  if(firstName) {
    const tail=giftText(parts.slice(1).join(''));
    if(giftVerb.test(tail)) {
      const details=giftDetails(tail.replace(giftVerb,''),true);
      if(details) return {type:'gift',name:firstName,...details};
    } else if(row.structured===true && !giftVerb.test(firstName) && !/^[:：]/u.test(tail)) {
      const details=giftDetails(tail,false);
      if(details) return {type:'gift',name:firstName,...details};
    }
  }
  const match=giftLine.exec(line);
  if(!match) return;
  const name=panelName(match[1]);
  if(!name) return;
  const details=giftDetails(match[2],true);
  if(details) return {type:'gift',name,...details};
}
// Studio can expose a level as text or as a labelled image, separate
// from the linked sender. Never edit the spelling inside a name node.
const levelBadge=/^(?:(?:(?:抖音|财富|荣誉|荣耀|钻石|用户|粉丝团?|粉丝牌)?等级|粉丝团?牌?|等级牌|等级徽章|勋章|徽章|lv\.?|level):?(?:lv\.?)?\d{1,3}级?|\d{1,3}级)$/iu;
const badgeImage=/^(?:badge|(?:user|fans?|wealth)?(?:level|grade|rank)(?:badge|icon)?\d{0,3}|(?:财富|荣誉|荣耀|用户|粉丝团?)?等级(?:图标|图片|徽章)?|粉丝牌|粉丝团牌|勋章|徽章)$/iu;
function withoutBadges(row){
  if(row.structured!==true || row.parts.length<3)return row;
  const images=Array.isArray(row.images)?row.images.filter(i=>Number.isInteger(i)&&i>=0&&i<row.parts.length):[];
  const parts=row.parts.map(clean),chat=row.area==='chat';
  let cut=0;
  for(let i=0;i+2<parts.length;i++){
    const label=parts[i].normalize('NFKC').replace(/\s+/gu,'').replace(/^(?:\[(.+)\]|【(.+)】)$/u,'$1$2');
    const image=images.includes(i);
    const number=/^[1-9]\d{0,2}$/u.test(label);
    const splitLevel=/^(?:等级|粉丝团?牌?|lv\.?)$/iu.test(label) && /^\d{1,3}$/u.test(parts[i+1]);
    if(!number && !metadata.test(parts[i]) && !levelBadge.test(label) && !splitLevel &&
       !(image && badgeImage.test(label.replace(/[-_]/gu,''))))break;
    const author=parts[i+1],after=parts[i+2];
    // A numeric nickname followed directly by the colon or gift verb
    // is the author. A plain number counts only before an explicit boundary.
    if(!author || (chat?/^[:：]/u.test(author):giftVerb.test(giftText(author))))break;
    const boundary=chat?/[:：]$/u.test(author)||/^[:：]/u.test(after):giftVerb.test(giftText(after));
    if(!boundary && number && !image)break;
    if(images.includes(i+1))continue;
    if(boundary || (chat?i+3===parts.length&&!/[:：]/u.test(author):giftDetails(parts.slice(i+2).join(''),false)))cut=i+1;
  }
  if(!cut)return row;
  return {...row,parts:row.parts.slice(cut),images:images.filter(i=>i>=cut).map(i=>i-cut)};
}
function stripMeta(parts,area){
  while(parts.length>1 && metadata.test(parts[0])){
    if(area==='gift'?giftVerb.test(giftText(parts[1])):/^[:：]/u.test(parts[1]))break;
    parts.shift();
  }
  return parts;
}
// Unknown names do not have the menu's exact-match evidence. Require a
// receipt verb, or a separate structured sender and an explicit quantity.
// A naked second column could just be a badge, control or partial row.
const decoration=/^(?:\[?(?:礼物)?(?:图标|图片)\]?|未(?:加标签|标记)的图片|(?:gift[-_ ]?)?(?:icon|image))$/iu;
const quantityPiece=/^(?:连击[xX×✕*]?|[xX×✕*])?\d{1,4}$|^(?:连击[xX×✕*]?|[xX×✕*])$/u;
const placeholder=/^(?:\[?礼物\]?|礼物列表|空白|未知|待识别|未识别|未命名|不明|加载中|载入中|暂无|未获取|loading|gift)(?:的?礼物|数量)?$|^(?:礼物)?(?:名称|数量)?(?:未知|不明|未识别|待识别)$|图标|图片|gift[-_]?icon/iu;
const incomplete=/连击|[?？…×✕*]|(?<![a-z])x(?:\d|[.+\-]|未知|不明|[零一二三四五六七八九十]|[a-z]*$)|^\d|\d+[个份支朵瓶根发枚辆颗束只副]$/iu;
function ordinaryGift(row){
  if(row.parts.some(v=>typeof v!=='string'||!v.trim()||/[\p{Cc}\p{Zl}\p{Zp}]/u.test(v)))return;
  const images=new Set(Array.isArray(row.images)?row.images:[]);
  const artwork=[],parts=[];
  for(const [i,raw] of row.parts.entries()){
    const value=clean(raw);
    if(images.has(i)&&!quantityPiece.test(giftText(value)))artwork.push(giftText(value));
    else parts.push(value);
  }
  if(!parts.length||images.has(0))return;
  stripMeta(parts,'gift');
  const receipt=giftLine.exec(parts.join(' '));
  // A verb in the middle of a second field can be a quoted comment.
  if(receipt && !parts[0].startsWith(receipt[1]))return;
  if(!receipt && (row.structured!==true||parts.length<2))return;
  const sender=receipt?receipt[1]:parts[0];
  const name=sender==='管理员'&&receipt&&row.structured===true?sender:panelName(sender);
  if(!name || giftVerb.test(giftText(name)) || decoration.test(name))return;
  const fields=[parts[0].slice(sender.length),...parts.slice(1)];
  let body=giftText(receipt?receipt[2]:parts.slice(1).join(''));
  if(receipt)body=body.replace(/^(?:给主播|主播)?:?/u,'').replace(/^礼物:/u,'');
  const before=/^(一|\d{1,4})[个份支朵瓶根发枚辆颗束只副]/u.exec(body);
  const after=/(?:连击[xX×✕*]?|[xX×✕*])(\d{1,4})(?:[个份支朵瓶根发枚辆颗束只副]|连击)?$/u.exec(body);
  if((before&&after)||(!receipt&&!before&&!after))return;
  const amount=before?.[1]??after?.[1]??'1';
  const count=amount==='一'?1:Number(amount);
  if(count<1||count>9999)return;
  const label=body.slice(before?.[0].length??0,after?.index);
  // Never assemble multiple name fragments into a plausible new gift.
  // Bad counters and decorative images are not independent gift labels.
  if(!label || !fields.some(v=>giftText(v).includes(label)) || ignored.test(label) || metadata.test(label) ||
     decoration.test(label) || placeholder.test(label) || incomplete.test(label) || /投喂|送给主播|送了|点赞|关注了|进入直播间/u.test(label) ||
     artwork.some(v=>!decoration.test(v)&&v.replace(/^(?:礼物)?(?:图标|图片):?|(?:礼物)?(?:图标|图片)$/gu,'')!==label))return;
  const canonical=label.replace(/^thuglife/iu,'墨镜').replace(/^爱你哟/u,'爱你呦').replace(/^抖音音符/u,'抖音');
  if(gifts.some(({gift})=>canonical.startsWith(gift)&&giftRule(canonical.slice(gift.length))))return;
  const rule=receivedGift(fields.find(v=>giftText(v)===label)??label);
  if(rule?.icon==='join')return {type:'gift',name,gift:rule.gift,count};
}
// The source must distinguish the gift area from comments. A typed comment
// cannot create a gift, even if it contains the same words as a gift notice.
export function parseRow(row,{conversation=false,singleChat=false}={}) {
  if(!['chat','gift'].includes(row?.area) || !Array.isArray(row.parts) || row.parts.length>45) return;
  const original=row;
  row=withoutBadges(row);
  const raw=row;
  // Only an identified picture *after* a complete gift phrase can be
  // redundant. Never strip a nickname, a plain text token or a different gift.
  if(row.area==='gift' && row.structured===true && Array.isArray(row.images) && row.images.length){
    const images=new Set(row.images.filter(i=>Number.isInteger(i)&&i>0&&i<row.parts.length));
    const keep=row.parts.filter((value,i)=>{
      if(!images.has(i)||typeof value!=='string')return true;
      if(!/^(?:墨镜(?:图标|图片)?|礼物图标[:：]?墨镜|🕶️?|图片|礼物图标|图标)$/u.test(giftText(clean(value)).replace(/thuglife/iu,'墨镜')))return true;
      const prefix=giftText(row.parts.slice(0,i).map(clean).join(''));
      const match=giftLine.exec(prefix);
      return !match || giftDetails(match[2],true)?.gift!=='墨镜';
    });
    if(keep.length!==row.parts.length)row={...row,parts:keep};
  }
  // Some AX images are labelled 爱心 instead of [爱心]. Only treat a
  // known picture in the delimited body as an emote, never a sender or
  // ordinary typed word. The standalone cheer rule still checks all text.
  if(conversation && row.area==='chat' && row.structured===true && Array.isArray(row.images) && row.images.length){
    const parts=row.parts.slice();
    let author=0;
    while(author<parts.length-1 && metadata.test(clean(parts[author])))author++;
    const boundary=/^[:：]$/u.test(clean(parts[author+1]))?author+1:
      /[:：]$/u.test(clean(parts[author]))?author:parts.length;
    for(const index of row.images){
      if(!Number.isInteger(index)||index<=boundary||index>=parts.length)continue;
      const tag='['+clean(parts[index])+']';
      if(cheerEmote.test(tag))parts[index]=tag;
    }
    row={...row,parts};
  }
  // Preserve words inside a comment. Dropping a fragment such as “发送”
  // would otherwise change an explanation into a literal vote or jump.
  let parts=stripMeta(row.parts.map(clean).filter(p => p && ((conversation && row.area==='chat') || !ignored.test(p) ||
    (row.area==='gift' && p==='管理员'))),row.area);
  if(!parts.length || parts.join('').length>1100) return;
  const line=parts.join(' ').replace(/^\d{1,2}:\d{2}(?::\d{2})?\s+/u,'');
  if(row.area==='chat'){
    let name, text;
    // An @ mention, emoji or nickname can span several accessibility nodes.
    // Preserve spaces inside each fragment without inventing any between nodes.
    const comment=parts.join('').replace(/^\d{1,2}:\d{2}(?::\d{2})?\s+/u,'');
    // In separate sender / message columns a colon inside the message
    // must not move the start of that message into the spoken nickname.
    const columns=row.structured===true && parts.length===2 &&
      !/[:：]/u.test(parts[0]) && !/^[:：]/u.test(parts[1]);
    const colon=!columns && comment.match(/^([^：:]+?)\s*[:：]\s*(.+)$/u);
    if(colon) [,name,text]=colon;
    else if(parts.length===2) [name,text]=parts;
    else if(row.structured===true && parts.length>2){
      name=parts[0];
      text=parts.slice(1).join('');
    }
    name=panelName(name); text=cleanChatText(text);
    if(!name || silentComment(text))return;
    // Reject hidden characters even in a fragmented command. A keyboard
    // may add a redundant presentation selector directly after an emoji.
    if(conversation && original.parts.some(p=>{
      if(typeof p!=='string')return false;
      const input=p.normalize('NFC'),safe=stripUnsafeText(input);
      if(input===safe)return false;
      return !['campYi','campBu'].includes(hostedCommand(text)?.action) ||
        input.replace(/(\p{Extended_Pictographic}\p{Emoji_Modifier}?)[\ufe0e\ufe0f]/gu,'$1')!==safe;
    }))return;
    if(!colon && activityNotice.test(text.replace(/\s+/gu,'')))return;
    // A gift notice split across the name and comment is never a command.
    // A genuine question about a missed gift may only become a fixed reply.
    if(conversation && giftLine.test(comment) && classify(text)!=='missing'){
      // “刚才送了小心心” is a viewer's request for a check. It is never
      // proof of delivery. Leave bare, split gift notices out of chat.
      if(hostedCommand(text)?.action!=='receipt'||!/^(?:我|刚才|刚刚)|[吗呢？?]$/u.test(text))return;
    }
    if(text!==JUMP_TEXT && text!=='定位小熊' && !(!conversation && text==='找我') &&
       !(conversation && (hostedCommand(text) || classify(text) || (singleChat && !ignored.test(text) && !metadata.test(text) && chatCandidate(text,null)))))return;
    return {type:'chat',name,text};
  }
  return parseGiftRow(row,parts,line)??ordinaryGift(raw);
}

// A visible row can outlive a whole race. Match the accessible node rather
// than the current ordinal of another gift with the same sender and text.
const refOf=row=>row.area==='gift' && typeof row.ref==='string' && /^-?\d{1,12}\.\d{1,10}$/.test(row.ref)
  ? row.ref : null;
function overlap(oldRows,newRows) {
  for(let k=Math.min(oldRows.length,newRows.length);k>0;k--){
    if(newRows.slice(0,k).every((r,i)=>r.fingerprint===oldRows[oldRows.length-k+i].fingerprint))return k;
  }
  return 0;
}
export function tracker({seed=randomUUID(),conversation=false,singleChat=false}={}) {
  const previous=new Map();
  // Private evidence only. No new fields on the event or in /status. A
  // reconstructed ordinal alone cannot establish a gift across a gap.
  const confirmed=new WeakSet();
  // Mac rows have no transaction ID. Keep only bounded, in-memory hashes
  // of ordered gift views. Scrolling back and then forward can look exactly
  // like appending to a suffix, even when the visible row numbers changed.
  const giftViews=new Set();
  let initial=true,serial=0,lastGifts=[],reattaching=false,previousScan=null,hadGiftRows=false;
  const health={visible:0,readable:0,identified:0,dispatched:0,reattachments:0,gapRows:0};
  const glasses=health.glasses={passed:0,baseline:0,unreadable:0,recovered:0,lastPassedAt:null,lastUnreadableAt:null};
  const badRows=new Set(),unclearRows=new Set();
  health.unclearGifts=0;
  return {
    health,
    confirmedGift:item=>confirmed.has(item),
    // The Mac reader keeps its serial number monotonic across broadcasts.
    // Drop only the old tail, never the receipt keys or same-room history.
    beforeBroadcast(){lastGifts=[];reattaching=false;hadGiftRows=false;previousScan=null;},
    reset(){ if(!initial)health.reattachments++; initial=true; reattaching=lastGifts.length>0; },
    tick(rows,now=Date.now(),fromEmpty=false,liveMacPanel=false){
      const events=[],items=[],gifts=[];
      // Only the same native reader can prove an append after a page it
      // withheld as ambiguous. A larger local number alone proves nothing.
      const tail=liveMacPanel ? lastGifts.at(-1)?.ref?.split('.') : null;
      const occurrences=new Map();
      health.visible=health.readable=health.identified=0;
      for(const row of rows) {
        if(row?.area==='gift')health.visible++;
        const action=parseRow(row,{conversation,singleChat});
        if(!action){
          // Only a dedicated, structured gift row with an exact menu item
          // can create a review notice. Never infer the sender or quantity.
          if(row?.area==='gift' && row.structured===true && Array.isArray(row.parts) &&
             row.parts.length<=45 && row.parts.slice(1).some(p=>giftRule(clean(p))) &&
             giftLine.test(giftText(row.parts.map(clean).join('')))){
            const token=hash(JSON.stringify([refOf(row)??row.key,row.parts]));
            if(!unclearRows.has(token)){
              unclearRows.add(token);
              if(!initial)health.unclearGifts++;
              if(unclearRows.size>1200)unclearRows.delete(unclearRows.values().next().value);
            }
          }
          if(row?.area==='gift' && Array.isArray(row.parts) && row.parts.length<=45 &&
             /(?:送出|赠送|送给主播|投喂|送了).*(?:墨镜|thuglife)/iu.test(giftText(row.parts.map(clean).join('')))){
            const token=hash(JSON.stringify([refOf(row),row.key,row.parts]));
            if(!badRows.has(token)){
              badRows.add(token);glasses.unreadable++;glasses.lastUnreadableAt=now;
              if(badRows.size>128)badRows.delete(badRows.values().next().value);
            }
          }
          continue;
        }
        const fingerprint=hash(JSON.stringify([action.type,action.name,action.gift||action.text]));
        const ref=refOf(row);
        // Same-second row ordinals shift as comments scroll. Never turn an old
        // chat command into a fresh event just because a preceding row vanished.
        const stableChat=action.type==='chat' && (conversation || action.text===JUMP_TEXT);
        // The Mac reader may expose a standalone wall clock but no row
        // key. A real timestamp can disambiguate two identical commands.
        // Never infer a timestamp from our scan time or from a gift.
        const visible=stableChat&&row.structured===true&&row.parts.length>=3&&
          /^(?:[01]?\d|2[0-3]):[0-5]\d:[0-5]\d$/u.test(clean(row.parts[0]));
        let rowKey=stableChat && typeof row.key==='string'
          ? row.key.replace(/^(time:\d{1,2}:\d{2}(?::\d{2})?):\d+$/u,'$1')
          : visible?'time:'+clean(row.parts[0]):row.key;
        const cheer=stableChat && ['campYi','campBu'].includes(hostedCommand(action.text)?.action);
        if(cheer && (!rowKey || /^time:/u.test(rowKey)) && typeof row.cheerKey==='string'){
          // A new message may push an identical one out within the same second.
          if(row.cheerKey)rowKey=rowKey?rowKey+'|'+row.cheerKey:row.cheerKey;
          else if(!rowKey)continue;
        }
        // Multiple cheers can arrive in one second. Count only identical
        // visible cheers in that second, not unrelated rows above them.
        const timedCheer=cheer && /^time:\d{1,2}:\d{2}:\d{2}$/u.test(rowKey);
        const bucket=timedCheer?rowKey+'|'+fingerprint:fingerprint;
        const nth=occurrences.get(bucket)||0;
        occurrences.set(bucket,nth+1);
        if(timedCheer)rowKey+=':'+nth;
        const key=hash([row.area,ref ? 'node:'+ref : rowKey||('similar-'+nth),fingerprint].join('|'));
        // A previously withheld line can appear above an already visible
        // anchor when its combo grows. Swift emits only its proven delta.
        const sameReader=tail && row.anchored===true && ref?.startsWith(tail[0]+'.');
        const delta=sameReader && row.baselineDelta===true;
        const anchored=sameReader && (delta || Number(ref.split('.')[1])>Number(tail[1]));
        const item={key,ref,action,fingerprint,fallback:!ref&&!row.key,stamp:row.key,anchored,delta};
        items.push(item);
        if(action.type==='gift'){
          health.readable++;
          if(ref||row.key)health.identified++;
          gifts.push(item);
        }
      }
      let replay=false;
      if(gifts.length && gifts.every(g=>g.fallback)){
        const view=hash(gifts.map(g=>g.fingerprint+':'+g.action.count).join('|'));
        replay=giftViews.delete(view);
        giftViews.add(view);
        if(giftViews.size>1024)giftViews.delete(giftViews.values().next().value);
      }
      // On a momentary disconnect, an unchanged old node anchors the list.
      // Only rows appended below it can be new. A recreated panel containing
      // the same history is a baseline, not a second series of transactions.
      const anchors=new Set(lastGifts.filter(g=>g.ref).map(g=>g.key));
      const anchor=gifts.findLastIndex(g=>g.ref&&anchors.has(g.key));
      // A proven new row may have exactly the same sender and gift as the
      // old tail. Never alias that distinct native slot to the old combo.
      const appendedAt=gifts.findIndex(g=>g.anchored);
      const shift=anchor<0 ? overlap(lastGifts,appendedAt<0?gifts:gifts.slice(0,appendedAt)) : 0;
      // The Mac panel can show fewer rows after scrolling without appending
      // a new row. Preserve the surviving suffix's cumulative count even
      // when its old same-name ordinal has changed (×1,×2 → ×2).
      const fallback=shift>0 && gifts.every(g=>g.fallback) && lastGifts.every(g=>g.fallback);
      const fallbackScroll=fallback && shift<lastGifts.length;
      const rebuilt=anchor<0 && shift>0 && (reattaching ||
        (shift>=2 && gifts.every(g=>g.ref) && shift===gifts.length && shift===lastGifts.length));
      if(rebuilt||fallbackScroll){
        for(let i=0;i<shift;i++)gifts[i].mapped=lastGifts[lastGifts.length-shift+i].record;
        if(fallbackScroll && !replay)for(const g of gifts.slice(shift))g.appended=true;
      }else if(fallback && !replay && hadGiftRows && !initial && shift===lastGifts.length && shift<gifts.length &&
          lastGifts.every((g,i)=>g.record.count===gifts[i].action.count)){
        // An unchanged leading block plus a new tail is positive evidence
        // of a new row, even if this person sent the same gift earlier.
        for(const g of gifts.slice(shift))g.appended=true;
      }
      let index=-1;
      for(const item of items){
        const {action,key,ref}=item;
        const gift=action.type==='gift';
        if(gift)index++;
        const old=item.appended ? undefined : item.mapped||previous.get(key);
        const count=action.count||1;
        if(old && (action.type==='chat'||count<=old.count)){
          old.seen=now; item.record=old; previous.set(key,old); continue;
        }
        const token=old?.token||hash(seed+'|'+(++serial)+'|'+key);
        // Untimed gifts can return many rounds later. Keep their hashes
        // under the same size cap as node IDs, beyond the chat timeout.
        item.record={count,token,seen:now,retain:!!ref||(gift&&item.fallback)};
        previous.set(key,item.record);
        const firstAfterEmpty=fromEmpty && !lastGifts.length && !old;
        const uncertain=(gift && replay) || (initial && !(gift && ref && (anchor>=0 || rebuilt || firstAfterEmpty || item.anchored))) ||
          (gift && ref && !old && index<anchor && !item.delta) ||
          (gift && ref && reattaching && anchor<0 && !rebuilt && !item.anchored);
        if(uncertain){
          // The panel can scroll through all old anchors during a short stall.
          // Without native evidence, only an unseen time-stamped row newer
          // than the last good scan can bridge a gap. Never replay history.
          const parts=gift && ref && !old && typeof item.stamp==='string' &&
            /^time:([01]\d|2[0-3]):([0-5]\d):([0-5]\d):\d+$/u.exec(item.stamp);
          let fresh=false;
          if(parts && previousScan!==null && now>previousScan && now-previousScan<30000){
            const stamp=new Date(now);
            stamp.setHours(+parts[1],+parts[2],+parts[3],0);
            if(+stamp>now)stamp.setDate(stamp.getDate()-1);
            fresh=+stamp>previousScan && +stamp<=now;
          }
          if(!fresh){
            // Skipped on reattachment, not the initial history, an exact
            // replay, or older rows revealed above a surviving anchor.
            if(gift && previousScan!==null && (initial || reattaching) && !replay &&
               anchor<0 && !rebuilt)health.gapRows++;
            if(action.gift==='墨镜')glasses.baseline++;
            continue;
          }
          if(action.gift==='墨镜')glasses.recovered++;
        }
        const uid='panel:'+hash(seed+'|'+action.name);
        if(gift){
          action.count=count-(old?.count||0);health.dispatched++;
          if(action.gift==='墨镜'){glasses.passed+=action.count;glasses.lastPassedAt=now;}
        }
        const event={...action,uid,id:'row:'+token+'-'+count};
        if(gift && ref)confirmed.add(event);
        events.push(event);
      }
      if(gifts.length){
        lastGifts=gifts.map(({key,ref,fingerprint,record,fallback})=>({key,ref,fingerprint,record,fallback}));
        reattaching=false;
      }
      hadGiftRows=gifts.length>0;
      initial=false;
      // Empty/chat-only scans after a disconnect say nothing about the
      // gift list. Preserve the last good comparison time, including its
      // 30-second limit, until the gift area actually comes back.
      if(!reattaching)previousScan=now;
      for(const [k,v] of previous) if(!v.retain && now-v.seen>90000)previous.delete(k);
      while(previous.size>4096)previous.delete(previous.keys().next().value);
      return events;
    },
  };
}

