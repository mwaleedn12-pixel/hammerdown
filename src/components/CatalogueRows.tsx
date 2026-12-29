import {useEffect, useRef, useState, type ReactNode, type RefObject} from "react";

// Let the grid lay out cheap placeholders below the fold until the first visit.
// Once measured, recycle the whole group at its actual height.
function Batch({className, count, first, columns, children}:{
  className:string;count:number;first?:RefObject<HTMLDivElement>;columns:number;children:()=>ReactNode;
}) {
  const local=useRef<HTMLDivElement>(null);
  const ref=first??local;
  const [height, reserve]=useState(()=>!first && typeof IntersectionObserver!=="undefined" ? -1 : 0);
  useEffect(()=>{reserve(h=>h>0 ? -1 : h)},[columns]);
  useEffect(()=>{
    const node=ref.current;
    if(!node || typeof IntersectionObserver==="undefined")return;
    const observer=new IntersectionObserver(([entry])=>{
      if(entry.isIntersecting)reserve(0);
      else if(!node.contains(document.activeElement))reserve(h=>h<0 ? h : entry.boundingClientRect.height);
    },{rootMargin:"850px 0px"});
    observer.observe(node);
    return ()=>observer.disconnect();
  },[ref]);
  // Keep just one grid per offscreen batch. Explicit row tracks include the
  // grid's actual CSS gap and adapt to the number of visible columns.
  const rows=Math.ceil(count/columns);
  const style=height<0 ? {gridTemplateRows:"repeat("+rows+", "+(className==="hp-players"?80:118)+"px)"} :
    height>0 ? {height} : undefined;
  return <div className={className} ref={ref} style={style}>
    {height===0 ? children() : null}
  </div>;
}

export function CatalogueRows<T>({items,className,render}:{
  items:T[]; className:string; render:(item:T)=>ReactNode;
}) {
  const count=items.length;
  const first=useRef<HTMLDivElement>(null);
  const [columns,setColumns]=useState(1);
  const measure=count>36;
  useEffect(()=>{
    const grid=first.current;
    if(!measure || !grid || typeof ResizeObserver==="undefined")return;
    const observer=new ResizeObserver(()=>{
      const tracks=getComputedStyle(grid).gridTemplateColumns;
      if(tracks && tracks!=="none")setColumns(tracks.split(" ").length);
    });
    observer.observe(grid);
    return ()=>observer.disconnect();
  },[measure,className]);
  return <>{Array.from({length:Math.ceil(count/36)},(_,i)=>
    <Batch key={i+"-"+Math.min(count-i*36,36)} count={Math.min(count-i*36,36)} first={i===0?first:undefined} columns={columns} className={className}>
      {()=>items.slice(i*36,Math.min(count,(i+1)*36)).map(render)}
    </Batch>)}</>;
}
