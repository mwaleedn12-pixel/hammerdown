import {legalDelivery,radius,shotAngle,type OverPlan,type Delivery} from "./captain";
import {ratingsFor} from "./ratings";
import type {Franchise,Player} from "@/types/auction";

export type Side={id:string;xi:string[];captain:string;vice:string;attack:string[];bench?:string[]};
export type Pitch="Balanced"|"Flat"|"Spin-friendly"|"Green";
export type Tactic="Attack"|"Balanced"|"Defend";
export type Lineup=Pick<Side,"xi"|"attack"|"captain"|"vice">;
export type Plan={
  overs?:Record<number,OverPlan>;
  reviews?:Record<number,"Check"|"Pass">;
  lineups?:Record<string,Lineup>;
  phases?:Record<string,Tactic[]>;
  sub?:Record<string,string[]>;
  calls?:{team:string;from:number;choice:Tactic}[];
  pitch?:Pitch;
  decision?:"Bat"|"Bowl";
  batting?:Record<string,string[]>;
  bowling?:Record<string,string[]>;
};
export type Pace=1|2|5;
export type MatchClock={manageFrom?:number;at:number;position:number;speed:Pace;paused:boolean;teams?:string[]};
export type Tournament={friendly?:boolean;tossRound?:number;detail?:boolean;conditions?:boolean;defaultPitch?:Pitch;defaultSpeed?:Pace;seed:number;played:number;sides:Side[];plans?:Record<number,Plan>;live?:MatchClock};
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
  // A simple swap can fail even when rebuilding the unplayed overs is legal.
  for(const id of side.attack){
    if(choices.has(id)||order[at-1]===id||!order.includes(id,at))continue;
    const next=[...order.slice(0,at),id];
    const left=side.attack.map(player=>({player,n:4-next.filter(p=>p===player).length}));
    while(next.length<20){
      const best=left.sort((a,b)=>b.n-a.n).find(p=>p.n>0&&p.player!==next[next.length-1]);
      if(!best)break;
      best.n--;next.push(best.player);
    }
    if(legalRotation(next,side.attack))choices.set(id,next);
  }
  return choices;
}
export type Fixture={home:string;away:string;stage:string};
export type Ball={angle?:number;delivery?:Delivery;review?:"Upheld"|"Overturned";saved?:boolean;extra?:"Wide"|"No ball";dismissal?:string;partner:string;bat:string;bowl:string;runs:number;out:boolean;score:number;wickets:number};
export type Innings={team:string;runs:number;wickets:number;balls:Ball[]};
export type Condition={form:number;fitness:number};
export type MatchDay={
  detail?:boolean;
  weather:"Clear"|"Overcast"|"Rain delay";
  changes:{team:string;out:string;replacement:string}[];
  readiness:Record<string,Condition>;
};
export type Match=Fixture & {target?:number;day?:MatchDay;superOvers?:[Innings,Innings][];toss:string;decision:"Bat"|"Bowl";pitch:Pitch;first:Innings;second:Innings;winner:string;tieBreak?:string};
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
// Conditions are opt-in per season so existing tournaments retain their original results.
export function prepareMatch(t:Tournament,game:Fixture,pool:Map<string,Player>,index:number,fitness:Map<string,Condition>){
  const seed=matchSeed(t.seed,index);
  const sides=t.sides.filter(s=>s.id===game.home||s.id===game.away);
  if(!t.conditions)return {sides,day:undefined};
  const random=rng(seed^0x70a91be3),weather=random();
  const day:MatchDay={detail:t.detail,weather:weather<.16?"Rain delay":weather<.46?"Overcast":"Clear",changes:[],readiness:{}};
  return {day,sides:sides.map(side=>{
    const xi=side.xi.slice();
    const attack=side.attack.slice();
    const risks=xi.map(id=>({id,risk:random()-(100-(fitness.get(id)?.fitness??100))*.001}))
      .filter(p=>p.risk<.016).sort((a,b)=>a.risk-b.risk);
    for(const {id} of risks){
      const original=pool.get(id)!;
      const sub=side.bench?.find(x=>{
        const candidate=pool.get(x);
        return candidate&&candidate.primaryRole===original.primaryRole&&candidate.isOverseas===original.isOverseas&&!xi.includes(x);
      });
      if(!sub)continue;
      xi[xi.indexOf(id)]=sub;
      if(attack.includes(id))attack[attack.indexOf(id)]=sub;
      day.changes.push({team:side.id,out:id,replacement:sub});
      break;
    }
    for(const id of xi)day.readiness[id]=fitness.get(id)??{form:0,fitness:100};
    const captain=xi.includes(side.captain)?side.captain:side.vice;
    const vice=xi.includes(side.vice)&&side.vice!==captain?side.vice:xi.find(id=>id!==captain)!;
    return {...side,xi,attack,captain,vice,bench:side.bench?.filter(id=>!xi.includes(id))};
  })};
}

// ICC Standard D/L table, 15 and 20 overs left with all wickets in hand.
// https://images.icc-cricket.com/image/upload/prd/orlbya4cqyhqaceje3b2.pdf#page=12
export const rainTarget=(runs:number)=>Math.floor(runs*452/566)+1;
export function validLineup(base:Side,team:Lineup,pool:Map<string,Player>,min=0,max=11){
  const {xi,attack,captain,vice}=team;
  const allowed=new Set(base.xi.concat(base.bench??[]));
  if(!Array.isArray(xi)||xi.length!==11||new Set(xi).size!==11||!xi.every(id=>allowed.has(id)&&pool.has(id)))return false;
  const overseas=xi.filter(id=>pool.get(id)?.isOverseas).length;
  return overseas>=min&&overseas<=max&&xi.some(id=>pool.get(id)?.primaryRole==="Wicketkeeper")&&
    xi.includes(captain)&&xi.includes(vice)&&captain!==vice&&Array.isArray(attack)&&attack.length===5&&
    new Set(attack).size===5&&attack.every(id=>xi.includes(id)&&pool.get(id)?.primaryRole!=="Wicketkeeper");
}

// A decision belongs to a completed delivery. Both changes may be due on the same ball.
export function decisionAt(game:Match,position:number){
  const split=game.first.balls.length;
  const chase=position>=split,bat=chase?game.second:game.first,field=chase?game.first:game.second;
  const count=chase?position-split:position;
  if(count<0||count>=bat.balls.length)return;
  const last=bat.balls[count-1];
  const batter=count===0?0:last?.out?last.wickets+1:-1;
  const over=count%6===0?count/6:-1;
  if(over<0&&(batter<0||batter>=10))return;
  return {bat:bat.team,field:field.team,over,batter,count,chase};
}
export function nextDecision(game:Match,from:number){
  const end=game.first.balls.length+game.second.balls.length;
  for(let at=from;at<end;at++)if(decisionAt(game,at))return at;
  return end;
}
export function matchSides(sides:Side[],plan:Plan,pool:Map<string,Player>){
  return sides.map(base=>{
    const chosen=plan.lineups?.[base.id];
    const roster=base.xi.concat(base.bench??[]);
    const side=chosen&&validLineup(base,chosen,pool)?{...base,...chosen,bench:roster.filter(id=>!chosen.xi.includes(id))}:base;
    const [out,sub]=plan.sub?.[side.id]??[];
    const a=pool.get(out),b=pool.get(sub);
    if(!a||!b||!side.xi.includes(out)||!side.bench?.includes(sub)||a.primaryRole!==b.primaryRole||a.isOverseas!==b.isOverseas)return side;
    const swap=(id:string)=>id===out?sub:id;
    return {...side,xi:side.xi.map(swap),attack:side.attack.map(swap),captain:swap(side.captain),vice:swap(side.vice),bench:side.bench.filter(id=>id!==sub)};
  });
}

export function playMatch(game:Fixture,sides:Side[],pool:Map<string,Player>,seed:number,plan:Plan={},day?:MatchDay):Match{
  const rand=rng(seed);
  sides=matchSides(sides,plan,pool);
  const detail=day?.detail,wet=detail&&day?.weather==="Rain delay";
  const home=sides.find(t=>t.id===game.home)!,away=sides.find(t=>t.id===game.away)!;
  const toss=rand()<.5?home.id:away.id;
  const decision=plan.decision??"Bat", pitch=plan.pitch??"Balanced";
  const [firstTeam,secondTeam]=(toss===home.id)===(decision==="Bat")?[home,away]:[away,home];
  const calls=plan.calls??[];
  const tactic=(team:string,at:number,i:number)=>{
    for(let i=calls.length-1;i>=0;i--){
      const call=calls[i];
      if(call.team===team&&call.from<=at)return call.choice==="Attack"?1:call.choice==="Defend"?-1:0;
    }
    const strategy=plan.phases?.[team]?.[i<36?0:i<96?1:2];
    return strategy==="Attack"?1:strategy==="Defend"?-1:0;
  };
  const energy=(id:string)=>{
    const state=day?.readiness[id];
    return state?state.form*.002-(100-state.fitness)*.0007:0;
  };
  let offset=0;
  const innings=(bat:Side,field:Side,target=Infinity,superOver=false):Innings=>{
    let runs=0,wickets=0,on=0,off=1;
    const balls:Ball[]=[];
    const order=battingOrder(bat,plan), rotation=bowlingOrder(field,plan);
    const limit=superOver?6:wet&&target<Infinity?90:120;
    const skipper=pool.get(field.captain);
    for(let i=0;i<limit && runs<target && wickets<(superOver?2:10);i++){
      const partner=order[off];
      const a=pool.get(order[on])!,b=pool.get(rotation[Math.floor(i/6)])!;
      const spin=/spin|break|orthodox|slow|chinaman/i.test(b.bowlingStyle??"");
      const surface=pitch==="Flat" ? .035 : pitch==="Green"&&!spin?(i<36?-.052:-.021):
        pitch==="Spin-friendly"&&spin?-.044:0;
      const strength=(a.primaryRole==="Bowler"?-.07:.02)+quality(a)*.055+(a.id===bat.captain ? .01 : 0);
      const skill=(b.primaryRole==="Bowler" ? .025 : b.primaryRole==="All-Rounder"?0:-.025)+quality(b)*.05;
      const attack=superOver || i>=96 || (target<Infinity && (target-runs)/(limit-i)>1.7);
      const ar=ratingsFor(a),br=ratingsFor(b);
      const intent=tactic(bat.id,offset+i,i),pressure=tactic(field.id,offset+i,i);
      const weather=day?.weather==="Overcast"&&!spin&&i<36?-.021:day?.weather==="Rain delay"&&i<12?-.012:0;
      const left=/left/i.test(a.battingStyle);
      const opposite=left!==/left/i.test(pool.get(partner)?.battingStyle??"");
      const matchup=detail?(opposite?.009:0)+(spin&&left?-.009:0)+(i>=96?(ar.power-br.consistency)*.00045:0)
        -(skipper?(ratingsFor(skipper).consistency-60)*.00028:0):0;
      const setup=!superOver?plan.overs?.[offset+i-i%6]:undefined;
      const delivery=legalDelivery(setup?.delivery,b.bowlingStyle);
      const strain=setup?balls.reduce((n,x)=>n+(x.bowl===b.id?1:0),0):0;
      const execution=(br.bowling-65)/1000;
      const variation=delivery==="Yorker"?(attack?-.033:.012)-execution:
        delivery==="Bouncer"?(ar.power>83?.022:-.016)-execution:
        delivery==="Swing"?(i<36||pitch==="Green"?-.031:.016)-execution:
        delivery==="Spin"?(pitch==="Spin-friendly"||i>=36&&i<96?-.023:.009)-execution:0;
      const edge=variation+strain*.00065+matchup+energy(a.id)-energy(b.id)+weather+strength-skill+(ar.batting-br.bowling)*.00055+(ar.consistency-br.fielding)*.0003+
        (attack?(ar.power-65)*.00065:0)+surface;
      // Bundle an extra with its legal re-ball, keeping the over and replay clocks aligned.
      const extra=detail&&runs+1<target&&rand()<.047?(rand()<.7?"Wide" as const:"No ball" as const):undefined;
      let out=extra!=="No ball"&&rand()<.048-edge*.15+(attack ? .023 : 0)+intent*.012+pressure*.009;
      const roll=rand()+edge+(attack ? .07 : i<36 ? .025 : 0)+intent*.035+pressure*.017;
      let value=out?0:roll<.32?0:roll<.69?1:roll<.805?2:roll<.815?3:roll<.945?4:6;
      let dismissal=out&&(detail||setup)?["Caught","Bowled","Caught","Run out","LBW",spin?"Stumped":"Caught"][Math.floor(rand()*6)]:undefined;
      const at=offset+i+1;
      let review:Ball["review"];
      if(!superOver&&plan.reviews?.[at]==="Check"&&(dismissal==="LBW"||dismissal==="Caught")&&
        balls.filter(p=>p.review==="Upheld").length<2){
        // A separate deterministic umpire sample keeps the delivery RNG unchanged.
        const reverse=shotAngle(seed+71,at)<(dismissal==="LBW"?1.9:1.15);
        review=reverse?"Overturned":"Upheld";
        if(reverse){out=false;dismissal=undefined}
      }
      const angle=setup?shotAngle(seed,at):undefined;
      let saved=false;
      if(setup&&angle!==undefined&&!out&&value>0&&value<6){
        const covered=setup.spots.some(p=>{
          const distance=radius(p);
          const direction=Math.atan2((p[1]-156)/138,(p[0]-215)/198);
          return Math.cos(direction-angle)>.987&&(value===4?distance>.49:distance<=.49);
        });
        if(covered){value=value===4?2:value-1;saved=true}
      }
      runs+=value+(extra?1:0);
      if(out){wickets++;on=wickets+1}
      if(value%2)[on,off]=[off,on];
      if(i%6===5)[on,off]=[off,on];
      balls.push({...(setup?{angle,delivery}:{}),...(saved?{saved}:{}),...(review?{review}:{}),...(extra?{extra}:{}),...(dismissal?{dismissal}:{}),partner,bat:a.id,bowl:b.id,runs:value,out,score:runs,wickets});
    }
    return {team:bat.id,runs,wickets,balls};
  };
  const first=innings(firstTeam,secondTeam);
  offset=first.balls.length;
  const target=wet?rainTarget(first.runs):first.runs+1;
  const second=innings(secondTeam,firstTeam,target);
  const superOvers:[Innings,Innings][]=[];
  let a=wet?{...first,runs:target-1}:first,b=second,tieBreak="";
  for(let i=1;a.runs===b.runs;i++){
    a=innings(firstTeam,secondTeam,Infinity,true);
    b=innings(secondTeam,firstTeam,a.runs+1,true);
    superOvers.push([a,b]);
    tieBreak="Super over "+i+" · "+a.runs+"–"+b.runs;
  }
  return {...game,...(wet?{target}:{}),day,superOvers,toss,decision,pitch,first,second,winner:a.runs>b.runs?a.team:b.team,tieBreak};
}

export function season(t:Tournament,players:Player[],playoffsXI?:Side[]){
  const pool=new Map(players.map(p=>[p.id,p]));
  const games=fixtures(t.sides.map(s=>s.id)), league=games.length, playoffs=t.sides.length>=4;
  const single=t.friendly&&t.sides.length===2;
  if(single)games[0].stage="Quick match";
  const total=single?1:league+(playoffs?3:1);
  const table:Line[]=t.sides.map(s=>({team:s.id,played:0,won:0,points:0,nrr:0,runs:0,balls:0,allowed:0,bowled:0}));
  const fitness=new Map<string,Condition>();
  const stats=t.sides.flatMap(s=>s.xi.map(id=>({id,team:s.id,runs:0,wickets:0})));
  const byId=new Map(stats.map(s=>[s.id,s]));
  const results:Match[]=[];
  const duration=(x:Innings)=>x.wickets===10?120:x.balls.length;
  for(let i=0;i<Math.min(t.played,total);i++){
    const prepared=prepareMatch(i>=league&&playoffsXI?{...t,sides:playoffsXI}:t,games[i],pool,i,fitness);
    const m=playMatch(games[i],prepared.sides,pool,matchSeed(t.seed,i),t.plans?.[i]??{pitch:t.defaultPitch},prepared.day);
    const impact=new Map<string,number>();
    for(const side of matchSides(prepared.sides,t.plans?.[i]??{},pool))for(const id of side.xi){
      if(!byId.has(id)){
        const entry={id,team:side.id,runs:0,wickets:0};
        stats.push(entry);byId.set(id,entry);
      }
      impact.set(id,0);
    }
    results.push(m);
    for(const [a,b] of [[m.first,m.second],[m.second,m.first]]){
      for(const ball of a.balls){
        if(t.conditions){
          impact.set(ball.bat,impact.get(ball.bat)!+ball.runs);
          if(ball.out&&ball.dismissal!=="Run out")impact.set(ball.bowl,impact.get(ball.bowl)!+25);
        }
        byId.get(ball.bat)!.runs+=ball.runs;
        if(ball.out&&ball.dismissal!=="Run out")byId.get(ball.bowl)!.wickets++;
      }
      if(i>=league)continue;
      const line=table.find(l=>l.team===a.team)!;
      line.played++;if(m.winner===a.team){line.won++;line.points+=2}
      const adjusted=(inn:Innings)=>m.target&&inn===m.first?m.target-1:inn.runs;
      const faced=(inn:Innings)=>m.target&&(inn===m.first||inn.wickets===10)?90:duration(inn);
      line.runs+=adjusted(a);line.balls+=faced(a);line.allowed+=adjusted(b);line.bowled+=faced(b);
      line.nrr=6*(line.runs/line.balls-line.allowed/line.bowled);
    }
    if(t.conditions){
      fitness.forEach((v,id)=>{
        if(!impact.has(id))fitness.set(id,{...v,fitness:Math.min(100,v.fitness+2)});
      });
      impact.forEach((value,id)=>{
        const old=fitness.get(id)??{form:0,fitness:100};
        fitness.set(id,{fitness:Math.max(55,old.fitness-7-Math.min(6,Math.floor(value/15))),
          form:Math.max(-10,Math.min(10,Math.round(old.form*.65+(value-22)/6)))});
      });
    }
    table.sort((a,b)=>b.points-a.points||b.nrr-a.nrr||a.team.localeCompare(b.team));
    if(!single&&i===league-1){
      games.push({home:table[0].team,away:table[playoffs?3:1].team,stage:playoffs?"Semi-final 1":"Final"});
      if(playoffs)games.push({home:table[1].team,away:table[2].team,stage:"Semi-final 2"});
    }
    if(playoffs && i===league+1)games.push({home:results[league].winner,away:m.winner,stage:"Final"});
  }
  const best=(value:(p:typeof stats[number])=>number)=>stats.reduce((a,b)=>value(a)>=value(b)?a:b);
  const upcoming=games[t.played]?prepareMatch(t,games[t.played],pool,t.played,fitness):undefined;
  return {table,games,results,total,stats,upcoming,champion:results[total-1]?.winner,
    orange:best(p=>p.runs),purple:best(p=>p.wickets),mvp:best(p=>p.runs+25*p.wickets)};
}
