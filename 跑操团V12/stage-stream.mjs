// A failed EventSource can become permanently CLOSED. Keep exactly one reader
// and one outstanding retry, including when the local server is restarted.
export function connectFrames(receive, lost, {open=()=>new EventSource('/events'),
    schedule=setTimeout, cancel=clearTimeout}={}){
  let source, timer, delay=400, stalled=false;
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
    stalled=false;
    const current=source=open();
    current.onmessage=event=>{
      if(current!==source)return;
      delay=400;
      stalled=false;
      receive(event);
    };
    current.onerror=()=>{if(current===source)retry();};
  }
  connect();
  return {
    // Two checks leave room for a delayed tab to drain pending frames.
    check(){
      if(!source)return;
      if(stalled)retry();
      else stalled=true;
    },
    close(){
      cancel(timer);
      source?.close();
      source=null;
    }
  };
}
