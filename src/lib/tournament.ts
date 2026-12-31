import {ratingsFor} from "./ratings";
import type {Franchise,Player} from "@/types/auction";

export type Side={id:string;xi:string[];captain:string;vice:string;attack:string[]};
export type Pitch="Balanced"|"Flat"|"Spin-friendly"|"Green";
export type Plan={
  pitch?:Pitch;
  decision?:"Bat"|"Bowl";
  batting?:Record<string,string[]>;
  bowling?:Record<string,string[]>;
};
export type Pace=1|2|5;
export type MatchClock={at:number;position:number;speed:Pace;paused:boolean};
export type Tournament={defaultPitch?:Pitch;defaultSpeed?:Pace;seed:number;played:number;sides:Side[];plans?:Record<number,Plan>;live?:MatchClock};
export const ballMs=1200;
export const matchSeed=(seed:number,index:number)=>(seed+Math.imul(index+1,2654435761))>>>0;
export function ballPosition(clock:MatchClock,now:number,length:number){
  const elapsed=clock.paused?0:Math.max(0,now-clock.at);
  return Math.min(length,clock.position+Math.floor(elapsed*clock.speed/ballMs));
}
export function battingOrder(side:Side,plan:Plan){
  const order=plan.batting?.[side.id];
  return order?.length===11 && new Set(order).size===11 && order.every(id=>side.xi.includes(id))?order:side.xi;
}
export function legalRotation(order:string[],attack:string[]){
  return order.length===20 && order.every((id,i)=>id!==order[i-1]&&attack.includes(id)) &&
    attack.every(id=>order.filter(x=>x===id).length===4);
}
export function bowlingOrder(side:Side,plan:Plan){
  const order=plan.bowling?.[side.id];
  return order&&legalRotation(order,side.attack)?order:Array.from({length:20},(_,i)=>side.attack[i%5]);
}
export function swapAt(ids:string[],i:number,j:number){
  const next=ids.slice();
  [next[i],next[j]]=[next[j],next[i]];
  return next;
}
// Keep all delivered overs intact and never strand a bowler with back-to-back overs.
export function rotationOptions(side:Side,plan:Plan,at:number){
  const order=bowlingOrder(side,plan);
  const choices=new Map<string,string[]>();
  for(let i=at;i<order.length;i++){
    const next=swapAt(order,at,i);
    if(!choices.has(order[i])&&legalRotation(next,side.attack))choices.set(order[i],next);
  }
  return choices;
}
export type Fixture={home:string;away:string;stage:string};
export type Ball={partner:string;bat:string;bowl:string;runs:number;out:boolean;score:number;wickets:number};
export type Innings={team:string;runs:number;wickets:number;balls:Ball[]};
export type Match=Fixture & {toss:string;decision:"Bat"|"Bowl";pitch:Pitch;first:Innings;second:Innings;winner:string;tieBreak?:string};
type Line={team:string;played:number;won:number;points:number;nrr:number;runs:number;balls:number;allowed:number;bowled:number};

function rng(seed:number){
  let state=seed>>>0;
  return ()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296};
}
const quality=(p:Player)=>p.ratings?p.ratings.overall/100:Math.min(1,Math.max(0,Math.log2(1+(p.lastPSLPrice||p.basePrice||0)/6000000)/4));
export function makeSide(team:Franchise, players:Player[], limit=4,minimum=0):Side|null{
  const squad=players.filter(p=>p.soldToFranchiseId===team.id);
  const rank=(a:Player,b:Player)=>quality(b)-quality(a)||a.id.localeCompare(b.id);
  const xi:Player[]=[];
  const add=(p:Player|undefined)=>{
    if(!p || xi.length>=11 || xi.includes(p))return;
    const foreign=xi.filter(x=>x.isOverseas).length;
    if(p.isOverseas ? foreign>=limit : xi.length-foreign>=11-minimum)return;
    xi.push(p);
  };
  const saved=team.xiSlots?.some(Boolean)?team.xiSlots:team.playingXI;
  const order=Array.from(new Set(saved?.filter(Boolean))).map(id=>squad.find(p=>p.id===id)).filter((p):p is Player=>!!p);
  const pool=[...order,...squad.filter(p=>!order.includes(p)).sort(rank)];
  if(order.length===11 && order.some(p=>p.primaryRole==="Wicketkeeper"))order.forEach(add);
  else {
    add(pool.find(p=>p.primaryRole==="Wicketkeeper"));
    order.forEach(add);
    for(const role of ["Bowler","All-Rounder","Batter"]){
      for(const p of pool.filter(p=>p.primaryRole===role).slice(0,role==="All-Rounder"?2:3))add(p);
    }
  }
  pool.forEach(add);
  if(xi.length!==11 || !xi.some(p=>p.primaryRole==="Wicketkeeper"))return null;
  // Keep the chosen batting order. Rank only auto-filled places by batting strength.
  const priority=new Map(order.map((p,i)=>[p.id,i]));
  xi.sort((a,b)=>(priority.get(a.id)??11)-(priority.get(b.id)??11)||ratingsFor(b).batting-ratingsFor(a).batting||rank(a,b));
  const ids=xi.map(p=>p.id);
  const captain=ids.find(id=>id===team.captainId)??ids[0];
  const vice=ids.find(id=>id!==captain&&id===team.viceCaptainId)??ids.find(id=>id!==captain)!;
  const bowl=(p:Player)=>p.primaryRole==="Bowler"?3:p.primaryRole==="All-Rounder"?2:p.primaryRole==="Batter"?1:0;
  const attack=xi.filter(p=>p.primaryRole!=="Wicketkeeper").sort((a,b)=>bowl(b)-bowl(a)||rank(a,b)).slice(0,5).map(p=>p.id);
  if(attack.length<5)return null;
  return {id:team.id,xi:ids,captain,vice,attack};
}

export function fixtures(ids:string[]):Fixture[]{
  const ring=ids.slice();
  if(ring.length%2)ring.push("");
  const games:Fixture[]=[];
  for(let i=1;i<ring.length;i++){
    for(let j=0;j<ring.length/2;j++){
      const a=ring[j],b=ring[ring.length-1-j];
      if(a&&b)games.push({home:i%2?a:b,away:i%2?b:a,stage:"Round "+i});
    }
    ring.splice(1,0,ring.pop()!);
  }
  return games;
}

export const tossWinner=(game:Fixture,seed:number)=>rng(seed)()<.5?game.home:game.away;
export function playMatch(game:Fixture,sides:Side[],pool:Map<string,Player>,seed:number,plan:Plan={}):Match{
  const rand=rng(seed);
  const home=sides.find(t=>t.id===game.home)!,away=sides.find(t=>t.id===game.away)!;
  const toss=rand()<.5?home.id:away.id;
  const decision=plan.decision??"Bat", pitch=plan.pitch??"Balanced";
  const [firstTeam,secondTeam]=(toss===home.id)===(decision==="Bat")?[home,away]:[away,home];
  const innings=(bat:Side,field:Side,target=Infinity,superOver=false):Innings=>{
    let runs=0,wickets=0,on=0,off=1;
    const balls:Ball[]=[];
    const order=battingOrder(bat,plan), rotation=bowlingOrder(field,plan);
    for(let i=0;i<(superOver?6:120) && runs<target && wickets<(superOver?2:10);i++){
      const partner=order[off];
      const a=pool.get(order[on])!,b=pool.get(rotation[Math.floor(i/6)])!;
      const spin=/spin|break|orthodox|slow|chinaman/i.test(b.bowlingStyle??"");
      const surface=pitch==="Flat" ? .035 : pitch==="Green"&&!spin?(i<36?-.052:-.021):
        pitch==="Spin-friendly"&&spin?-.044:0;
      const strength=(a.primaryRole==="Bowler"?-.07:.02)+quality(a)*.055+(a.id===bat.captain ? .01 : 0);
      const skill=(b.primaryRole==="Bowler" ? .025 : b.primaryRole==="All-Rounder"?0:-.025)+quality(b)*.05;
      const attack=superOver || i>=96 || (target<Infinity && (target-runs)/(120-i)>1.7);
      const ar=ratingsFor(a),br=ratingsFor(b);
      const edge=strength-skill+(ar.batting-br.bowling)*.00055+(ar.consistency-br.fielding)*.0003+
        (attack?(ar.power-65)*.00065:0)+surface;
      const out=rand()<.048-edge*.15+(attack ? .023 : 0);
      const roll=rand()+edge+(attack ? .07 : i<36 ? .025 : 0);
      const value=out?0:roll<.32?0:roll<.69?1:roll<.805?2:roll<.815?3:roll<.945?4:6;
      runs+=value;
      if(out){wickets++;on=wickets+1}
      if(value%2)[on,off]=[off,on];
      if(i%6===5)[on,off]=[off,on];
      balls.push({partner,bat:a.id,bowl:b.id,runs:value,out,score:runs,wickets});
    }
    return {team:bat.id,runs,wickets,balls};
  };
  const first=innings(firstTeam,secondTeam),second=innings(secondTeam,firstTeam,first.runs+1);
  let a=first,b=second,tieBreak="";
  for(let i=1;a.runs===b.runs;i++){
    a=innings(firstTeam,secondTeam,Infinity,true);
    b=innings(secondTeam,firstTeam,a.runs+1,true);
    tieBreak="Super over "+i+" · "+a.runs+"–"+b.runs;
  }
  return {...game,toss,decision,pitch,first,second,winner:a.runs>b.runs?a.team:b.team,tieBreak};
}

export function season(t:Tournament,players:Player[]){
  const pool=new Map(players.map(p=>[p.id,p]));
  const games=fixtures(t.sides.map(s=>s.id)), league=games.length, playoffs=t.sides.length>=4;
  const total=league+(playoffs?3:1);
  const table:Line[]=t.sides.map(s=>({team:s.id,played:0,won:0,points:0,nrr:0,runs:0,balls:0,allowed:0,bowled:0}));
  const stats=t.sides.flatMap(s=>s.xi.map(id=>({id,team:s.id,runs:0,wickets:0})));
  const byId=new Map(stats.map(s=>[s.id,s]));
  const results:Match[]=[];
  const duration=(x:Innings)=>x.wickets===10?120:x.balls.length;
  for(let i=0;i<Math.min(t.played,total);i++){
    const m=playMatch(games[i],t.sides,pool,matchSeed(t.seed,i),t.plans?.[i]??{pitch:t.defaultPitch});
    results.push(m);
    for(const [a,b] of [[m.first,m.second],[m.second,m.first]]){
      for(const ball of a.balls){
        byId.get(ball.bat)!.runs+=ball.runs;
        if(ball.out)byId.get(ball.bowl)!.wickets++;
      }
      if(i>=league)continue;
      const line=table.find(l=>l.team===a.team)!;
      line.played++;if(m.winner===a.team){line.won++;line.points+=2}
      line.runs+=a.runs;line.balls+=duration(a);line.allowed+=b.runs;line.bowled+=duration(b);
      line.nrr=6*(line.runs/line.balls-line.allowed/line.bowled);
    }
    table.sort((a,b)=>b.points-a.points||b.nrr-a.nrr||a.team.localeCompare(b.team));
    if(i===league-1){
      games.push({home:table[0].team,away:table[playoffs?3:1].team,stage:playoffs?"Semi-final 1":"Final"});
      if(playoffs)games.push({home:table[1].team,away:table[2].team,stage:"Semi-final 2"});
    }
    if(playoffs && i===league+1)games.push({home:results[league].winner,away:m.winner,stage:"Final"});
  }
  const best=(value:(p:typeof stats[number])=>number)=>stats.reduce((a,b)=>value(a)>=value(b)?a:b);
  return {table,games,results,total,stats,champion:results[total-1]?.winner,
    orange:best(p=>p.runs),purple:best(p=>p.wickets),mvp:best(p=>p.runs+25*p.wickets)};
}
