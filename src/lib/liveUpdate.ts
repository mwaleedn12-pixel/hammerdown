import type { AuctionEventLog, AuctionMessage, Bid } from "@/types/auction";

type Snapshot = Record<string, unknown>;

export function mergeDraft(room:Snapshot, update:{revision:number;fields:Snapshot} | null){
  if(!update || !Number.isSafeInteger(update.revision))return null;
  if(update.revision===room.revision)return room;
  const {draft,player,franchises,auctionStatus}=update.fields as {
    draft:{index:number|null; revision:number};player:{id:string}|null;franchises:unknown[];auctionStatus:string};
  const settings=room.settings as {draft:{revision:number}};
  if(update.revision!==Number(room.revision)+1 || !draft || !settings.draft ||
    draft.revision!==settings.draft.revision+1 || !Array.isArray(franchises))return null;
  let players=room.players as {id:string}[];
  if(draft.index!==null){
    if(!player || players[draft.index]?.id!==player.id)return null;
    players=players.slice();
    players[draft.index]=player;
  }
  return {...room,revision:update.revision,settings:{...settings,draft},auctionStatus,franchises,players,
    ...(room.auctionStatus==="Ready"?{currentPlayerIndex:-1,currentBids:[],franchiseStatuses:{},isTimerRunning:false,timerExpiresAt:null}:{})};
}

// React and mergeLiveUpdate replace changed collections. Cache each immutable
// slice independently so a bid never copies the catalogue into a new string.
// Compare content on refetch too, where even unchanged arrays have new identities.
export function makeRoomFingerprint() {
  const cache = new Map<string,{value:unknown; json:string}>();
  const fields = ["settings","franchises","players","currentBids","tradeOffers","eventLogs"];
  let lastCore = "", version = 0;
  return (state:Snapshot) => {
    const core = JSON.stringify([state.auctionStatus,state.currentPlayerIndex,
      state.franchiseStatuses,state.rtmState,state.timerExpiresAt,state.isTimerRunning,
      state.announcementOverlay,(state.messages as AuctionMessage[]|undefined)?.filter(m=>m.channel==="spectators")]);
    let changed = core!==lastCore;
    for(const name of fields){
      const value=state[name], previous=cache.get(name);
      if(previous && value===previous.value)continue;
      const json=JSON.stringify(value ?? null);
      if(json!==previous?.json)changed=true;
      cache.set(name,{value,json});
    }
    lastCore=core;
    if(changed)version++;
    return String(version);
  };
}
export type LiveUpdate = {
  room_id:string;
  revision:number;
  serverMs?:number;
  patch:null | {
    kind:"lot"; index:number; id:string; bidCount:number; logCount:number;
    fields:Snapshot; player:{id:string}|null; opening:Snapshot|null;
    shiftQueue:boolean; prepend:AuctionEventLog|null;
  } | {
    kind?:never;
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
  if (!player || bids?.length!==patch.bidCount || logs?.length!==patch.logCount) return null;
  if(patch.kind==="lot"){
    if(patch.index!==room.currentPlayerIndex || patch.id!==player.id || !patch.fields ||
      (patch.player && patch.player.id!==player.id))return null;
    const next:Snapshot={...room,...patch.fields,revision:update.revision};
    if(patch.player){
      const players=(room.players as {id:string}[]).slice();
      players[patch.index]=patch.player;
      next.players=players;
    }
    if(patch.opening){
      const {openedAt,openingQueue,...rest}=room.settings as Snapshot;
      if(patch.shiftQueue && !Array.isArray(openingQueue))return null;
      next.settings={...rest,...patch.opening,...(patch.shiftQueue ? {openingQueue:(openingQueue as string[]).slice(1)} : {})};
    }
    if(patch.prepend)next.eventLogs=[patch.prepend,...logs];
    return next;
  }
  if (patch.event?.playerId!==player.id || (patch.bid && patch.bid.playerId!==player.id)) return null;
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
