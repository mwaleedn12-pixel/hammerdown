import {useEffect,useState,type ReactNode,type CSSProperties} from "react";
import {Check,LockKeyhole,Trophy} from "lucide-react";
import {rankIndex,ranks} from "@/lib/ownerLevel";
import type {Cabinet} from "@/lib/rewards";

function ring(i:number){
  return {"--ring":ranks[i].color} as CSSProperties;
}
export function Rank({xp,avatar,solo=false}:{xp:number;avatar:ReactNode;solo?:boolean}){
  const index=rankIndex(xp),rank=ranks[index],next=ranks[index+1];
  const key=solo?"hd.frame.solo":"hd.frame.owner";
  const [choice,set]=useState(-1),[error,warn]=useState(false);
  useEffect(()=>{
    try{set(Number(localStorage.getItem(key)??-1))}catch{warn(true)}
  },[key]);
  const selected=ranks[choice]&&choice<=index?choice:index;
  function equip(i:number){
    set(i);
    try{localStorage.setItem(key,String(i));warn(false)}catch{warn(true)}
  }
  return <div className="rank-panel" style={ring(selected)}>
    <div className="rank-head">
      <span className="profile-face rank-frame">{avatar}</span>
      <div><small>{solo?"SOLO":"OWNER"} · LEVEL {1+Math.floor(xp/100)}</small>
        <h2>{rank.name} <span>· {xp} XP</span></h2>
        <progress aria-label="Rank progress" max={next?next.xp-rank.xp:1} value={next?xp-rank.xp:1}/>
        <p>{next?(next.xp-xp)+" XP to "+next.name:"Highest rank achieved"}</p>
      </div>
    </div>
    <details open={solo||undefined}>
      <summary>Profile frames · {ranks[selected].name} equipped</summary>
      <div className="rank-options">{ranks.map((frame,i)=>
        <button key={frame.name} className="ad-btn" aria-pressed={i===selected} disabled={i>index} onClick={()=>equip(i)} style={ring(i)}>
          <span className="rank-frame">{i===selected?<Check/>:i>index?<LockKeyhole/>:avatar}</span>
          {frame.name}<small>{i===selected?"Equipped":i>index?frame.xp+" XP":"Equip"}</small>
        </button>)}</div>
      <p>{error?"This browser couldn’t save your frame.":"Your frame selection is saved on this device."}</p>
    </details>
  </div>;
}

export function Trophies({clubs}:{clubs:Cabinet}){
  return clubs.length?<div className="club-trophies">{[...clubs].sort((a,b)=>b.count-a.count).map(c=>
    <div key={c.name}><Trophy/><strong>{c.name}</strong><b>× {c.count}</b></div>)}</div>:
    <p>Win a championship to display your first franchise trophy.</p>;
}
