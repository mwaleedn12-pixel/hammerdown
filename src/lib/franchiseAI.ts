import type {Player, Franchise, AuctionSettings} from "@/types/auction";
import {ratingsFor} from "./ratings";
import {getNextMinimumIncrement, validateBid} from "./rules";

type Level = NonNullable<AuctionSettings["aiOwners"]>[string];
export function aiLevel(settings: AuctionSettings, team: Franchise): Level | undefined {
  if (!settings.botBiddingEnabled || team.isClaimed || team.claimedByUserId) return;
  if (settings.aiOwners) return settings.aiOwners[team.id];
  return team.id !== (settings.manualFranchiseId || "iu") ? "Medium" : undefined;
}

// The budget cap is a valuation, never permission to bypass the ordinary bid checks.
export function pickBidder(settings:AuctionSettings, players:Player[], teams:Franchise[], player:Player,
  leader:string|undefined, price:number|undefined, statuses:Record<string,string>, random=Math.random){
  const next=price ? price+getNextMinimumIncrement(price,settings.basePrices) : player.basePrice;
  const squads=new Map<string,Player[]>();
  for(const p of players)if(p.soldToFranchiseId){
    const id=p.soldToFranchiseId;
    if(!squads.has(id))squads.set(id,[]);
    squads.get(id)!.push(p);
  }
  let chosen:Franchise|undefined, best=0;
  for(const team of teams){
    const level=aiLevel(settings,team);
    if(!level || team.id===leader || ["out","skipped"].includes(statuses[team.id]))continue;
    const squad=squads.get(team.id)??[];
    if(!validateBid(next,player,team,price??null,squad,settings.minSquadSize,settings.maxSquadSize,
      settings.basePrices?.[0]?.price,settings).valid)continue;
    const required=Math.max(1,settings.minSquadSize-squad.length);
    const need=player.primaryRole==="Wicketkeeper" ? 1 : player.primaryRole==="All-Rounder" ? 3 : 4;
    const fit=Math.max(0,need-squad.filter(p=>p.primaryRole===player.primaryRole).length)/need;
    const profile=Array.from(team.id).reduce((a,b)=>a+b.charCodeAt(0),0)%3;
    const preference=profile===0 ? player.primaryRole==="Bowler" : profile===1 ?
      player.primaryRole==="Batter" : player.isUncapped;
    const value=level==="Easy" ? 1.2 : level==="Medium" ? 1.25+fit*.65 :
      1+fit+.35*Math.min(2,(player.lastPSLPrice??0)/player.basePrice);
    const style=settings.aiStyles?.[team.id]??"Balanced";
    const rating=ratingsFor(player);
    const contested=leader && (squads.get(leader)??[]).filter(p=>p.primaryRole===player.primaryRole).length<need;
    const weight=style==="Aggressive" ? (rating.overall>=80?1.55:1.05):
      style==="Defensive" ? .72+rating.bowling/135:
      style==="Tactical" ? (contested && fit>.25?1.3:.95):
      style==="Youth Focused" ? (player.isUncapped?1.65:.85):1;
    const target=Math.min(player.basePrice*(value+(preference ? .3 : 0))*weight,
      Math.max(player.basePrice,team.remainingPurse/required*(level==="Hard"?1.6+fit:2.5)));
    if(next>target)continue;
    const score=random()+(weight-1)*.42+(level==="Hard" ? .28*fit : level==="Medium" ? .12 : 0)
      +(preference ? .12 : 0)-.25*(next-player.basePrice)/target;
    if(score>best){chosen=team;best=score}
  }
  return best>.45 ? chosen : undefined;
}

export const draftTiers=["Platinum","Diamond","Gold","Silver","Emerging","Supplementary"];
export const draftTier=(round:number)=>draftTiers[round<=9?Math.ceil(round/3)-1:round<=14?3:round<=16?4:5];
export function eligibleDraft(players:Player[], team:string, round:number){
  const tier=draftTier(round);
  const squad=players.filter(p=>p.soldToFranchiseId===team);
  const overseas=squad.filter(p=>p.isOverseas).length;
  const rookie=(p:Player)=>!!p.isUncapped&&!p.isOverseas;
  const young=squad.filter(rookie).length;
  const keeper=squad.some(p=>p.primaryRole==="Wicketkeeper");
  const available=players.filter(p=>p.status==="upcoming" && !p.soldToFranchiseId &&
    overseas+Number(p.isOverseas)<=6 &&
    Math.max(0,3-overseas-Number(p.isOverseas))+Math.max(0,2-young-Number(rookie(p)))<=17-squad.length &&
    (squad.length<16 || keeper || p.primaryRole==="Wicketkeeper"));
  const group=available.filter(p=>tier==="Supplementary" || (tier==="Emerging" ? rookie(p) : p.category===tier));
  return {players:group.length?group:available,open:!group.length};
}
