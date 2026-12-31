import {ContinuePlay} from "@/components/ContinuePlay";
import {PlayShortcuts} from "@/components/PlayShortcuts";
import {useEffect,useState} from "react";
import {ArrowRight,CalendarDays,Crown,Flag,Gavel,Layers,Plus,Shield,Trophy,Users} from "lucide-react";
import {TabRefresh} from "@/components/TabRefresh";
import {multiRoomEnabled,scoped} from "@/lib/supabase";
import {careerApi} from "@/lib/careerApi";
import type {Career} from "@/lib/career";
import {AuctionCard,type CardSummary} from "./AuctionCard";
import {Badge,Crest} from "./ui";
import {otherMemberships} from "../auction/OwnerDashboard";

function Recap(){
  const [data,set]=useState<Career>();
  useEffect(()=>{
    let alive=true;
    if(multiRoomEnabled)careerApi<Career>("hd_recap").then(v=>{if(alive)set(v)}).catch(()=>{});
    return ()=>{alive=false};
  },[]);
  const last=data?.history?.[0];
  const awards=data?.history?.filter(x=>x.title||x.best||x.master)??[];
  return <div className="hc-grid">
    <a className="hc-panel" href="/career#achievements"><small>RECENT ACHIEVEMENTS</small>
      <h3>{awards.length?[awards[0].title&&"Champion",awards[0].best&&"Best Squad",awards[0].master&&"Auction Master"].filter(Boolean).join(" · "):"Trophy cabinet"}</h3>
      <span>{awards[0]?.report.name??"See the awards you can earn as an owner."} →</span></a>
    <a className="hc-panel" href="/career#history"><small>LATEST SEASON</small>
      <h3>{last?.report.name??"Season history"}</h3><span>{last?last.report.table.find(t=>t.team===last.report.champion)?.name+" won the final":"Review archived results and records."} →</span></a>
  </div>
}

type Props={listing:CardSummary[];screen:string;user:string;superAdmin:boolean;busy:boolean;refresh:()=>Promise<void>;open:(id:string)=>void;navigate:(id?:string)=>void};
export default function CompetitionHome({listing,screen,user,superAdmin,busy,refresh,open,navigate}:Props){
  const [q,search]=useState("");
  const [filter,select]=useState("all");
  const overview=!["rooms","drafts","teams","tournaments"].includes(screen);
  const draft=screen==="drafts";
  const recent=listing.filter(h=>h.activity?.at).sort((a,b)=>b.activity!.at-a.activity!.at).slice(0,3);
  const visible=listing.filter(h=>screen!=="tournaments"||h.status==="Completed").filter(h=>!draft||h.draft).filter(h=>overview||draft||filter==="all"||(filter==="draft")===!!h.draft)
    .filter(h=>[h.name,h.season,...h.franchises.map(f=>f.name)].join(" ").toLowerCase().includes(q.toLowerCase().trim()));
  const groups=[
    ["Live now",visible.filter(h=>["Live","Paused"].includes(h.status)),Gavel],
    ["Upcoming",visible.filter(h=>!["Live","Paused","Completed"].includes(h.status)).sort((a,b)=>(a.scheduledStartTime||"z").localeCompare(b.scheduledStartTime||"z")),CalendarDays],
    ["Completed",visible.filter(h=>h.status==="Completed"),Flag]
  ] as const;
  const links=[["","Overview"],["rooms","My rooms"],["drafts","PSL drafts"],["teams","My teams"],["tournaments","Tournaments"]];
  return <section className="hc-home">
    <div className="hc-banner"><div><small>COMPETITION HUB</small><h1>Welcome, <span>{user}</span></h1>
      <p>{listing.length} hosted · {listing.filter(h=>h.status==="Live").length} live</p></div>
      <div className="ad-wrap"><button className="ad-btn ad-go" onClick={()=>navigate("create")}><Plus/>Create competition</button>
        <a className="ad-btn" href="/career"><Users/>Join room</a><a className="ad-btn" href="/join">Use invite</a>
        {superAdmin&&<button className="ad-btn" onClick={()=>navigate("platform")}><Crown/>Super admin</button>}
      </div>
    </div>
    <nav className="hub-tabs" aria-label="Dashboard">{links.map(([id,label])=><button key={id} className="ad-btn" aria-pressed={id?screen===id:overview} onClick={()=>{search("");select("all");navigate(id)}}>{label}</button>)}
      <PlayShortcuts/>
    </nav>
    {overview&&<ContinuePlay rooms={listing.map(h=>h.id)}/>}
    {screen==="teams"?<TeamMemberships/>:<>
      <div className="ad-wrap">
        <h2 className="ad-grow">{screen==="tournaments"?"Tournament centre":draft?"PSL drafts":overview?"Competitions":"My rooms"}</h2>
        {screen==="tournaments"&&<a className="ad-btn" href="/practice#tournament">Try a practice tournament</a>}
        <TabRefresh reload={refresh} label="Competitions" disabled={busy}/>
        {!overview&&screen!=="tournaments"&&<>{multiRoomEnabled&&<button className="ad-btn" onClick={()=>navigate("create-draft")}><Layers/>Create PSL draft</button>}
        {!draft&&<button className="ad-btn" onClick={()=>navigate("create-auction")}><Gavel/>Create auction</button>}</>}
      </div>
      {screen==="tournaments"&&<p>Finish an auction or draft to unlock tournament setup. Select the participating teams, review their XIs and choose match settings.</p>}
      {!overview&&<div className="ad-wrap"><label className="ad-field ad-grow"><input type="search" aria-label="Find competition" placeholder="Find a competition, league or team" value={q} onChange={e=>search(e.target.value)}/></label>
        {!draft&&<label className="ad-field"><select value={filter} aria-label="Room format" onChange={e=>select(e.target.value)}><option value="all">All formats</option><option value="auction">Auction</option><option value="draft">Draft</option></select></label>}</div>}
      {groups.map(([label,rows,Icon])=>rows.length>0&&<section className="hc-list" key={label}>
        <h3 className="ad-line"><Icon size={17}/>{label} <Badge>{rows.length}</Badge></h3>

        {(overview?rows.slice(0,3):rows).map(h=><div key={h.id}><AuctionCard room={h} open={()=>open(h.id)}/>
          {h.status==="Completed"&&h.shared&&<a className="ad-btn hc-trophy" href={"/auction?auction="+encodeURIComponent(h.id)+"#tournament"}><Trophy/>{h.started?"Match centre":"Tournament setup"}<ArrowRight/></a>}</div>)}
        {overview&&rows.length>3&&<button className="ad-btn" onClick={()=>navigate("rooms")}>See all rooms <ArrowRight/></button>}
      </section>)}
      {overview&&!listing.length&&!busy&&<p className="hc-panel">Host your first competition, join with an invitation or <a href="/practice#quick">play a practice match</a>.</p>}
      {!visible.length&&!overview&&<p className="ad-empty">No matching rooms here.</p>}
      {overview&&<>
        {recent.length>0&&<section className="hc-panel"><small>RECENT ACTIVITY</small>
          {recent.map(h=><button className="ad-wrap" key={h.id} onClick={()=>open(h.id)}>
            <strong>{h.name}</strong><span className="ad-grow">{h.activity?.description}</span>
            <time>{new Date(h.activity!.at).toLocaleString()}</time><ArrowRight size={16}/></button>)}
        </section>}
        <Recap/>
      </>}
      {scoped&&<a href="/admin?legacy=1">Original auction dashboard →</a>}
    </>}
  </section>;
}

function TeamMemberships(){
  const [rows,set]=useState<Awaited<ReturnType<typeof otherMemberships>>>();
  const [error,tell]=useState("");
  const load=async()=>{tell("");try{set(await otherMemberships())}catch{tell("Could not load team memberships.")}};
  useEffect(()=>{void load()},[]);
  return <section className="hc-list">
    <div className="ad-wrap"><h2 className="ad-grow">My teams</h2><TabRefresh label="My teams" reload={load}/></div>
    {error||(!rows?"Loading…":!rows.length?<p><Shield/>Join a team with a private link or choose an open seat in <a href="/career">public rooms</a>.</p>:rows.map(r=>
      <a className="hc-panel" key={r.id} href={(r.id==="psl12-main"?"/auction?legacy=1":"/auction?auction="+encodeURIComponent(r.id))+"#squad"}>
        <div className="ad-line"><Crest team={r.team}/><strong>{r.team.name}</strong><Badge>{r.status}</Badge></div><span>{r.name} →</span>
      </a>))}
  </section>
}
