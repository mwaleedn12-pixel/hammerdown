import { playerSearch } from "@/lib/playerSearch";
import {useDeferredValue,useMemo,useState} from "react";
import type {Player} from "@/types/auction";
import {Heart} from "lucide-react";
import {useAuction} from "@/context/AuctionContext";
import {CatalogueRows} from "@/components/CatalogueRows";
import {draftTier,draftTiers} from "@/lib/franchiseAI";
import {Crest,Photo,Badge} from "../admin/ui";
import {playerColors} from "@/components/PlayerIdentity";
import {colors,stamp} from "../admin/model";
import {Grades,Shortlist,Rating,Exchanges} from "./DraftExtras";
import {OwnerDashboard} from "./OwnerDashboard";
import "./future.css";
import "../admin/draft-links.css";


export function DraftPool({setup,saved=false}:{saved?:boolean;setup?:{players:Player[];locked:boolean;edit:(p:Player)=>void}}){
  const app=useAuction();
  const {franchises,watchlists,wishlistBusy}=app;
  const players=setup?.players??app.players;
  const mine=app.role==="team_owner"?app.activeFranchise:null;
  const [input,type]=useState(""), [category,choose]=useState(""), [filter,view]=useState(saved?"saved":"available");
  const query=useDeferredValue(input.trim());
  const matches=useMemo(()=>playerSearch(query),[query]);
  const map=useMemo(()=>new Map(players.map(p=>[p.id,p])),[players]);
  const list=useMemo(()=>watchlists.filter(w=>mine&&w.franchiseId===mine.id),[watchlists,mine?.id]);
  const wanted=useMemo(()=>new Set(list.map(w=>w.playerId)),[list]);
  const rows=useMemo(()=>players.filter(p=>
    (filter==="all"||filter==="available"&&!p.soldToFranchiseId||filter==="saved"&&wanted.has(p.id)&&!p.soldToFranchiseId)&&
    (!category||(category==="Emerging"?p.isUncapped&&!p.isOverseas:p.category===category))&&
    matches(p)
  ),[matches,players,filter,category,wanted]);
  return <div className="future">
    {mine&&<Shortlist find={map} items={list} busy={wishlistBusy} save={app.saveWishlist}/>}
    {mine&&app.wishlistIssue&&<p role="alert">{app.wishlistIssue}</p>}
    <section className="future-box">
      <h2>Draft pool <Badge>{rows.length}</Badge></h2>
      <div className="ad-wrap">
        <input type="search" className="ad-grow" aria-label="Find players" placeholder="Name, role or country" value={input} onChange={e=>type(e.target.value)}/>
        <select aria-label="Category" value={category} onChange={e=>choose(e.target.value)}><option value="">All categories</option>
          {draftTiers.slice(0,-1).map(t=><option key={t}>{t}</option>)}</select>
        <select aria-label="Pool filter" value={filter} onChange={e=>view(e.target.value)}>
          <option value="available">Available</option><option value="all">All players</option>
          {mine&&<option value="saved">My shortlist</option>}
        </select>
      </div>
      {!rows.length&&<p>No players match these filters.</p>}
      <CatalogueRows items={rows} className="hd-list-batch draft-grid" render={p=>{
        const team=franchises.find(t=>t.id===p.soldToFranchiseId);
        return <div className="future-row draft-card" style={team?colors(team):playerColors(p)} key={p.id}><Photo p={p}/><div className="ad-grow"><b>{p.name}</b>
          <small>{p.category} · {p.primaryRole} · {p.nationality}</small><Rating p={p}/></div>
          {team?<Crest team={team}/>:setup?<button className="ad-btn" disabled={setup.locked} aria-label={"Edit "+p.name} onClick={()=>setup.edit(p)}>Edit</button>:mine&&<button aria-label={"Shortlist "+p.name} aria-pressed={wanted.has(p.id)} className="ad-btn" disabled={wishlistBusy} onClick={()=>app.toggleWatchlist(mine.id,p.id)}>
            <Heart fill={wanted.has(p.id)?"currentColor":"none"}/></button>}
        </div>;
      }}/>
    </section>
  </div>;
}

export default function DraftPanels({tab}:{tab:string}){
  const {settings,franchises,players,activeFranchise,auctionStatus,role,draftMove}=useAuction();
  const [busy,wait]=useState(false),[error,tell]=useState("");
  const d=settings.draft!, picks=d.picks??[], n=franchises.length, done=auctionStatus==="Completed";
  const mine=role==="team_owner"?activeFranchise:null;
  const byId=useMemo(()=>new Map(players.map(p=>[p.id,p])),[players]);
  const next=mine?d.order?.indexOf(mine.id,picks.length)??-1:-1;
  const rules=<section className="future-box"><h2>Round guide</h2>
    <p>{d.snake?"The order reverses each round.":"The draw order repeats each round."} Each team has {d.seconds}s per pick. An expired turn triggers an automatic pick.</p>
    {d.retained&&<p>Round one is reserved for returning players. Live picks begin in round two.</p>}
    {draftTiers.map(t=><div key={t} className="future-row draft-card" data-tier={t}><b>{t}</b><span>Rounds {Array.from({length:18},(_,i)=>i+1).filter(r=>draftTier(r)===t).join(", ")}</span></div>)}
    <p>Pick 18 players including 3–6 overseas, at least two local uncapped players and one wicketkeeper. Emerging rounds are for local uncapped players. Supplementary rounds are open.</p>
    <p>If no eligible player remains in the current category, the pool opens to other eligible players. Teams can exchange future picks within the same round.</p>
  </section>;
  if(tab==="rules")return <div className="future">{rules}</div>;
  if(tab==="players"||tab==="wishlist")return <DraftPool saved={tab==="wishlist"}/>;
  if(tab==="trades"&&mine&&!done)return <div className="future">
    <h2>Pick trades</h2>
    {error&&<p role="alert">{error}</p>}
    {auctionStatus!=="Live"?<p>Trading is available during live rounds.</p>:
      <Exchanges d={d} teams={franchises} mine={mine.id} busy={busy} command={async(op,choice)=>{
        if(busy)return;
        wait(true);tell("");
        try{
          if(!draftMove)throw Error("Reconnect to the draft to exchange picks.");
          await draftMove(d.revision,op,choice);
        }catch(e){tell((e as Error).message)}finally{wait(false)}
      }}/>}
  </div>;
  const history=(limit:number)=><section className="future-box"><h2>{limit?"Recent selections":"Pick results"} <Badge>{picks.length}</Badge></h2>
    {!picks.length&&<p>The first selection will appear here.</p>}
    {picks.slice(-limit).reverse().map(({player,team,auto,retained},i)=>{
      const p=byId.get(player), club=franchises.find(t=>t.id===team), num=picks.length-i;
      return p&&club&&<div className="future-row draft-card" style={colors(club)} key={player}><b>#{num}</b><Photo p={p}/>
        <div className="ad-grow"><b>{p.name}</b><small>{club.name} · {retained?'Retained':draftTier(Math.ceil(num/n))}{auto?" · Auto":""}</small></div><Crest team={club}/></div>;
    })}
  </section>;
  if(tab==="results")return <div className="future">{done&&<Grades teams={franchises} players={players}/>}{history(0)}</div>;
  const squads=(onlyMine:boolean,compact=false)=><div className={onlyMine?"future":"future-pair"}>
    {franchises.filter(t=>!onlyMine||t.id===mine?.id).map(t=>{
      const squad=picks.flatMap((pick,i)=>{
        const p=byId.get(pick.player);
        return p&&pick.team===t.id?[{p,i}]:[];
      });
      return <section id={"draft-club-"+t.id} key={t.id} className="future-box draft-roster" style={colors(t)}>
        <div className="ad-line draft-card"><Crest team={t}/><div className="ad-grow"><h2>{t.name}</h2>
          <small>{t.ownerName||(settings.aiOwners?.[t.id]?"AI · "+settings.aiOwners[t.id]:"Open seat")}</small></div><b>{squad.length}/18</b></div>
        <progress value={squad.length} max={18} aria-label={t.name+" picks"}/>
        <div className="ad-wrap"><Badge>{squad.filter(({p})=>p.isOverseas).length} overseas</Badge>
          <Badge>{squad.filter(({p})=>p.isUncapped&&!p.isOverseas).length} emerging</Badge>
          <Badge>{squad.filter(({p})=>p.primaryRole==="Wicketkeeper").length} keepers</Badge></div>
        {!compact&&squad.map(({p,i})=><div className="future-row draft-card" key={p.id}><Photo p={p}/><div className="ad-grow"><b>{p.name}</b>
          <small>#{i+1} · {picks[i].retained?'Retained':draftTier(Math.floor(i/n)+1)} · {p.primaryRole}</small></div><Rating p={p}/></div>)}
      </section>;
    })}
  </div>;
  if(tab==="squad"||tab==="teams")return <div className="future">{squads(tab==="squad"&&!!mine)}</div>;
  return <div className="future">
    <section className="future-hero draft-card" style={mine?colors(mine):undefined}><div><small>{role==="admin"?"HOST DASHBOARD":mine?"OWNER DASHBOARD":"VIEWER DASHBOARD"}</small>
      <h2>{done?"Draft complete":next===picks.length?"Your turn to pick":next>=0?"Your next pick · #"+(next+1):d.order?auctionStatus+" · Round "+(Math.floor(picks.length/n)+1):stamp(settings.scheduledStartTime)}</h2>
      <p>{n} franchises · {picks.length} of {18*n} picks · {d.seconds}s per turn</p></div>
      <div className="ad-wrap">{mine&&<a href="#wishlist" className="ad-btn">My shortlist</a>}<a href="#room" className="ad-btn ad-go">Open draft board →</a></div>
    </section>
    <div className="future-pair">{mine?squads(true,true):rules}{history(4)}</div>
    {mine&&<OwnerDashboard team={mine}/>}
  </div>;
}
