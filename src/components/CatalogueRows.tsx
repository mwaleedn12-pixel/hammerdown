import {useEffect, useRef, useState, type ReactNode} from "react";

// Keep the normal grid and keyboard order. Only recycle measured groups,
// so filtering and variable-height player details never depend on a row estimate.
function Batch({className, children}:{className:string;children:()=>ReactNode}) {
  const ref=useRef<HTMLDivElement>(null);
  const [height, reserve]=useState(0);
  useEffect(()=>{
    const node=ref.current;
    if(!node || typeof IntersectionObserver==="undefined")return;
    const observer=new IntersectionObserver(([entry])=>{
      if(entry.isIntersecting)reserve(0);
      else if(!node.contains(document.activeElement))reserve(entry.boundingClientRect.height);
    },{rootMargin:"850px 0px"});
    observer.observe(node);
    return ()=>observer.disconnect();
  },[]);
  return <div className={className} ref={ref} style={height ? {height} : undefined}>
    {height ? null : children()}
  </div>;
}

export function CatalogueRows<T>({items,limit,className,render}:{
  items:T[]; limit:number; className:string; render:(item:T)=>ReactNode;
}) {
  const count=Math.min(limit,items.length);
  return <>{Array.from({length:Math.ceil(count/36)},(_,i)=>
    <Batch key={i} className={className}>
      {()=>items.slice(i*36,Math.min(count,(i+1)*36)).map(render)}
    </Batch>)}</>;
}
