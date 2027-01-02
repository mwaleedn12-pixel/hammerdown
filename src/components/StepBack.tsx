"use client";

import {useEffect,useRef} from "react";
import {ArrowLeft} from "lucide-react";

const stepEvent="hammerdown:previous-view";

// Child screens like scorecards can close without leaving a running match.
export function useBackStep(enabled:boolean,back:()=>void){
  const callback=useRef(back);
  callback.current=back;
  useEffect(()=>{
    if(!enabled||typeof window==="undefined")return;
    const close=(event:Event)=>{
      if(event.defaultPrevented)return;
      event.preventDefault();
      callback.current();
    };
    window.addEventListener(stepEvent,close);
    return ()=>window.removeEventListener(stepEvent,close);
  },[enabled]);
}

export function useTabTrail<T>(current:T,set:(value:T)=>void,scope=""){
  const trail=useRef<T[]>([]);
  const active=useRef(scope);
  useEffect(()=>{active.current=scope;trail.current=[]},[scope]);
  useBackStep(active.current===scope&&trail.current.length>0,()=>{
    const previous=trail.current.pop();
    if(previous!==undefined)set(previous);
  });
  return (next:T)=>{
    if(current===next)return;
    if(trail.current.length>=50)trail.current.shift();
    trail.current.push(current);
    set(next);
  };
}

type BrowserNavigation={canGoBack:boolean;currentEntry?:{index:number};entries:()=>{url?:string}[]};
// Older WebKit browsers lack the Navigation API. Tag same-document steps
// so a direct room link followed by a tab switch still has a way back.
export function useInternalHistory(pathname:string){
  const previousPath=useRef(pathname);
  useEffect(()=>{
    if(typeof window==="undefined"||"navigation" in window)return;
    function mark(){
      if(history.state?.hdInternal==null)
        history.replaceState({...history.state,hdInternal:true},"");
    }
    const changed=previousPath.current!==pathname;
    previousPath.current=pathname;
    if(history.state?.hdInternal==null){
      const internal=changed||!!document.referrer&&new URL(document.referrer).origin===location.origin;
      history.replaceState({...history.state,hdInternal:internal},"");
    }
    window.addEventListener("hashchange",mark);
    return ()=>window.removeEventListener("hashchange",mark);
  },[pathname]);
}

export function previousPage(fallback="/#home"){
  const nav=(window as Window & {navigation?:BrowserNavigation}).navigation;
  // Use browser history itself. Never copy invitation URLs or room tokens to storage.
  const previous=nav?.entries()[(nav.currentEntry?.index??0)-1]?.url;
  const from=nav?previous:document.referrer;
  if(history.length>1&&((from&&new URL(from,location.href).origin===location.origin&&nav?.canGoBack!==false)||
    (!nav&&history.state?.hdInternal))){
    history.back();
  }else{
    location.replace(fallback);
  }
}

export function StepBack({onBack,fallback,className="",disabled=false,overlay}:{
  overlay?:()=>void;onBack?:()=>void;fallback?:string;className?:string;disabled?:boolean;
}){
  return <button type="button" className={"step-back "+className} disabled={disabled} onClick={()=>{
    if(overlay)return overlay();
    if(!window.dispatchEvent(new Event(stepEvent,{cancelable:true})))return;
    if(onBack)onBack();
    else previousPage(fallback);
  }}><ArrowLeft size={17} aria-hidden="true"/>Back</button>;
}
