import type {AuctionSettings,Franchise,Player} from "@/types/auction";
import type {season} from "./tournament";
import {ratingsFor,draftGrade} from "./ratings";
import {impact} from "./matchStats";

export type Cup=ReturnType<typeof season>;
type Data={settings:AuctionSettings;players:Player[];franchises:Franchise[]};
export type SeasonReport={
  seed:number;number:number;league:string;name:string;champion:string;draft:boolean;best:string;
  table:{team:string;name:string;won:number;score:number;nrr:number}[];
  development?:{team:string;name:string;before:number;after:number}[];
  awards:{label:string;player:string;stat:string}[];
};
export type RecordRow={id:string;date:string;team:string|null;report:SeasonReport;next?:string;title:boolean;best:boolean;master:boolean};
export type Career={
  competitions?:number;profile?:{name:string;portrait:string|null}|null;unranked?:boolean;
  signed:boolean;nickname:string|null;history:RecordRow[];
  leaders:{nickname:string;wins:number;titles:number;seasons:number;best:number;masters:number}[];
};
export const practiceKey="hd.practice.seasons.v1";
export function practiceHistory():RecordRow[]{
  try{
    const list=JSON.parse(localStorage.getItem(practiceKey)??"[]");
    return Array.isArray(list)?list.filter(x=>x?.report?.table&&x?.report?.awards):[];
  }catch{return []}
}
const improvement=(stat:Cup["stats"][number])=>Math.min(3,1+Math.floor(impact(stat)/180));
export function careerStats(records:RecordRow[]){
  const owned=records.filter(r=>r.team);
  let wins=0,played=0,peak=0;
  for(const {team,report} of owned){
    const row=report.table.find(t=>t.team===team);
    if(!row)continue;
    wins+=row.won;
    played+=report.table.length-1;
    peak=Math.max(peak,row.score);
  }
  return {owned:owned.length,hosted:records.length-owned.length,titles:owned.filter(r=>r.title).length,
    wins,played,peak,rate:played?Math.round(100*wins/played):null};
}
export function makeReport({settings,players,franchises}:Data,cup:Cup):SeasonReport{
  if(!settings.tournament||!cup.champion)throw Error("Finish the final first.");
  const table=cup.table.map(l=>({team:l.team,name:franchises.find(t=>t.id===l.team)!.name,
    won:l.won,nrr:Number(l.nrr.toFixed(3)),score:draftGrade(players.filter(p=>p.soldToFranchiseId===l.team)).score}));
  const best=table.slice().sort((a,b)=>b.score-a.score||b.won-a.won||a.team.localeCompare(b.team))[0].team;
  const byId=new Map(players.map(p=>[p.id,p]));
  const development=table.flatMap(({team})=>cup.stats.filter(s=>s.team===team).map(stat=>{
    const player=byId.get(stat.id)!;
    const before=ratingsFor(player).overall;
    return {team,name:player.name,before,after:Math.min(99,before+improvement(stat))};
  }).sort((a,b)=>(b.after-b.before)-(a.after-a.before)||b.after-a.after).slice(0,3));
  return {development,seed:settings.tournament.seed,champion:cup.champion,best,table,
    number:settings.careerNumber??1,name:settings.name,league:settings.season,draft:!!settings.draft,
    awards:[cup.orange,cup.purple,cup.mvp].map((s,i)=>({
      label:["Most runs","Most wickets","MVP"][i],player:players.find(p=>p.id===s.id)!.name,
      stat:[s.runs+" runs",s.wickets+" wickets",impact(s)+" impact"][i]
    }))};
}
export function nextSeason({settings:s,players,franchises}:Data,cup:Cup,start:string,name:string,retained?:Record<string,string>){
  if(!cup.champion||!s.tournament||!Number.isFinite(Date.parse(start))||name.trim().length<3)throw Error("Check the final, season name and start time.");
  const id=crypto.randomUUID();
  const stats=new Map(cup.stats.map(p=>[p.id,p]));
  const teams=new Map(franchises.map(f=>[f.id,f.name]));
  if(retained&&(!s.draft||franchises.some(f=>!players.some(p=>p.id===retained[f.id]&&p.soldToFranchiseId===f.id))))throw Error("Choose one returning player per franchise.");
  const settings:AuctionSettings={...s,id,name:name.trim(),createdAt:Date.now(),scheduledStartTime:start,careerNumber:(s.careerNumber??1)+1,
    roomCode:"S"+((s.careerNumber??1)+1)+"-"+id.slice(0,8).toUpperCase(),tournament:undefined,
    draft:s.draft?{revision:0,seconds:s.draft.seconds,snake:s.draft.snake,retained}:undefined,
    lastSeason:players.flatMap(p=>p.soldToFranchiseId?[{team:p.soldToFranchiseId,name:p.name,playerId:p.id,price:p.soldPrice||p.basePrice}]:[]),
    openingQueue:[],customQueue:[],openedAt:undefined,signingsLocked:!!s.draft,manualFranchiseId:undefined};
  const pool=players.map((p):Player=>{
    const stat=stats.get(p.id);
    const base=ratingsFor(p);
    const gain=stat?improvement(stat):0;
    const ratings=stat?{...base,batting:Math.min(99,base.batting+(stat.runs>0?gain:0)),
      bowling:Math.min(99,base.bowling+(stat.wickets>0?gain:0)),consistency:Math.min(99,base.consistency+1),
      overall:Math.min(99,base.overall+gain)}:p.ratings;
    return {...p,status:"upcoming",currentPrice:p.basePrice,ratings,
      previousFranchiseId:p.soldToFranchiseId,lastPSLPrice:p.soldToFranchiseId?p.soldPrice||p.basePrice:undefined,
      lastPSLTeam:teams.get(p.soldToFranchiseId??""),age:p.age>0?p.age+1:p.age,
      soldToFranchiseId:undefined,soldPrice:undefined,isRetained:undefined,isDirectSigning:undefined,additionalSigning:undefined,
      wasRtmUsed:undefined,tradedIn:undefined,auctionRound:undefined};
  });
  return {settings,players:pool,franchises:franchises.map(f=>({...f,playingXI:[],xiSlots:[],captainId:undefined,viceCaptainId:undefined,
    claimedByUserId:undefined,initialPurse:s.totalPursePerTeam,remainingPurse:s.totalPursePerTeam,squadCount:0,
    rtmCardsLeft:s.rtmCardsPerFranchise,initialRtmCards:s.rtmCardsPerFranchise})),
    auctionStatus:"Ready",tradeOffers:[],currentPlayerIndex:-1,currentBids:[],eventLogs:[],franchiseStatuses:{},messages:[],
    watchlists:[],rtmState:null,announcementOverlay:null,isTimerRunning:false,timerExpiresAt:null,timer:settings.defaultTimerSeconds,rulePreset:settings.rulePreset};
}
export type FreshSeason=ReturnType<typeof nextSeason>;
