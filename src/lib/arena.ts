import type {Franchise,Player,PlayerRole} from "@/types/auction";
import {INITIAL_FRANCHISES} from "@/data/initialFranchises";
import {baseline,platformCatalogue} from "./platform";
import {ratingsFor} from "./ratings";
import {makeSide,playMatch,season,matchSeed,type Match} from "./tournament";

export const modes={
  mega:["Mega auction","Build a fresh XI with 100 credits. Outbid three rival clubs."],
  mini:["Mini auction","Keep eight starters. Recruit the last three with 24 credits."],
  legends:["All-time legends","Bid for a classic XI from a special legends pool."],
  blind:["Blind bidding","Commit a sealed bid before the other offers are revealed."],
  world:["World Cup draft","Choose a nation and draft a homegrown XI for the cup."],
  career:["Franchise career","Renew contracts, scout prospects and grow your team across seasons."],
  knockout:["Knockout cup","Take a ready XI straight into the semi-finals. One loss ends your run."],
  challenge:["Weekly challenge","Win this week’s fixed draw with a restricted budget."]
} as const;
export type Mode=keyof typeof modes;
const slots:PlayerRole[]=["Wicketkeeper","Batter","Bowler","All-Rounder","Batter","Bowler","All-Rounder","Bowler","Batter","All-Rounder","Bowler"];
const legends:Record<PlayerRole,string>={
  Batter:"Sachin Tendulkar|Brian Lara|Viv Richards|Ricky Ponting|Saeed Anwar|Inzamam-ul-Haq|Sunil Gavaskar|Matthew Hayden|Graeme Smith|Sourav Ganguly|Mahela Jayawardene|Hashim Amla|Javed Miandad|Mohammad Yousuf|Virender Sehwag|Gordon Greenidge|Younis Khan|Aravinda de Silva",
  Bowler:"Wasim Akram|Waqar Younis|Shoaib Akhtar|Shane Warne|Muttiah Muralitharan|Glenn McGrath|Brett Lee|Courtney Walsh|Curtly Ambrose|Malcolm Marshall|Dale Steyn|Anil Kumble|Saqlain Mushtaq|Allan Donald|Shane Bond|Lasith Malinga|Chaminda Vaas|Daniel Vettori|Abdul Qadir|Zaheer Khan|Makhaya Ntini|Harbhajan Singh|Mitchell Johnson|Joel Garner",
  "All-Rounder":"Imran Khan|Jacques Kallis|Kapil Dev|Ian Botham|Andrew Flintoff|Shahid Afridi|Abdul Razzaq|Chris Cairns|Shane Watson|Yuvraj Singh|Garfield Sobers|Lance Klusener|Andrew Symonds|Richard Hadlee|Sanath Jayasuriya|Shaun Pollock|Ravi Shastri|Azhar Mahmood",
  Wicketkeeper:"Adam Gilchrist|Kumar Sangakkara|Mark Boucher|Moin Khan|Andy Flower|Alec Stewart|Brendon McCullum|Rashid Latif"
};
function classic(){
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
export function nations(){
  const all=available();
  return Array.from(new Set(all.map(p=>p.nationality))).filter(c=>Array.from(new Set(slots)).every(role=>
    all.filter(p=>p.nationality===c&&p.primaryRole===role).length>=slots.filter(s=>s===role).length)).sort();
}
export type Recruit={p:Player;cost:number;slot:number};
type RecordLine={year:number;winner:string;wins:number;objective:boolean;rivals:{club:string;won:boolean}[];star:string;names:string[]};
export type Arena={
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
  let g:Arena={mode,clubs,seed,year:1,squads:clubs.map(()=>[]),funds:clubs.map(()=>funds),phase:"recruit",history:[],retired:[],log:[],pitch:"Balanced"};
  const filled=mode==="mini"?8:mode==="knockout"?11:0;
  for(let i=0;i<filled;i++)g=fill(g,i,true);
  return g;
}
export const slotOf=(g:Arena)=>slots.findIndex((_,i)=>g.squads.some(s=>!s.some(x=>x.slot===i)));
export const target=(g:Arena)=>slots[slotOf(g)];
const need=(g:Arena,i:number,slot:number)=>!g.squads[i].some(x=>x.slot===slot);
export const maxSpend=(g:Arena,i=0)=>g.funds[i]-(10-g.squads[i].length);
export function candidates(g:Arena,club=0,slot=slotOf(g)){
  if(slot<0||!need(g,club,slot))return [];
  const used=new Set([...g.retired,...g.squads.flat().map(x=>x.p.id)]);
  const key=[g.seed,g.year,slot].join("/");
  const options=(g.mode==="legends"?classic():available()).filter(p=>p.primaryRole===slots[slot]&&!used.has(p.id)&&
    (g.mode!=="world"||p.nationality===g.clubs[club].name)).map(p=>({p,n:hash(key+p.id)})).sort((a,b)=>a.n-b.n);
  return options.filter(({p})=>{
    const record=g.alumni?.[p.id];
    return !record||record.age+g.year-record.season<38;
  }).slice(0,9).map(({p})=>{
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
export function renew(g:Arena,ids:string[]){
  if(g.phase!=="renew"||ids.length>8||new Set(ids).size!==ids.length||ids.some(id=>!g.squads[0].some(x=>x.p.id===id)))throw Error("Select up to eight contracts.");
  const next=copy(g);
  next.squads=g.squads.map((s,i)=>s.filter(x=>i?x.p.age<35:ids.includes(x.p.id)).slice(0,8).map(x=>({...x,cost:6})));
  next.funds=next.squads.map(s=>100-s.length*6);next.phase="recruit";
  while(slotOf(next)>=0&&!need(next,0,slotOf(next)))Object.assign(next,fill(next,slotOf(next)));
  return next;
}
export function simulate(g:Arena){
  if(slotOf(g)!==-1)throw Error("Complete your XI first.");
  const players=g.squads.flatMap((s,i)=>s.map(({p})=>({...p,soldToFranchiseId:g.clubs[i].id})));
  const sides=g.clubs.map(c=>makeSide(c,players,11)!);
  const seed=matchSeed(g.seed,g.year);
  let games:Match[];
  if(g.mode==="knockout"){
    const pool=new Map(players.map(p=>[p.id,p]));
    const play=(home:string,away:string,i:number)=>playMatch({home,away,stage:i<2?"Semi-final":"Final"},sides,pool,matchSeed(seed,i),{pitch:g.pitch});
    const [a,b,c,d]=sides;
    const x=play(a.id,b.id,0),y=play(c.id,d.id,1);
    games=[x,y,play(x.winner,y.winner,2)];
  }else games=season({sides,seed,played:9,defaultPitch:g.pitch,conditions:true},players).results;
  return {games,players};
}
export function finish(g:Arena){
  if(g.phase!=="recruit")return g;
  const {games}=simulate(g),winner=games[games.length-1].winner,me=g.clubs[0].id;
  const rivals=games.filter(x=>[x.home,x.away].includes(me)).map(x=>({club:x.home===me?x.away:x.home,won:x.winner===me}));
  const wins=rivals.filter(x=>x.won).length;
  const star=g.squads[0].slice().sort((a,b)=>ratingsFor(b.p).overall-ratingsFor(a.p).overall)[0].p.name;
  return {...g,phase:"results" as const,history:[...g.history,{winner,year:g.year,rivals,wins,star,names:g.squads[0].map(x=>x.p.name),objective:wins>=2}]};
}
export function offseason(g:Arena){
  if(g.phase!=="results"||g.mode!=="career")throw Error("Finish a career season first.");
  const retired=g.retired.slice(),alumni={...g.alumni};
  const squads=g.squads.map(s=>s.flatMap(x=>{
    const p=x.p,age=p.age+1,base=ratingsFor(p);
    if(age>=38){retired.push(p.id);return []}
    const gain=age<=23?3:age<=30?1:age>=34?-2:0;
    const ratings={...base};
    for(const k of Object.keys(ratings) as (keyof typeof base)[])ratings[k]=Math.max(1,Math.min(99,base[k]+gain));
    alumni[p.id]={age,season:g.year+1,ratings};
    return [{...x,p:{...p,age,ratings}}];
  }));
  return {...g,retired,alumni,squads,year:g.year+1,phase:"renew" as const,log:[]};
}
