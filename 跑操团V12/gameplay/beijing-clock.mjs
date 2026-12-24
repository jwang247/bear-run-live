// Keep wall time independent of the cached scenery and the simulation clock.
const beijing=new Intl.DateTimeFormat('zh-CN',{
  timeZone:'Asia/Shanghai',hourCycle:'h23',numberingSystem:'latn',
  hour:'2-digit',minute:'2-digit',second:'2-digit'
});
let lastSecond,wallText;
export function clockInBeijing(ms=Date.now()){
  const second=Math.floor(ms/1000);
  if(second!==lastSecond){
    wallText=beijing.format(ms);
    lastSecond=second;
  }
  return wallText;
}

const digits='零一二三四五六七八九';
function number(n){
  if(n<10)return digits[n];
  return (n<20?'':digits[Math.floor(n/10)])+'十'+(n%10?digits[n%10]:'');
}

export function welcomeAt(ms){
  const [hour,minute]=clockInBeijing(ms).split(':').map(Number);
  const period=hour<5?'凌晨':hour<9?'早上':hour<11?'上午':hour<13?'中午':hour<18?'下午':'晚上';
  const h=hour>12?hour-12:hour;
  const hourText=h===2?'两':number(h);
  const minuteText=minute===0?'整':(minute<10?'零':'')+number(minute)+'分';
  return '现在是'+period+hourText+'点'+minuteText+'，欢迎大家来到一二布布小操场！';
}
