import { ArrowRight, CalendarDays } from "lucide-react";
import { isInternational, currency, leagueLogo } from "@/data/ipl";
import type { AuctionSettings, Franchise } from "@/types/auction";
import { stamp } from "./model";
import { Badge, Stack } from "./ui";

export type CardSummary = Pick<AuctionSettings,"id"|"name"|"season"|"scheduledStartTime"> & {
  draft?: Pick<NonNullable<AuctionSettings["draft"]>,"seconds">;
  activity?:{at:number;description:string};
  status: string;shared?:boolean;started?:boolean;playerCount?:number;
  franchises: Franchise[];
};

// Include custom crests and any team count, without the player pool or bid history.
export const hostedSummary = [
  "room_id","created:state->settings->>createdAt","last:state->eventLogs->0->>timestamp",
  "activity:state->eventLogs->0->>description","cup:state->settings->tournament->>seed","name:state->settings->>name","status:state->>auctionStatus",
  "season:state->settings->>season","start:state->settings->>scheduledStartTime",
  "pickSeconds:state->settings->draft->>seconds","deleted:state->settings->>deleted","clubs:state->franchises"
].join(",");
export type HostedSummary = {
  created?:string|null;last?:string|null;activity?:string|null;
  cup?:string|null;room_id:string; name:string; status:string; season:string; start:string|null; deleted:string|null;
  clubs:Franchise[]|null;pickSeconds?:string|null;
};

export function hostedCard(row: HostedSummary): CardSummary {
  const franchises = row.clubs ?? [];
  return {activity:{at:Number(row.last||row.created),description:row.activity||"Room created"},
    shared:true,started:!!row.cup,id:row.room_id,name:row.name,status:row.status,season:row.season,
    draft:row.pickSeconds?{seconds:Number(row.pickSeconds)}:undefined,scheduledStartTime:row.start || undefined, franchises};
}

export function AuctionCard({room,open}:{room:CardSummary;open:()=>void}) {
  return <button type="button" className={"ad-auction ad-green ad-line hd-league-card"+(isInternational(room)?" hd-world":"")} onClick={open}>
    <img className="ad-psl" src={leagueLogo(room)} alt={room.season}/>
    <span className="ad-grow"><strong>{room.name}</strong>
      <span className="ad-wrap"><Badge>{room.status}</Badge>
        <span className="hd-start"><CalendarDays size={15}/>{stamp(room.scheduledStartTime)}</span>
        <Badge>{room.playerCount!==undefined?room.playerCount+" players":room.franchises.reduce((sum,f)=>sum+(f.squadCount||0),0)+" signed"}</Badge>
        <Badge>{room.draft?"PSL Draft · "+room.draft.seconds+"s":currency(room)}</Badge>
      </span>
    </span>
    {room.franchises.length>0 && <span className="hd-clubs">
      <Stack items={room.franchises.slice(0,10)}/>{room.franchises.length} teams
    </span>}
    <ArrowRight size={18}/>
  </button>;
}
