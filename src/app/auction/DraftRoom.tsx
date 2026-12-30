import { useEffect, useMemo, useRef, useState } from "react";
import { Clock, Heart, Shuffle, Undo2 } from "lucide-react";
import { useAuction } from "@/context/AuctionContext";
import { getSupabase } from "@/lib/supabase";
import { aiLevel, draftTier, eligibleDraft } from "@/lib/franchiseAI";
import { CatalogueRows } from "@/components/CatalogueRows";
import { Crest, Photo } from "../admin/ui";
import { AiOwners } from "./AiOwners";
import "./future.css";

async function send(id:string,revision:number,op:string,choice?:string){
  const db=getSupabase();
  if(!db)throw Error("Connect to Supabase first.");
  const {error}=await db.rpc("hd_psl_draft",{r:id,expected:revision,op,choice:choice??null});
  if(error)throw Error(error.code==="PGRST202"?"Ask the host to install future-draft.sql.":error.message);
}

// Remain mounted while the owner is checking the wishlist or another room tab.
// The server locks the turn, so concurrent timeouts cannot pick twice.
export function DraftClock(){
  const {role,settings,auctionStatus,franchises,refreshAuction,serverNow=Date.now}=useAuction();
  const d=settings.draft, team=franchises.find(f=>f.id===d?.order?.[d?.picks?.length??0]);
  const ai=team && aiLevel(settings,team);
  const refresh=useRef(refreshAuction);
  refresh.current=refreshAuction;
  useEffect(()=>{
    if(!d?.deadline || auctionStatus!=="Live" || role==="spectator")return;
    let stopped=false;
    let handle:ReturnType<typeof setTimeout>;
    const tick=async()=>{
      try{await send(settings.id,d.revision,"tick")}catch{/* Another seat may have advanced first. */}
      if(stopped)return;
      await refresh.current().catch(()=>{});
      if(!stopped)handle=setTimeout(tick,4000);
    };
    const wait=ai && role==="admin"?2200:Math.max(0,d.deadline-serverNow())+(role==="admin"?150:1100+Math.random()*1400);
    handle=setTimeout(tick,wait);
    return ()=>{stopped=true;clearTimeout(handle)};
  },[d?.revision,d?.deadline,ai,settings.id,role,auctionStatus,serverNow]);
  return null;
}
function Timer({deadline,now}:{deadline:number;now:()=>number}){
  const [time,set]=useState(now);
  useEffect(()=>{const id=setInterval(()=>set(now()),400);return ()=>clearInterval(id)},[now]);
  return <b><Clock size={17}/> {Math.max(0,Math.ceil((deadline-time)/1000))}s</b>;
}

export default function DraftRoom(){
  const {settings,role,franchises,players,auctionStatus:status,activeFranchise,watchlists,serverNow=Date.now,refreshAuction}=useAuction();
  const d=settings.draft!, picks=d.picks??[], turns=d.order??[], k=picks.length, n=franchises.length;
  const round=Math.floor(k/n)+1, team=franchises.find(t=>t.id===turns[k]);
  const host=role==="admin", live=status==="Live", paused=status==="Paused", done=status==="Completed";
  const [query,search]=useState(""), [wish,filter]=useState(false),[busy,setBusy]=useState(false),[error,warn]=useState("");
  const [swap,setSwap]=useState<number|null>(null);
  const byId=useMemo(()=>new Map(players.map(p=>[p.id,p])),[players]);
  const wanted=useMemo(()=>new Set(watchlists.filter(w=>w.franchiseId===activeFranchise?.id).map(w=>w.playerId)),[watchlists,activeFranchise?.id]);
  const pool=useMemo(()=>eligibleDraft(players,team?.id??"",round),[players,team?.id,round]);
  const rows=pool.players.filter(p=>(!wish || wanted.has(p.id)) &&
    (p.name+" "+p.primaryRole+" "+p.nationality).toLowerCase().includes(query.toLowerCase().trim()));
  useEffect(()=>{search("");filter(false);setSwap(null);warn("")},[d.revision]);
  const command=async(op:string,choice?:string)=>{
    if(busy)return;
    setBusy(true);warn("");
    try{
      await send(settings.id,d.revision,op,choice);
      await refreshAuction();
    }catch(e){warn(e instanceof Error?e.message:"Could not save pick");await refreshAuction().catch(()=>{})}
    finally{setBusy(false)}
  };
  const canPick=live && (host ? !team?.isClaimed && !team?.claimedByUserId : role==="team_owner" && activeFranchise?.id===team?.id);
  const last=picks[k-1], latest=last && byId.get(last.player);
  const club=(id:string)=>franchises.find(t=>t.id===id);
  const exportBoard=()=>{
    const lines=[["Round","Slot","Team","Player","Method"],...picks.map((p,i)=>[String(Math.floor(i/n)+1),draftTier(Math.floor(i/n)+1),club(p.team)?.name??"",byId.get(p.player)?.name??"",p.auto?"Auto":"Manual"])];
    const csv=lines.map(line=>line.map(x=>'"'+x.replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"').join(",")).join("\r\n");
    const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));a.download="PSL-draft.csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  };
  return <div className="future">
    <header className="future-hero">
      <div><small>HBL PSL · {d.snake?"SNAKE":"FIXED ORDER"} · {d.seconds}S PER PICK</small>
        <h1>{done?"Draft complete":team ? draftTier(round)+" · Round "+round:settings.name}</h1>
        <p>{k} of {n*18} selected · 18 per squad · 3–6 overseas · 2 local uncapped · 1 keeper minimum</p>
      </div>
      {team && <div className="future-turn"><Crest team={team}/><div><small>{paused?"PAUSED":aiLevel(settings,team)?"AI PICK":team.id===activeFranchise?.id?"YOUR PICK":"ON THE CLOCK"}</small><h2>{team.name}</h2></div>
        {live && <Timer key={d.revision} deadline={d.deadline!} now={serverNow}/>}</div>}
    </header>
    <div className="ad-wrap">
      {host && !done && <><AiOwners/>
        {!d.order ? <button className="ad-btn ad-go" disabled={busy} onClick={()=>command("start")}><Shuffle/> Draw order & start</button>:
          <><button className="ad-btn" disabled={busy} onClick={()=>command(paused?"resume":"pause")}>{paused?"Resume":"Pause"}</button>
          <button className="ad-btn" disabled={busy||!live||!!team?.isClaimed} onClick={()=>command("auto")}>Auto-pick now</button>
          <button className="ad-btn" disabled={busy||!k} onClick={()=>command("undo")}><Undo2/> Undo last pick</button></>}
      </>}
      {!!k && <button className="ad-btn" onClick={exportBoard}>Download picks</button>}
      {done && <a href="#tournament" className="ad-btn ad-go">Play tournament →</a>}
      <button className="ad-btn" onClick={()=>refreshAuction().catch(e=>warn(e.message))}>Refresh</button>
    </div>
    {error && <p role="alert" className="ad-note">{error}</p>}
    {latest && <div key={k} className="future-last" role="status"><Photo p={latest}/><b>{latest.name}</b> joins {club(last.team)?.name} {last.auto?"· Auto-pick":""}</div>}
    {!d.order && <div className="future-box"><h2>Draft night</h2><p>The opening order is drawn at random. Three rounds each of Platinum, Diamond and Gold precede five Silver, two Emerging and two Supplementary rounds. If a tier runs out, the turn opens to all eligible players.</p>
      <p>Use Players to set your wishlist. On timeout the best available wishlist priority comes first, followed by team needs.</p>
      <div className="ad-wrap">{franchises.map(t=><div className="future-seat" key={t.id}><Crest team={t}/>{t.shortName} · {aiLevel(settings,t)?"AI "+aiLevel(settings,t):t.ownerName||"Manual"}</div>)}</div></div>}
    {team && <div className="future-layout">
      <section className="future-box">
        <div className="ad-wrap"><h2>{pool.open?"Open choice":draftTier(round)} · {rows.length}</h2>
          {activeFranchise && <button className="ad-btn" aria-pressed={wish} onClick={()=>filter(!wish)}><Heart/> Wishlist</button>}</div>
        <input type="search" value={query} placeholder="Name, role or country" aria-label="Find draft players" onChange={e=>search(e.target.value)}/>
        <div className="future-pool" key={d.revision+"-"+wish}>
          {!rows.length && <p>No matches. Try another filter.</p>}
          <CatalogueRows items={rows} className="hd-list-batch" render={p=>
            <div key={p.id} className="future-row"><Photo p={p}/><div className="ad-grow"><b>{p.name} {wanted.has(p.id)?"♥":""}</b><small>{p.primaryRole} · {p.nationality}</small></div>
              {canPick && <button disabled={busy} className="ad-btn ad-go" onClick={()=>command("pick",p.id)}>Pick</button>}</div>}/>
        </div>
      </section>
      <aside className="future-box"><h2>Next up</h2>{turns.slice(k+1,k+5).map((id,i)=><div className="future-row" key={i}>
        <Crest team={club(id)!}/><b>{club(id)?.name}</b><small>#{k+i+2}</small></div>)}
        <h2>{team.shortName} · {team.squadCount}/18</h2>
        <p>{players.filter(p=>p.soldToFranchiseId===team.id).map(p=>p.name).join(" · ")||"First selection coming up"}</p></aside>
    </div>}
    {!!turns.length && <section className="future-box"><h2>Draft board</h2>
      {host && paused && <p>{swap===null?"Select two unused slots in the same round to exchange picks.":"Choose the second slot, or select the first one again to cancel."}</p>}
      <div className="future-table"><table><tbody>{Array.from({length:18},(_,r)=><tr key={r}>
        <th>{r+1} · {draftTier(r+1)}</th>{turns.slice(r*n,r*n+n).map((id,j)=>{
          const pos=r*n+j,p=picks[pos];
          return <td key={pos}><button className="future-slot" data-selected={pos===swap||pos===k} disabled={busy||!host||!!p||!paused||(swap!==null&&Math.floor(swap/n)!==r)}
            onClick={()=>{if(swap===null)setSwap(pos);else if(swap===pos)setSwap(null);else void command("swap",swap+","+pos)}}>
            <b>{club(id)?.shortName}</b>{p?byId.get(p.player)?.name:"Pick "+(pos+1)}</button></td>
        })}</tr>)}</tbody></table></div></section>}
  </div>;
}
