import {useEffect,useRef} from "react";
import { ArrowLeftRight, Heart, Eye, LayoutGrid, Radio, Shield, Users, ClipboardList, Trophy, BookOpen, Target } from "lucide-react";
import {useAuction} from "@/context/AuctionContext";
import {TabRefresh} from "@/components/TabRefresh";
import {useRoomPresence} from "./useRoomPresence";
import {Crest} from "../admin/ui";
import {colors} from "../admin/model";
import {Timer} from "./DraftRoom";
import "./future.css";
import "../admin/draft-links.css";

export default function DraftHeader({tab}:{tab:string}){
  const {settings,role,activeFranchise,franchises,auctionStatus,refreshAuction,serverNow}=useAuction();
  const mine=role==="team_owner"?activeFranchise:null;
  const host=role==="admin", done=auctionStatus==="Completed";
  const {present,spectators,ready,joined,sending,issue,toggleReady}=useRoomPresence(settings.id,mine?.id,host);
  const draft=settings.draft!, count=draft.picks?.length??0;
  const turn=franchises.find(t=>t.id===draft.order?.[count]);
  const nav=useRef<HTMLElement>(null);
  const target=useRef("");
  useEffect(()=>{
    const bar=nav.current;
    const button=bar?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if(bar && button && bar.scrollWidth>bar.clientWidth){
      bar.scrollLeft+=button.getBoundingClientRect().left-bar.getBoundingClientRect().left-(bar.clientWidth-button.offsetWidth)/2;
    }
  },[tab]);
  useEffect(()=>{
    if(tab==="teams"&&target.current) {
      document.getElementById(target.current)?.scrollIntoView({block:"center"});
      target.current="";
    }
  },[tab]);
  const links=[
    ["dashboard","Dashboard",LayoutGrid],["room","Draft room",Radio],
    ...(mine?[["squad","My squad",Shield] as const]:[]),
    ["players","Player pool",Users],
    ...(mine?[["wishlist","Shortlist",Heart] as const,...(!done?[["trades","Pick trades",ArrowLeftRight] as const]:[])]:[]),
    ["teams","All squads",ClipboardList],
    ["rules","Rules",BookOpen],["results",done?"Draft grades":"Picks",Target],
    ...(done?[["xi","Playing XI",Shield] as const,["tournament","Tournament",Trophy] as const]:[])
  ] as const;
  return <header className="future draft-head">
    <div className="ad-wrap">
      {mine&&<Crest team={mine}/>}
      <div className="ad-grow"><small>PSL DRAFT · {host?"HOST":mine?mine.name:"VIEWER · READ ONLY"}</small><h2>{settings.name}</h2></div>
      <span className="ad-line"><Eye size={16}/>{spectators} watching</span>
      {host&&<a className="ad-btn" href={"/admin?auction="+encodeURIComponent(settings.id)+"#"+settings.id}>Setup & links</a>}
      {mine&&!draft.order&&<button className="ad-btn ad-go" onClick={toggleReady} disabled={!joined||sending} aria-pressed={ready.has(mine.id)}>{ready.has(mine.id)?"Ready ✓":"I'm ready"}</button>}
      <TabRefresh label="Draft" reload={()=>refreshAuction(tab==="players"||tab==="wishlist")}/>
      {!host&&!mine&&<a href="/" className="ad-btn">Exit</a>}
    </div>
    {issue&&<small role="status">{issue}</small>}
    <div className="draft-presence">{franchises.map(t=>
      <a className="draft-card" href="#teams" key={t.id} style={colors(t)} data-turn={turn?.id===t.id}
        title={t.name+" · "+(t.ownerName||settings.aiOwners?.[t.id]||"Open seat")} onClick={e=>{
          e.preventDefault();
          if(tab==="teams")document.getElementById("draft-club-"+t.id)?.scrollIntoView({block:"center"});
          else {target.current="draft-club-"+t.id;location.hash="teams"}
        }}>
        <Crest team={t}/><div><b>{t.shortName}</b>
        <small data-online={present.has(t.id)}>{ready.has(t.id)?"Ready":present.has(t.id)?"Online":t.isClaimed?"Away":settings.aiOwners?.[t.id]?"AI":"Open"}</small></div>
      </a>)}</div>
    {turn&&tab!=="room"&&<a className="ad-wrap draft-live draft-card" href="#room" style={colors(turn)}>
      <b className="ad-grow">{auctionStatus==="Paused"?"Paused":turn.id===mine?.id?"Your pick":turn.name+" picking"} · Pick {count+1}</b>
      {auctionStatus==="Live"&&draft.deadline&&<Timer deadline={draft.deadline} now={serverNow??Date.now}/>} Open board →
    </a>}
    <nav ref={nav} className="ad-tabs" aria-label="Draft navigation">{links.map(([id,label,Icon])=>
      <button key={id} aria-pressed={tab===id||(!mine&&tab==="squad"&&id==="teams")} onClick={()=>location.hash=id}><Icon/>{label}{id==="results"&&<b>{count}</b>}</button>)}</nav>
  </header>;
}
