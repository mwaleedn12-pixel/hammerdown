import type { AuctionMessage, AuctionSettings, Player } from "@/types/auction";

export function nextRoundPlayer(player: Player, tiers: AuctionSettings["basePrices"]) {
  const lower = (tiers?.length ? tiers.map(t => t.price) : [6000000,11000000,22000000,42000000])
    .filter(price => price > 0 && price < player.basePrice);
  const basePrice = lower.length ? Math.max(...lower) : player.basePrice;
  return {...player, status:"upcoming" as const, auctionRound:(player.auctionRound || 1)+1,
    basePrice, currentPrice:basePrice};
}

export function allPassed(online: string[], leader: string | undefined, statuses: Record<string,string>) {
  const others = online.filter(id=>id!==leader);
  return others.length>0 && others.every(id=>["skipped","out"].includes(statuses[id]));
}

// Requests travel in the authenticated, room-scoped owners' inbox. Only the
// sender's verified franchise can add or withdraw its own vote.
export function requestText(room:string, player:string, add:boolean) {
  return (add ? "Request player" : "Withdraw request")+" · "+room+" · "+player;
}
export function playerRequests(messages: AuctionMessage[], room:string) {
  const votes = new Map<string,Set<string>>();
  for(const m of [...messages].sort((a,b)=>a.timestamp-b.timestamp)){
    if(m.senderRole!=="team_owner" || !m.franchiseId || m.channel!=="owners")continue;
    const [action,id,player]=m.text.split(" · ");
    if(id!==room || !player)continue;
    if(action==="Request player"){
      const teams=votes.get(player) ?? new Set<string>();
      teams.add(m.franchiseId);
      votes.set(player,teams);
    }else if(action==="Withdraw request")votes.get(player)?.delete(m.franchiseId);
  }
  return votes;
}
