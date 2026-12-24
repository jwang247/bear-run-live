// Short presenter turns based only on measured race progress. Keep the
// latest transition while the mic is busy. Never queue a list of scores.
import {RACE_LAPS,standings} from './gameplay/race-course.mjs';

const name=key=>key==='yi'?'一二队':'布布队';
const section=g=>g.photo?'finish':g.distance>=RACE_LAPS-1?'last':
  g.distance>=RACE_LAPS-5?'sprint':'race';

function result(tally){
  if(!tally.winner)return '两队同时冲线，这场打平啦！';
  const who=name(tally.winner);
  const margin=Math.floor(tally.gap+1e-7);
  if(!margin)return '相差不到一米，'+who+'险胜！';
  return margin<10?'只差'+margin+'米，'+who+'赢啦！':who+'领先'+margin+'米冲线，恭喜！';
}

function callText(g,kind,lead){
  switch(kind){
    case 'finish':return result(g.album.camps);
    case 'last':return '最后一圈！前面就是终点线啦！';
    case 'sprint':return '进入最后五圈，两队开始冲刺！';
    case 'first':return name(lead)+'率先跑到了前面！';
    case 'level':return name(lead==='yi'?'bu':'yi')+'追平了！两队又并肩啦！';
    case 'pass':return name(lead)+'从后面追上来，反超了！';
  }
}

export class RaceCalls {
  reset(g){
    this.round=g.round;
    this.section=section(g);
    this.lead=g.course?standings(g.course).lead:null;
    this.lastAhead=this.lead;
    this.pending=null;
    this.lastCall=-Infinity;
  }

  observe(g){
    if(!g.course||g.round!==this.round||g.lobby||!g.activities?.enabled||g.host.notices.unclear){
      this.reset(g);
      return;
    }
    const part=section(g);
    const {lead}=standings(g.course);
    const old=this.lastAhead;
    let kind;
    if(part!==this.section){
      // An early group photo has no winner, even when the gap was large.
      if(part!=='finish'||g.album?.camps?.finished)kind=part;
      this.section=part;
      this.pending=null;
    }else if(part!=='finish' && lead!==this.lead){
      if(!lead)kind='level';
      else if(!old)kind='first';
      else if(old!==lead)kind='pass';
      this.pending=null;
    }
    this.lead=lead;
    if(lead)this.lastAhead=lead;
    if(!kind)return;
    const finish=kind==='finish';
    const rank=['first','level','pass'].includes(kind);
    const at=finish?g.album.at:g.now;
    // A momentary tie during an overtake should produce one call, not two.
    this.pending={
      speaker:'主持人',text:callText(g,kind,lead??old),race:kind,at,
      valid:s=>section(s)===part && (!rank||standings(s.course).lead===lead) &&
        (!finish||s.album?.camps?.finished) && s.now-at<8
    };
  }

  take(g){
    const candidate=this.pending;
    if(!candidate)return;
    const age=g.now-candidate.at;
    if(!candidate.valid(g)||age>(g.photo?5:7.5)){
      this.pending=null;
      return;
    }
    // Let a viewer's reply finish. Avoid commentating every tiny swing.
    if(age<.65 || (!g.photo && g.now-this.lastCall<4))return;
    this.pending=null;
    this.lastCall=g.now;
    return candidate;
  }
}
