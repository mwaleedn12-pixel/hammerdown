import type {Ball,Match} from "./tournament";
import type {Player} from "@/types/auction";

export const overs=(n:number)=>Math.floor(n/6)+"."+n%6;
export const impact=(p:{runs:number;wickets:number})=>p.runs+25*p.wickets;
export type Performance={id:string;team:string;runs:number;wickets:number};
export function matchStar(game:Match){
  const byId=new Map<string,Performance>();
  const entry=(id:string,team:string)=>{
    if(!byId.has(id))byId.set(id,{id,team,runs:0,wickets:0});
    return byId.get(id)!;
  };
  for(const innings of [game.first,game.second]){
    for(const ball of innings.balls){
      entry(ball.bat,innings.team).runs+=ball.runs;
      if(ball.out&&ball.dismissal!=="Run out")entry(ball.bowl,innings===game.first?game.second.team:game.first.team).wickets++;
    }
  }
  return Array.from(byId.values()).sort((a,b)=>impact(b)-impact(a)||Number(b.team===game.winner)-Number(a.team===game.winner))[0];
}
export function seasonXI(stats:Performance[],names:Map<string,Player>){
  const ranked=stats.slice().sort((a,b)=>impact(b)-impact(a));
  const picks=new Set<Performance>();
  for(const [role,count] of [["Wicketkeeper",1],["Batter",3],["Bowler",3],["All-Rounder",1]] as const){
    for(const p of ranked.filter(r=>names.get(r.id)?.primaryRole===role).slice(0,count))picks.add(p);
  }
  for(const p of ranked)if(picks.size<11)picks.add(p);
  return ranked.filter(p=>picks.has(p));
}

export function readScore(game:Match,position:number){
  const split=game.first.balls.length;
  const chase=position>=split, innings=chase?game.second:game.first;
  const count=chase?position-split:position;
  const last=innings.balls[count-1];
  const runs=last?.score??0, wickets=last?.wickets??0;
  let standStart=count;
  while(standStart>0&&!innings.balls[standStart-1].out)standStart--;
  const limit=chase&&game.target?90:120;
  const needed=chase?Math.max(0,(game.target??game.first.runs+1)-runs):0;
  const complete=chase&&count===innings.balls.length;
  return {innings,chase,count,last,runs,wickets,needed,complete,remaining:limit-count,
    rate:count?runs*6/count:0,required:chase&&!complete?needed*6/(limit-count):0,
    stand:runs-(innings.balls[standStart-1]?.score??0),standBalls:count-standStart};
}

export function figures(balls:Ball[]){
  const batting=new Map<string,{runs:number;balls:number;out:boolean}>();
  const bowling=new Map<string,{runs:number;balls:number;wickets:number}>();
  for(const b of balls){
    const a=batting.get(b.bat)??{runs:0,balls:0,out:false};
    const f=bowling.get(b.bowl)??{runs:0,balls:0,wickets:0};
    a.runs+=b.runs;a.balls++;a.out=b.out;
    f.runs+=b.runs+(b.extra?1:0);f.balls++;f.wickets+=Number(b.out&&b.dismissal!=="Run out");
    batting.set(b.bat,a);bowling.set(b.bowl,f);
  }
  return {batting,bowling};
}
