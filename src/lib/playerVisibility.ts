import type { Player } from "@/types/auction";

// Next inlines just the IDs, so the root provider no longer loads the admin
// catalogues. Standalone scripts use the same source data without a Next build.
const awaitingPortrait=new Set<string>(process.env.NEXT_PUBLIC_PENDING_PORTRAITS !== undefined
  ? process.env.NEXT_PUBLIC_PENDING_PORTRAITS.split(",")
  : (require("../data/expandedPlayers").catalogue as Player[]).filter(p=>!p.photoUrl).map(p=>p.id));

export function visibleInAuction(p:Player, liveId?:string) {
  return p.id===liveId || !!p.soldToFranchiseId || (p.status!=="upcoming" && p.status!=="unsold") ||
    !!p.photoUrl || !awaitingPortrait.has(p.id);
}
