import {colors} from "../admin/model";
import { useState } from "react";
import {personalities} from "@/lib/ratings";
import { Bot } from "lucide-react";
import { useAuction } from "@/context/AuctionContext";
import type { AuctionSettings } from "@/types/auction";
import { Crest, ModalBox } from "../admin/ui";

type Seats=NonNullable<AuctionSettings["aiOwners"]>;
export function AiOwners(){
  const {role,settings,franchises,updateSettings}=useAuction();
  const [styles,style]=useState(settings.aiStyles??{});
  const [cover,allow]=useState(!!settings.aiCover);
  const [seats,edit]=useState<Seats|null>(null);
  if(role!=="admin")return null;
  const free=franchises.filter(f=>!f.isClaimed&&!f.claimedByUserId);
  const active=free.filter(t=>settings.aiOwners?.[t.id]).length;
  const fill=(level?:Seats[string])=>Object.fromEntries(free.flatMap(f=>{
    const value=level??settings.aiOwners?.[f.id];
    return value ? [[f.id,value]] : [];
  })) as Seats;
  return <>
    <button className="ad-btn" onClick={()=>{style(settings.aiStyles??{});allow(!!settings.aiCover);edit(fill())}}><Bot/> AI owners · {active}</button>
    {seats && <ModalBox title="AI owners" onClose={()=>edit(null)}>
      <p>Choose who plays for each vacant team. A human owner takes over as soon as they join.</p>
      <div className="ad-wrap"><button className="ad-btn" onClick={()=>edit(fill("Medium"))}>Fill empty seats</button>
        <button className="ad-btn" onClick={()=>edit({})}>Clear all</button></div>
      <label className="ad-line"><input type="checkbox" checked={cover} onChange={e=>allow(e.target.checked)}/> Allow owners to opt into AI cover after 35s offline</label>
      {franchises.map((t,i)=><div key={t.id} className="ad-wrap draft-card" style={colors(t)}>
        <Crest team={t}/><strong className="ad-grow">{t.name}</strong>
        {!free.includes(t)?<small>{t.ownerName||"Team owner"}</small>:
        <span className="ad-field"><select aria-label={t.name+" difficulty"} value={seats[t.id]??""} onChange={e=>{
          const next={...seats};
          if(e.target.value)next[t.id]=e.target.value as Seats[string];else delete next[t.id];
          edit(next);
        }}>
          <option value="">Manual</option>{["Easy","Medium","Hard"].map(l=><option key={l}>{l}</option>)}
        </select></span>}
        {free.includes(t)&&seats[t.id]&&<span className="ad-field">
          <select aria-label={t.name+" strategy"} value={styles[t.id]??personalities[i%5]}
            onChange={e=>style({...styles,[t.id]:personalities[e.target.selectedIndex]})}>
            {personalities.map(s=><option key={s}>{s}</option>)}
          </select></span>}
      </div>)}
      <small>Strategy sets each team’s priorities. Aggressive targets stars, Tactical looks for scarce roles, Youth prioritises uncapped players and Defensive favours bowling.</small>
      <small>Easy plays conservatively. Medium balances roles. Hard considers past prices and squad needs.</small>
      <button className="ad-btn ad-go" onClick={()=>{
        const aiOwners=Object.fromEntries(Object.entries(seats).filter(([id])=>free.some(f=>f.id===id)));
        const aiStyles=Object.fromEntries(franchises.map((t,i)=>[t.id,styles[t.id]??personalities[i%5]]));
        updateSettings({aiOwners,aiStyles,aiCover:cover,botBiddingEnabled:Object.keys(aiOwners).length>0});edit(null);
      }}>Save owners</button>
    </ModalBox>}
  </>;
}
