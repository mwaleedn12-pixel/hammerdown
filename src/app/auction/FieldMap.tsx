import { useEffect, useRef, useState, type PointerEvent } from "react";
import { RotateCcw } from "lucide-react";
import type { Player } from "@/types/auction";
import { Photo } from "../admin/ui";

type Point = { x: number; y: number };
type Layout = { keeper?: string; spots: Record<string, Point> };
const behind = { x: 50, y: 26 };
const defaults = [
  [50, 68], [27, 30], [73, 30], [16, 50], [84, 50],
  [27, 70], [73, 70], [50, 87], [33, 15], [67, 15]
].map(([x,y])=>({x,y}));

// Positions are percentages of the oval, independent of viewport and batting order.
export function fieldPoint(x: number, y: number): Point {
  const scale = Math.max(1, Math.hypot((x-50)/37, (y-50)/40));
  return { x: Math.round(50+(x-50)/scale), y: Math.round(50+(y-50)/scale) };
}
const nearby = (a: Point,b: Point) => Math.hypot(a.x-b.x,a.y-b.y)<11;

export function arrangeField(players: Player[], saved: Layout): Layout {
  const keepers=players.filter(p=>p.primaryRole==="Wicketkeeper");
  const keeper=keepers.find(p=>p.id===saved.keeper)?.id ?? keepers[0]?.id;
  const spots: Record<string,Point> = {};
  if(keeper) spots[keeper]=behind;
  const free = players.filter(p=>p.id!==keeper);
  for(const p of free) {
    const pos=saved.spots?.[p.id];
    if(!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y))continue;
    const pt=fieldPoint(pos.x,pos.y);
    if(Object.values(spots).every(q=>!nearby(pt,q)))spots[p.id]=pt;
  }
  for(const p of free) {
    if(spots[p.id])continue;
    const used=Object.values(spots);
    const choices = keeper ? defaults : [...defaults,behind];
    const distance=(pt:Point)=>Math.min(...used.map(q=>Math.hypot(pt.x-q.x,pt.y-q.y)));
    spots[p.id]=choices.find(pt=>used.every(q=>!nearby(pt,q))) ??
      choices.reduce((a,b)=>distance(a)>distance(b)?a:b);
  }
  return { keeper,spots };
}

export function FieldMap({players,scope,captain,vice,selected,select,add}:{
  players:Player[];scope:string;captain?:string;vice?:string;selected?:string;
  select:(id?:string)=>void;add:(id:string)=>boolean;
}){
  const storage="hd.field."+scope;
  const [layout,update]=useState<Layout>(()=>{
    try {return JSON.parse(localStorage.getItem(storage)||"null") || {spots:{}}}
    catch {return {spots:{}}}
  });
  const board=useRef<HTMLDivElement>(null);
  const drag=useRef<{pointer:number; x:number; y:number; rect:DOMRect; moved:boolean}>();
  const ignoreClick=useRef(false);
  const {keeper,spots}=arrangeField(players,layout);
  const key=JSON.stringify({keeper,spots});
  useEffect(()=>{
    if(!players.length)return;
    // Remember defaults too, so rearranging the batting list cannot move fielders.
    try {localStorage.setItem(storage,key)}catch{}
    if(key!==JSON.stringify(layout))update({keeper,spots});
  },[key,storage]);
  function move(id:string,point:Point){
    if(id===keeper)return;
    const occupied=players.find(p=>p.id!==id && nearby(point,spots[p.id]));
    if(occupied && (occupied.id===keeper || !spots[id]))return;
    const next={...spots,[id]:point};
    if(occupied && spots[id]){
      next[id]=spots[occupied.id];
      next[occupied.id]=spots[id];
    }
    update({keeper,spots:next});
  }
  const point=(x:number,y:number,r:DOMRect)=>fieldPoint((x-r.left)*100/r.width,(y-r.top)*100/r.height);
  function release(e:PointerEvent<HTMLButtonElement>,player:Player,cancel=false) {
    const action=drag.current;
    if(!action || action.pointer!==e.pointerId)return;
    drag.current=undefined;
    const el=e.currentTarget;
    el.style.removeProperty("translate");
    delete el.dataset.dragging;
    if(!action.moved || cancel)return;
    ignoreClick.current=true;
    const start=spots[player.id];
    move(player.id, fieldPoint(start.x+(e.clientX-action.x)*100/action.rect.width,
      start.y+(e.clientY-action.y)*100/action.rect.height));
    select(player.id);
  }
  return <>
    <div className="ad-wrap hd-field-tools">
      <span className="ad-grow">{keeper ? "Keeper behind the stumps" : "Add a wicketkeeper to guard the stumps"}</span>
      <button type="button" className="ad-btn" disabled={!players.length} onClick={()=>{
        update(arrangeField(players,{keeper,spots:{}}));select();
      }}><RotateCcw size={14}/>Reset field</button>
    </div>
    <div ref={board} className="hd-ground" aria-label="Playing XI positions"
      onClick={e=>{
        if(selected)move(selected,point(e.clientX,e.clientY,e.currentTarget.getBoundingClientRect()));
      }}
      onDragOver={e=>e.preventDefault()} onDrop={e=>{
        e.preventDefault();
        const id=e.dataTransfer.getData("text/plain");
        if(add(id))move(id,point(e.clientX,e.clientY,e.currentTarget.getBoundingClientRect()));
      }}>
      <svg className="hd-field-lines" viewBox="0 0 600 640" preserveAspectRatio="none" aria-hidden="true" fill="none">
        <ellipse cx="300" cy="320" rx="292" ry="310" stroke="#081c25" strokeWidth="11"/>
        <ellipse cx="300" cy="320" rx="286" ry="304" stroke="#dcffce" strokeWidth="3"/>
        <ellipse cx="300" cy="320" rx="278" ry="296" stroke="#efffd4" strokeWidth="2" strokeDasharray="16 10" opacity=".5"/>
        <rect x="152" y="103" width="296" height="434" rx="148" stroke="#f6ffe8" strokeWidth="2.5" strokeDasharray="8 7" opacity=".74"/>
        <rect x="235" y="206" width="130" height="228" rx="8" fill="#749a48" opacity=".63"/>
        <rect x="266" y="216" width="68" height="208" rx="2" fill="#d8af73"/>
        <rect x="273" y="216" width="54" height="208" fill="#efd099"/>
        <path stroke="white" strokeWidth="3" d="M252 253h96m-81 -18h66m-53 -12v41m40 -41v41M252 387h96m-81 18h66m-53 -29v41m40 -41v41"/>
        {[235,405].map(y=><g key={y} transform={"translate(300 "+y+")"}>
          <path stroke="#743e1f" strokeWidth="5" d="M-8 0v-20M0 0v-20M8 0v-20"/>
          <path stroke="#fff3b4" strokeWidth="3" d="M-10 -21h20"/>
        </g>)}
      </svg>
      {!players.length && <span className="hd-empty-field">Add players from your squad</span>}
      {players.map(p=>{
        const id=p.id, pos=spots[id], fixed=id===keeper;
        const badge=id===captain?"C":id===vice?"VC":"";
        return <button type="button" key={id} aria-pressed={selected===id} title={p.name}
          aria-label={p.name+(fixed?" · Keeper":"")+(badge?" · "+badge:"")}
          data-keeper={fixed} style={{left:pos.x+"%",top:pos.y+"%"}}
          onPointerDown={e=>{
            ignoreClick.current=false;
            if(fixed || !e.isPrimary || e.button!==0 || !board.current)return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current={pointer:e.pointerId,x:e.clientX,y:e.clientY,rect:board.current.getBoundingClientRect(),moved:false};
          }}
          onPointerMove={e=>{
            const action=drag.current;
            if(!action || action.pointer!==e.pointerId)return;
            const dx=e.clientX-action.x,dy=e.clientY-action.y;
            if(!action.moved && Math.hypot(dx,dy)<5)return;
            action.moved=true;
            e.currentTarget.dataset.dragging="true";
            e.currentTarget.style.translate=dx+"px "+dy+"px";
          }}
          onPointerUp={e=>release(e,p)} onPointerCancel={e=>release(e,p,true)}
          onKeyDown={e=>{
            if(fixed || !["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(e.key))return;
            e.preventDefault();
            move(id,fieldPoint(pos.x+(e.key==="ArrowLeft"?-3:e.key==="ArrowRight"?3:0),
              pos.y+(e.key==="ArrowUp"?-3:e.key==="ArrowDown"?3:0)));
          }}
          onClick={e=>{
            e.stopPropagation();
            if(ignoreClick.current && e.detail){ignoreClick.current=false;return;}
            select(selected===id?undefined:id);
          }}>
          <span className="hd-field-marker">
            <Photo p={p}/>
            {fixed && <b>WK</b>}
            {badge && <em>{badge}</em>}
          </span>
          <strong>{p.name}</strong>
        </button>;
      })}
    </div>
    {selected && selected!==keeper && players.some(p=>p.id===selected && p.primaryRole==="Wicketkeeper") &&
      <button type="button" className="ad-btn" onClick={()=>update({keeper:selected,spots:{...spots,...(keeper?{[keeper]:spots[selected]}:{})}})}>Set as keeper</button>}
  </>;
}
