import type {Franchise,Player,PlayerRole} from "@/types/auction";
import {INITIAL_FRANCHISES} from "@/data/initialFranchises";
import {baseline,platformCatalogue} from "./platform";
import {ratingsFor} from "./ratings";
import {makeSide,playMatch,season,matchSeed,type Match} from "./tournament";

import type {Mode} from "./gameModes";
export {modes,type Mode} from "./gameModes";
const slots:PlayerRole[]=["Wicketkeeper","Batter","Bowler","All-Rounder","Batter","Bowler","All-Rounder","Bowler","Batter","All-Rounder","Bowler"];
const legends:Record<PlayerRole,string>={
  Batter:"Sachin Tendulkar|Brian Lara|Viv Richards|Ricky Ponting|Saeed Anwar|Inzamam-ul-Haq|Sunil Gavaskar|Matthew Hayden|Graeme Smith|Sourav Ganguly|Mahela Jayawardene|Hashim Amla|Javed Miandad|Mohammad Yousuf|Virender Sehwag|Gordon Greenidge|Younis Khan|Aravinda de Silva",
  Bowler:"Wasim Akram|Waqar Younis|Shoaib Akhtar|Shane Warne|Muttiah Muralitharan|Glenn McGrath|Brett Lee|Courtney Walsh|Curtly Ambrose|Malcolm Marshall|Dale Steyn|Anil Kumble|Saqlain Mushtaq|Allan Donald|Shane Bond|Lasith Malinga|Chaminda Vaas|Daniel Vettori|Abdul Qadir|Zaheer Khan|Makhaya Ntini|Harbhajan Singh|Mitchell Johnson|Joel Garner",
  "All-Rounder":"Imran Khan|Jacques Kallis|Kapil Dev|Ian Botham|Andrew Flintoff|Shahid Afridi|Abdul Razzaq|Chris Cairns|Shane Watson|Yuvraj Singh|Garfield Sobers|Lance Klusener|Andrew Symonds|Richard Hadlee|Sanath Jayasuriya|Shaun Pollock|Ravi Shastri|Azhar Mahmood",
  Wicketkeeper:"Adam Gilchrist|Kumar Sangakkara|Mark Boucher|Moin Khan|Andy Flower|Alec Stewart|Brendon McCullum|Rashid Latif"
};
export function classic(){
  return (Object.keys(legends) as PlayerRole[]).flatMap(primaryRole=>legends[primaryRole].split("|").map((name,i):Player=>({
    name,id:"classic-"+name,primaryRole,status:"upcoming",nationality:"Legends",age:30,battingStyle:"",bowlingStyle:"",
    isOverseas:false,photoUrl:"",category:"Platinum",basePrice:5e7-i*12e5,currentPrice:0
  })));
}
export const weekOf=(time=Date.now())=>Math.floor((time+3*864e5)/6048e5);
function hash(s:string){
  let h=2166136261;
  for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);
  return h>>>0;
}
let base:Player[]|undefined;
export function available(){
  if(!base){
    const unique=new Map<string,Player>();
    for(const p of [...platformCatalogue(baseline),...platformCatalogue(baseline,true)]){
      const key=(p.name.trim()+"-"+p.nationality).toLowerCase();
      if(!unique.has(key))unique.set(key,{...p,id:"arena-"+key});
    }
    base=Array.from(unique.values());
  }
  return base;
}
let eligible:string[]|undefined;
export function nations(){
  if(!eligible){
    const counts=new Map<string,Map<PlayerRole,number>>();
    for(const p of available()){
      const roles=counts.get(p.nationality)??new Map<PlayerRole,number>();
      counts.set(p.nationality,roles);
      roles.set(p.primaryRole,(roles.get(p.primaryRole)??0)+1);
    }
    const required=new Map<PlayerRole,number>();
    for(const role of slots)required.set(role,(required.get(role)??0)+1);
    eligible=Array.from(counts).filter(([,roles])=>Array.from(required).every(([role,n])=>(roles.get(role)??0)>=n)).map(([country])=>country).sort();
  }
  return eligible.slice();
}
export type Recruit={p:Player;cost:number;slot:number};
type RecordLine={bonus?:number;tour?:boolean;stats?:{name:string;runs:number;wickets:number}[];year:number;winner:string;wins:number;objective:boolean;rivals:{club:string;won:boolean}[];star:string;names:string[]};
export type Arena={
  detail?:boolean;contracts?:Record<string,number>;morale?:number;bonus?:number;
  coach?:"Batting"|"Bowling"|"Academy";sponsor?:"Guaranteed"|"Win bonus";
  academy?:string;window?:boolean;tour?:boolean;exchange?:[string,string];
  alumni?:Record<string,{age:number;season:number;ratings:ReturnType<typeof ratingsFor>}>;
  mode:Mode;seed:number;year:number;clubs:Franchise[];squads:Recruit[][];funds:number[];
  history:RecordLine[];phase:"recruit"|"renew"|"results";log:string[];retired:string[];pitch:"Balanced"|"Flat"|"Green"|"Spin-friendly";
};
export function newGame(mode:Mode,choice:string,seed=Date.now()>>>0):Arena{
  const world=mode==="world";
  const pool=world?nations():INITIAL_FRANCHISES.map(f=>f.id);
  if(!pool.includes(choice)||pool.length<4)throw Error("Choose a participating side.");
  const order=[choice,...pool.filter(x=>x!==choice)].slice(0,4);
  const clubs=order.map((x,i)=>{
    if(!world)return INITIAL_FRANCHISES.find(f=>f.id===x)!;
    const shortName=({ "West Indies":"WI","United States":"USA","United Arab Emirates":"UAE","South Africa":"SA","Sri Lanka":"SL","New Zealand":"NZ" } as Record<string,string>)[x]??x.slice(0,3).toUpperCase();
    const logo="data:image/svg+xml,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 60"><circle cx="30" cy="30" r="29" fill="#133859"/><text x="30" y="37" font-size="19" font-family="sans-serif" font-weight="bold" fill="#fff" text-anchor="middle">'+shortName+'</text></svg>');
    return {...INITIAL_FRANCHISES[i],name:x,shortName,id:x,logo};
  });
  if(mode==="challenge")seed=weekOf();
  const funds=mode==="challenge"?55+5*(seed%4):mode==="mini"?24:100;
  let g:Arena={detail:true,mode,clubs,seed,year:1,squads:clubs.map(()=>[]),funds:clubs.map(()=>funds),phase:"recruit",history:[],retired:[],log:[],pitch:"Balanced"};
  const filled=mode==="mini"?8:mode==="knockout"?11:0;
  for(let i=0;i<filled;i++)g=fill(g,i,true);
  return g;
}
export const slotOf=(g:Arena)=>slots.findIndex((_,i)=>g.squads.some(s=>!s.some(x=>x.slot===i)));
export const target=(g:Arena)=>slots[slotOf(g)];
const need=(g:Arena,i:number,slot:number)=>!g.squads[i].some(x=>x.slot===slot);
export const maxSpend=(g:Arena,i=0)=>g.funds[i]-(10-g.squads[i].length);
// The draw order is shared by all bidders in a round. Apply eligibility after
// sorting so retaining, signing or retiring a player cannot stale the cache.
const draws=new Map<string,Player[]>();
function draw(g:Arena,slot:number,seed:string){
  const legends=g.mode==="legends",key=(legends?"classic/":"pool/")+seed;
  const cached=draws.get(key);
  if(cached)return cached;
  const order=(legends?classic():available()).filter(p=>p.primaryRole===slots[slot])
    .map(p=>({p,n:hash(seed+p.id)})).sort((a,b)=>a.n-b.n).map(x=>x.p);
  if(draws.size>=16)draws.delete(draws.keys().next().value!);
  draws.set(key,order);
  return order;
}
export function candidates(g:Arena,club=0,slot=slotOf(g)){
  if(slot<0||!need(g,club,slot))return [];
  const used=new Set(g.retired);
  for(const team of g.squads)for(const x of team)used.add(x.p.id);
  const options:Player[]=[];
  for(const p of draw(g,slot,[g.seed,g.year,slot].join("/"))){
    if(used.has(p.id)||(g.mode==="world"&&p.nationality!==g.clubs[club].name))continue;
    const record=g.alumni?.[p.id];
    if(record&&record.age+g.year-record.season>=38)continue;
    options.push(p);
    if(options.length===9)break;
  }
  return options.map(p=>{
    const record=g.alumni?.[p.id];
    const age=record?record.age+g.year-record.season:18+hash(g.seed+"/"+p.id+"/"+g.year)%19;
    return {...p,age:g.mode==="career"?age:p.age,ratings:record?.ratings??ratingsFor(p)};
  });
}
function sign(g:Arena,i:number,p:Player,slot:number,cost:number){
  if(!p||cost>maxSpend(g,i)||!need(g,i,slot))throw Error("This pick is no longer available.");
  g.funds[i]-=cost;
  g.squads[i].push({slot,p,cost});
}
function copy(g:Arena){return {...g,squads:g.squads.map(s=>s.slice()),funds:g.funds.slice()}}
export function offers(g:Arena,p:Player){
  const slot=slotOf(g);
  return g.clubs.slice(1).flatMap((club,j)=>{
    const i=j+1;
    if(!need(g,i,slot))return [];
    const value=Math.max(0,Math.round((ratingsFor(p).overall-55)/4)+hash([g.seed,club.id,p.id,g.year].join())%7-3);
    return [{i,bid:Math.min(maxSpend(g,i),value)}];
  }).sort((a,b)=>b.bid-a.bid);
}
function fill(g:Arena,slot:number,free=false){
  const next=copy(g);
  for(let i=0;i<4;i++)if(need(next,i,slot)){
    const pool=candidates(next,i,slot);
    const best=pool.sort((a,b)=>ratingsFor(b).overall-ratingsFor(a).overall)[0];
    sign(next,i,best,slot,free||g.mode==="world"?0:Math.min(7,maxSpend(next,i)));
  }
  return next;
}
export function recruit(g:Arena,id:string,amount:number){
  const slot=slotOf(g),p=candidates(g).find(x=>x.id===id);
  if(g.phase!=="recruit"||!p||!Number.isInteger(amount)||amount<1||amount>maxSpend(g))throw Error("Check the offer and available credits.");
  const next=copy(g);
  const rivals=g.mode==="world"?[]:offers(g,p);
  const best=rivals[0]?.bid??0;
  const winner=amount>best?0:rivals[0].i;
  const price=g.mode==="world"?0:winner?best:g.mode==="blind"?amount:best+1;
  sign(next,winner,p,slot,price);
  next.log=[p.name+" → "+g.clubs[winner].name+(price?" · "+price+" cr":"")+(g.mode==="blind"?" · Rival offers "+(rivals.map(x=>x.bid).join(", ")||"none"):""),...g.log].slice(0,16);
  if(winner)return next;
  let result=fill(next,slot);
  while(slotOf(result)>=0&&!need(result,0,slotOf(result)))result=fill(result,slotOf(result));
  return result;
}
export const contracted=(g:Arena)=>g.squads[0].filter(x=>(g.contracts?.[x.p.id]??0)>=g.year).map(x=>x.p.id);
export function renew(g:Arena,ids:string[],years=1){
  if(![1,2,3].includes(years)||contracted(g).some(id=>!ids.includes(id)))throw Error("Honour active contracts.");
  if(g.phase!=="renew"||ids.length>8||new Set(ids).size!==ids.length||ids.some(id=>!g.squads[0].some(x=>x.p.id===id)))throw Error("Select up to eight contracts.");
  const next=copy(g);
  next.squads=g.squads.map((s,i)=>s.filter(x=>i?x.p.age<35:ids.includes(x.p.id)).slice(0,8).map(x=>({...x,cost:6})));
  next.contracts=Object.fromEntries(ids.map(id=>[id,contracted(g).includes(id)?g.contracts![id]:g.year+years-1]));
  next.funds=next.squads.map((s,i)=>100+(i?0:g.bonus??0)-s.length*6);next.phase="recruit";
  while(slotOf(next)>=0&&!need(next,0,slotOf(next)))Object.assign(next,fill(next,slotOf(next)));
  return next;
}
export function exchanges(g:Arena){
  return g.squads[0].filter(x=>(g.contracts?.[x.p.id]??0)<=g.year).flatMap(({p})=>
    g.squads.slice(1).flatMap((team,i)=>team.filter(x=>x.p.primaryRole===p.primaryRole&&
      Math.abs(ratingsFor(x.p).overall-ratingsFor(p).overall)<=4).map(x=>({give:p,get:x.p,club:g.clubs[i+1]}))));
}
export function finalsTeams(g:Arena){
  const [give,get]=g.exchange??[];
  if(!give||!get)return g.squads;
  const pair=exchanges(g).find(x=>x.give.id===give&&x.get.id===get);
  if(!pair)throw Error("That swap is no longer available.");
  return g.squads.map(team=>team.map(x=>x.p.id===give?{...x,p:pair.get}:x.p.id===get?{...x,p:pair.give}:x));
}
function trained(g:Arena,p:Player){
  if(g.mode!=="career"||!g.detail)return p;
  const ratings={...ratingsFor(p)};
  const lift=Math.round(((g.morale??60)-60)/12);
  const boost=(k:"batting"|"bowling",bonus:number)=>ratings[k]=Math.max(1,Math.min(99,ratings[k]+lift+bonus));
  boost("batting",g.coach==="Batting"?4:0);
  boost("bowling",g.coach==="Bowling"?4:0);
  return {...p,ratings};
}
// A separate exhibition tour. Visiting XIs use disjoint national pools.
export function tourGame(g:Arena){
  const side=newGame("world","Pakistan",matchSeed(g.seed,g.year));
  side.clubs=[g.clubs[0],...["India","Australia","England"].map(country=>newGame("world",country,side.seed).clubs[0])];
  side.squads[0]=finalsTeams(g)[0].map(x=>({...x,p:trained(g,x.p)}));
  side.retired=g.retired;
  for(let slot=0;slot<11;slot++)Object.assign(side,fill(side,slot,true));
  side.pitch=g.pitch;
  return side;
}
// Retain just the already-computed scorecard for each immutable completed save.
const scorecards=new WeakMap<Arena,ReturnType<typeof runCup>>();
export function simulate(g:Arena,leagueOnly=false){
  if(leagueOnly||g.phase!=="results")return runCup(g,leagueOnly);
  const cached=scorecards.get(g);
  if(cached)return cached;
  const result=runCup(g,false);
  scorecards.set(g,result);
  return result;
}
function runCup(g:Arena,leagueOnly:boolean){
  if(slotOf(g)!==-1)throw Error("Complete your XI first.");
  const players=g.squads.flatMap((s,i)=>s.map(({p})=>({...i?p:trained(g,p),soldToFranchiseId:g.clubs[i].id})));
  const sides=g.clubs.map(c=>makeSide(c,players,11)!);
  const seed=matchSeed(g.seed,g.year);
  let games:Match[];
  if(g.mode==="knockout"){
    const pool=new Map(players.map(p=>[p.id,p]));
    const play=(home:string,away:string,i:number)=>playMatch({home,away,stage:i<2?"Semi-final":"Final"},sides,pool,matchSeed(seed,i),{pitch:g.pitch});
    const [a,b,c,d]=sides;
    const x=play(a.id,b.id,0),y=play(c.id,d.id,1);
    games=[x,y,play(x.winner,y.winner,2)];
  }else{
    const swapped=g.exchange?finalsTeams(g).flatMap((team,i)=>team.map(({p})=>({...p,soldToFranchiseId:g.clubs[i].id}))):null;
    const playoffs=swapped?g.clubs.map(c=>makeSide(c,swapped,11)!):undefined;
    games=season({sides,seed,played:leagueOnly?6:9,defaultPitch:g.pitch,conditions:true,detail:g.detail},players,playoffs).results;
  }
  return {games,players};
}
export function finish(g:Arena){
  if(g.phase!=="recruit")return g;
  const cup=simulate(g),{games}=cup,winner=games[games.length-1].winner,me=g.clubs[0].id;
  const rivals=games.filter(x=>[x.home,x.away].includes(me)).map(x=>({club:x.home===me?x.away:x.home,won:x.winner===me}));
  const wins=rivals.filter(x=>x.won).length;
  const squad=finalsTeams(g)[0];
  const bonus=g.mode!=="career"?0:g.sponsor==="Win bonus"?(winner===me?15:wins>=3?7:0):4;
  const stats=new Map<string,{name:string;runs:number;wickets:number}>();
  for(const [i,m] of Array.from(games.entries())){
    if(m.home!==me&&m.away!==me)continue;
    for(const {p} of i<6?g.squads[0]:squad)if(!stats.has(p.id))stats.set(p.id,{name:p.name,runs:0,wickets:0});
    for(const inn of [m.first,m.second])for(const b of inn.balls){
      if(inn.team===me&&stats.has(b.bat))stats.get(b.bat)!.runs+=b.runs;
      if(inn.team!==me&&stats.has(b.bowl)&&b.out&&b.dismissal!=="Run out")stats.get(b.bowl)!.wickets++;
    }
  }
  const star=squad.slice().sort((a,b)=>ratingsFor(b.p).overall-ratingsFor(a.p).overall)[0].p.name;
  const completed={...g,phase:"results" as const,history:[...g.history,{winner,bonus,stats:Array.from(stats.values()),year:g.year,rivals,wins,star,names:squad.map(x=>x.p.name),objective:wins>=2}]};
  scorecards.set(completed,cup);
  return completed;
}
export function offseason(g:Arena){
  if(g.phase!=="results"||g.mode!=="career")throw Error("Finish a career season first.");
  const retired=g.retired.slice(),alumni={...g.alumni};
  const squads=finalsTeams(g).map((s,i)=>s.flatMap(x=>{
    const p=x.p,age=p.age+1,base=ratingsFor(p);
    if(age>=38){retired.push(p.id);return []}
    const gain=(age<=23?3:age<=30?1:age>=34?-2:0)+(i===0&&g.coach==='Academy'&&p.id===g.academy&&p.age<24?3:0);
    const ratings={...base};
    for(const k of Object.keys(ratings) as (keyof typeof base)[])ratings[k]=Math.max(1,Math.min(99,base[k]+gain));
    alumni[p.id]={age,season:g.year+1,ratings};
    return [{...x,p:{...p,age,ratings}}];
  }));
  const last=g.history.at(-1)!;
  const morale=Math.max(20,Math.min(100,(g.morale??60)+(last.wins-2)*6));
  return {...g,detail:true,bonus:last.bonus??0,morale,academy:undefined,window:false,exchange:undefined,tour:false,retired,alumni,squads,year:g.year+1,phase:"renew" as const,log:[]};
}
