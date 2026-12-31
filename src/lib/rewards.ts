import type {Match} from "./tournament";
import {points} from "./ownerLevel";

export const rewardKey="hd.rewards.v1";
export const missions=[
  {id:"played",name:"Finish a match",target:1,bonus:10},
  {id:"wickets",name:"Take five wickets",target:5,bonus:15},
  {id:"wins",name:"Win two matches",target:2,bonus:25}
] as const;

function today(date:Date){
  return {key:[date.getFullYear(),date.getMonth()+1,date.getDate()].join("-"),played:0,wins:0,wickets:0};
}
export type Cabinet={name:string;count:number}[];
export type Progress={
  played:number;wins:number;xp:number;streak:number;best:number;
  daily:ReturnType<typeof today>;cabinet:Cabinet;completed:Record<string,number>;
};
export function newProgress(date=new Date()):Progress{
  return {played:0,wins:0,xp:0,streak:0,best:0,daily:today(date),cabinet:[],completed:{}};
}
export function readProgress(date=new Date()):Progress{
  const raw=localStorage.getItem(rewardKey);
  if(!raw)return newProgress(date);
  const data:Progress=JSON.parse(raw);
  if(!data?.completed||!Array.isArray(data.cabinet)||!Number.isSafeInteger(data.xp))throw Error("Invalid progress");
  if(data.daily.key!==today(date).key)data.daily=today(date);
  return data;
}
export function trophy(cabinet:Cabinet,name:string){
  const club=cabinet.find(c=>c.name===name);
  if(club)club.count++;
  else cabinet.push({name,count:1});
}

export type Run={id:string;team:string;name:string;games:Match[];champion?:string};
export function credit(prev:Progress,run:Run,date=new Date()){
  // A fixture index belongs to one simulation, independent of the match selected for replay.
  const from=prev.completed[run.id]??0;
  if(from>=run.games.length)return prev;
  const daily=prev.daily.key===today(date).key?{...prev.daily}:today(date);
  const next={...prev,daily,completed:{...prev.completed,[run.id]:run.games.length}};
  for(let i=from;i<run.games.length;i++){
    const game=run.games[i];
    if(game.home!==run.team&&game.away!==run.team)continue;
    const won=Number(game.winner===run.team);
    next.played++;next.wins+=won;
    next.streak=won?next.streak+1:0;
    next.best=Math.max(next.streak,next.best);
    const before={...daily};
    daily.played++;daily.wins+=won;
    daily.wickets+=(game.first.team===run.team?game.second:game.first).wickets;
    next.xp+=points(1,won,0);
    for(const m of missions){
      if(before[m.id]<m.target&&daily[m.id]>=m.target)next.xp+=m.bonus;
    }
  }
  if(run.champion===run.team){
    next.cabinet=prev.cabinet.map(c=>({...c}));
    trophy(next.cabinet,run.name);
    next.xp+=points(0,0,1);
  }
  return next;
}
export async function saveRun(run:Run){
  const write=()=>{
    const prev=readProgress();
    const next=credit(prev,run);
    if(next!==prev)localStorage.setItem(rewardKey,JSON.stringify(next));
    return {total:next.xp,gain:next.xp-prev.xp,streak:next.streak};
  };
  return navigator.locks?navigator.locks.request(rewardKey,write):write();
}
