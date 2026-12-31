import type {Player} from "@/types/auction";

export const personalities=["Aggressive","Balanced","Tactical","Youth Focused","Defensive"] as const;
export type Personality=typeof personalities[number];
export const ratingKeys=["batting","bowling","fielding","power","consistency","overall"] as const;
export type Ratings=Record<typeof ratingKeys[number],number>;
const estimates=new WeakMap<Player,Ratings>();
const limit=(n:number)=>Math.min(99,Math.max(1,Math.round(n)));

// Deterministic simulation estimates. No invented career records.
export function ratingsFor(p:Player):Ratings {
  if(p.ratings)return p.ratings;
  const saved=estimates.get(p);
  if(saved)return saved;
  const value=Math.min(26,Math.log2(1+Math.max(p.lastPSLPrice||0,p.basePrice||0)/6e6)*8);
  const bat=p.primaryRole==="Batter",bowl=p.primaryRole==="Bowler",keeper=p.primaryRole==="Wicketkeeper";
  const batting=limit((bat?68:keeper?65:bowl?28:57)+value);
  const bowling=limit((bowl?68:keeper?8:bat?22:57)+value);
  const fielding=limit((keeper?76:59)+value*.65);
  const power=limit(batting+(bat?4:bowl?7:1));
  const consistency=limit(55+value-(p.isUncapped?6:0));
  const overall=limit(Math.max(batting,bowling)*.66+consistency*.19+fielding*.15+(!bat&&!bowl&&!keeper?6:0));
  const result={batting,bowling,fielding,power,consistency,overall};
  estimates.set(p,result);
  return result;
}

export function recommendations(pool:Player[],players:Player[],team:string,style:Personality="Balanced",take=Infinity){
  const squad=players.filter(p=>p.soldToFranchiseId===team);
  const counts=new Map<string,number>();
  for(const p of squad)counts.set(p.primaryRole,(counts.get(p.primaryRole)||0)+1);
  const short=squad.filter(p=>p.isUncapped&&!p.isOverseas).length<2;
  const foreign=squad.filter(p=>p.isOverseas).length<3;
  const supply=new Map<string,number>();
  for(const p of pool)supply.set(p.primaryRole,(supply.get(p.primaryRole)||0)+1);
  type Suggestion={p:Player;score:number;reason:string};
  const best:Suggestion[]=[];
  const compare=(a:Suggestion,b:Suggestion)=>b.score-a.score||a.p.id.localeCompare(b.p.id);
  // Forecasts need one name, draft tips three. Preserve the full sort's stable tie order.
  const bounded=take<=8;
  if(take<=0)return best;
  for(const p of pool){
    const n=counts.get(p.primaryRole)||0, r=ratingsFor(p);
    const rookie=p.isUncapped&&!p.isOverseas;
    const keeper=p.primaryRole==="Wicketkeeper"&&!n;
    const gap=Math.max(0,(p.primaryRole==="Wicketkeeper"?1:p.primaryRole==="All-Rounder"?3:4)-n);
    const bonus=style==="Aggressive"?r.overall*.65+Math.min(16,(p.lastPSLPrice||0)/4e6):
      style==="Youth Focused" && rookie?30:style==="Defensive"?r.bowling*.36:
      style==="Tactical"?35/(supply.get(p.primaryRole)||1):gap*2;
    const entry={p,score:r.overall+bonus+gap*2+(keeper?22:0)+(short&&rookie?12:0)+(foreign&&p.isOverseas?8:0),
      reason:keeper?"First keeper":short&&rookie?"Emerging slot":foreign&&p.isOverseas?"Overseas minimum":gap?"Role depth":"Top rating"};
    if(!bounded){best.push(entry);continue}
    if(best.length===take && compare(entry,best[take-1])>=0)continue;
    let i=best.length;
    while(i>0 && compare(entry,best[i-1])<0)i--;
    best.splice(i,0,entry);
    if(best.length>take)best.pop();
  }
  return bounded?best:best.sort(compare).slice(0,take);
}

export function draftGrade(squad:Player[]){
  const quality=squad.reduce((total,p)=>total+ratingsFor(p).overall,0)/Math.max(1,squad.length);
  const balance=["Batter","Bowler","All-Rounder","Wicketkeeper"].reduce((total,role,i)=>
    total+Number(squad.filter(p=>p.primaryRole===role).length>=[4,4,3,1][i]),0);
  const score=Math.round(quality*.8+balance*5);
  return {score,grade:score>=84?"A+":score>=80?"A":score>=76?"B+":score>=72?"B":score>=65?"C":"D"};
}
