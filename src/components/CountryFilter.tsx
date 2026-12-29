import { useMemo } from "react";
import type { Player } from "@/types/auction";

const aliases:Record<string,string> = {
  usa:"United States", uae:"United Arab Emirates", pak:"Pakistan", ind:"India",
  nz:"New Zealand", wi:"West Indies", sa:"South Africa", eng:"England",
};
export function playerCountry(p:Pick<Player,"nationality">) {
  const name = p.nationality.trim().replace(/\s+/g," ");
  return aliases[name.toLowerCase()] ?? (name || "Unspecified");
}

export function CountryFilter({players,value,onChange}:{
  players:Player[]; value:string; onChange:(country:string)=>void;
}) {
  const counts=useMemo(()=>{
    const map=new Map<string,number>();
    for(const player of players){
      const name=playerCountry(player);
      map.set(name,(map.get(name) ?? 0)+1);
    }
    return Array.from(map).sort(([a],[b])=>a.localeCompare(b));
  },[players]);
  return <select aria-label="Country" className="hd-country-filter" value={value} onChange={e=>onChange(e.target.value)}>
    <option value="">All countries ({players.length})</option>
    {value && !counts.some(([country])=>country===value) && <option value={value}>{value} (0)</option>}
    {counts.map(([country,total])=><option key={country} value={country}>{country} ({total})</option>)}
  </select>;
}
