import {venues} from './gameplay/venues.mjs';
import {ROUND,PHOTO,LAP,WARMUP} from './gameplay/game.mjs';

// Only fixed scene descriptions and topic flags are passed to the model.
// The vote result, clocks, counters and chosen lines always stay local.
const places=new Map(venues.map(v=>[v.key,v.name]));
const details={
  tulip:'校园钟楼、风车、郁金香花床、彩旗',
  xmas:'夜色中的星灯、圣诞树、亮着暖灯的木屋、礼物盒',
  beach:'海浪、帆船、棕榈树、遮阳伞',
  snow:'雪山、缆车、松林、雪人、冰屋',
};
export const isVenue=key=>places.has(key);
export const venuePrompt=key=>isVenue(key)?places.get(key)+'，画面里有'+details[key]:'';

const scripts={
  tulip:{
    scene:[
      '钟楼底下这一片，都是郁金香呀！',
      '一排小彩旗，像不像晾着的小手帕？',
      '要给风车配个音，我选呼噜噜！',
      '花瓣像小杯子，能装几滴水呢？',
      '从钟楼看到花床，眼睛都忙不过来啦。',
      '你看风车的叶片，像不像摊开的小熊掌？',
      '小耳朵排成行，跟郁金香好像呀。',
      '要画这所学校，我想先画钟楼。',
    ],
    running:'你们学校的操场边，也有一座钟楼吗？',
    frontRow:'在前排，会先瞧见风车还是花床呢？',
    backRow:'队尾望过去，小耳朵跟彩旗一样齐吗？',
    music:'我给风车打拍子，呼啦，哒哒！',
    relax:'盯着一朵郁金香发会儿呆也挺好。',
    greet:'嗨！欢迎来郁金香校园看小熊。',
    skyRain:'雨天选好啦，花瓣能接住几滴雨呢？',
    skySun:'晴天当选啦，看看花床里的郁金香！',
    skySnow:'校园飘雪啦，小彩旗会戴白帽子吗？',
    close:'快拍合影啦，我要笑得像朵郁金香！',
  },
  xmas:{
    scene:[
      '木屋窗子暖黄暖黄的，像块小饼干。',
      '星灯跟小耳朵，谁看起来更圆呀？',
      '这棵圣诞树，得几只熊才能抱住呀？',
      '看到木屋里的光，我就想喝热可可。',
      '圣诞树旁的盒子，能装下我这双脚吗？',
      '给星灯配个声音吧，叮叮，叮！',
      '圣诞树尖尖的，像顶小帽子。',
      '这片夜色里，我最喜欢窗子那点暖光。',
    ],
    running:'要是夜跑，你喜欢看星灯还是小木屋？',
    frontRow:'从队首看圣诞树，会不会特别高呀？',
    backRow:'从后排看，前面的小耳朵像一串星灯吗？',
    music:'这段节拍像不像给星灯配的小铃声？',
    relax:'看看木屋那盏暖灯，慢慢松口气。',
    greet:'你好呀，来看看圣诞树上的星灯！',
    skyRain:'雨天当选，雨点和星灯都亮晶晶的。',
    skySun:'晴天选中啦，夜空里的星灯真好看！',
    skySnow:'小雪花和圣诞树，放在一起真合适！',
    close:'快合影了，我想摆个星星的姿势！',
  },
  beach:{
    scene:[
      '瞧海上的帆，像不像折起来的纸角？',
      '一排浪花，一排小脚丫，谁更整齐？',
      '海风要是吹过来，我先护住小耳朵。',
      '棕榈树的叶子，好像一把大扇子。',
      '我想给那把遮阳伞取名叫小蘑菇。',
      '海浪画曲线，咱们跑个大圆圈。',
      '要是乘上那艘帆船，你想坐哪边？',
      '我来学一声海浪，哗啦，哗啦！',
    ],
    running:'你在海边跑过步吗？我喜欢看浪花。',
    frontRow:'在最前面，海风会先摸到你的耳朵吗？',
    backRow:'从后排看，队伍转弯像不像一朵浪花？',
    music:'海浪哗啦啦，小脚哒哒哒，合拍吗？',
    relax:'看浪花一排排过来，心里也松快啦。',
    greet:'嗨，来海边操场看帆船啦！',
    skyRain:'海边下雨啦，哪边是雨点，哪边是浪花？',
    skySun:'海边放晴啦，多亏还有那把遮阳伞！',
    skySnow:'海边飘雪啦，这回浪花也有伴儿了。',
    close:'快拍照啦，笑起来要像浪花一样灿烂！',
  },
  snow:{
    scene:[
      '你看那座冰屋，像不像倒扣的小碗？',
      '雪山下面的缆车，看着跟小积木似的。',
      '雪人站得好稳，我得跟它学学。',
      '一棵松树一个尖，远看像一排铅笔。',
      '冰屋里要是有张床，会不会是冰做的？',
      '看见雪人，我就想给它织条围巾。',
      '要是坐上缆车，能看到整个跑道吗？',
      '雪山白白的，像撒了一层糖粉。',
    ],
    running:'你冬天跑完步，是手先暖还是耳朵先暖？',
    frontRow:'跑在队首，抬头能找到雪山边的缆车吗？',
    backRow:'从后排看，大家会不会排得像小松树？',
    music:'要给雪地配个音，我选咯吱咯吱！',
    relax:'看一会儿远处的雪山，眼睛也歇一歇。',
    greet:'你好呀，来雪地操场找找雪人吧！',
    skyRain:'雪地落雨啦，转弯时可得看着脚下！',
    skySun:'雪地放晴啦，白白的雪山好亮呀。',
    skySnow:'雪人又有雪花陪着啦，咱们捂好耳朵！',
    close:'快合影啦，学雪人站得直直的！',
  },
};

export function venueOptions(key,topic,phase){
  if(!isVenue(key))return [];
  const bank=scripts[key];
  if(topic==='scene'){
    if(phase==='end')return [bank.close,...bank.scene];
    return [...bank.scene];
  }
  return Object.hasOwn(bank,topic)?[bank[topic]]:[];
}

// A single middle-of-race aside, local only. An unknown shape stays silent.
export function venueFacts(fact){
  switch(fact){
    case 'duration':return [
      '每场跑操'+ROUND/60+'分钟，合影'+PHOTO+'秒，再回起跑线。',
      '跑满'+ROUND/60+'分钟拍合照，照片留'+PHOTO+'秒，之后回到起跑线。',
      '先跑'+ROUND/60+'分钟，再合影'+PHOTO+'秒，接着回起跑线集合。',
    ];
    case 'like':return [
      '点赞不会入队，小熊热身结束就开跑。',
      '点赞是给小熊加油，热身'+WARMUP+'秒就出发。',
      '不用凑点赞数，热身结束自动开跑。',
    ];
    case 'freePlay':return [
      '弹幕不能入队，跑操时能投天气票，也能发「小熊跳一下」。',
      '不入队也能玩，跑操时发「小熊跳一下」就行。',
      '跑操时发「下雪」可以投天气票，没入队也能投。',
    ];
    case 'napHelp':return [
      '小熊在操场上跟着队伍跑，没有打盹环节。',
      '跑累了可以发「累了」，让自己的小熊喝口水。',
    ];
    case 'haltHelp':return [
      '这场没有全体立正，跑完会停下来合影。',
      '跑操中途没有立正环节，结束后会拍照。',
    ];
    case 'lapDuration':return [
      '跑道绕一圈，大约要'+LAP+'秒。',
      '小熊每圈约'+LAP+'秒，跑完一圈又回到出发的位置。',
    ];
    case 'lapTotal':return [
      '跑满'+ROUND/60+'分钟就拍照，正常能跑完'+Math.floor(ROUND/LAP)+'整圈。',
      '一场按时间算，每圈大约'+LAP+'秒，总共跑'+ROUND/60+'分钟。',
    ];
    default:return [];
  }
}

// Remember only recent topic tags on this course, never audience text.
export class VenueMemory {
  sync(game){
    if(this.round===game.round && this.venue===game.venue)return;
    this.round=game.round;
    this.venue=game.venue;
    this.spoken=[];
  }
  note(game,topic){
    this.sync(game);
    this.spoken.push({topic,at:game.elapsed});
    if(this.spoken.length>8)this.spoken.shift();
  }
  repeated(game,topic){
    this.sync(game);
    return this.spoken.some(item=>item.topic===topic && game.elapsed-item.at<90);
  }
}
