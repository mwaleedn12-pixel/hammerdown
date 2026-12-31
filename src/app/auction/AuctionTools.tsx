import {memo,useEffect,useMemo,useRef,useState} from "react";
import {ArrowLeft,ArrowRight,Pause,Play,ShieldCheck} from "lucide-react";
import {useAuction} from "@/context/AuctionContext";
import {ratingsFor,draftGrade} from "@/lib/ratings";
import {getSupabase,scoped} from "@/lib/supabase";
import type {AuctionEventLog,Franchise,Player} from "@/types/auction";
import {Amount,ModalBox,Photo} from "../admin/ui";
import {leagueMoney,roleList} from "../admin/model";

type App=ReturnType<typeof useAuction>;
type Money=(n:number)=>string;

export const Market=memo(function Market({players,clubs,money}:{players:Player[];clubs:Franchise[];money:Money}){
  const stats=useMemo(()=>{
    let best:Player|undefined,total=0,count=0;
    for(const p of players)if(p.status==="sold"&&p.soldPrice){
      if(!best||p.soldPrice>best.soldPrice!)best=p;
      count++;total+=p.soldPrice;
    }
    return {best,average:count?Math.round(total/count):0,count};
  },[players]);
  return <section className="market-strip" aria-label="Auction statistics">
    <div><small>Top sale</small><b>{stats.best?stats.best.name+" · "+money(stats.best.soldPrice!):"Awaiting first sale"}</b></div>
    <div><small>Average · {stats.count} sold</small><b>{stats.average?money(stats.average):"—"}</b></div>
    <div><small>Combined purses left</small><b>{money(clubs.reduce((n,f)=>n+f.remainingPurse,0))}</b></div>
  </section>;
});

export function Strength({squad}:{squad:Player[]}){
  if(!squad.length)return null;
  const {score,grade}=draftGrade(squad);
  return <div className="strength"><small>Estimated strength · {score} / 100 · {grade}</small>
    {(["batting","bowling","fielding"] as const).map((skill,i)=>{
      const values=squad.map(p=>ratingsFor(p)[skill]).sort((a,b)=>b-a).slice(0,[7,5,11][i]);
      const value=Math.round(values.reduce((a,b)=>a+b,0)/values.length);
      return <label key={skill}>{skill}<meter min={0} max={100} value={value}/><b>{value}</b></label>
    })}</div>
}

export function Strategy({club,players,id,money}:{club:Franchise;players:Player[];id:string;money:Money}){
  const squad=players.filter(p=>p.soldToFranchiseId===club.id);
  const key="hd.strategy."+JSON.stringify([id,club.id,club.claimedByUserId||club.ownerName]);
  const defaults=[35,30,25,10];
  const [weights,set]=useState<number[]>(()=>{
    try{
      const saved=JSON.parse(localStorage.getItem(key)||"null");
      if(Array.isArray(saved)&&saved.length===4&&saved.every(n=>Number.isInteger(n)&&n>=0&&n<=100))return saved;
    }catch{}
    return defaults;
  });
  const [message,say]=useState("");
  const sum=weights.reduce((a,b)=>a+b,0);
  return <details className="desk-tool">
    <summary>Squad strength & budget planner</summary>
    <Strength squad={squad}/>
    <p>Divide your remaining purse by role. This plan stays in this browser and does not place bids.</p>
    <div className="plan-grid">{roleList.map((role,i)=><label key={role}>
      <b>{role} · {squad.filter(p=>p.primaryRole===role).length} signed</b>
      <span><input type="number" aria-label={role+" percent"} min={0} max={100} value={weights[i]} onChange={e=>{
        const next=weights.slice();next[i]=Math.min(100,Math.max(0,Math.round(+e.target.value)));set(next);say("");
      }}/> %</span>
      <strong>{money(Math.floor(club.remainingPurse*weights[i]/100))}</strong>
    </label>)}</div>
    <div className="ad-wrap"><button className="ad-btn ad-go" disabled={sum!==100} onClick={()=>{
      try{localStorage.setItem(key,JSON.stringify(weights));say("Plan saved on this device.")}catch{say("Storage unavailable. Keep this tab open.")}
    }}>Save plan</button>
    <button className="ad-btn" onClick={()=>{set(defaults);say("")}}>Reset</button>
    <small role="status">{message||sum+"% allocated"+(sum===100?"":" · Adjust to 100%")}</small></div>
  </details>;
}

// One explicit consent per open lot. Never retry an ambiguous response or bid after a navigation.
export function ProxyBid({app,club,next,safe,limit,blocked,leading}:{app:App;club:Franchise;next:number;safe:number;limit?:number;blocked:boolean;leading:boolean}){
  const [amount,set]=useState(limit&&limit<=safe?limit:next);
  const [cap,enable]=useState(0),[message,say]=useState("");
  const money=leagueMoney(app.settings);
  const token=app.highestBid?.id??"opening";
  const attempt=useRef<string>(),active=useRef(false);
  const unavailable=blocked||!app.isTimerRunning||app.auctionStatus!=="Live"||!!app.roomIssue||app.connectionQuality==="offline";
  const latest=useRef({app,token,next,leading,unavailable});
  latest.current={app,token,next,leading,unavailable};
  const invalid=!Number.isSafeInteger(amount)||amount<next||amount>safe;
  function stop(note:string){active.current=false;enable(0);say(note)}
  useEffect(()=>{
    if(typeof document==="undefined"||!document.addEventListener)return;
    const leave=()=>{if(document.hidden&&active.current)stop("Proxy stopped while the room was hidden.")};
    document.addEventListener("visibilitychange",leave);
    return ()=>{document.removeEventListener("visibilitychange",leave);active.current=false};
  },[]);
  useEffect(()=>{
    if(!cap)return;
    if(unavailable||next>safe){stop("Proxy stopped. Check room status and bid rules.");return}
    if(leading||app.bidPending||attempt.current===token)return;
    if(next>cap){stop("Maximum reached. No further bids.");return}
    const timer=setTimeout(async()=>{
      const current=latest.current;
      if(!active.current||document.hidden||current.token!==token||current.next!==next||
        current.unavailable||current.leading||current.app.bidPending)return;
      attempt.current=token;
      try{
        const result=await current.app.placeBid(club.id,next);
        if(!active.current)return;
        if(!result.success)stop(result.message||"Bid not confirmed. Check the room.");
        else say("Confirmed · "+money(next));
      }catch{stop("No confirmation. Check the latest bid.")}
    },550);
    return ()=>clearTimeout(timer);
  },[cap,unavailable,leading,app.bidPending,next,safe,token,club.id]);
  if(cap)return <div className="desk-tool ad-wrap" role="status"><ShieldCheck size={16}/><b>Proxy on · {money(cap)}</b>
    <small className="ad-grow">{message||"One increment at a time"}</small>
    <button className="ad-btn" onClick={()=>stop("Proxy stopped.")}>Stop proxy</button></div>;
  return <div className="desk-tool"><details><summary>Set a proxy bid</summary>
    <p>Bid the next legal amount up to your maximum for this player only. Leaving, hiding or pausing this room stops automatic bids.</p>
    <Amount label="Maximum automatic bid" value={amount} set={set}/>
    <small>Next {money(next)} · Safe limit {money(safe)}{amount>=safe/4?" · High spend":""}{limit&&amount>limit?" · Above wishlist":""}</small>
    <div><button className="ad-btn ad-go" disabled={invalid||unavailable||app.bidPending} onClick={()=>{
      if(invalid||unavailable||app.bidPending)return;
      attempt.current=undefined;active.current=true;enable(amount);say("");
    }}>Authorize up to {money(Math.max(0,amount))}</button></div>
  </details>{message&&<small role="status">{message}</small>}</div>;
}

export function Replay(){
  const {settings,players,eventLogs,auctionStatus,franchises}=useAuction();
  const [archive,set]=useState<AuctionEventLog[]>([]),[running,play]=useState(false),[index,seek]=useState(0);
  const money=leagueMoney(settings);
  const events=useMemo(()=>{
    const all=new Map<string,AuctionEventLog>();
    for(const item of [...archive,...eventLogs])if(["bid","sold","unsold","rtm","admin"].includes(item.type))all.set(item.id,item);
    return Array.from(all.values()).sort((a,b)=>a.timestamp-b.timestamp);
  },[eventLogs,archive]);
  useEffect(()=>{
    if(!scoped||auctionStatus!=="Completed")return;
    let valid=true;
    const client=getSupabase();
    if(client)void Promise.resolve(client.rpc("hd_replay",{r:settings.id})).then(({data})=>{
      if(valid&&Array.isArray(data)&&data.length){set(data);seek(0);play(false)}
    }).catch(()=>{});
    return ()=>{valid=false};
  },[settings.id,auctionStatus]);
  useEffect(()=>{
    if(!running)return;
    if(index>=events.length-1){play(false);return}
    const timer=setTimeout(()=>seek(i=>i+1),1500);
    return ()=>clearTimeout(timer);
  },[running,index,events.length]);
  const item=events[index],player=item&&players.find(p=>p.id===item.playerId);
  return <>
    <Market players={players} clubs={franchises} money={money}/>
    {auctionStatus==="Completed"&&item&&<section className="desk-tool">
      <div className="ad-wrap"><h3 className="ad-grow">Auction replay</h3><small>{archive.length?"Recorded activity":"Recent activity only"} · {index+1} / {events.length}</small></div>
      <div key={item.id} className="ad-line replay-event">{player&&<Photo p={player}/>}
        <div><small>{item.type.toUpperCase()} · {player?.name||item.playerName}</small><p>{item.description}</p></div></div>
      <input aria-label="Replay position" type="range" min={0} max={events.length-1} value={index} onChange={e=>{play(false);seek(+e.target.value)}}/>
      <div className="ad-wrap"><button aria-label="Previous event" className="ad-btn" disabled={!index} onClick={()=>seek(index-1)}><ArrowLeft/></button>
        <button className="ad-btn ad-go" disabled={events.length===1} onClick={()=>{if(index===events.length-1)seek(0);play(!running)}}>{running?<><Pause/>Pause</>:<><Play/>Play replay</>}</button>
        <button aria-label="Next event" className="ad-btn" disabled={index===events.length-1} onClick={()=>seek(index+1)}><ArrowRight/></button></div>
    </section>}
  </>;
}

export function HostDesk({app}:{app:App}){
  const [open,show]=useState(false),[confirm,ask]=useState("");
  if(app.role!=="admin")return null;
  const messages=open?(app.messages??[]).filter(m=>m.channel==="owners"&&m.senderRole==="team_owner"&&
    !/^(Pause requested|Request player|Withdraw request) · /.test(m.text)).slice(-30).reverse():[];
  return <>
    <button className="ad-btn" onClick={()=>show(true)}>Host tools</button>
    {open&&<ModalBox title="Auctioneer controls" onClose={()=>{show(false);ask("")}}>
      <small>Only you see these controls. Room changes are visible to everyone.</small>
      <div className="ad-wrap">
        {app.auctionStatus==="Live"&&<button className="ad-btn ad-danger" disabled={!!app.rtmState?.active}
          onClick={()=>{app.pauseAuction();show(false)}}>Emergency pause</button>}
        {app.auctionStatus==="Paused"&&<button className="ad-btn" onClick={()=>{app.resumeAuction();show(false)}}>Resume auction</button>}
        <span>Last response · {app.latencyMs==null?"Waiting":app.latencyMs+" ms"}</span>
      </div>
      <p>To correct a sale, close this panel and select Undo last result between players.</p>
      <h3>Owner messages</h3>
      {!messages.length&&<p>No messages to moderate.</p>}
      {messages.map(m=><div className="ad-wrap" key={m.id}><div className="ad-grow"><b>{m.senderName}</b><p>{m.text}</p></div>
        <button className="ad-btn" onClick={()=>{
          if(confirm!==m.id)return ask(m.id);
          app.deleteMessage(m.id);ask("");
        }}>{confirm===m.id?"Confirm removal":"Remove"}</button></div>)}
    </ModalBox>}
  </>;
}
