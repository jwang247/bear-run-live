// A failed EventSource can become permanently CLOSED. Keep exactly one reader
// and one outstanding retry, including when the local server is restarted.
export function connectFrames(receive, lost, {open=()=>new EventSource('/events'),
    schedule=setTimeout, cancel=clearTimeout}={}){
  let source, timer, delay=400, misses=0;
  function retry(){
    if(!source)return;
    source.onmessage=source.onerror=null;
    source.close();
    source=null;
    timer=schedule(connect,delay);
    delay=Math.min(5000,delay*2);
    lost();
  }
  function connect(){
    misses=0;
    const current=source=open();
    current.onmessage=event=>{
      if(current!==source)return;
      delay=400;
      misses=0;
      receive(event);
    };
    current.onerror=()=>{if(current===source)retry();};
  }
  connect();
  return {
    // Two checks leave room for a delayed tab to drain pending frames.
    check(limit=2){
      if(!source)return;
      if(++misses>=limit)retry();
    },
    close(){
      cancel(timer);
      source?.close();
      source=null;
    }
  };
}
