import { useEffect, useMemo, useState } from "react";
import { Pause, Clock3, BellRing } from "lucide-react";
import { useAuction } from "@/context/AuctionContext";
import type { AuctionMessage, AuctionEventLog, TradeOffer } from "@/types/auction";

// The protected inbox RPC supplies the role and team. Never trust a team name in message text.
export const pauseText=(auction:string)=>"Pause requested · "+auction;
export const declineText=(auction:string,id:string)=>"Pause declined · "+auction+" · "+id;
const lifetime=120000;
export function pauseInbox(messages:AuctionMessage[],auction:string,after:number,now:number){
  const requests=new Map<string,AuctionMessage>();
  const declined=new Set<string>();
  const prefix=declineText(auction,"");
  for(const m of messages){
    if(m.channel!=="owners" || m.timestamp<=after || m.timestamp+lifetime<=now)continue;
    if(m.senderRole==="admin" && m.text.startsWith(prefix))declined.add(m.text.slice(prefix.length));
    if(m.senderRole!=="team_owner" || !m.franchiseId || m.text!==pauseText(auction))continue;
    const previous=requests.get(m.franchiseId);
    if(!previous || m.timestamp>=previous.timestamp)requests.set(m.franchiseId,m);
  }
  return {requests,declined};
}

export function ownerDecisions(room:string, team:string, messages:AuctionMessage[], events:AuctionEventLog[], trades:TradeOffer[]){
  const notices:{id:string;time:number;text:string;trade?:TradeOffer}[]=trades.filter(t=>t.toFranchiseId===team && t.status==="pending")
    .map(t=>({id:"trade-"+t.id,time:t.createdAt,trade:t,text:"New trade offer"}));
  const pauses=events.filter(e=>e.type==="pause"||e.type==="resume"||e.type==="start").sort((a,b)=>a.timestamp-b.timestamp);
  const declines=new Map(messages.filter(m=>m.channel==="owners" && m.senderRole==="admin").map(m=>[m.text,m.timestamp]));
  for(const m of messages){
    if(m.senderRole!=="team_owner" || m.channel!=="owners" || m.franchiseId!==team || m.text!==pauseText(room))continue;
    const change=pauses.find(e=>e.timestamp>=m.timestamp);
    const refusal=declines.get(declineText(room,m.id));
    const declined=refusal!=null && refusal>=m.timestamp && (!change || refusal<=change.timestamp);
    const time=declined?refusal:change?.type==="pause"?change.timestamp:undefined;
    if(time!=null && time-m.timestamp<=lifetime)
      notices.push({id:"pause-"+m.id,time,text:declined?"Pause declined":"Pause approved"});
  }
  return notices.sort((a,b)=>b.time-a.time);
}

export function PauseRequests(){
  const {role,activeFranchise,auctionStatus,settings,franchises,messages=[],eventLogs=[],sendMessage,pauseAuction,rtmState,serverNow=Date.now}=useAuction();
  const [busy,setBusy]=useState(false);
  const [issue,report]=useState("");
  const [now,tick]=useState(0);
  const live=auctionStatus==="Live";
  const {requests,declined}=useMemo(()=>{
    const since=eventLogs.reduce((n,e)=>["pause","resume","start"].includes(e.type)?Math.max(n,e.timestamp):n,0);
    return pauseInbox(messages,settings.id,since,serverNow());
  },[messages,eventLogs,settings.id,now,serverNow]);
  useEffect(()=>{
    if(!live || !requests.size)return;
    const first=Math.min(...Array.from(requests.values(),m=>m.timestamp));
    const timeout=setTimeout(()=>tick(n=>n+1),Math.max(1,first+lifetime-serverNow()+1));
    return ()=>clearTimeout(timeout);
  },[requests,live,serverNow]);
  useEffect(()=>report(""),[settings.id,live]);
  if(!live || role==="spectator")return null;
  async function post(text:string){
    if(busy)return;
    setBusy(true);report("");
    try {
      if(!await sendMessage("owners",text))throw Error();
    }catch{report("Message not sent. Check your connection and retry.")}
    finally{setBusy(false)}
  }
  if(role==="team_owner" && activeFranchise){
    const request=requests.get(activeFranchise.id);
    const refused=request && declined.has(request.id);
    const waiting=request && !refused;
    return <div className="hd-pause-owner ad-wrap">
      <button className="ad-btn" disabled={busy||!!waiting} onClick={()=>post(pauseText(settings.id))}>
        {waiting?<Clock3/>:<Pause/>}{busy?"Sending…":waiting?"Pause requested":"Request pause"}
      </button>
      <span role="status">{issue || (waiting?"Waiting for the auctioneer. Bidding continues.":"")}</span>
    </div>;
  }
  if(role!=="admin")return null;
  const pending=franchises.filter(f=>{const r=requests.get(f.id);return r&&!declined.has(r.id)});
  if(!pending.length)return null;
  return <aside className="hd-pause-inbox" aria-label="Pause requests" aria-live="polite">
    {pending.map(team=><div className="ad-wrap" key={team.id}>
      <BellRing/><div className="ad-grow"><strong>{team.name} requested a pause</strong>
      <small>{settings.name}{rtmState?.active?" · Finish RTM before pausing":""}</small></div>
      <button className="ad-btn" disabled={busy} onClick={()=>post(declineText(settings.id,requests.get(team.id)!.id))}>Decline</button>
      <button className="ad-btn ad-go" disabled={busy||rtmState?.active} onClick={pauseAuction}><Pause/>Pause auction</button>
    </div>)}
    {issue && <span role="alert">{issue}</span>}
  </aside>;
}
