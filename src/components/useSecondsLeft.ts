import {useEffect,useState} from "react";

// Display only. Server-side deadlines and settlement keep running in hidden tabs.
export function useSecondsLeft(deadline:number,now:()=>number=Date.now){
  const [time,setTime]=useState(now);
  useEffect(()=>{
    const page=typeof document==="undefined"?undefined:document;
    let handle:ReturnType<typeof setTimeout>;
    function tick(){
      clearTimeout(handle);
      if(page?.hidden)return;
      const current=now(),ms=deadline-current;
      setTime(current);
      if(ms>0)handle=setTimeout(tick,Math.max(12,ms-(Math.ceil(ms/1000)-1)*1000+3));
    }
    tick();
    page?.addEventListener?.("visibilitychange",tick);
    return ()=>{clearTimeout(handle);page?.removeEventListener?.("visibilitychange",tick)};
  },[deadline,now]);
  return Math.max(0,Math.ceil((deadline-time)/1000));
}
