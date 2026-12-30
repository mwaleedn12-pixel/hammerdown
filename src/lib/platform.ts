import { ratingKeys,type Ratings } from "./ratings";
import type { Player, AuctionSettings } from "@/types/auction";
import { iplPlayers, iplTiers } from "@/data/ipl";
import { catalogue } from "@/data/expandedPlayers";

export const SUPPORT = "support.hammerdown@gmail.com";
export const fields = {
  purse: ["Purse per team (Cr)", 10, 250],
  seconds: ["Bidding timer (seconds)", 10, 60],
  minimum: ["Minimum squad", 11, 25],
  maximum: ["Maximum squad", 11, 30],
  overseas: ["Overseas limit", 5, 15],
  uncapped: ["Uncapped minimum", 0, 10],
  retentions: ["Retention slots", 0, 12],
  rtm: ["RTM cards", 0, 10],
} as const;
export const options = {
  before:"Pre-auction trades", after:"Post-auction trades", auto:"Auto close bidding",
  prefill:"Start with the full catalogue",
};
export const baseline = {
  purse:45, seconds:30, minimum:16, maximum:20, overseas:7, uncapped:2,
  retentions:7, rtm:2, before:true, after:true, auto:true, prefill:false,
  players:[] as Player[], hidden:[] as string[],
};
type CatalogueChanges = Pick<typeof baseline, "players" | "hidden">;
export type Defaults = typeof baseline & { ratings?:Record<string,Ratings>; ipl?: CatalogueChanges };
const noChanges: CatalogueChanges = {players:[], hidden:[]};
export function catalogueChanges(v:Defaults, ipl:boolean):CatalogueChanges {
  return ipl ? v.ipl ?? noChanges : v;
}
export function ruleDefaults(v:Defaults):Partial<AuctionSettings> {
  return {
    totalPursePerTeam:Math.round(v.purse*1e7), maxQualifyingPurse:Math.round(v.purse*1e7)+55e6,
    minSquadSize:v.minimum,maxSquadSize:v.maximum,maxOverseasSquad:v.overseas,
    minUncappedU23Squad:v.uncapped, maxRetentions:v.retentions,allowRetentions:v.retentions>0,
    maxSignings:Math.max(7,v.retentions),enableRTM:v.rtm>0,rtmCardsPerFranchise:v.rtm,
    defaultTimerSeconds:v.seconds,timerResetSeconds:v.seconds,autoCloseBidding:v.auto,
    allowTradesBeforeAuction:v.before,allowTradesAfterAuction:v.after,
  };
}

const awaitingPortrait=new Set(catalogue.filter(p=>!p.photoUrl).map(p=>p.id));

// Older snapshots keep their original positions for bids and sales. Filter
// the browsing and opening lists, never the underlying indexed room state.
export { visibleInAuction } from "./playerVisibility";

// Apply manual visibility after resolving overrides. A new photo automatically
// releases a missing profile, but never overrides an explicit admin hide.
const sortedPools = new Map<boolean,Player[]>();
export function catalogueGroups(defaults:Defaults, ipl=false) {
  const v=catalogueChanges(defaults,ipl);
  const source=ipl ? iplPlayers : catalogue;
  const excluded=new Set(v.hidden);
  const overrides=new Set(v.players.map(p=>p.id));
  const compare=(a:Player,b:Player)=>a.name.localeCompare(b.name);
  if(!sortedPools.has(ipl))sortedPools.set(ipl,[...source].sort(compare));
  const sorted=sortedPools.get(ipl)!;
  const all=v.players.length
    ? [...sorted.filter(p=>!overrides.has(p.id)),...v.players].sort(compare)
    : sorted.slice();
  const visible:Player[]=[], hidden:Player[]=[];
  for(let index=0;index<all.length;index++){
    const original=all[index];
    const ratings=defaults.ratings?.[(ipl?"ipl/":"psl/")+original.id];
    const player=ratings ? {...original,ratings}:original;
    all[index]=player;
    const held=excluded.has(player.id) || (!ipl && awaitingPortrait.has(player.id) && !player.photoUrl);
    (held?hidden:visible).push(player);
  }
  return {all,visible,hidden};
}
export function platformCatalogue(v:Defaults, ipl=false) {
  return catalogueGroups(v,ipl).visible;
}

export function validateDefaults(v:Defaults) {
  if (!v || !Array.isArray(v.players) || !Array.isArray(v.hidden)) return "Invalid catalogue.";
  for(const k of Object.keys(fields) as (keyof typeof fields)[]){
    const [name,min,max]=fields[k];
    if(!Number.isFinite(v[k]) || v[k]<min || v[k]>max || (k!=="purse" && !Number.isInteger(v[k])))
      return name+" must be between "+min+" and "+max+".";
  }
  for(const k of Object.keys(options) as (keyof typeof options)[]) if(typeof v[k]!=="boolean")return "Invalid switch.";
  if(v.maximum<Math.max(v.minimum,v.overseas,v.retentions) || v.purse*1e7 < v.minimum*6e6)
    return "Check squad limits and reserve enough budget for the minimum squad.";
  if(v.ratings!==undefined && (!v.ratings || typeof v.ratings!=="object" || Array.isArray(v.ratings) ||
    Object.entries(v.ratings).some(([key,row])=>!/^((ipl|psl)\/).+/.test(key) || !row ||
      Object.keys(row).length!==ratingKeys.length || ratingKeys.some(k=>!Number.isInteger(row[k]) || row[k]<1 || row[k]>99))))
    return "Simulation ratings must be whole numbers from 1 to 99.";
  return validateCatalogue(v,false) || (v.ipl === undefined ? "" : validateCatalogue(v,true));
}

function validateCatalogue(defaults: Defaults, ipl:boolean) {
  const v=catalogueChanges(defaults,ipl);
  if (!v || !Array.isArray(v.players) || !Array.isArray(v.hidden)) return "Invalid catalogue.";
  const ids=new Map((ipl ? iplPlayers : catalogue).map(x=>[x.id,x]));
  const prices=ipl ? iplTiers.map(t=>t.price) : [6e6,11e6,22e6,42e6];
  const seen=new Set<string>();
  for(const p of v.players){
    if(!p)return "Invalid player.";
    const base=ids.get(p.id);
    if(!ipl && base && !p.id.startsWith("psl-list-")){
      if(base.photoUrl || !p.photoUrl || Object.keys({...base,...p}).some(key=>
        key!=="photoUrl" && base[key as keyof Player]!==p[key as keyof Player]))return "Original profiles are protected.";
    }
    if((!base && !/^[\da-f-]{36}$/i.test(p.id)) || seen.has(p.id) ||
      typeof p.name!=="string" || !p.name.trim() || typeof p.nationality!=="string" || !p.nationality.trim() ||
      typeof p.photoUrl!=="string" || (p.photoUrl && p.photoUrl!==ids.get(p.id)?.photoUrl &&
        !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(p.photoUrl)) ||
      !["Batter","Bowler","All-Rounder","Wicketkeeper"].includes(p.primaryRole) ||
      p.soldToFranchiseId || p.status!=="upcoming" || !prices.includes(p.basePrice) ||
      (ipl && p.isOverseas !== !/^ind(ia)?$/i.test(p.nationality.trim())))
      return "Check player details or photo format.";
    seen.add(p.id);
  }
  if(v.hidden.some(id=>!ids.has(id) && !seen.has(id)))return "Unknown catalogue entry.";
  const {all}=catalogueGroups(defaults,ipl);
  if(new Set(all.map(p=>(p.name.trim()+"|"+p.nationality.trim()).toLowerCase())).size!==all.length)
    return "A player with this name and country already exists.";
  return "";
}
