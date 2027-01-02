"use client";
import {useBackStep} from "@/components/StepBack";
import {MatchRewards} from "@/components/MatchRewards";
import {CreditOffer} from "@/components/CreditOffer";
import {GameNav} from "@/components/GameNav";
import {useEffect,useMemo,useState} from "react";
import dynamic from "next/dynamic";
import {ArrowRight,Trophy,Shield,Gavel,Globe,EyeOff,Star,Calendar,Target,Users} from "lucide-react";
import {usePreference,useMotionPreference} from "@/components/HammerdownFrame";
import {INITIAL_FRANCHISES} from "@/data/initialFranchises";
import {contracted,exchanges,finalsTeams,tourGame,candidates,finish,maxSpend,modes,nations,newGame,offers,offseason,recruit,renew,simulate,slotOf,target,weekOf,type Arena,type Mode} from "@/lib/arena";
import {points,tier} from "@/lib/ownerLevel";
import {ratingsFor} from "@/lib/ratings";
import {Crest,Photo} from "../admin/ui";
import "../admin/admin.css";
import "../admin/desk-refresh.css";
import "../auction/future.css";
import "./arena.css";

const Replay=dynamic(()=>import("../auction/MatchCentre").then(m=>m.MatchCentre));
const icons=[Gavel,Users,Star,EyeOff,Globe,Shield,Trophy,Target];
const modesList=Object.keys(modes) as Mode[];
const saveKey=(mode:Mode)=>"hd.arena.1."+mode;
function load(mode:Mode){
  try{
    const g=JSON.parse(localStorage.getItem(saveKey(mode))||"null") as Arena;
    if(g?.mode===mode&&g.clubs?.length===4&&g.squads?.length===4&&
       (mode!=="challenge"||g.seed===weekOf()))return g;
  }catch{}
}

function CareerPanel({g}:{g:Arena}){
  const me=g.clubs[0].id;
  const won=g.history.filter(h=>h.winner===me),wins=g.history.reduce((a,h)=>a+h.wins,0);
  const xp=points(g.history.length,wins,won.length),reputation=Math.min(100,25+won.length*10+wins*2);
  return <section className="future-box">
    <div className="ad-wrap"><b className="ad-grow">{tier(xp)} · Level {1+Math.floor(xp/100)}</b><span>{xp} XP</span>
      <span>Reputation {reputation}/100</span><span>{won.length} trophies</span></div>
    <progress value={xp%100} max={100}/>
    <p>Season objective · Win two matches {g.phase==="results"?(g.history.at(-1)?.objective?"✓":"· Missed"):""}</p>
    <details><summary>Hall of Fame & rivalries</summary>
      {g.clubs.slice(1).map(c=>{
        const games=g.history.flatMap(h=>h.rivals.filter(r=>r.club===c.id)),n=games.filter(r=>r.won).length;
        return <p key={c.id}>vs {c.name} · {n} won · {games.length-n} lost</p>;
      })}
      {!g.history.length&&<p>Complete your first season to start your record.</p>}
      {g.history.slice().reverse().map(h=><details key={h.year}><summary>Season {h.year} · {h.winner===me?"🏆 Champion":h.wins+" wins"} · Top rated {h.star}</summary><p>{h.stats?.map(s=><span className='future-line' key={s.name}>{s.name} · {s.runs} runs · {s.wickets} wickets</span>)}{!h.stats&&h.names.join(" · ")}</p></details>)}
    </details>
  </section>;
}
function poster(g:Arena){
  const champ=g.history.at(-1)!.winner,index=g.clubs.findIndex(c=>c.id===champ),club=g.clubs[index];
  const canvas=document.createElement("canvas");canvas.width=1080;canvas.height=1350;
  const b=canvas.getContext("2d")!,bg=b.createLinearGradient(0,0,850,1350);
  bg.addColorStop(0,"#175167");bg.addColorStop(1,"#0b1026");b.fillStyle=bg;b.fillRect(0,0,1080,1350);
  b.fillStyle="#7cffe0";b.font="bold 29px sans-serif";b.fillText("HAMMERDOWN    /    "+modes[g.mode][0].toUpperCase()+"    /    S"+g.year,76,100);
  b.fillStyle="#ffbe85";b.font="900 100px sans-serif";b.fillText("CHAMPIONS",72,245);
  b.fillStyle="white";b.font="bold 60px sans-serif";b.fillText(club.name,76,334,928);
  finalsTeams(g)[index].forEach(({p},i)=>{
    b.font="bold 36px sans-serif";b.fillStyle="#fff";b.fillText(p.name,80,455+i*73,630);
    b.font="28px sans-serif";b.fillStyle="#a2dfed";b.fillText(p.primaryRole,760,455+i*73);
  });
  b.fillText("SOLO SIMULATION    /    WINNING XI",80,1280);
  const a=document.createElement("a");a.href=canvas.toDataURL();a.download="Hammerdown-Champions-S"+g.year+".png";a.click();
}
type Props={g:Arena;save:(g:Arena)=>void};
function Exhibition({g}:{g:Arena}){
  const tour=useMemo(()=>tourGame(g),[g]);
  const {games,players}=useMemo(()=>simulate(tour),[tour]);
  const [idx,pick]=useState<number>();
  const clubs=new Map(tour.clubs.map(c=>[c.id,c]));
  return <section className="future-box"><h2>International invitational</h2>
    <p>Exhibition · {clubs.get(games.at(-1)!.winner)?.name} lifted the cup. Domestic standings are unchanged.</p>
    {games.map((m,i)=><button className="ad-btn arena-score" key={i} onClick={()=>pick(idx===i?undefined:i)}><small>{m.stage}</small>
      <b>{clubs.get(m.first.team)?.shortName} {m.first.runs}/{m.first.wickets} · {clubs.get(m.second.team)?.shortName} {m.second.runs}/{m.second.wickets}</b>
      <span>{clubs.get(m.winner)?.shortName} won</span></button>)}
    {idx!==undefined&&<Replay key={idx} game={games[idx]} names={new Map(players.map(p=>[p.id,p]))} clubs={clubs}/>}
  </section>;
}
function LeagueBreak({g,save}:Props){
  const {games}=useMemo(()=>simulate(g,true),[g]);
  const pairs=useMemo(()=>exchanges(g),[g]);
  const clubs=new Map(g.clubs.map(c=>[c.id,c.shortName]));
  const [idx,set]=useState(-1);
  const pair=pairs[idx];
  return <section className="future-box"><small>LEAGUE COMPLETE · BEFORE THE SEMI-FINALS</small><h2>Transfer window</h2>
    {games.map((m,i)=><div className="future-line" key={i}><span>{clubs.get(m.first.team)} {m.first.runs}/{m.first.wickets} · {clubs.get(m.second.team)} {m.second.runs}/{m.second.wickets}</span><strong>{clubs.get(m.winner)} won</strong></div>)}
    <p>Make one permanent trade for a player in the same role within four SIM points. Multi-year deals are protected.</p>
    <select aria-label="Trade before playoffs" value={idx} onChange={e=>set(+e.target.value)}>
      <option value={-1}>Keep my XI</option>
      {pairs.map(({give,get,club},i)=><option key={i} value={i}>{give.name} ({ratingsFor(give).overall}) → {get.name} ({ratingsFor(get).overall}) · {club.shortName}</option>)}
    </select>
    <button className="ad-btn ad-go" onClick={()=>save(finish({...g,exchange:pair?[pair.give.id,pair.get.id]:undefined}))}>Play cup</button>
  </section>;
}
function Results({g,save}:Props){
  const {games,players}=useMemo(()=>simulate(g),[g]);
  const [match,pick]=useState<number>();
  useBackStep(match!==undefined,()=>pick(undefined));
  const clubs=new Map(g.clubs.map(c=>[c.id,c])),names=new Map(players.map(p=>[p.id,p]));
  const winner=g.history.at(-1)!.winner;
  return <>
    <div className="future-hero cup-reveal"><div><small>{winner===g.clubs[0].id?"YOU WON THE CUP":"CHAMPIONS"}</small>
      <h2>{clubs.get(winner)?.name}</h2></div><Trophy size={44}/></div>
    <MatchRewards id={["arena",g.mode,g.seed,g.year].join("/")} games={games} team={g.clubs[0].id} name={g.clubs[0].name} champion={winner}/>
    <div className="ad-wrap"><button className="ad-btn" onClick={()=>poster(g)}>Download winners poster</button>
      {g.mode==="career"&&<button className="ad-btn ad-go" onClick={()=>save(offseason(g))}>Review contracts · Season {g.year+1}</button>}</div>
    {g.mode==="career"&&<><div className="ad-wrap"><strong>Next season · +{g.history.at(-1)?.bonus??0} sponsor credits</strong>
      {!g.tour&&<button className="ad-btn" onClick={()=>save({...g,tour:true})}>Play international invitational</button>}</div>
      {g.tour&&<Exhibition g={g}/>}</>}
    <section className="future-box"><h2>Scorecards</h2>
      {games.map((m,i)=><button key={i} className="ad-btn arena-score" aria-pressed={match===i} onClick={()=>pick(i===match?undefined:i)}>
        <small>{m.stage}</small><b>{clubs.get(m.first.team)?.shortName} {m.first.runs}/{m.first.wickets} · {clubs.get(m.second.team)?.shortName} {m.second.runs}/{m.second.wickets}</b>
        <span>{clubs.get(m.winner)?.shortName} won</span></button>)}
    </section>
    {match!==undefined&&<Replay key={match} game={games[match]} names={names} clubs={clubs}/>}
  </>;
}
function Desk({g,save}:Props){
  const locked=contracted(g);
  const [selected,choose]=useState<string[]>([]),[years,term]=useState(1);
  const kept=Array.from(new Set([...locked,...selected]));
  const squads=g.phase==="results"?finalsTeams(g):g.squads;
  const [bid,offer]=useState(7),[young,scout]=useState(false);
  const open=slotOf(g),career=g.mode==="career",draft=g.mode==="world",blind=g.mode==="blind";
  const pool=useMemo(()=>open<0||g.phase!=="recruit"?[]:candidates(g).map(p=>({
    p,best:blind||draft?0:offers(g,p)[0]?.bid??0
  })),[g,open,blind,draft]);
  const choices=useMemo(()=>young?pool.slice().sort(({p:a},{p:b})=>Number(b.age<24)-Number(a.age<24)||a.age-b.age):pool,[pool,young]);
  const cap=maxSpend(g),price=Math.min(cap,bid);
  const mine=g.squads[0],club=g.clubs[0];
  return <>
    <header className="future-hero"><div><small>{modes[g.mode][0]} · Season {g.year}</small>
      <h1>{club.name}</h1><p>{mine.length} / 11 signed {draft||g.mode==="knockout"?"":" · "+g.funds[0]+" credits left"}</p></div>
      {draft?<Globe size={45}/>:<Crest team={club}/>}</header>
    {career&&<details className="future-box"><summary>Career · {g.history.filter(h=>h.winner===club.id).length} trophies · Win two matches this season</summary><CareerPanel g={g}/></details>}
    {g.phase==="results"?<Results g={g} save={save}/>:g.phase==="renew"?<section className="future-box">
      <h2>Contract renewals</h2><p>Keep up to eight players at six credits each. {kept.length} selected · {100+(g.bonus??0)-6*kept.length} available for recruitment.</p>
      <p>Simulation ages advance each season. Under 24s gain three rating points. Players retire at 38.</p>
      {g.history.at(-1)?.names.filter(n=>!mine.some(x=>x.p.name===n)).map(n=><p key={n}>{n} · Retired</p>)}
      <label>New contract length <select value={years} onChange={e=>term(+e.target.value)}>{[1,2,3].map(n=><option key={n} value={n}>{n} season{n===1?"":"s"}</option>)}</select></label>
      {mine.map(({p})=><label className="ad-wrap" key={p.id}><input type="checkbox" checked={kept.includes(p.id)} disabled={locked.includes(p.id)||kept.length>=8&&!kept.includes(p.id)}
        onChange={e=>choose(e.target.checked?[...kept,p.id]:kept.filter(id=>id!==p.id))}/><Photo p={p}/><b>{p.name}</b><span>{locked.includes(p.id)?"Signed through S"+g.contracts![p.id]+" · ":""}Age {p.age} · SIM {ratingsFor(p).overall}</span></label>)}
      <button className="ad-btn ad-go" onClick={()=>{save(renew(g,kept,years));choose([])}}>Confirm contracts & recruit</button>
    </section>:career&&g.window?<LeagueBreak g={g} save={save}/>:open<0?<section className="future-box"><h2>Ready for the cup</h2>
      <p>{g.mode==="knockout"?"Two semi-finals and a final.":"Six league games, two semi-finals and a final."} Select a pitch and simulate the fixtures.</p>
      <select aria-label="Pitch" value={g.pitch} onChange={e=>save({...g,pitch:e.target.value as Arena["pitch"]})}>
        {["Balanced","Green","Flat","Spin-friendly"].map(v=><option key={v}>{v}</option>)}</select>
      {career?<><div className="future-pair">
        <label>Coaching · Morale {g.morale??60}/100<select value={g.coach??""} onChange={e=>save({...g,coach:e.target.value as Arena["coach"]})}>
          <option value="">Standard</option><option value="Batting">Batting +4</option><option value="Bowling">Bowling +4</option><option value="Academy">Academy · train one U24</option>
        </select></label>
        <label>Season sponsor<select value={g.sponsor??"Guaranteed"} onChange={e=>save({...g,sponsor:e.target.value as Arena["sponsor"]})}>
          <option value="Guaranteed">Guaranteed +4 credits</option><option value="Win bonus">+7 for 3 wins · +15 for title</option></select></label>
        {g.coach==="Academy"&&<label>Extra development (+3 next season)<select value={g.academy??""} onChange={e=>save({...g,academy:e.target.value})}>
          <option value="">Choose an under-24 player</option>{mine.filter(x=>x.p.age<24).map(({p})=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
      </div><button className="ad-btn ad-go" onClick={()=>save({...g,window:true})}>Play league</button></>:<button className="ad-btn ad-go" onClick={()=>save(finish(g))}>Play cup</button>}</section>:<>
      <section className="future-box">
        <div className="ad-wrap"><h2 className="ad-grow">{draft?"Draft":"Recruit"} {target(g)==="All-Rounder"?"an":"a"} {target(g)?.toLowerCase()}</h2>
        {career&&<button className="ad-btn" aria-pressed={young} onClick={()=>scout(!young)}>Scout under 24s</button>}</div>
        <p>{draft?"Choose from your national pool. Rivals draft from their own countries.":blind?"Pay your exact offer if you win. Rival offers appear after you submit. Ties go to the rival.":"Set a ceiling. Pay one credit above the best rival offer if you win. You need one credit per open slot."}</p>
        {!draft&&<CreditOffer title={blind?"Sealed offer":"Bid ceiling"} value={price} maximum={cap}
          reserve={g.funds[0]-cap} onChange={offer}/>}
        <small>SIM ratings{career?" and ages":""} are gameplay estimates.</small>
      </section>
      <div className="arena-live ad-wrap" role="status">
        <strong>{mine.length}/11 · {target(g)}</strong><span className="ad-grow">{g.log[0]||"Your selection"}</span>{!draft&&<b>{g.funds[0]} credits left</b>}
      </div>
      <div className="arena-cards">{choices.map(({p,best})=>{
        return <button key={p.id} className="future-box arena-tile arena-pick" onClick={()=>save(recruit(g,p.id,draft?1:price))}>
          <div className="ad-wrap">{g.mode==="legends"?<Star/>:<Photo p={p}/>}<b>{p.name}</b></div>
          <div className="arena-metrics"><small>SIM {ratingsFor(p).overall}</small><span>{career?"Age "+p.age+(p.age<24?" · Prospect":""):p.nationality}</span></div>
          <div className="arena-skills">{(["batting","bowling","fielding"] as const).map((key,i)=><div key={key}><span>{["BAT","BWL","FLD"][i]}</span> {ratingsFor(p)[key]}</div>)}</div>
          <span>{draft?"Draft player":blind?"Submit "+price:best>=price?"Pass to rival · "+best:"Sign for "+(best+1)} <ArrowRight size={16}/></span></button>
      })}</div>
    </>}
    {g.phase!=="renew"&&<div className="future-pair">{g.clubs.map((c,i)=><details className="future-box" key={c.id}>
      <summary>{c.name} · {squads[i].length}/11</summary>{squads[i].map(({p,cost})=><p key={p.id}>{p.name} · {p.primaryRole}{cost?" · "+cost:""}</p>)}</details>)}</div>}
    {g.log.length>0&&<details className="future-box"><summary>Recent selections</summary>{g.log.map((s,i)=><p key={i}>{s}</p>)}</details>}
  </>;
}
export default function ArenaPage(){
  const [recent,remember]=useState<Mode>();
  const [bright]=usePreference("hammerdown.bright",false),{moving}=useMotionPreference();
  const [mode,select]=useState<Mode>(),[choice,choose]=useState(""),[saved,set]=useState<Arena>(),[g,play]=useState<Arena>(),[note,say]=useState("");
  const countries=useMemo(()=>mode==="world"?nations():[],[mode]);
  function open(m?:Mode){
    if(m)history.pushState({hdInternal:true,hdArena:"setup"},"","#"+m);
    else history.replaceState(history.state,"",location.pathname);
    play(undefined);select(m);choose("");say("");set(m?load(m):undefined);
    window.scrollTo(0,0);
  }
  useEffect(()=>{
    const m=location.hash.slice(1) as Mode;
    function restore(event?:PopStateEvent){
      if(location.pathname!=="/arena")return;
      const target=location.hash.slice(1) as Mode;
      const next=modesList.includes(target)?target:undefined;
      const previous=next?load(next):undefined;
      select(next);set(previous);choose("");say("");
      // A full reload offers Resume. Forward can restore a saved game directly.
      play(event?.state?.hdArena==="play"?previous:undefined);
    }
    if(modesList.includes(m))restore();
    window.addEventListener("popstate",restore);
    try{
      const last=localStorage.getItem("hd.arena.last") as Mode;
      if(modesList.includes(last)&&load(last))remember(last);
    }catch{}
    return ()=>window.removeEventListener("popstate",restore);
  },[]);
  function enter(next:Arena){
    if(history.state?.hdArena!=="play")
      history.pushState({hdInternal:true,hdArena:"play"},"","#"+next.mode);
    play(next);
  }
  function back(){
    if(history.state?.hdArena){history.back();return}
    if(g){play(undefined);window.scrollTo(0,0)}
    else open();
  }
  function save(next:Arena){
    if(!g)enter(next);else play(next);
    set(next);
    try{localStorage.setItem(saveKey(next.mode),JSON.stringify(next));localStorage.setItem("hd.arena.last",next.mode);remember(next.mode);say("")}catch{say("Storage unavailable. This session will only last until you leave.")}
    if(next.phase!=="recruit"||slotOf(next)<0)window.scrollTo(0,0);
  }
  return <div className="hd ad stadium" data-theme={bright?"bright":"dark"} data-mode="career" data-motion={moving?"on":"off"}>
    <main className="ad-main future arena">
      <GameNav page="/arena" onBack={g||mode?back:undefined}/>
      {note&&<p role="alert">{note}</p>}
      {g?<Desk g={g} save={save}/>:mode?<section className="future-box">
        <small>SOLO · {mode==="challenge"?"WEEK "+weekOf()+" · "+(55+5*(weekOf()%4))+" CREDITS":"3 AI RIVALS"}</small>
        <h1>{modes[mode][0]}</h1><p>{modes[mode][1]}</p>
        {saved&&<button className="ad-btn ad-go" onClick={()=>enter(saved)}>Resume {saved.clubs[0].name} · Season {saved.year}</button>}
        <label>Choose your {mode==="world"?"country":"franchise"}
          <select value={choice} onChange={e=>choose(e.target.value)}><option value="">Select a side</option>
          {mode==="world"?countries.map(n=><option key={n}>{n}</option>):INITIAL_FRANCHISES.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
        <button className="ad-btn ad-go" disabled={!choice} onClick={()=>{if(!saved||window.confirm("Replace this mode’s saved game on this browser?"))save(newGame(mode,choice))}}>Start new game</button>
      </section>:<>
        <section className="future-hero"><div><small>HAMMERDOWN / SOLO</small><h1>Game modes</h1>
          <p>Four teams. One cup. Each mode saves separately on this browser.</p></div><Calendar size={44}/></section>
        {recent&&<button className="future-box arena-resume" onClick={()=>{
          const latest=load(recent);open(recent);if(latest)enter(latest);
        }}><span><small>CONTINUE PLAYING</small><strong>{modes[recent][0]}</strong></span><ArrowRight/></button>}
        <div className="arena-cards">{modesList.map((m,i)=>{const Icon=icons[i];return <button key={m} className="future-box arena-tile" onClick={()=>open(m)}>
          <div className="arena-tile-head"><Icon size={26}/><small>{m==="mini"?"3 picks":m==="knockout"?"Instant":m==="career"?"Multi-season":m==="challenge"?"Weekly":"11 picks"}</small></div><h2>{modes[m][0]}</h2><p>{modes[m][1]}</p><span>Play <ArrowRight size={16}/></span></button>})}</div></>}
    </main>
  </div>;
}
