import { playerSearch } from "@/lib/playerSearch";
import {useSecondsLeft} from "@/components/useSecondsLeft";
import { useEffect, useMemo, useRef, useState } from "react";
import { Clock, Heart, Shuffle, Undo2, Search, X } from "lucide-react";
import { useAuction } from "@/context/AuctionContext";
import { getSupabase } from "@/lib/supabase";
import { aiLevel, draftTier, eligibleDraft } from "@/lib/franchiseAI";
import { CatalogueRows } from "@/components/CatalogueRows";
import { Crest, Photo } from "../admin/ui";
import { AiOwners } from "./AiOwners";
import {playerColors} from "@/components/PlayerIdentity";
import {colors} from "../admin/model";
import {recommendations, ratingsFor} from "@/lib/ratings";
import {Lottery, Grades, Shortlist, Exchanges, Rating} from "./DraftExtras";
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
  const {role,settings,auctionStatus,franchises,refreshAuction,draftMove,standIns=[],serverNow=Date.now}=useAuction();
  const d=settings.draft, team=franchises.find(f=>f.id===d?.order?.[d?.picks?.length??0]);
  const ai=team && (aiLevel(settings,team)||standIns.includes(team.id));
  const refresh=useRef(refreshAuction);
  refresh.current=refreshAuction;
  useEffect(()=>{
    if(!d?.deadline || auctionStatus!=="Live" || role==="spectator")return;
    let stopped=false;
    let handle:ReturnType<typeof setTimeout>;
    const tick=async()=>{
      try{
        if(draftMove)await draftMove(d.revision,"tick");
        else{await send(settings.id,d.revision,"tick");await refresh.current()}
      }catch{if(!stopped)await refresh.current().catch(()=>{})}
      if(!stopped)handle=setTimeout(tick,4000);
    };
    const wait=ai && role==="admin"?2200:Math.max(0,d.deadline-serverNow())+(role==="admin"?150:1100+Math.random()*1400);
    handle=setTimeout(tick,wait);
    return ()=>{stopped=true;clearTimeout(handle)};
  },[d?.revision,d?.deadline,ai,draftMove,settings.id,role,auctionStatus,serverNow]);
  return null;
}
export function Timer({deadline,now}:{deadline:number;now:()=>number}){
  const seconds=useSecondsLeft(deadline,now);
  return <b data-urgent={seconds<=5}><Clock size={17}/> {seconds}s</b>;
}

export default function DraftRoom(){
  return <DraftView app={useAuction()}/>;
}
export type DraftApp=Pick<ReturnType<typeof useAuction>,"settings"|"role"|"franchises"|"players"|"auctionStatus"|"activeFranchise"|"watchlists"|"serverNow"|"refreshAuction"|"saveWishlist"|"wishlistBusy"|"wishlistIssue"|"toggleWatchlist"|"standIns"|"draftMove">;
export function DraftView({app,local}:{app:DraftApp;local?:(op:string,id?:string)=>void}){
  const {settings,role,franchises,players,auctionStatus:status,watchlists,serverNow=Date.now,refreshAuction,standIns=[]}=app;
  const activeFranchise=role==="team_owner"?app.activeFranchise:null;
  const d=settings.draft!, picks=d.picks??[], turns=d.order??[], k=picks.length, n=franchises.length;
  const round=Math.floor(k/n)+1, team=franchises.find(t=>t.id===turns[k]);
  const host=role==="admin", live=status==="Live", paused=status==="Paused", done=status==="Completed";
  const [query,search]=useState(""), [wish,filter]=useState(false),[busy,setBusy]=useState(false),[error,warn]=useState("");
  const [swap,setSwap]=useState<number|null>(null);
  const byId=useMemo(()=>new Map(players.map(p=>[p.id,p])),[players]);
  const wanted=useMemo(()=>new Set(watchlists.filter(w=>w.franchiseId===activeFranchise?.id).map(w=>w.playerId)),[watchlists,activeFranchise?.id]);
  const pool=useMemo(()=>eligibleDraft(players,team?.id??"",round),[players,team?.id,round]);
  const [focus,select]=useState("");
  const picker=useRef<HTMLInputElement>(null);
  const tips=useMemo(()=>team?recommendations(pool.players,players,team.id,undefined,3):[],[team?.id,pool,players]);
  const [forecastOpen,showForecast]=useState(false);
  const forecasts=useMemo(()=>{
    if(!team||!forecastOpen)return [];
    let remaining=players;
    return turns.slice(k,k+3).map((id,i)=>{
      const choices=i===0?pool.players:eligibleDraft(remaining,id,Math.floor((k+i)/n)+1).players;
      const pick=recommendations(choices,remaining,id,settings.aiStyles?.[id],1)[0]?.p;
      if(pick)remaining=remaining.map(p=>p.id===pick.id?{...p,status:"sold" as const,soldToFranchiseId:id}:p);
      return {id,pick};
    });
  },[forecastOpen,team?.id,players,turns,k,n,settings.aiStyles,pool]);
  // Warm only the next tier's first few small images during idle time.
  const nextTier=round<18?draftTier(round+1):"";
  const tier=draftTier(round);
  useEffect(()=>{
    if(typeof window==="undefined" || !live || !nextTier || tier===nextTier ||
        (navigator as Navigator & {connection?:{saveData?:boolean}}).connection?.saveData)return;
    const handle=window.setTimeout(()=>{
      for(const player of players.filter(p=>p.category===nextTier && p.status==="upcoming").slice(0,4)){
        if(!/^\/(psl12|psl-additions)\/[\w.-]+\.webp$/.test(player.photoUrl))continue;
        const img=new Image();img.fetchPriority="low";img.src="/thumbnails"+player.photoUrl+".webp";
      }
    },600);
    return ()=>clearTimeout(handle);
  },[nextTier,tier,live,settings.id]);
  const [position,setPosition]=useState("");
  const term=query.trim();
  const filtered=useMemo(()=>{
    if(!wish&&!term)return pool.players;
    const matches=playerSearch(term);
    return pool.players.filter(p=>(!wish||wanted.has(p.id))&&matches(p));
  },[term,wish,wanted,pool]);
  const rows=useMemo(()=>position?filtered.filter(p=>p.primaryRole===position):filtered,[filtered,position]);
  const roles=useMemo(()=>{
    const counts=new Map<string,number>();
    for(const p of filtered)counts.set(p.primaryRole,(counts.get(p.primaryRole)??0)+1);
    return counts;
  },[filtered]);
  useEffect(()=>{
    // A new turn must clear pending choices, without erasing a search mid-keystroke.
    if(!picker.current || document.activeElement!==picker.current)search("");
    filter(false);setPosition("");select("");setSwap(null);warn("");
  },[k,team?.id]);
  const command=async(op:string,choice?:string)=>{
    if(busy)return;
    setBusy(true);warn("");
    try{
      if(local){local(op,choice);return}
      if(app.draftMove){await app.draftMove(d.revision,op,choice);return}
      await send(settings.id,d.revision,op,choice);
      await refreshAuction();
    }catch(e){warn(e instanceof Error?e.message:"Could not save pick");await refreshAuction().catch(()=>{})}
    finally{setBusy(false)}
  };
  const canPick=live && (host ? !team?.isClaimed && !team?.claimedByUserId : role==="team_owner" && activeFranchise?.id===team?.id);
  const last=picks[k-1], latest=last && byId.get(last.player);
  const club=(id:string)=>franchises.find(t=>t.id===id);
  const boardRegion=useRef<HTMLElement>(null);
  const [nearBoard,showBoard]=useState(false);
  const hasOrder=turns.length>0;
  const renderBoard=hasOrder&&(nearBoard||paused||done||typeof IntersectionObserver==="undefined");
  useEffect(()=>{
    const target=boardRegion.current;
    if(!target||renderBoard||!hasOrder)return;
    const observer=new IntersectionObserver(([entry])=>{
      if(entry.isIntersecting)showBoard(true);
    },{rootMargin:"240px 0px"});
    observer.observe(target);
    return ()=>observer.disconnect();
  },[hasOrder,renderBoard]);
  const jumpToBoard=()=>{
    showBoard(true);
    requestAnimationFrame(()=>{
      const region=boardRegion.current;
      if(!region)return;
      region.focus({preventScroll:true});
      region.scrollIntoView({block:"start",behavior:"instant"});
      const table=region.querySelector<HTMLElement>(".future-table");
      const slot=table?.querySelector<HTMLElement>('[aria-current="step"]');
      if(!table||!slot)return;
      const rect=table.getBoundingClientRect(),cell=slot.getBoundingClientRect();
      const label=table.querySelector("th")?.offsetWidth??0;
      table.scrollTop+=cell.top-rect.top-(table.clientHeight-cell.height)/2;
      table.scrollLeft+=cell.left-rect.left-(table.clientWidth+label-cell.width)/2;
    });
  };
  // Only build the 18 rounds when the board is in reach. Keep its scroll position stable.
  const boardTable=useMemo(()=>{
    if(!renderBoard)return null;
    const teams=new Map(franchises.map(t=>[t.id,t]));
    const board=turns.map((id,pos)=>({team:teams.get(id)!,pick:picks[pos],pos}));
    return <>
      {host && paused && <p>{swap===null?"Select two unused slots in the same round to exchange picks.":"Choose the second slot, or select the first one again to cancel."}</p>}
      <div className="future-table"><table aria-label="Draft picks by round"><tbody>{Array.from({length:18},(_,r)=><tr key={r}>
        <th>{r+1} · {draftTier(r+1)}</th>{board.slice(r*n,r*n+n).map(({team:t,pos,pick:p})=>{
          return <td key={pos}><button className="future-slot draft-card" aria-current={pos===k?"step":undefined} style={colors(t)} data-selected={pos===swap||pos===k} disabled={busy||!host||!!p||!paused||(swap!==null&&Math.floor(swap/n)!==r)}
            onClick={()=>{if(swap===null)setSwap(pos);else if(swap===pos)setSwap(null);else void command("swap",swap+","+pos)}}>
            <b>{t.shortName}</b>{p?byId.get(p.player)?.name:"Pick "+(pos+1)}</button></td>
        })}</tr>)}</tbody></table></div></>;
  },[renderBoard,franchises,turns,picks,n,host,paused,swap,busy,k,byId,d.revision]);
  const focused=focus?rows.find(p=>p.id===focus):undefined;
  const exportBoard=()=>{
    const lines=[["Round","Slot","Team","Player","Method"],...picks.map((p,i)=>[String(Math.floor(i/n)+1),draftTier(Math.floor(i/n)+1),club(p.team)?.name??"",byId.get(p.player)?.name??"",p.retained?"Retained":p.auto?"Auto":"Manual"])];
    const csv=lines.map(line=>line.map(x=>'"'+x.replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"').join(",")).join("\r\n");
    const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));a.download="PSL-draft.csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  };
  return <div className="future draft-stadium">
    <header className="future-hero">
      <div><small>HBL PSL · {d.snake?"SNAKE":"FIXED ORDER"} · {d.seconds}S PER PICK</small>
        <h1>{done?"Draft complete":team ? draftTier(round)+" · Round "+round:settings.name}</h1>
        <p>{k} of {n*18} selected · 18 per squad · 3–6 overseas · 2 local uncapped · 1 keeper minimum</p>
      </div>
      {team && <div className="future-turn draft-card" style={colors(team)}><Crest team={team}/><div><small>{paused?"PAUSED":aiLevel(settings,team)||standIns.includes(team.id)?"AI PICK":team.id===activeFranchise?.id?"YOUR PICK":"ON THE CLOCK"}</small><h2>{team.name}</h2></div>
        {live && <Timer key={d.revision} deadline={d.deadline!} now={serverNow}/>}</div>}
    </header>
    <div className="ad-wrap">
      {host && !done && <><AiOwners/>
        {!d.order ? <button className="ad-btn ad-go" disabled={busy} onClick={()=>command("start")}><Shuffle/> Draw order & start</button>:
          <><button className="ad-btn" disabled={busy} onClick={()=>command(paused?"resume":"pause")}>{paused?"Resume":"Pause"}</button>
          <button className="ad-btn" disabled={busy||!live||!!team?.isClaimed} onClick={()=>command("auto")}>Auto-pick now</button>
          <button className="ad-btn" title="Move this turn to the end of its round" disabled={busy||!live||k%n===n-1||d.skipped===round-1} onClick={()=>command("skip")}>Skip to round end</button>
          <button className="ad-btn" disabled={busy||k<=(d.retained?n:0)} onClick={()=>command("undo")}><Undo2/> Undo last pick</button></>}
      </>}
      {hasOrder && <button className="ad-btn" onClick={jumpToBoard}>View board</button>}
      {!!k && <button className="ad-btn" onClick={exportBoard}>Download picks</button>}
      {done && !local && <a href="#tournament" className="ad-btn ad-go">Play tournament →</a>}
      {!local && <button className="ad-btn" onClick={()=>refreshAuction().catch(e=>warn(e.message))}>Refresh</button>}
    </div>
    {error && <p role="alert" className="ad-note">{error}</p>}
    {turns.length>0 && !k && <Lottery teams={turns.slice(0,n).map(id=>club(id)!)}/>}
    {latest && <div key={k} className="future-last pick-reveal draft-card" role="status" style={colors(club(last.team)!)}>
      <Photo p={latest} full/><div className="ad-grow"><small>#{k} · {latest.primaryRole} · {ratingsFor(latest).overall} OVR (est.)</small>
        <h2>{latest.name}</h2>{club(last.team)?.name} {last.retained?"· Retained":last.auto?"· Auto-pick":""}</div><Crest team={club(last.team)!}/></div>}
    {done && <Grades teams={franchises} players={players}/>}
    {team && activeFranchise && <>
      <Shortlist items={watchlists.filter(w=>w.franchiseId===activeFranchise.id)} save={app.saveWishlist} busy={app.wishlistBusy} find={byId}/>
      {app.wishlistIssue&&<p role="alert">{app.wishlistIssue}</p>}
      {!local && <Exchanges d={d} teams={franchises} mine={activeFranchise.id} command={command} busy={busy}/>}
    </>}
    {d.retained&&<details className="future-box"><summary>Season retentions · First round reserved</summary>
      {franchises.map(t=><div className="future-row draft-card" style={colors(t)} key={t.id}><Crest team={t}/><b className="ad-grow">{t.name}</b>{byId.get(d.retained![t.id])?.name}</div>)}</details>}
    {!d.order && <div className="future-box"><h2>Draft night</h2><p>The opening order is drawn at random. Three rounds each of Platinum, Diamond and Gold precede five Silver, two Emerging and two Supplementary rounds. If a tier runs out, the turn opens to all eligible players.</p>
      <p>Owners can rank players in the Player pool. Automatic picks prioritise eligible shortlisted players, then squad needs.</p>
      <div className="ad-wrap">{franchises.map(t=><div className="future-seat draft-card" style={colors(t)} key={t.id}><Crest team={t}/>{t.shortName} · {aiLevel(settings,t)?"AI "+aiLevel(settings,t):t.ownerName||"Manual"}</div>)}</div></div>}
    {team && <div className="future-layout">
      <section className="future-box">
        <div className="ad-wrap"><h2>{pool.open?"Open choice":draftTier(round)} · {rows.length}</h2>
          {activeFranchise && <button className="ad-btn" aria-pressed={wish} onClick={()=>{filter(!wish);select("")}}><Heart/> Wishlist</button>}</div>
        <div className="draft-filters">
        <div className="draft-search"><Search size={18} aria-hidden="true"/><input ref={picker} type="search" value={query} placeholder="Name, role or country" aria-label="Find draft players"
            onFocus={e=>{
              const field=e.currentTarget;
              if(window.innerWidth<=640 && field.getBoundingClientRect().bottom>window.innerHeight-106)
                field.scrollIntoView({block:"center",behavior:"instant"});
            }} onChange={e=>{search(e.target.value);select("")}}/>
          {query&&<button className="ad-btn" type="button" aria-label="Clear draft search" onClick={()=>{search("");select("");picker.current?.focus()}}><X size={16}/></button>}
        </div>
        <select aria-label="Filter draft by role" value={position} onChange={e=>{setPosition(e.target.value);select("")}}>
          <option value="">All roles ({filtered.length})</option>
          {["Batter","Bowler","All-Rounder","Wicketkeeper"].map(role=>
            <option key={role} value={role} disabled={!roles.has(role)}>{role} ({roles.get(role)??0})</option>)}
        </select>
        </div>
        {canPick && <div className="future-row draft-confirm"><b aria-live="polite">{focused?.name??"Select a player"}</b>
          <button disabled={busy||!focused} className="ad-btn ad-go" onClick={()=>focused&&command("pick",focused.id)}>Pick now</button></div>}
        <div className="future-pool" key={tier+"-"+wish+"-"+position}>
          {!rows.length && <div className="draft-empty"><p role="status">{!pool.players.length?"No eligible players left.":wish&&!term&&!position?"No eligible shortlisted players.":"No matching players."}</p>
            {!!pool.players.length&&<button className="ad-btn" onClick={()=>{filter(false);setPosition("");search("");select("");picker.current?.focus()}}>Show eligible players</button>}</div>}
          <CatalogueRows items={rows} className="hd-list-batch" render={p=>
            <div key={p.id} className="future-row draft-option draft-card" style={playerColors(p)} data-active={focus===p.id}><Photo p={p}/><div className="ad-grow">
              <b>{p.name}</b><small>{p.primaryRole} · {p.nationality}</small><Rating p={p}/></div>
              {activeFranchise && <button className="ad-btn" aria-label={"Shortlist "+p.name} disabled={app.wishlistBusy} aria-pressed={wanted.has(p.id)}
                onClick={()=>app.toggleWatchlist(activeFranchise.id,p.id)}><Heart size={16} fill={wanted.has(p.id)?"currentColor":"none"}/></button>}
              {canPick && <button className="ad-btn draft-focus" aria-pressed={focus===p.id} onClick={()=>select(focus===p.id?"":p.id)}>{focus===p.id?"Selected":"Select"}</button>}
              {canPick && <button disabled={busy} className="ad-btn ad-go draft-direct" onClick={()=>command("pick",p.id)}>Pick</button>}</div>}/>
        </div>
      </section>
      <aside className="future-box">
        <h2>Suggested for {team.shortName}</h2>
        {tips.map(({p,reason})=><button key={p.id} className="future-row future-line draft-card" style={playerColors(p)} onClick={()=>{filter(false);setPosition("");search(p.name);select(p.id);picker.current?.scrollIntoView({block:"center"})}}>
          <Photo p={p}/><span className="ad-grow"><b>{p.name}</b><small>{reason}</small></span>↗</button>)}
        <details className="draft-forecast" onToggle={event=>showForecast(event.currentTarget.open)}><summary className="draft-card">Projected picks</summary>
          <small>Estimates based on eligible players and team balance. Private lists are excluded.</small>
          {forecasts.map(({id,pick},i)=>pick&&<div key={i} className="ad-line draft-card" style={playerColors(pick)}><Photo p={pick}/><b>{pick.name}</b><small>{club(id)?.shortName}</small></div>)}
        </details>
        <h2>Next up</h2>{turns.slice(k+1,k+5).map((id,i)=><div className="future-row draft-card" style={colors(club(id)!)} key={i}>
        <Crest team={club(id)!}/><b>{club(id)?.name}</b><small>#{k+i+2}</small></div>)}
        <h2>{team.shortName} · {team.squadCount}/18</h2>
        <small>{["Platinum","Diamond","Gold","Silver","Emerging","Supplementary"].map(t=>t+" "+turns.filter((id,i)=>i>=k&&id===team.id&&draftTier(Math.floor(i/n)+1)===t).length).join(" · ")} left</small>
        <p>{players.filter(p=>p.soldToFranchiseId===team.id).map(p=>p.name).join(" · ")||"First selection coming up"}</p></aside>
    </div>}
    {hasOrder && <section className="future-box draft-board" ref={boardRegion} tabIndex={-1} aria-label="Draft board">
      <div className="ad-wrap"><h2>Draft board</h2>
        {team && <>
          <button className="ad-btn" onClick={jumpToBoard}>Current pick · #{k+1}</button>
          <button className="ad-btn" onClick={()=>{picker.current?.focus({preventScroll:true});picker.current?.scrollIntoView({block:"center",behavior:"instant"})}}>Back to players</button>
        </>}
      </div>
      {boardTable??<div className="future-table" style={{height:490}} aria-hidden="true"/>}
    </section>}
  </div>;
}
