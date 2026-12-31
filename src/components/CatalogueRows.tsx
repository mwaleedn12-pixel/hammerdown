import {useEffect, useRef, useState, type ReactNode, type RefObject} from "react";
import {PortraitList} from "./PlayerPortrait";
const batchSize=12;

// One observer per document instead of one observer per twelve players.
const listeners=new Map<Element,(entry:IntersectionObserverEntry)=>void>();
let batchesObserver:IntersectionObserver|undefined;
function watch(node:Element,listener:(entry:IntersectionObserverEntry)=>void){
  batchesObserver??=new IntersectionObserver(entries=>{
    for(const entry of entries)listeners.get(entry.target)?.(entry);
  },{rootMargin:"540px 0px"});
  listeners.set(node,listener);
  batchesObserver.observe(node);
  return ()=>{
    listeners.delete(node);
    batchesObserver?.unobserve(node);
    if(!listeners.size){batchesObserver?.disconnect();batchesObserver=undefined}
  };
}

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
    return watch(node,entry=>{
      if(entry.isIntersecting)reserve(0);
      else if(!node.contains(document.activeElement))reserve(h=>h<0 ? h : entry.boundingClientRect.height);
    });
  },[ref]);
  // Keep just one grid per offscreen batch. Explicit row tracks include the
  // grid's actual CSS gap and adapt to the number of visible columns.
  const rows=Math.ceil(count/columns);
  const style=height<0 ? {gridTemplateRows:"repeat("+rows+", "+(className==="hd-catalogue-grid"?118:80)+"px)"} :
    height>0 ? {height} : undefined;
  return <div className={className} ref={ref} style={style}>
    {height===0 ? children() : null}
  </div>;
}

export function CatalogueRows<T>({items,className,render}:{
  items:T[]; className:string; render:(item:T,index:number)=>ReactNode;
}) {
  const count=items.length;
  const first=useRef<HTMLDivElement>(null);
  const [columns,setColumns]=useState(1);
  const measure=count>batchSize && className!=="hd-list-batch";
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
  const batches=Array.from({length:Math.ceil(count/batchSize)},(_,i)=>
    <Batch key={i+"-"+Math.min(count-i*batchSize,batchSize)} count={Math.min(count-i*batchSize,batchSize)} first={i===0?first:undefined} columns={columns} className={className}>
      {()=>items.slice(i*batchSize,(i+1)*batchSize).map((item,j)=>render(item,i*batchSize+j))}
    </Batch>);
  return typeof IntersectionObserver==="undefined" ? <>{batches}</> :
    <PortraitList.Provider value={count>=batchSize}>{batches}</PortraitList.Provider>;
}
