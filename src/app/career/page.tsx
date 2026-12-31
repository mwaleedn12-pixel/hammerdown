"use client";
import {GameNav} from "@/components/GameNav";
import {useEffect,useState} from "react";
import {ArrowLeft,Award,ChevronRight,Eye,Medal,RefreshCw,Trophy} from "lucide-react";
import {useMotionPreference,usePreference} from "@/components/HammerdownFrame";
import {practiceHistory,type Career,type RecordRow} from "@/lib/career";
import {careerApi} from "@/lib/careerApi";
import {viewerLink} from "@/lib/viewer";
import "../admin/admin.css";
import "../admin/desk-refresh.css";
import "../auction/future.css";
import "./career.css";
import {ResultCard} from "@/components/ResultCard";
import Profile from "./Profile";
import dynamic from "next/dynamic";
import {points,tier} from "@/lib/ownerLevel";
const Progress=dynamic(()=>import("./Progress"));
const Clubhouse=dynamic(()=>import("./Clubhouse"));

const tabs={profile:"My career",progress:"Solo rewards",rooms:"Public rooms",rankings:"Leaderboard",achievements:"Achievements",history:"Season history",practice:"Practice history",social:"Clubhouse"};
const groups=[["My record","profile","progress","achievements","history","practice"],["Community","rooms","rankings","social"]] as const;
type Tab=keyof typeof tabs;
type Listed={id:string;name:string;league:string;draft:boolean;status:string;start?:string;teams:number;available:{id:string;name:string}[]};
function Rooms({rooms}:{rooms:Listed[]}){
  const [search,find]=useState(""),[mode,choose]=useState("");
  const visible=rooms.filter(r=>(!mode||mode===(r.draft?"draft":"auction"))&&
    [r.name,r.league,...r.available.map(t=>t.name)].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  return <>
    <div className="ad-wrap">
      <label className="ad-grow"><input aria-label="Search rooms" type="search" placeholder="Search by room, league or open team" value={search} onChange={e=>find(e.target.value)}/></label>
      <select aria-label="Format" value={mode} onChange={e=>choose(e.target.value)}>
        <option value="">All formats</option><option value="auction">Auctions</option><option value="draft">Drafts</option>
      </select>
    </div>
    {!visible.length&&<div className="future-box"><h2>{rooms.length?"No matches":"No public rooms yet"}</h2>
      <p>{rooms.length?"Try another search or format.":"Hosts can list a room in the Teams tab. You can also try a solo draft while you wait."}</p></div>}
    <div className="future-pair">{visible.map(r=><section key={r.id} className="future-box">
      <div className="ad-wrap"><small className="ad-grow">{r.league} · {r.draft?"Draft":"Auction"}</small><strong className="career-status">{r.status}</strong></div>
      <h2>{r.name}</h2><p>{r.teams} teams · {r.start?new Date(r.start).toLocaleString():"Start time pending"}</p>
      <div className="ad-wrap"><a className="ad-btn ad-go" href={viewerLink({id:r.id,roomCode:""},location.origin,true)}><Eye/>Watch room</a>
        <span>{r.available.length?r.available.length+" open teams":"Viewers only"}</span></div>
      {!!r.available.length&&<details><summary>Join as an owner</summary><p>Choose a team and confirm your account to claim it.</p>
        <div className="ad-wrap">{r.available.map(t=><a className="ad-btn" key={t.id} href={"/join?auction="+encodeURIComponent(r.id)+"#"+new URLSearchParams({team:t.id,invite:"public-seat"})}>{t.name}<ChevronRight/></a>)}</div>
      </details>}
    </section>)}</div>
  </>;
}

function Rankings({data,reload}:{data:Career;reload:()=>void}){
  const [name,set]=useState(data.nickname??""),[busy,wait]=useState(false),[error,tell]=useState("");
  async function save(nick:string){
    wait(true);tell("");
    try{await careerApi("hd_alias",{nick});reload()}catch(e){tell((e as Error).message)}finally{wait(false)}
  }
  return <>
    <section className="future-box">
      <h2>Global top 100</h2>
      <p>Ranked by titles, then league wins and Best Squad awards. Only shared tournaments confirmed by the host count.</p>
      {data.unranked&&<p>Your scores are currently hidden by a moderator.</p>}
      {data.signed&&<form onSubmit={e=>{e.preventDefault();save(name.trim())}}>
        <label>Public name<input maxLength={24} placeholder="Choose a nickname" value={name} onChange={e=>set(e.target.value)}/></label>
        <button className="ad-btn ad-go" disabled={busy||name.trim().length<3||name.trim()===data.nickname}>{data.nickname?"Update name":"Publish my scores"}</button>
        {data.nickname&&<button type="button" className="ad-btn" disabled={busy} onClick={()=>save("")}>Hide my scores</button>}
      </form>}
      {error&&<p role="alert">{error}</p>}
      {data.leaders.length?<div className="future-table"><table><thead><tr><th>Rank</th><th>Owner</th><th>Titles</th><th>Wins</th><th>Best squad</th><th>Seasons</th></tr></thead>
        <tbody>{data.leaders.map((l,i)=><tr key={l.nickname} className={l.nickname===data.nickname?"career-me":""}>
          <td>{i+1}</td><th><a href={"/career?owner="+encodeURIComponent(l.nickname)+"#social"}>{l.nickname}</a>{l.nickname===data.nickname?" · You":""}<small>{tier(points(l.seasons,l.wins,l.titles))}</small></th><td>{l.titles}</td><td>{l.wins}</td><td>{l.best}</td><td>{l.seasons}</td>
        </tr>)}</tbody></table></div>:<p>No owners have published scores yet.</p>}
    </section>
  </>;
}
const medals=[
  ["title","Champion","Win a tournament.",Trophy],
  ["best","Best Squad","Finish with the highest squad rating. League wins break ties.",Medal],
  ["master","Auction Master","Win a tournament with a squad built at auction.",Award]
] as const;

function History({records,local,awards}:{records:RecordRow[];local:boolean;awards:boolean}){
  return <>
    {local&&<p>Saved on this browser only. Practice trophies stay separate from your global results.</p>}
    {(awards||local)&&<div className="future-awards">{medals.map(([key,label,hint,Icon])=>{
      const total=records.filter(r=>r[key]).length;
      return <section className={"future-box"+(total?" career-medal":"")} key={key}><Icon size={32}/>
        <h2>{label}</h2><small>{total?"Earned × "+total:"Locked"}</small><p>{hint}</p></section>;
    })}</div>}
    {!records.length&&<section className="future-box"><h2>Your first season awaits</h2>
      <p>After the final, {local?"choose Archive season":"the host can archive the season"} in Match centre to save the standings and trophies.</p>
    </section>}
    {records.map(({report:r,...entry})=>{
      const club=(team:string)=>r.table.find(x=>x.team===team)?.name;
      const earned=medals.filter(([key])=>entry[key]);
      if(awards&&!earned.length)return null;
      const next=entry.next&&encodeURIComponent(entry.next);
      return <article className="future-box" key={entry.id}>
        <small>SEASON {r.number} · {r.league} · {r.draft?"Draft":"Auction"} · {new Date(entry.date).toLocaleDateString()}</small>
        <div className="ad-wrap"><h2 className="ad-grow">{r.name}</h2>{entry.team?club(entry.team):"Host"}</div>
        <div className="ad-wrap"><Trophy/><strong>{club(r.champion)} won the final</strong>
          {earned.map(([key,label])=><span className="career-status" key={key}>{label}</span>)}</div>
        <ResultCard label="Champion card" title="Champions" subtitle={club(r.champion)??r.champion}
          lines={[r.name+" · Season "+r.number,...r.awards.slice(0,3).map(a=>a.label+" · "+a.player+" · "+a.stat)]}/>
        <details><summary>Standings & records</summary>
          <div className="future-awards">{r.awards.map(a=><div key={a.label}><small>{a.label}</small><strong>{a.player}</strong><p>{a.stat}</p></div>)}</div>
          <div className="future-table"><table><thead><tr><th>Team</th><th>Wins</th><th>NRR</th><th>Squad rating</th></tr></thead>
            <tbody>{r.table.map(t=><tr key={t.team} className={entry.team===t.team?"career-me":""}><th>{t.name}</th><td>{t.won}</td><td>{t.nrr}</td><td>{t.score}</td></tr>)}</tbody>
          </table></div>
        </details>
        {!local&&<div className="ad-wrap"><a className="ad-btn" href={"/auction?auction="+encodeURIComponent(entry.id)+"#tournament"}>Match centre</a>
          {next&&<a className="ad-btn ad-go" href={entry.team?"/auction?auction="+next+(r.draft?"#dashboard":"#squad"):"/admin?auction="+next+"#"+next}>Open next season</a>}</div>}
      </article>;
    })}
  </>;
}

export default function CareerPage(){
  const [bright]=usePreference("hammerdown.bright",false),{moving}=useMotionPreference();
  const [tab,show]=useState<Tab>(),[refresh,update]=useState(0);
  const [rooms,list]=useState<Listed[]>(),[data,set]=useState<Career>(),[local,read]=useState<RecordRow[]>([]);
  const [error,tell]=useState("");
  useEffect(()=>{
    function change(){
      const key=location.hash.slice(1) as Tab;
      show(Object.hasOwn(tabs,key)?key:"rooms");
    }
    change();window.addEventListener("hashchange",change);
    return ()=>window.removeEventListener("hashchange",change);
  },[]);
  const source=tab==="rooms"||tab==="progress"||tab==="practice"?tab:tab?"career":undefined;
  useEffect(()=>{
    if(!source)return;
    let active=true;
    tell("");list(undefined);set(undefined);
    if(source==="progress")return;
    if(source==="practice"){read(practiceHistory());return}
    const call=source==="rooms"?careerApi<Listed[]>("hd_browse").then(r=>{if(active)list(r)}):
      careerApi<Career>("hd_career").then(r=>{if(active)set(r)});
    call.catch(e=>{if(active)tell(e.message)});
    return ()=>{active=false};
  },[source,refresh]);
  const reload=()=>update(v=>v+1);
  return <div className="hd ad stadium" data-mode="career" data-theme={bright?"bright":"dark"} data-room="false" data-motion={moving?"on":"off"}>
    <main className="ad-main future career-page">
      <GameNav page="/career" fallback={tab&&tab!=="rooms"?"/career":"/"}/>
      <section className="future-hero"><div><small>HAMMERDOWN / CAREER</small><h1>{tab?tabs[tab]:"Career"}</h1></div>
        <button className="ad-btn" onClick={reload} aria-label="Refresh"><RefreshCw/> Refresh</button></section>
      <label className="career-picker"><small>Career menu</small>
        <select value={tab??"rooms"} onChange={e=>{location.hash=e.target.value}}>
          {groups.map(([group,...items])=><optgroup key={group} label={group}>
            {items.map(key=><option key={key} value={key}>{tabs[key]}</option>)}
          </optgroup>)}
        </select>
      </label>
      <nav aria-label="Career" className="career-menu">{groups.map(([group,...items])=>
        <div key={group}><small>{group}</small>{items.map(key=><a key={key} className={"ad-btn"+(tab===key?" ad-go":"")} aria-current={tab===key?"page":undefined} href={"#"+key}>{tabs[key as keyof typeof tabs]}</a>)}</div>)}</nav>
      {error?<div role="alert" className="future-box"><p>{error}</p><div><button className="ad-btn" onClick={reload}>Try again</button></div></div>:
        tab==="progress"?<Progress key={refresh}/>:
        tab==="practice"?<History records={local} local awards={false}/>:
        tab==="rooms"&&rooms?<Rooms rooms={rooms}/>:
        tab==="social"&&data?<Clubhouse signed={data.signed}/>:
        tab==="profile"&&data?data.signed?<Profile data={data} reload={reload}/>:<a className="ad-btn ad-go" href="/#login">Sign in to see your career</a>:
        tab==="rankings"&&data?<Rankings data={data} reload={reload}/>:
        (tab==="history"||tab==="achievements")&&data?data.signed?<History records={data.history} awards={tab==="achievements"} local={false}/>:
        <div><a className="ad-btn ad-go" href="/#login">Sign in to see your career</a></div>:
        <p role="status">Loading…</p>}
    </main>
  </div>;
}
