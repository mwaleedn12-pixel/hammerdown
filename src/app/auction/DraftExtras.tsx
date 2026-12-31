import {useState} from "react";
import type {AuctionSettings,Franchise,Player,WatchlistItem} from "@/types/auction";
import {Crest,Photo} from "../admin/ui";
import {playerColors} from "@/components/PlayerIdentity";
import {colors} from "../admin/model";
import {draftGrade,ratingsFor} from "@/lib/ratings";

type Draft=NonNullable<AuctionSettings["draft"]>;
export function Lottery({teams}:{teams:Franchise[]}){
  return <div className="future-box lottery"><small>FIRST ROUND · DRAW ORDER</small>
    <div className="ad-wrap">{teams.map((t,i)=><div className="future-seat draft-card" style={{...colors(t),animationDelay:i*135+"ms"}} key={t.id}>
      <b>{i+1}</b><Crest team={t}/>{t.shortName}</div>)}</div></div>;
}

export function Grades({teams,players}:{teams:Franchise[];players:Player[]}){
  return <section className="future-box"><h2>Draft grades</h2>
    <small>Simulation estimate · 80% player strength, 20% role balance</small>
    <div className="future-pair">{teams.map(t=>({t,...draftGrade(players.filter(p=>p.soldToFranchiseId===t.id))}))
      .sort((a,b)=>b.score-a.score).map(({t,grade,score})=>
        <div className="future-last draft-card" style={colors(t)} key={t.id}><Crest team={t}/><b className="ad-grow">{t.name}</b><strong>{score}/100 · {grade}</strong></div>)}</div>
  </section>;
}

export function Shortlist({items,save,find,busy}:{items:WatchlistItem[];save:(items:WatchlistItem[])=>Promise<boolean>;find:Map<string,Player>;busy:boolean}){
  const ordered=items.filter(w=>find.get(w.playerId)?.status==="upcoming").sort((a,b)=>
    ["High","Medium","Low"].indexOf(a.priority)-["High","Medium","Low"].indexOf(b.priority)||(a.rank??99999)-(b.rank??99999));
  const move=(i:number,j:number)=>{
    const next=ordered.slice();
    [next[i],next[j]]=[next[j],next[i]];
    const ranks=new Map(next.map((w,k)=>[w.playerId,k+1]));
    void save(items.map(w=>ranks.has(w.playerId)?{...w,rank:ranks.get(w.playerId),priority:ordered[ranks.get(w.playerId)!-1].priority}:w));
  };
  return <details className="future-box"><summary>Private shortlist · {ordered.length}</summary>
    <p>Move favourites into priority order. On timeout the first eligible player is selected.</p>
    <div className="future-feed">{ordered.map((w,i)=>{
      const p=find.get(w.playerId)!;
      return <div className="future-row draft-card" style={playerColors(p)} key={w.playerId}>{i+1}<Photo p={p}/><b className="ad-grow">{p.name}</b>
        {[-1,1].map(delta=><button className="ad-btn" key={delta} disabled={busy||!ordered[i+delta]}
          aria-label={p.name+(delta<0?" up":" down")} onClick={()=>move(i,i+delta)}>{delta<0?"↑":"↓"}</button>)}
      </div>
    })}</div>
  </details>;
}

export function Exchanges({d,teams,mine,command,busy}:{d:Draft;teams:Franchise[];mine:string;command:(op:string,choice:string)=>Promise<void>;busy:boolean}){
  const [give,set]=useState(-1);
  const k=d.picks?.length??0,order=d.order??[],n=teams.length;
  const club=(id:string)=>teams.find(t=>t.id===id);
  const name=(id:string)=>club(id)?.shortName;
  const offerColors=(id:string)=>{
    const t=club(id);
    return t && colors(t);
  };
  const available=order.map((id,i)=>({id,i})).filter(x=>x.i>k&&!d.offers?.some(o=>o.give===x.i||o.take===x.i));
  const own=available.filter(x=>x.id===mine);
  const incoming=d.offers?.filter(o=>[o.from,o.to].includes(mine))??[];
  return <section className="future-box">
    {incoming.map(o=><div className="ad-wrap draft-card" style={offerColors(o.from===mine?o.to:o.from)} key={o.give}>
      <strong>{name(o.from)} offers #{o.give+1} for {name(o.to)}’s #{o.take+1}</strong>
      {(mine===o.to?["accept","decline"]:["cancel"]).map(op=><button className={"ad-btn "+(op==="accept"?"ad-go":"")} key={op}
        disabled={busy} onClick={()=>command(op,o.give+","+o.take)}>{op[0].toUpperCase()+op.slice(1)}</button>)}</div>)}
    <details><summary className="draft-card">Trade a future pick</summary><p>Exchange two unused picks in the same round. Offers expire when either pick goes on the clock.</p>
      <div className="ad-wrap"><select aria-label="Your slot" value={own.some(x=>x.i===give)?give:-1} onChange={e=>set(+e.target.value)}>
        <option value={-1}>Choose your pick</option>{own.map(x=><option key={x.i} value={x.i}>Round {Math.floor(x.i/n)+1} · #{x.i+1}</option>)}</select>
        {own.some(x=>x.i===give)&&available.filter(x=>x.id!==mine&&Math.floor(x.i/n)===Math.floor(give/n)&&teams.some(t=>t.id===x.id&&(t.isClaimed||t.claimedByUserId))).map(x=>
          <button key={x.i} disabled={busy} className="ad-btn draft-card" style={offerColors(x.id)} onClick={()=>command("offer",give+","+x.i)}>Offer to {name(x.id)} · #{x.i+1}</button>)}
        {!teams.some(t=>t.id!==mine&&(t.isClaimed||t.claimedByUserId))&&<small>Another owner must join to receive offers.</small>}
      </div>
    </details></section>;
}

export function Rating({p}:{p:Player}){
  const r=ratingsFor(p);
  return <details className="pick-rating"><summary>OVR {r.overall} · Estimate</summary>
    <small>Bat {r.batting} · Bowl {r.bowling} · Field {r.fielding} · Power {r.power} · Consistency {r.consistency}</small></details>;
}
