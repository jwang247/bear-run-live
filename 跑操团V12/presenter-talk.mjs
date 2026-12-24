import {RACE_LAPS, WARMUP, PHOTO, raceRemaining} from './gameplay/game.mjs';
import {raceUpdate} from './duet-live.mjs';
import {venueFor} from './gameplay/venues.mjs';

// Keep the speaking order explicit. A bear may open the exchange or get
// the last laugh, and a presenter can address both bears in the same scene.
const coach=text=>['主持人',text];
const yi=text=>['一二',text];
const bu=text=>['布布',text];
function talk(...lines){
  const speakers=lines.map(([name])=>name);
  return {speakers,script:[speakers[0],...lines.map(([,text])=>text)]};
}

const warm=[
  talk(coach('一二，热身怎么只动了半边？'),yi('另一边在等布布。'),coach('好家伙，热个身都得成双成对。')),
  talk(bu('教练，我可以提前出发吗？'),coach('布布，你先把两只脚商量好。'),yi('一只想跑，一只想睡。')),
  talk(coach('布布，起跑线这儿可没门铃。'),bu('我在等一声叮咚。'),coach('你等的是微波炉里的早饭吧。')),
  talk(yi('教练，我把开场白练熟啦！'),coach('来，一二，先给布布听听。'),yi('布布，快醒醒！'),bu('这句我天天听。')),
  talk(coach('布布，给热身这段配个音吧。'),bu('咔嚓，咔嚓。'),yi('怎么像在嚼饼干？'),coach('我猜他连伴奏都吃完了。')),
  talk(coach('一二，你俩热身还带分工呢？'),yi('我负责把爪子搓热。'),bu('我负责把手伸过去。')),
  talk(yi('离开跑还要等好久吗？'),coach('热身一共'+WARMUP+'秒，够你扎两个小辫。'),yi('那我先借点头发。')),
  talk(coach('布布，你起跑前都想什么呢？'),bu('终点在哪儿。'),coach('我猜你下一句是食堂在哪儿。'),bu('这回想的是合影站哪儿。')),
];

const race=[
  talk(coach('一二，给这串脚步声起个歌名吧。'),yi('小雨点搬家。'),bu('我那段叫打雷。'),coach('行，这张唱片就叫局部有雨。')),
  talk(yi('教练，布布又在拐弯时偷笑。'),coach('布布，说说你把弯道看成什么了？'),bu('一片切好的西瓜。')),
  talk(coach('布布，你的影子怎么一直跟着你？'),bu('它也想参加合影。'),coach('行，那我给它在脚边留个位置。')),
  talk(bu('教练，我想借一朵云。'),coach('布布，你想坐在云上歇歇脚？'),bu('我想给一二遮遮太阳。')),
  talk(coach('一二，我发现你有个绝招。'),yi('是转弯特别快吗？'),coach('边跑边跟布布聊天，一句都没落下。')),
  talk(yi('教练，跑道会不会绕晕呀？'),coach('跑道没动啊，一直是你俩在转。'),bu('那我放心了，我没白跑。')),
  talk(coach('布布，你说一步能走多远？'),bu('从左脚到右脚。'),coach('这个答案，一二能挑出毛病吗？'),yi('等他两只脚一起跳就知道啦。')),
  talk(coach('一二，你俩要是跑进漫画里呢？'),yi('脚底下得画两道风。'),coach('布布那边还得加个对话框。'),bu('留大点，我话多。')),
  talk(bu('教练，我打算跟昨天的我比赛。'),coach('不错，那今天谁负责发令？'),bu('明天的我。'),yi('那得等到明天才能开跑！')),
  talk(coach('一二，跑着跑着想打喷嚏怎么办？'),yi('我拿胳膊挡一下。'),coach('嗯，顺便给布布打个转弯灯。')),
  talk(coach('布布，鞋底装弹簧这主意先放放。'),bu('怕我蹦得太高呀？'),coach('主要怕合影里只拍到你的脚。')),
  talk(yi('教练，我们能不能跑慢半拍？'),coach('怎么，想给耳朵放个小假？'),yi('想把布布的笑话听完。'),bu('我还没想好结尾。')),
  talk(coach('一二，你打算怎么庆祝跑完这场？'),yi('给自己盖个小红章。'),coach('布布的奖状留给我写。'),bu('我要一张能折飞机的。')),
  talk(bu('教练，我想练一招隐身跑。'),coach('布布，你打算怎么藏起脚步声？'),yi('也得先藏好那对耳朵。')),
  talk(coach('布布，跑道上的白线像什么？'),bu('像没挤直的奶油。'),coach('那一二就是负责裱花的小师傅。'),yi('先让我找找花嘴。')),
  talk(yi('我想拍张耳朵飞起来的照片。'),coach('一二，合影时咱们喊个特别的口令。'),yi('比如呢？'),coach('布布，快看身后有只小飞熊！')),
  talk(coach('一二，如果跑道是根毛线呢？'),yi('绕一圈就织一圈。'),bu('能织条多长的围巾呀？'),coach('反正够把你俩裹成一个毛线球。')),
  talk(coach('布布，脚步声这么整齐有诀窍吗？'),bu('我跟着一二跑。'),coach('一二，你又是跟着谁呢？'),yi('我也跟着他呀！')),
  talk(yi('教练，能不能借我一块秒表？'),coach('一二，你想测测自己跑得多快？'),yi('我想测布布能安静几秒。'),bu('现在开始吗？')),
  talk(coach('布布，咱们给弯道取个小名吧。'),bu('回头见。'),coach('还真贴切，绕一圈又见面了。')),
  talk(coach('一二，跑累了会想起什么？'),yi('回家路上那把长椅。'),coach('专门等你歇脚的那把？'),yi('嗯，坐下刚好能看晚霞。')),
  talk(bu('教练，我有个省力的办法。'),coach('你可别又打算让跑道自己转。'),bu('那我再想一个。')),
  talk(coach('布布，你最喜欢跑操的哪一段？'),bu('跑完拍照那一段。'),coach('我猜你一听茄子还会想起别的菜。')),
  talk(yi('跑着跑着，我想给风写封信。'),coach('一二，这封信打算寄到哪儿去？'),yi('交给风自己送呀。')),
];

const life=[
  talk(coach('布布，你说的那本厚书读到哪儿了？'),bu('已经翻到最后一页啦！'),coach('那你倒是说说开头。'),bu('我从后面翻的。')),
  talk(yi('教练，我准备养一盆仙人掌。'),coach('那可别让布布给它梳头。'),bu('我有把小叉子。')),
  talk(coach('一二，你的秘密基地有暗号吗？'),yi('得敲三下门。'),coach('那我敲两下会怎么样？'),yi('布布会在里面补一下。')),
  talk(bu('教练，我学会叠被子了。'),coach('真有进步，四个角都对上了？'),bu('对上了，我还在里面。')),
  talk(coach('一二，你的画怎么只画了半个月亮？'),yi('剩下的留给明天。'),coach('行，我给你留半盒黄色蜡笔。')),
  talk(yi('教练，布布说他会变魔术。'),coach('我猜是那招饼干消失术。'),bu('还会变出一桌子碎屑呢。')),
  talk(coach('布布，听说你给小鱼讲睡前故事？'),bu('可它总是睁着眼睛。'),coach('小鱼没法眨眼，先让自己睡吧。')),
  talk(yi('教练，我发明了一个新枕头。'),coach('一二，这次又塞了什么进去？'),yi('写满好梦的小纸条。')),
  talk(coach('一二，借我一张会唱歌的贺卡吧。'),yi('我只会画小熊呀。'),coach('没关系，打开的时候让布布在旁边唱。'),bu('我得先练练。')),
  talk(bu('教练，我给书包减了点重量。'),coach('你把哪本书落在家里了？'),bu('书都在，我把午饭吃了。')),
  talk(coach('布布，你的储蓄罐有点沉啊。'),bu('攒了好多愿望。'),yi('每个愿望还压了颗小石头。'),coach('怪不得，愿望还挺有分量。')),
  talk(yi('教练，我想开个修伞铺。'),coach('你打算怎么试试修好的伞呢？'),yi('让布布拿着。'),bu('你先把水壶放下。')),
];

const places={
  tulip:talk(coach('一二，郁金香要是去上学呢？'),yi('一定坐最后一排。'),coach('是怕挡住前面的小花吗？'),yi('它总想伸头看窗外。')),
  beach:talk(bu('教练，海浪来来回回忙什么呢？'),coach('布布，可能在帮沙滩擦黑板。'),yi('那我得赶快把画记下来。')),
  snow:talk(coach('布布，雪人能不能和你一起跑？'),bu('它还没找到鞋。'),coach('那我先给它找一双滑雪板。')),
  xmas:talk(yi('教练，圣诞树上少点什么。'),coach('一二，你又想挂一对小熊耳朵了？'),bu('我可以借它戴一会儿。')),
};

// These exchanges can only follow an event that trackEvent validated.
// They inherit its lifetime and checks for the original round and effect.
const moments={
  jump:talk(bu('教练，刚才那一跳能算飞吗？'),coach('离地算起飞，落地就算到站。'),yi('这趟航班真短。')),
  join:talk(coach('布布，刚才队伍里多了个跑搭子。'),bu('我的欢迎词还没写好。'),coach('那就先送个大大的笑脸吧。')),
  found:talk(yi('教练，刚才的图标被找出来啦！'),coach('这眼力，比布布找零食还快。'),bu('下回我要跟着学。')),
  cheerYi:talk(coach('一二，刚才那声加油听见啦？'),yi('我把它装进口袋了。'),coach('好，等拐弯的时候再拿出来用。')),
  cheerBu:talk(coach('布布，刚才那声加油是给你的。'),bu('怪不得脚底下轻飘飘的。'),yi('耳朵也飘起来了。')),
  emperor:talk(bu('教练，金龙在给谁开路呀？'),coach('皇帝降临，龙轿带着全队冲呢。'),yi('我得扶好头上的小帽子！')),
  tycoon:talk(coach('布布，星耀超跑刚开上跑道啦。'),bu('车轮子也算步数吗？'),coach('车轮不算，全队加速可算数。')),
  magic:talk(yi('教练，刚才谁在跑道上摆造型呀？'),coach('这招叫美熊计，对手看呆就忘了跑。'),bu('还好我记得迈腿！')),
};

export function presenterTalks(g,kind,event){
  if(kind==='event')return moments[event]?[moments[event]]:[];
  if(kind==='life')return life;
  const place=venueFor(g.venue).name;
  const course=[
    talk(yi('教练，合影背面写什么好呢？'),coach('就写'+place+'，第'+g.round+'场。'),bu('我来按个爪印。')),
    talk(coach('一二，合影那'+PHOTO+'秒你准备怎么用？'),yi('前一半摆好姿势。'),coach('那后一半呢？'),yi('拉住想做鬼脸的布布。')),
    talk(coach('布布，今天比赛一共'+RACE_LAPS+'圈。'),bu('能唱几首歌呀？'),coach('要看你把最后一个音拖多长喽。')),
    g.trackShape==='square'?
      talk(coach('一二，方形跑道的四个角留给你了。'),yi('我想给它们各画一扇窗。'),bu('那我负责画屋顶。')):
      talk(coach('布布，椭圆跑道像不像一面镜子？'),bu('我得站多远才能照全呀？'),yi('先去问问月亮吧。')),
    places[g.venue],
  ].filter(Boolean);
  if(g.lobby)return warm.concat(course);
  const secondsLeft=Math.ceil(raceRemaining(g)-1e-8);
  const lap=Math.min(RACE_LAPS,Math.floor(g.distance+1e-8)+1);
  course.push(
    talk(coach('一二，我刚瞄了一眼，前排到第'+lap+'圈了。'),yi('我也在帮忙数呢。'),coach('那我就放心把计数的活交给你了。')),
    talk(bu('教练，我还有多久练习微笑？'),coach('我看表那会儿，预计离合影还有'+secondsLeft+'秒。'),bu('够我试好多种笑法了。')),
    talk(coach('布布，这一路你怎么记节拍的？'),bu('我心里有个小鼓手。'),coach('那就请他也照顾一下一二。'))
  );
  const update=raceUpdate(g);
  if(update){
    const ahead=update.lead==='yi',trailing=ahead?bu:yi;
    const exchange=update.section==='last'?
      talk(coach('最后一圈，先过线的队伍就赢啦！'),bu('那我的庆祝动作先藏起来。'),yi('等过线了咱们一块儿跳。')):
      update.section==='sprint'?
      talk(coach('前排进入冲刺阶段啦！'),yi('布布，你怎么捏着耳朵呀？'),bu('我要把风声听清楚。')):
      talk(coach('刚看了一眼，'+(ahead?'一二':'布布')+'领先约'+update.meters+'米。'),
        trailing('还有机会追上吗？'),coach('当然，冲线之前都有机会。'));
    course.push({...exchange,valid:update.valid,milestone:true});
  }
  if(g.distance>=RACE_LAPS/2)course.push(
    talk(yi('教练，咱们过半程了吗？'),coach('前排过半程啦，最难的起步也过去啦。'),bu('我觉得最难的是起床。')));
  if(secondsLeft<=60)course.push(
    talk(coach('一二，跑进最后一分钟啦。'),yi('我得先把笑容找出来。'),coach('看一眼布布，保准你憋不住笑。')));
  return race.concat(course);
}

// Prefer a longer part for a speaker who has fallen behind. Only use this
// to choose between fresh, coherent scripts. Playback time is measured by
// the audio player, never by counting these turns.
export function preferSpeakers(items,share,roles){
  const gap=roles?.['一二']-roles?.['布布'];
  const bear=gap>0?'布布':'一二';
  if(Math.abs(gap)>.02){
    const withBear=items.filter(item=>item.speakers.includes(bear));
    if(withBear.length)items=withBear;
    const pairs=items.filter(item=>!item.speakers.includes(bear==='一二'?'布布':'一二'));
    if(pairs.length)items=pairs;
  }
  const leading=share<.475;
  const matches=items.filter(item=>(item.speakers.filter(name=>name==='主持人').length>1)===leading);
  return matches.length?matches:items;
}
