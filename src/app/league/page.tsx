"use client";
import {GameNav} from "@/components/GameNav";
import {useEffect,useState,useRef} from "react";
import {ArrowLeft,Radio,Trophy,Users,Check,Copy,Flame,Shield} from "lucide-react";
import {modes,type Mode} from "@/lib/arena";
import {useMotionPreference,usePreference} from "@/components/HammerdownFrame";
import {careerApi} from "@/lib/careerApi";
import "../admin/admin.css";
import "../admin/desk-refresh.css";
import "../auction/future.css";
import "../arena/arena.css";
import "./league.css";

type Card={id:string;player:string;role:string;skill:number;country:string;cost?:number};
type Room={id:string;version:number;mode:Mode;round:number;seconds:number;season:number;ranked:boolean;phase:string;me:number|null;host:boolean;cover:boolean;
  reactions:number;members:{seat:number;ready:boolean;online:boolean;locked:boolean;host:boolean;human:boolean;votes:number}[];
  cards:Card[];teams:{name:string;squad:Card[];funds:number;bid?:number;invite?:string;automated:boolean}[];
  results:{a:number;b:number;x:number;y:number;winner:number}[];left?:boolean};
type Home={signed:boolean;coins:number;skin?:string;wins:number;played:number;
  games:{id:string;mode:Mode;season:number;phase:string;label:string}[];
  inbox:{id:string;mode:Mode;seat:number;label:string;token:string}[];
  leaders:{nickname:string;score:number;wins:number;valuation:number;games:number;skin?:string}[]};
const url=(room:string,seat?:number,token?:string)=>"/league?room="+encodeURIComponent(room)+(token?"#"+new URLSearchParams({seat:String(seat),invite:token}):"");
function api<T>(op:string,args:object={}){
  return careerApi<T>("hd_arena",{op,args}).catch(e=>{if(String(e.message).includes("future-draft.sql"))throw Error("Install future-draft.sql and arena.sql in the same preview database to enable online games.");throw e});
}
function LinkCopy({link,label}:{link:string;label:string}){
  const [state,say]=useState("");
  return <><button className="ad-btn" onClick={async()=>{
    try{await navigator.clipboard.writeText(location.origin+link);say("Copied")}catch{say("Select link")}
  }}><Copy/>{state||label}</button>{state==="Select link"&&<input readOnly onFocus={e=>e.currentTarget.select()} value={location.origin+link}/>}</>;
}
function Hub(){
  const [mode,select]=useState<Mode>("mega"),[cover,setCover]=useState(true),[span,period]=useState("week");
  const [info,set]=useState<Home>(),[busy,wait]=useState(false),[error,tell]=useState("");
  async function load(op="home",pick?:string){
    wait(true);tell("");
    try{
      if(op==="queue"||op==="create"){
        const result=await api<{id:string}>(op,{mode,cover});
        location.assign(url(result.id));return;
      }
      set(await api<Home>(op,{season:span,pick}));
    }catch(e){tell((e as Error).message)}finally{wait(false)}
  }
  useEffect(()=>{void load()},[span]);
  return <>
    <section className="future-hero"><div><small>ONLINE / FOUR SIDES</small><h1>Competition lobby</h1>
      <p>Play with friends or enter a ranked room.</p></div><Users size={45}/></section>
    {error&&<div role="alert" className="future-box">{error}<button className="ad-btn" onClick={()=>load()}>Retry</button></div>}
    {info&&!info.signed&&<a className="ad-btn ad-go" href="/#login">Sign in to compete</a>}
    <div className="future-pair"><section className="future-box">
      <small>FORMAT</small><select aria-label="Online format" value={mode} onChange={e=>select(e.target.value as Mode)}>
        {(Object.keys(modes) as Mode[]).map(m=><option key={m} value={m}>{modes[m][0]}</option>)}</select>
      <p>{mode==="knockout"?"Instant semi-finals and final with auto-picked XIs.":mode==="world"?"Four national sides recruit exclusively from their country.":mode==="mini"?"Eight automatic picks. Sign three more players with 24 credits.":mode==="career"?"Run multiple seasons. The first three signings return for your next season.":mode==="challenge"?"Weekly draw with 55 credits.":mode==="legends"?"Build a classic XI from historic stars.":mode==="blind"?"Submit a hidden offer each round.":"Build an XI in eleven rounds with 100 credits."}</p>
      <label><input type="checkbox" checked={cover} onChange={e=>setCover(e.target.checked)}/> Cover disconnected owners with AI</label>
      <div className="ad-wrap"><button className="ad-btn ad-go" disabled={!info?.signed||busy} onClick={()=>load("create")}>Host private room</button>
      {mode!=="knockout"&&<button className="ad-btn" disabled={!info?.signed||busy} onClick={()=>load("queue")}>Find ranked match</button>}</div>
      <small>Ranked requires four ready owners and a <a href="/career#rankings">public nickname</a>. AI cover is always on in ranked games.</small>
    </section>
    <section className="future-box"><small>OWNER LOCKER</small>
      <h2>{info?.coins??0} coins · {info?.played?Math.round(info.wins*100/info.played):0}% wins</h2>
      <p>Earn 50 for a title, 20 for the runner-up or 10 for a semi-final. Automated picks forfeit rewards. Unlocks keep your balance intact.</p>
      <div className="ad-wrap">{["Ocean","Solar","Aurora"].map((skin,i)=><button key={skin} data-skin={skin} className="ad-btn"
        aria-pressed={(info?.skin||"Ocean")===skin} disabled={!info?.signed||busy||info.coins<[0,50,150][i]} onClick={()=>load("style",skin)}>{skin} · {[0,50,150][i]}</button>)}</div>
      <a className="ad-btn" href="/career#social">Friends & leagues</a>
    </section></div>
    {info?.signed&&<section className="future-box"><div className="ad-wrap"><h2 className="ad-grow">My rooms & invitations</h2><button disabled={busy} className="ad-btn" onClick={()=>load()}>Refresh</button></div>
      {info.inbox.map(x=><a key={x.id+x.seat} className="ad-btn ad-go" href={url(x.id,x.seat,x.token)}>Invite · {x.label} · {modes[x.mode][0]}</a>)}
      {!info.games.length&&!info.inbox.length&&<p>Join a room to see it here.</p>}
      {info.games.map(x=><a key={x.id} className="future-line" href={url(x.id)}><strong>{x.label}</strong><span>{modes[x.mode][0]} · S{x.season}</span><small>{x.phase}</small></a>)}
    </section>}
    <section className="future-box"><div className="ad-wrap"><Trophy/><h2 className="ad-grow">Ranked championship</h2>
      {["week","month"].map(k=><button key={k} className="ad-btn" disabled={busy} aria-pressed={span===k} onClick={()=>period(k)}>This {k}</button>)}</div>
      <small>Top 50 · UTC · Best value is the combined SIM rating of your strongest XI</small>
      {!info?.leaders.length&&<p>No ranked finishes yet.</p>}
      {info?.leaders.map((x,i)=><div className="future-line" key={x.nickname} data-skin={x.skin||"Ocean"}>
        <strong>#{i+1} · {x.nickname}</strong><span>{x.wins}/{x.games} wins · Best value {x.valuation}</span><b>{x.score} pts</b></div>)}
    </section>
  </>;
}
function Clock({end}:{end:number}){
  const [now,set]=useState(Date.now);
  useEffect(()=>{const timer=setInterval(()=>set(Date.now()),500);return ()=>clearInterval(timer)},[]);
  return <b>{Math.max(0,Math.ceil((end-now)/1000))}s</b>;
}
function Online({id}:{id:string}){
  const [game,set]=useState<Room>(),[msg,tell]=useState(""),[busy,wait]=useState(false),[end,deadline]=useState(0);
  const [amount,bid]=useState(5),[friend,edit]=useState(""),[card,pick]=useState("");
  const request=useRef(0),revision=useRef(-1),active=useRef(false);
  async function send(op="read",args:object={}){
    if(active.current)return;
    const n=++request.current;
    if(op!=="read"){active.current=true;wait(true);tell("")}
    try{
      const data=await api<Room>(op,{room:id,...args,version:revision.current});
      if(n!==request.current)return;
      if(data.left){location.assign("/league");return}
      if(op==="claim")history.replaceState(null,"",url(id));
      if(data.version<revision.current)return;
      revision.current=data.version;
      set(prev=>({...prev,...data}));
      deadline(Date.now()+data.seconds*1000);
      if(op!=="read"){pick("");if(op==="invite")edit("")}
      tell(v=>v.startsWith("Connection")?"":v);
    }catch(e){if(n===request.current)tell((op==="read"?"Connection · ":"")+(e as Error).message)}
    finally{if(op!=="read"){active.current=false;wait(false)}}
  }
  useEffect(()=>{
    let stopped=false,timer:ReturnType<typeof setTimeout>;
    async function read(){
      if(!document.hidden)await send();
      if(!stopped)timer=setTimeout(read,document.hidden?8000:1800);
    }
    const reconnect=()=>{if(!document.hidden)void send()};
    document.addEventListener("visibilitychange",reconnect);window.addEventListener("online",reconnect);
    void read();return ()=>{stopped=true;clearTimeout(timer);request.current++;document.removeEventListener("visibilitychange",reconnect);window.removeEventListener("online",reconnect)};
  },[id]);
  const err=msg&&<div className="future-box" role="alert"><p>{msg}</p><button className="ad-btn" onClick={()=>{tell("");send()}}>Sync room</button></div>;
  if(!game)return err||<p role="status">Joining the lobby…</p>;
  const g=game,invite=new URLSearchParams(location.hash.slice(1)),me=g.me?g.members[g.me-1]:undefined;
  const squad=g.me?g.teams[g.me-1]:undefined;
  const max=squad?squad.funds-10+g.round:0,price=Math.min(amount,max),world=g.mode==="world";
  const valid=g.cards.some(p=>p.id===card);
  return <>
    <section className="future-hero"><div><small>{g.ranked?"RANKED":"PRIVATE"} · SEASON {g.season} · {g.host?"HOST":me?"OWNER":"VIEWER"}</small>
      <h1>{modes[g.mode][0]}</h1><p>{squad?.name??"Spectating"} · {g.phase==="live"?"Round "+(g.round+1)+" of 11":g.phase}</p></div>
      {g.phase==="live"?<Clock end={end}/>:<Radio/>}</section>
    {err}
    {!me&&invite.has("invite")&&g.phase==="lobby"&&<div className="future-box">
      <button className="ad-btn ad-go" disabled={busy} onClick={()=>send("claim",{seat:Number(invite.get("seat")),invite:invite.get("invite")})}>Join {g.teams[Number(invite.get("seat"))-1]?.name}</button>
      <a href="/#login" target="_blank" rel="noreferrer">Sign in first in another tab, then refresh this invitation</a></div>}
    <div className="ad-wrap"><LinkCopy link={url(id)} label="Viewer link"/>
      <button className="ad-btn" onClick={()=>send("react")} disabled={busy}><Flame/>{g.reactions}</button>
      {me&&g.phase==="lobby"&&<>
        <button className="ad-btn ad-go" disabled={busy} aria-pressed={me.ready} onClick={()=>send("ready")}>{me.ready?"Ready ✓ · Cancel":"I'm ready"}</button>
        {(g.host||g.ranked)&&<button className="ad-btn" disabled={busy||!g.members.every(x=>x.human?x.ready:!g.ranked)} onClick={()=>send("start")}>Start game</button>}
        <button className="ad-btn" disabled={busy} onClick={()=>send("leave")}>Leave lobby</button>
      </>}
    </div>
    {g.phase==="lobby"&&<section className="future-box">
      <h2>Ready check</h2><p>{g.ranked?"Waiting for four owners. Anyone can start when all four are ready.":"Unclaimed teams play automatically. Copy a private team link or enter an accepted friend’s nickname and invite them below."}</p>
      {g.host&&!g.ranked&&<input value={friend} maxLength={24} placeholder="Friend nickname" onChange={e=>edit(e.target.value)}/>}
    </section>}
    {g.phase==="live"&&me&&<section className="future-box">
      <div className="ad-wrap"><h2 className="ad-grow">{g.cards[0]?.role} · {me.locked?"Locked":"Your pick"}</h2><b>{world?"National pool":squad?.funds+" credits"}</b></div>
      <p>{world?"Select a player for your nation.":"Highest offer wins each contested player. Ties rotate by round. A losing offer signs the best remaining card for one credit."} {g.mode==="blind"?"Offers are sealed.":""} {g.cover?"Missed picks use AI.":"An offline owner can hold the round until they rejoin."}</p>
      {!me.locked&&<>
        {!world&&<label>Offer · {price} / {max}<input type="range" min={1} max={max} value={price} onChange={e=>bid(+e.target.value)}/></label>}
        <div className="arena-cards">{g.cards.map(p=><button className="arena-tile future-box" key={p.id} aria-pressed={card===p.id} onClick={()=>pick(p.id)}>
          <b>{p.player}</b><small>{p.country} · SIM {p.skill}</small></button>)}</div>
        <button className="ad-btn ad-go league-confirm" disabled={busy||!valid} onClick={()=>send("bid",{round:g.round,season:g.season,pick:card,bid:world?1:price})}>
          <Check/>{busy?"Confirming…":world?"Lock selection":"Commit "+price+" credits"}</button>
      </>}
    </section>}
    {g.phase==="done"&&<section className="future-box cup-reveal"><small>CHAMPIONS</small><h2>{g.teams[g.results[2].winner-1].name}</h2>
      <p>Quick simulation · Squad ratings plus match variation. Ties use a one-run decider.</p>
      {g.results.map((x,i)=><div key={i} className="future-line"><b>{i<2?"Semi "+(i+1):"Final"}</b>
        <span>{g.teams[x.a-1].name} {x.x} · {g.teams[x.b-1].name} {x.y}</span></div>)}
      {g.host&&<button className="ad-btn ad-go" disabled={busy} onClick={()=>send("rematch")}>Same owners · {g.mode==="career"?"Next season":"Private rematch"}</button>}
    </section>}
    <h2>Teams & fan poll</h2><small>Sign in to cheer or vote. One vote per account, changeable until the final.</small>
    <div className="future-pair">{g.members.map((x,i)=>{
      const t=g.teams[i],seat=x.seat;
      return <section className="future-box" key={seat}>
        <small>{x.host?"HOST · ":""}{x.human?x.online?"ONLINE":"AWAY":g.phase==="lobby"?"OPEN":"AI"} · {g.phase==="lobby"?x.ready?"READY":"WAITING":x.locked?"LOCKED":t.squad.length+"/11"} {t.bid!=null&&!world?" · "+t.bid+" cr":""}</small>
        <h3>{t.name}</h3>
        {t.invite&&<div className="ad-wrap"><LinkCopy key={t.invite} link={url(id,seat,t.invite)} label="Team link"/>
          <button className="ad-btn" disabled={busy||!friend.trim()} onClick={()=>send("invite",{seat,name:friend})}>Invite friend</button>
          <button className="ad-btn" disabled={busy} onClick={()=>send("revoke",{seat})}>Reset invite</button></div>}
        <div className="ad-wrap">
          <button className="ad-btn" disabled={busy||g.phase==="done"} onClick={()=>send("vote",{seat})}>Vote · {x.votes}</button>
          {g.host&&x.human&&!x.host&&<button className="ad-btn" disabled={busy} onClick={()=>{if(confirm("Give host controls to "+t.name+"?"))send("transfer",{seat})}}><Shield/>Transfer host</button>}
        </div>
        {t.automated&&<small>AI covered a missed round</small>}
        {!!t.squad.length&&<details><summary>{t.squad.length} signed · {t.funds} left</summary>{t.squad.map(p=><p key={p.id}>{p.player} · {p.cost} cr</p>)}</details>}
      </section>
    })}</div>
  </>;
}
export default function League(){
  const [bright]=usePreference("hammerdown.bright",false),{moving}=useMotionPreference();
  const [room,set]=useState<string>();
  useEffect(()=>set(new URLSearchParams(location.search).get("room")||""),[]);
  return <div className="hd ad stadium" data-theme={bright?"bright":"dark"} data-mode="career" data-motion={moving?"on":"off"}>
    <main className="ad-main future arena league">
      <header className="ad-wrap"><a className="ad-btn" href={room?"/league":"/arena"}><ArrowLeft/>{room?"My rooms":"Game modes"}</a><a className="ad-btn" href="/admin">Dashboard</a></header>
      <GameNav page="/league"/>
      {room===undefined?null:room?<Online id={room}/>:<Hub/>}
    </main>
  </div>;
}
