import {useSyncExternalStore, type ReactNode} from "react";
import type {Countdown} from "@/lib/liveUpdate";
const idle=()=>()=>{};
export function useSeconds({timer,countdown}:{timer:number;countdown?:Countdown}){
  return useSyncExternalStore(countdown?.subscribe ?? idle, countdown?.read ?? (()=>timer), ()=>timer);
}
export function LiveCountdown({app,children}:{app:{timer:number;countdown?:Countdown};children:(n:number)=>ReactNode}){
  return <>{children(useSeconds(app))}</>;
}
