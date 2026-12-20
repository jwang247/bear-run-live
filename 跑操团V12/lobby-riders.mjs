import {cleanNickname} from './gameplay/game.mjs';

// One instance per lobby. The guest sample and its IDs never enter Game.ids,
// the race roster, votes, gift effects or the portrait queue.
const sampleSize=24;
const distinctLimit=8192;
export class LobbyRiders {
  #guests=[];
  #visited=new Set();
  #names=new Set();
  #lastSwap=-Infinity;

  visit(uid,name,time) {
    const validId=typeof uid==='string' ? uid.length<=200 && uid.trim()!=='' :
      Number.isSafeInteger(uid) && uid>=0;
    if(!validId||!Number.isFinite(time)||time<0||this.#visited.has(uid)||
        this.#visited.size>=distinctLimit)return false;
    const clean=cleanNickname(name);
    if(!clean||this.#names.has(clean))return false;
    // An evicted participant cannot take another turn by repeating a message.
    // Keep this history local and bounded even during an unusually busy room.
    if(this.#guests.length===sampleSize){
      // At capacity the gate takes about one second per toy. Faster turnover
      // would erase an entrant before the complete name crossed the edge.
      if(time-this.#lastSwap<1)return false;
      this.#guests.shift();
      this.#lastSwap=time;
    }
    this.#visited.add(uid);
    this.#names.add(clean);
    const serial=this.#visited.size;
    this.#guests.push({uid,id:-serial,name:clean,white:(serial*7%13)<6,at:time});
    return true;
  }

  list(players,ids,riderTimes) {
    const result=[],names=new Set();
    for(const p of players){
      if(p.demo||!(p.id>0))continue;
      const at=riderTimes?.[p.id];
      result.push({id:p.id,name:p.name,white:p.white,at:Number.isFinite(at)?at:0});
      names.add(p.name);
    }
    for(const {uid,id,name,white,at} of this.#guests){
      if(ids.has(uid)||names.has(name))continue;
      result.push({id,name,white,at});
    }
    return result;
  }
}
