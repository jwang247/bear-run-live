// Shared vocabulary for the reader, simulation, desk and canvas.
export const venues = Object.freeze([
  {key:'tulip',short:'郁金香',name:'郁金香校园',sky:'sun',ink:'#9f3542',tint:'#ffe1d4',lanes:['#de785d','#fa9d74','#f99374','#e68161']},
  {key:'xmas',short:'圣诞',name:'圣诞操场',sky:'snow',ink:'#8c2833',tint:'#fce8b9',lanes:['#ab4149','#de6761','#d75c59','#b33e50']},
  {key:'beach',short:'海边',name:'海边操场',sky:'sun',ink:'#005e72',tint:'#c9f3ee',lanes:['#279cac','#60c7cc','#5ec0c9','#2ca8bd']},
  {key:'snow',short:'雪地',name:'雪地操场',sky:'snow',ink:'#404c92',tint:'#e0e9ff',lanes:['#6a84be','#9dbcec','#90ade2','#718ed0']},
].map(Object.freeze));
const words=new Map(venues.flatMap(v=>[[v.short,v.key],[v.name,v.key]]));
export const venueChoice=text=>words.get(text);
export const venueFor=key=>venues.find(v=>v.key===key)??venues[0];

// Draw once at the start line. Starting the race must keep this course.
export function nextVenue(last,random=Math.random){
  const pool=venues.filter(v=>v.key!==last);
  return pool[Math.floor(random()*pool.length)].key;
}
