// Only an approved sentence and predefined topic keys reach the scheduler.
// Matching happens here, without saving the viewer's words.
import {topics, speechText} from './companion.mjs';
import {replyOptions} from './reply-options.mjs';
import {Variety} from './variety.mjs';
import {extras} from './track-questions.mjs';
import {isConversationTopic} from './intents.mjs';

const detail={
  unmatched:['这句没听懂，换个说法试试？','这道题有点难，小熊还不会答。','这句我没弄明白呀。','这句我拿不准，先不乱猜啦。'],
  yiCute:['一二的脸颊，像不像两颗小桃子？','你也注意到一二的小圆耳朵啦！','这一声夸奖，一二要收藏起来啦！'],
  buCute:['布布的小圆脸，是不是很像奶茶团子？','嘘，布布被夸得快把耳朵藏起来啦！','布布最得意的可就是这双小短腿。'],
  finishedRun:['刚跑完呀，最喜欢路上哪一段？','刚跑完的你，和小熊一起慢慢走两步吧。'],
  overtime:['加班辛苦了，先松松肩膀吧。','忙到现在啦，留点时间给自己歇一歇。','加班已经够累啦，跑圈交给小熊吧！'],
  afterWork:['下班啦！今天回家路上想听什么歌？','收工就把烦心事留在起跑线外面吧。','下班后最舒服的，是不是换上拖鞋？'],
  yiCheer:['一二收到啦，左脚右脚，一二一！','这一声是给一二的，布布别抢啦！'],
  buCheer:['布布听见啦，挺起小肚子继续跑！','给布布的加油声，隔着跑道都听得见！']
};
const cards=new Map(extras.map(([key,,lines])=>[key,lines]));
for(const [key,lines] of Object.entries(detail))cards.set(key,lines);
for(const [topic,[,line]] of Object.entries(topics)){
  if(!isConversationTopic(topic))continue;
  const options=[...new Set([line,...replyOptions({topic})])].filter(t=>speechText(t)&&t.length<=28);
  if(options.length)cards.set(topic,options);
}
const approved=new Set([...cards.values()].flat().filter(speechText));
export const approvedTalk=line=>approved.has(line);

// For a direct host response, keep the same topic and avoid questions or
// accidentally giving the presenter a bear's first-person line.
const bearOrQuestion=/？|我的?(?:小|两只|这双)?(?:熊掌|小熊|耳朵|爪子)|我是(?:一二|布布|小熊)/u;
export function presenterAnswer(line){
  if(!bearOrQuestion.test(line))return line;
  for(const options of cards.values()){
    if(options.includes(line))return options.find(t=>speechText(t)&&!bearOrQuestion.test(t));
  }
}

export function talkKey(topic,text){
  if(topic==='running' && /刚跑完|刚跑了/.test(text))return 'finishedRun';
  if(topic==='windingDown'){
    if(text.includes('加班'))return 'overtime';
    if(text.includes('下班'))return 'afterWork';
  }
  if(topic==='cute'||topic==='cheer'){
    const yi=/一二|白熊/.test(text),bu=/布布|棕熊/.test(text);
    if(yi!==bu)return (yi?'yi':'bu')+(topic==='cute'?'Cute':'Cheer');
  }
  return topic;
}

// Per stage, never per viewer. Only shuffled phrase indices are stored.
const positions=new WeakMap();
export function nextTalk(game,key){
  const list=cards.get(key);
  if(!list?.length)return;
  let deck=positions.get(game);
  if(!deck){deck=new Variety();positions.set(game,deck);}
  return list[deck.index(key,list.length)];
}
