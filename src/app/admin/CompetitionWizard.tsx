import {useMemo,useState} from "react";
import {ArrowLeft,ArrowRight,Bot,Check,Gavel,Globe,Layers,Lock,Users} from "lucide-react";
import {useCompetitionPolicy} from "@/lib/useCompetitionPolicy";
import {multiRoomEnabled} from "@/lib/supabase";
import {worldOptions} from "@/lib/worldCatalogue";
import {tradeRules,validTradeRules,type TradeRules} from "@/lib/tradeRules";
import {personalities} from "@/lib/ratings";
import {baseline} from "@/lib/platform";
import {iplTeams} from "@/data/ipl";
import type {AuctionSettings,Player} from "@/types/auction";
import {useDesk,teams,worldTeams,colors,teamName,stamp} from "./model";
import {Crest} from "./ui";
import {catalogueOptions} from "./Players";
import {TradeOptions} from "./TradeWindows";

type Experience="Multiplayer"|"Solo vs AI"|"Mixed";
export type Creation={
  name:string;start:string;pool:Player[];rules:TradeRules;retain:boolean;
  preset:boolean|"international";draft?:AuctionSettings["draft"];ids:string[];purse:number;
  visibility:"private"|"watch"|"open";mine?:string;
  aiOwners:NonNullable<AuctionSettings["aiOwners"]>;aiStyles:NonNullable<AuctionSettings["aiStyles"]>;
};
const steps=["Format","League","Owners","Settings","Review"];
const modes=["Multiplayer","Solo vs AI","Mixed"] as const;
const leagues=["HBL PSL 2027","TATA IPL 2027","International"];
const levels=["Easy","Medium","Hard"] as const;
export function CompetitionWizard({entry,busy,create,exit}:{entry:string;busy:boolean;create:(c:Creation)=>void;exit:()=>void}){
  const {catalogue,iplCatalogue,defaults=baseline,feedback,notice}=useDesk();
  const [step,setStep]=useState(entry==="create-draft"?2:entry==="create-auction"?1:0);
  const [draft,format]=useState(entry==="create-draft");
  const [league,pickLeague]=useState(0);
  const [experience,choose]=useState<Experience>("Multiplayer");
  const solo=experience==="Solo vs AI",mixed=experience==="Mixed";
  const world=league===2,ipl=league===1;
  const clubs=world?worldTeams:ipl?iplTeams:teams;
  const [omit,exclude]=useState<string[]>([]);
  const included=clubs.filter(f=>!omit.includes(f.id));
  const [owner,own]=useState("");
  const mine=included.find(f=>f.id===owner)?.id??included[0]?.id;
  const [human,reserve]=useState<string[]>([]);
  const [aiStyles,style]=useState<Creation["aiStyles"]>({});
  const policy=useCompetitionPolicy();
  const [levelOverride,difficulty]=useState<typeof levels[number]>();
  const level=levelOverride??policy.difficulty;
  const bots=included.filter(f=>solo?f.id!==mine:mixed&&!human.includes(f.id));
  const [visibility,publish]=useState<Creation["visibility"]>("private");
  const [name,rename]=useState<string>();
  const title=name??leagues[league]+(draft?" Draft":" Auction");
  const [date,schedule]=useState(""),[time,at]=useState("");
  const start=date&&time?date+"T"+time+":00+05:00":"";
  const [timer,clock]=useState<number>(),[snake,reverse]=useState(true);
  const seconds=timer??policy.seconds;
  const [purse,budget]=useState<number>(defaults.purse);
  const [retain,keep]=useState(defaults.retentions>0);
  const [rules,change]=useState(()=>tradeRules({allowTradesBeforeAuction:defaults.before,allowTradesAfterAuction:defaults.after}));
  const [pool,select]=useState("large");
  const choices=useMemo(()=>world?worldOptions(catalogue??[],iplCatalogue??[]):catalogueOptions(ipl,ipl?iplCatalogue:catalogue),[world,ipl,catalogue,iplCatalogue]);
  const players=choices.find(c=>c.id===pool)?.players??[];
  const roster=choices.find(c=>c.id===pool)?.label??"Empty pool";
  const money=(ipl?"INR ":"PKR ")+purse+" Cr";
  const slots=draft?18:ipl?18:defaults.minimum;
  const problem=!solo&&!(draft?policy.drafts:policy.auctions)?"New shared "+(draft?"drafts":"auctions")+" are paused. You can still play solo.":
    !solo&&visibility!=="private"&&!policy.listings?"Choose invite only while public listings are paused.":
    included.length<2?"Select at least two teams.":
    !title.trim()||title.trim().length<3?"Enter a name with at least three characters.":
    !solo&&(!start||!Number.isFinite(Date.parse(start)))?"Choose a date and time.":
    mixed&&(!bots.length||bots.length===included.length)?"Mixed play needs at least one human and one AI team.":
    !draft&&(!Number.isFinite(purse)||purse<=0||purse>10000||Math.round(purse*100)/100!==purse)?"Enter up to 10,000 Cr with at most two decimal places.":
    !draft&&!solo&&!validTradeRules(rules)?"Select at least one permitted trade type.":
    (solo||draft)&&players.length<slots*included.length?"Choose a larger catalogue or fewer teams.":"";
  function go(n:number){
    notice("");setStep(n);window.scrollTo({top:0,behavior:"instant"});
  }
  function resetLeague(i:number){
    pickLeague(i);exclude([]);reserve([]);own("");rename(undefined);
    budget(i===1?125:defaults.purse);keep(i===1||i===0&&defaults.retentions>0);
    change(tradeRules({allowTradesBeforeAuction:i!==2&&defaults.before,allowTradesAfterAuction:defaults.after}));
    select(["large","ipl","world"][i]);
  }
  function submit(){
    if(busy||problem)return;
    create({name:title.trim(),start:solo?new Date().toISOString():start,preset:world?"international":ipl,
      draft:draft?{snake,seconds,revision:0}:undefined,pool:players,rules,retain:retain&&!solo&&!draft,
      ids:included.map(f=>f.id),purse,visibility:solo?"private":visibility,mine:solo?mine:undefined,
      aiOwners:Object.fromEntries(bots.map(f=>[f.id,level])),
      aiStyles:Object.fromEntries(bots.map((f,i)=>[f.id,aiStyles[f.id]??personalities[i%personalities.length]]))});
  }
  return <section className="hc-wizard">
    <div className="ad-wrap"><div className="ad-grow"><small>NEW COMPETITION · 0{step+1} / 05</small>
      <h1>{["Choose a format","Pick a league","Who’s playing?","Competition settings","Review your competition"][step]}</h1></div>
      <button className="ad-btn" onClick={exit} disabled={busy}>Cancel</button></div>
    <nav aria-label="Setup steps">{steps.map((label,i)=><button key={label} aria-current={i===step?"step":undefined} disabled={i>=step||busy} onClick={()=>go(i)}><b>{i<step?<Check size={15}/>:i+1}</b>{label}</button>)}</nav>
    {step===0&&<div className="hc-grid">{[false,true].map(d=>{const Icon=d?Layers:Gavel;return <button className="hc-choice" key={String(d)} data-hue={d?"purple":"green"} aria-pressed={d===draft} onClick={()=>{if(d!==draft){format(d);resetLeague(0)}go(1)}}>
      <Icon/><strong>{d?"PSL draft":"Auction"}</strong><span>{d?"Build a squad over 18 rounds, one pick at a time.":"Bid against other franchises in PSL, IPL or International."}</span><ArrowRight/></button>})}</div>}
    {step===1&&<div className="hc-grid">{leagues.slice(0,draft?1:3).map((label,i)=><button className="hc-choice" key={label} data-hue={["green","blue","purple"][i]} aria-pressed={league===i} onClick={()=>{if(i!==league)resetLeague(i);go(2)}}>
      <img alt="" src={["/hammerdown/psl.png","/ipl/ipl.png","/hammerdown/world.svg"][i]}/><strong>{label}</strong><span>{[8,10,18][i]} teams · {draft?"18 picks per team":i===1?"INR":"PKR"}</span><ArrowRight/></button>)}</div>}
    {step===2&&!(draft?policy.drafts:policy.auctions)&&<p role="status">Shared play is paused for this format. Solo practice is available.</p>}
    {step===2&&<div className="hc-grid">{modes.map((label,i)=>{const Icon=[Users,Bot,Globe][i];return <button className="hc-choice" key={label} disabled={i!==1&&(!(draft?policy.drafts:policy.auctions)||!multiRoomEnabled&&(draft||i===2))} aria-pressed={experience===label} onClick={()=>{
      if(label!==experience){
        choose(label);
        if(i===2)reserve(included.slice(0,1).map(t=>t.id));
        if(i===1&&pool==="empty")select(choices[0].id);
      }
      go(3);
    }}><Icon/><strong>{label}</strong><span>{["Invite human owners or make seats public.","Play one team on this device against AI owners. No shared room.","Reserve human seats and give the remaining teams distinct AI strategies."][i]}</span><ArrowRight/></button>})}</div>}
    {step===3&&<>
      <section className="hc-panel"><h2>{leagues[league]} · {draft?"Draft":"Auction"}</h2>
        <div className="hc-fields"><label>Competition name<input value={title} maxLength={100} onChange={e=>rename(e.target.value)}/></label>
          {!solo&&<><label>Date · Karachi<input type="date" value={date} onChange={e=>schedule(e.target.value)} required/></label>
          <label>Time · Karachi<input type="time" value={time} onChange={e=>at(e.target.value)} required/></label></>}
          <label>Player catalogue<select value={pool} onChange={e=>select(e.target.value)}>{choices.map(c=><option key={c.id} value={c.id}>{c.label} · {c.players.length}</option>)}{!draft&&!solo&&<option value="empty">Start empty</option>}</select></label>
          {draft?<><label>Time per pick<select value={seconds} onChange={e=>clock(+e.target.value)}>{[15,30,45,60,90].map(n=><option key={n} value={n}>{n} seconds</option>)}</select></label><label>Pick order<select value={snake?"snake":"fixed"} onChange={e=>reverse(e.target.value==="snake")}><option value="snake">Reverse each round</option><option value="fixed">Repeat the draw</option></select></label></>:
            <label>Team purse · {ipl?"INR":"PKR"} Cr<input type="number" min="0.01" step="0.01" max="10000" value={purse||""} onChange={e=>budget(Number(e.target.value))}/></label>}
          {!solo&&multiRoomEnabled&&<label>Room visibility<select value={visibility} onChange={e=>publish(e.target.value as Creation["visibility"])}><option value="private">Unlisted · invite only</option><option disabled={!policy.listings} value="watch">Public · viewers only</option><option disabled={!policy.listings} value="open">Public · open teams</option></select></label>}
          {solo&&<label>Play as<select value={mine} onChange={e=>own(e.target.value)}>{included.map(f=><option key={f.id} value={f.id}>{teamName(f)}</option>)}</select></label>}
          {(solo||mixed)&&<label>AI difficulty<select value={level} onChange={e=>difficulty(e.target.value as typeof level)}>{levels.map(l=><option key={l}>{l}</option>)}</select></label>}
        </div>
        {!solo&&visibility!=="private"&&<p>Public listings show team and owner names. {visibility==="open"&&"Signed-in owners can take any unreserved seat before play, replacing its AI."}</p>}
      </section>
      <section className="hc-panel"><div className="ad-wrap"><h2 className="ad-grow">Teams · {included.length} of {clubs.length}</h2>{!!omit.length&&<button className="ad-btn" onClick={()=>exclude([])}>Select all</button>}</div>
        <div className="hc-clubs">{clubs.map(f=>{
          const selected=!omit.includes(f.id),index=bots.findIndex(b=>b.id===f.id);
          return <div key={f.id} data-selected={selected} style={colors(f)}>
            <label><input type="checkbox" checked={selected} onChange={()=>exclude(selected?[...omit,f.id]:omit.filter(id=>id!==f.id))}/><Crest team={f}/>{teamName(f)}</label>
            {selected&&mixed&&<select aria-label={f.name+" owner"} value={index<0?"human":"AI"} onChange={e=>reserve(e.target.value==="human"?[...human,f.id]:human.filter(id=>id!==f.id))}><option value="human">Human</option><option>AI</option></select>}
            {index>=0&&<select aria-label={f.name+" strategy"} value={aiStyles[f.id]??personalities[index%personalities.length]} onChange={e=>style({...aiStyles,[f.id]:e.target.value as typeof personalities[number]})}>{personalities.map(x=><option key={x}>{x}</option>)}</select>}
          </div>
        })}</div>
      </section>
      {!draft&&!solo&&<section className="hc-panel"><label className="ad-line"><input type="checkbox" checked={retain} onChange={e=>keep(e.target.checked)}/>Allow player retentions</label><TradeOptions rules={rules} set={change}/></section>}
    </>}
    {step===4&&<section className="hc-panel">
      <small>{leagues[league].toUpperCase()} · {experience.toUpperCase()}</small><h2>{title}</h2>
      <div className="hc-fields">{[
        ["Start",solo?"Now · local practice":stamp(start)],["Format",draft?"18 rounds · "+seconds+"s · "+(snake?"Snake":"Fixed"):"Auction · "+money],
        ["Catalogue",roster+" · "+players.length+" players"],["Owners",included.length-bots.length+" human · "+bots.length+" AI"],
        ["Visibility",solo?"This device":visibility==="private"?"Unlisted":visibility==="open"?"Public · open teams":"Public · watch only"],
        ...(!draft&&!solo?[["Retentions",retain?"Allowed":"Off"],["Trading",[rules.allowTradesBeforeAuction&&"Pre-auction",rules.allowTradesAfterAuction&&"Post-auction"].filter(Boolean).join(" + ")||"Off"]]:[])
      ].map(([k,v])=><div key={k}><small>{k}</small><strong>{v}</strong></div>)}</div>
      <div className="ad-wrap">{included.map(f=><span key={f.id} className="ad-line"><Crest team={f}/>{f.shortName}{bots.some(b=>b.id===f.id)&&<Bot size={14}/>}</span>)}</div>
      <p className="ad-line"><Lock size={16}/>{solo?"Leaving or refreshing resets this session.":"You can share team links from setup. Play starts when you open the room and start it."}</p>
    </section>}
    <footer className="ad-wrap"><button disabled={busy} className="ad-btn" onClick={()=>step?go(step-1):exit()}><ArrowLeft/>Back</button>
      <span className="ad-grow" role="status">{feedback||(step>=3&&problem)}</span>
      {step>=3&&<button className="ad-btn ad-go" disabled={busy||!!problem} onClick={()=>step===3?go(4):submit()}>{busy?"Saving…":step===3?"Review competition":solo?"Start practice":draft?"Create draft":"Create auction"}<ArrowRight/></button>}
    </footer>
  </section>
}
