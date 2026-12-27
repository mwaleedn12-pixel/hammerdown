import type { AuctionEventLog, Bid } from "@/types/auction";

type Snapshot = Record<string, unknown>;
export type LiveUpdate = {
  room_id:string;
  revision:number;
  serverMs?:number;
  patch:null | {
    logCount:number; bidCount:number; event:AuctionEventLog; bid:Bid|null;
    franchiseStatuses:Record<string,string>; timer:number; timerExpiresAt:number;
  }
};

// A missing revision, changed lot or unexpected history requires a full snapshot.
// Realtime and the submitter's HTTP confirmation may arrive in either order.
export function mergeLiveUpdate(room:Snapshot|null, update:LiveUpdate, id:string):Snapshot|null {
  if (!room || update.room_id!==id || !Number.isSafeInteger(update.revision)) return null;
  const rev=Number(room.revision);
  if (update.revision<=rev) return room;
  const patch=update.patch;
  if (!patch || update.revision!==rev+1 || room.auctionStatus!=="Live") return null;
  const bids=room.currentBids as Bid[], logs=room.eventLogs as AuctionEventLog[];
  const player=(room.players as {id:string}[])?.[Number(room.currentPlayerIndex)];
  if (!player || patch.event?.playerId!==player.id || (patch.bid && patch.bid.playerId!==player.id) ||
      bids?.length!==patch.bidCount || logs?.length!==patch.logCount) return null;
  return {...room, revision:update.revision,
    currentBids:patch.bid ? [...bids,patch.bid] : bids,
    eventLogs:[...logs,patch.event], franchiseStatuses:patch.franchiseStatuses,
    timer:patch.timer, timerExpiresAt:patch.timerExpiresAt};
}

export function makeClock() {
  let offset=0, best=Infinity, sampled=0;
  return {
    now:()=>Date.now()+offset,
    sample(server:number|undefined,start:number,end=Date.now()){
      const elapsed=end-start;
      if(!Number.isFinite(server) || elapsed<0 || elapsed>4000) return;
      if(elapsed<=best || end-sampled>60000){
        offset=Math.round(server!-(start+end)/2);
        best=elapsed;
        sampled=end;
      }
    }
  };
}

export function makeCountdown(initial:number){
  let remaining=initial;
  const listeners=new Set<()=>void>();
  return {
    read:()=>remaining,
    subscribe(fn:()=>void){listeners.add(fn);return ()=>{listeners.delete(fn)}},
    update(seconds:number){
      if(remaining===seconds)return;
      remaining=seconds;
      listeners.forEach(notify=>notify());
    }
  };
}
export type Countdown = ReturnType<typeof makeCountdown>;
