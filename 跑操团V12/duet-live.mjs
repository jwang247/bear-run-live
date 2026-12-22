import {ROUND,WARMUP,PHOTO,LAP} from './gameplay/game.mjs';
import {POLL_AT,POLL_FOR} from './host.mjs';
import {venueFor} from './gameplay/venues.mjs';
import {placeDuets} from './duet-places.mjs';

const pace={normal:'常速',slow:'慢走',fast:'加速'};
const line=(script,valid)=>({script,valid});
const laps=g=>Math.floor(g.distance+1e-8);

// Use the actual roster, not the rendered team (which includes the two
// mascots and the companions). A changing clock is always quoted in the past.
export function trackDuets(g){
  const count=g.players.length,venue=venueFor(g.venue).name;
  const shape=g.trackShape==='square'?'方形':'椭圆';
  const result=[
    line(['一二','布布，今天是哪块操场？',venue+'，这回我记牢啦。','那我拐完弯再考你。']),
    line(['布布','一二，从天上看咱们像什么？',shape==='方形'?'跑道方方的，像个饭盒。':'跑道是椭圆的，像个大鸡蛋。','怪不得我有点饿了。']),
    line(['一二','要给这张合影写个地名呢？','就写'+venue+'。','好，我来画两只熊掌。']),
    line(['布布','一二，今天这条跑道怎么画？','先用铅笔描个'+shape+'。','我来画咱俩的小脚印。']),
    line(['一二','布布，你记到第几场啦？','这回是第'+g.round+'场了。','那我在相册上写个号。']),
    line(['布布','这场的相片叫什么好呢？','就叫第'+g.round+'场的小熊。','听着像一本连环画。']),
    line(['布布','一二，跑完有多久摆姿势？','合影只有'+PHOTO+'秒哦。','那我先把笑容准备好。']),
    line(['一二','布布，今天这场跑几分钟？','跑操'+ROUND/60+'分钟，热身另算。','那我把两段分开记。']),
    line(['布布','咱俩能把整场跑操画成钟吗？','分针才走'+ROUND/60+'小格呢。','那我得画个大钟。']),
    line(['一二','我想把跑道画在明信片上。','那可得写上'+venue+'。','落款就画一白一棕。']),
  ];
  if(count){
    const same=state=>state.players.length===count;
    result.unshift(
      line(['一二','布布，咱们的队友都在吗？',count+'位队友都在呢，陪跑熊另算。','我差点把自己也数上。'],same),
      line(['布布','一二，咱们有几位跑搭子？','算上场的观众，一共'+count+'位。','熊掌印可比名字多呀。'],same)
    );
  }
  if(g.lobby){
    const remaining=Math.ceil(g.lobby.remaining);
    result.push(
      line(['一二','布布，刚才你瞄了眼表？','嗯，那会儿离开跑还剩'+remaining+'秒。','我还以为你在数拍子。']),
      line(['布布','热身有多长来着？',WARMUP+'秒，正好半分钟。','刚够把耳朵也热一热。']),
      line(['一二','咱们什么时候出发呀？','倒计时一到就开跑啦。','怪不得小脚已经准备好了。'])
    );
  }else{
    const elapsed=Math.floor(g.elapsed),left=Math.ceil(ROUND-g.elapsed);
    const complete=laps(g),speed=g.host.pace;
    const samePace=state=>state.host.pace===speed;
    result.push(
      line(['布布','一二，刚才你数到第几圈？','我看表时是第'+(complete+1)+'圈。','我数着数着就数起脚步了。']),
      line(['一二','布布，刚才离合影还有多久？','我瞄到的是'+left+'秒。','那我先想想摆什么姿势。']),
      line(['布布','一二，刚看的跑表记住没？','我看时已经跑了'+elapsed+'秒。','我记得最清楚的是出发那声哨。']),
      line(['一二','布布，咱俩现在什么步速？',pace[speed]+'，我把节拍记在心里啦。','我靠两只耳朵打拍子。'],samePace),
      line(['布布','要照这个步速跑一整圈呢？','大约'+Math.round(LAP/(g.paceFactor??1))+'秒吧。','比我心算得还快。'],samePace),
      line(['一二','布布，刚才那格倒计时呢？','读到'+left+'秒，我就眨了下眼。','再睁开又少了一点吧。']),
      line(['布布','咱俩离出发那会儿多久了？','刚看了一眼，跑了'+elapsed+'秒。','我还觉得才迈开腿呢。']),
      line(['一二','布布，常速一圈得多久呀？','差不多'+LAP+'秒，换步速就不一样。','我差点用脚印来算。']),
      line(['布布','倒计时跑完，咱俩去哪儿？','跑满'+ROUND/60+'分钟就去合影。','那我得留点力气笑。'])
    );
    if(complete>0){
      result.push(
        line(['一二','布布，你的圈数怎么记的？','刚才数完'+complete+'整圈，我在心里画圈。','那你心里有一串泡泡啦。']),
        line(['布布','一二，起跑线绕回来几回啦？','我数到'+complete+'回啦。','小脚丫比我记得清楚。'])
      );
    }
    if(elapsed>=ROUND/2)result.push(line(['布布','跑操时间过半没有呀？','早过半啦，后半程也在跑。','难怪合影越来越近了。']));
    if(left<=60)result.push(line(['一二','布布，还能跑满一分钟吗？','已经到最后一分钟啦。','我还挺舍不得这条跑道的。']));
    if(g.leader)result.push(line(['一二','布布，咱俩前头是谁呀？','是带队的小熊，跑在最前头。','我能跟着它认路啦。'],state=>!!state.leader));
    if(g.yiMate)result.push(line(['布布','一二，你的爪子怎么腾不开？','有位队友跟我牵着手呀。','那我用耳朵跟你打招呼。'],state=>!!state.yiMate));
    if(g.buMate)result.push(line(['一二','布布，谁在你身边呀？','有位队友跟我手牵手呢。','转弯的时候可别挠痒痒。'],state=>!!state.buMate));
    if(g.jumpsThisRound){
      const n=g.jumpsThisRound;
      result.push(line(['布布','这场起跳几回了呀？','我记了'+n+'次，热身那会儿另算。','还是你记性好。'],state=>state.jumpsThisRound===n));
    }
  }
  // A few quieter dialogues about this specific part of the routine keep
  // the bears from reading numbers aloud on every exchange.
  return result.concat(placeDuets[g.lobby?'warm':'race'].map(script=>line(script)));
}

const events={
  join:[
    ['一二','布布，咱们是不是多了位队友？','对呀，刚有新队友来啦。','那合影又要热闹一点了。'],
    ['布布','一二，队员表刚才变长了。','多了一位小伙伴嘛。','我的圆耳朵都想打个招呼。'],
    ['一二','新来的小熊跟咱们同一场呀？','嗯，刚排进咱们这队。','真想看看这场的大合照。'],
    ['布布','一二，队伍里有新面孔啦。','我也注意到了，多了个跑搭子。','那我笑起来要再甜一点。'],
  ],
  jump:[
    ['布布','一二，刚才那一跳看见没？','看见啦，像颗小弹珠。','我觉得像颗蹦起来的汤圆。'],
    ['一二','布布，刚才有只熊离地啦！','轻轻一跳，影子没跟上。','影子有点黏地板呢。'],
    ['布布','刚才那一跳算飞吗？','算一小段，没到云朵那么高。','先从一脚丫高练起。'],
    ['布布','刚才那只小熊蹦得真轻巧。','布布，给这招起个名字吧？','那就叫小熊出锅。'],
  ],
  heart:[['一二','布布，刚才队友又打卡啦。','会多出一只小熊吗？','不会呀，还是原来那一只。']],
  cheerYi:[['布布','一二，刚才有人给你加油啦！','心里一下子暖呼呼的。','耳朵也跟着暖啦？']],
  cheerBu:[['一二','布布，刚才那声加油是给你的。','怪不得我心里咚了一下。','我还以为是鼓点呢。']],
  found:[['布布','一二，刚才的图标被找到了。','这回眼力真好呀！','比我找零食还快。']],
  vote:[],
  emperor:[['布布','一二，队伍里怎么多了顶轿子？','有位队友坐着轿子呢。','这下小脚丫能歇一歇啦。']],
  tycoon:[['一二','布布，跑车也来跑操啦？','有位队友开着跑车呢。','它可没有两只小短腿。']],
  hug:[['布布','一二，刚才的公主抱好稳呀。','两只熊只用一双脚跑。','另外一双负责晃呀晃。']],
  candy:[['一二','布布，刚有只小熊变大啦。','要照相得往后站站吧。','不然相框只剩两只耳朵啦。']],
  love:[['布布','一二，刚才有队友来领跑啦。','我跟着前排的节拍走。','我跟着你的节拍走。']],
  swan:[['布布','一二，你刚牵上谁的手啦？','是队友呀，正好搭个伴。','那我走在旁边陪你。']],
  flowers:[['一二','布布，刚才你也有伴啦。','嗯，和队友牵手啦。','拐弯也不怕走散了。']],
};

const nongift=new Set(['jump','cheerYi','cheerBu','found','vote']);
const roles={love:'leader',swan:'yiMate',flowers:'buMate'};
const motionAt=g=>g.lobby?.time??g.elapsed;
export function trackEvent(g,kind){
  if(!Object.hasOwn(events,kind))return;
  const gift=!nongift.has(kind);
  if(gift&&(!g.host.gifts||!g.players.length))return;
  if(g.lobby && gift && !['join','heart'].includes(kind))return;
  if(kind==='jump'&&!(g.lobby?.hop||g.jump))return;
  if(kind==='vote'&&!(g.host.recent[0]?.decision?.total>0))return;
  const at=kind==='vote'?POLL_AT+POLL_FOR:motionAt(g);
  const wall=performance.now(),count=g.players.length;
  const active=['emperor','tycoon','hug'].includes(kind)?g.effects.find(e=>e.kind===kind&&e.at<=g.now&&g.now<e.until):null;
  const valid=(state,continuing=false)=>{
    const age=motionAt(state)-at;
    // A question already heard can finish its exchange on slower local
    // voices. No new topic may start on an event older than 16 seconds.
    const ttl=continuing?30:16;
    if(age<0||age>=ttl||performance.now()-wall>=ttl*1000)return false;
    if(gift&&(!state.host.gifts||state.players.length!==count))return false;
    if(roles[kind])return !!state[roles[kind]];
    if(kind==='candy')return state.players.some(p=>p.giant>state.now);
    if(['emperor','tycoon','hug'].includes(kind))return !!active&&state.effects.includes(active)&&state.now<active.until;
    return true;
  };
  if(!valid(g))return;
  const scripts=kind==='vote'?[['一二','布布，刚才的步速票数完了？','数完啦，接下来是'+pace[g.host.pace]+'。','好，耳朵跟着拍子晃。']]:events[kind];
  return {scripts,valid};
}
