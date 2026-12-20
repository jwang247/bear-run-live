// Only scripted or approved model lines enter this memory. Gift history
// contains indices, never a viewer name, identifier or rendered thank-you.
const normalize=text=>text.normalize('NFKC').replace(/[^\p{L}\p{N}]/gu,'')
  .replace(/[啊呀哇啦呢哦咯哈嘛喽哟吧]+$/u,'');
function similar(a,b){
  if(a===b)return true;
  if(Math.min(a.length,b.length)<6)return false;
  const pairs=s=>new Set(Array.from(s.slice(1),(_,i)=>s.slice(i,i+2)));
  const left=pairs(a),right=pairs(b);
  let overlap=0;
  for(const pair of left)if(right.has(pair))overlap++;
  return 2*overlap/(left.size+right.size)>=.72;
}

export class Variety {
  constructor(now=Date.now,random=Math.random){
    this.now=now;
    this.random=random;
    this.words=[];
    this.bags=new Map();
  }
  // A shuffled deck per purpose. Omit the last used card at a reshuffle.
  index(key,size,first=0){
    let deck=this.bags.get(key);
    if(!deck || deck.size!==size){
      deck={size,remaining:[],last:null};
      this.bags.set(key,deck);
    }
    if(!deck.remaining.length){
      const cards=Array.from({length:size},(_,i)=>i);
      for(let n=cards.length-1;n>0;n--){
        const k=Math.floor(this.random()*(n+1));
        [cards[n],cards[k]]=[cards[k],cards[n]];
      }
      const top=cards.length-1;
      const next=deck.last===null?cards.indexOf(first):
        size>1 && cards[top]===deck.last ? 0 : top;
      if(next>=0)[cards[top],cards[next]]=[cards[next],cards[top]];
      deck.remaining=cards;
    }
    return deck.last=deck.remaining.pop();
  }
  seen(text){
    const key=normalize(text),now=this.now();
    return this.words.some(w=>now-w.at<600000 && similar(w.key,key));
  }
  note(text){
    this.words.push({key:normalize(text),at:this.now()});
    if(this.words.length>128)this.words.shift();
  }
  choose(key,choices){
    const unique=[...new Set(choices.filter(Boolean))];
    if(!unique.length)return null;
    for(let i=0;i<unique.length;i++){
      const text=unique[this.index(key,unique.length)];
      if(!this.seen(text))return text;
    }
    // Crossing a reshuffle in the middle of a search can visit a card
    // twice. Check the rest before giving up on a factual answer.
    return unique.find(text=>!this.seen(text))??null;
  }
}
