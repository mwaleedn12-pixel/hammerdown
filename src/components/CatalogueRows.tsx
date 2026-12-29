import {useEffect, useRef, useState, type ReactNode} from "react";

// Let the grid lay out cheap placeholders below the fold until the first visit.
// Once measured, recycle the whole group at its actual height.
function Batch({className, count, defer, children}:{
  className:string;count:number;defer:boolean;children:()=>ReactNode;
}) {
  const ref=useRef<HTMLDivElement>(null);
  const [height, reserve]=useState(()=>defer && typeof IntersectionObserver!=="undefined" ? -1 : 0);
  useEffect(()=>{
    const node=ref.current;
    if(!node || typeof IntersectionObserver==="undefined")return;
    const observer=new IntersectionObserver(([entry])=>{
      if(entry.isIntersecting)reserve(0);
      else if(!node.contains(document.activeElement))reserve(h=>h<0 ? h : entry.boundingClientRect.height);
    },{rootMargin:"850px 0px"});
    observer.observe(node);
    return ()=>observer.disconnect();
  },[]);
  return <div className={className} ref={ref} style={height>0 ? {height} : undefined}>
    {height<0 ? Array.from({length:count},(_,i)=>
      <div key={i} aria-hidden="true" style={{height:className==="hp-players"?80:118}}/>
    ) : height ? null : children()}
  </div>;
}

export function CatalogueRows<T>({items,className,render}:{
  items:T[]; className:string; render:(item:T)=>ReactNode;
}) {
  const count=items.length;
  return <>{Array.from({length:Math.ceil(count/36)},(_,i)=>
    <Batch key={i+"-"+Math.min(count-i*36,36)} count={Math.min(count-i*36,36)} defer={i>0} className={className}>
      {()=>items.slice(i*36,Math.min(count,(i+1)*36)).map(render)}
    </Batch>)}</>;
}
