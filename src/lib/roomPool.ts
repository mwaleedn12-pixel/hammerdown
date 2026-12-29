import type { AuctionSettings, Player } from "@/types/auction";

// Older International rooms stored league-specific overseas flags. Keep bid
// indexes and player IDs stable when loading them, without editing either league.
export function roomPool(players:Player[], settings?:Pick<AuctionSettings,"season">) {
  if(settings?.season !== "International" || !players.some(p=>p.isOverseas)) return players;
  return players.map(p=>p.isOverseas ? {...p,isOverseas:false} : p);
}
