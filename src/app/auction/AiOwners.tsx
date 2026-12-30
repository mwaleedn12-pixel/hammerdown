import { useState } from "react";
import { Bot } from "lucide-react";
import { useAuction } from "@/context/AuctionContext";
import type { AuctionSettings } from "@/types/auction";
import { Crest, ModalBox } from "../admin/ui";

type Seats=NonNullable<AuctionSettings["aiOwners"]>;
export function AiOwners(){
  const {role,settings,franchises,updateSettings}=useAuction();
  const [seats,edit]=useState<Seats|null>(null);
  if(role!=="admin")return null;
  const free=franchises.filter(f=>!f.isClaimed&&!f.claimedByUserId);
  const active=free.filter(t=>settings.aiOwners?.[t.id]).length;
  const fill=(level?:Seats[string])=>Object.fromEntries(free.flatMap(f=>{
    const value=level??settings.aiOwners?.[f.id];
    return value ? [[f.id,value]] : [];
  })) as Seats;
  return <>
    <button className="ad-btn" onClick={()=>edit(fill())}><Bot/> AI owners · {active}</button>
    {seats && <ModalBox title="AI owners" onClose={()=>edit(null)}>
      <p>Choose who plays for each vacant team. A human owner takes over as soon as they join.</p>
      <div className="ad-wrap"><button className="ad-btn" onClick={()=>edit(fill("Medium"))}>Fill empty seats</button>
        <button className="ad-btn" onClick={()=>edit({})}>Clear all</button></div>
      {franchises.map(t=><label key={t.id} className="ad-line">
        <Crest team={t}/><strong className="ad-grow">{t.name}</strong>
        {!free.includes(t)?<small>{t.ownerName||"Team owner"}</small>:
        <span className="ad-field"><select value={seats[t.id]??""} onChange={e=>{
          const next={...seats};
          if(e.target.value)next[t.id]=e.target.value as Seats[string];else delete next[t.id];
          edit(next);
        }}>
          <option value="">Manual</option>{["Easy","Medium","Hard"].map(l=><option key={l}>{l}</option>)}
        </select></span>}
      </label>)}
      <small>Easy plays conservatively. Medium balances roles. Hard considers past prices and squad needs.</small>
      <button className="ad-btn ad-go" onClick={()=>{
        const aiOwners=Object.fromEntries(Object.entries(seats).filter(([id])=>free.some(f=>f.id===id)));
        updateSettings({aiOwners,botBiddingEnabled:Object.keys(aiOwners).length>0});edit(null);
      }}>Save owners</button>
    </ModalBox>}
  </>;
}
