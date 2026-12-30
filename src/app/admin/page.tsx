"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";

import { useRouter } from "next/navigation";
import { Crown, ArrowLeft, ArrowRight, CalendarDays, Gavel, LockKeyhole, Plus, Shield, Trash2 } from "lucide-react";
import { useMotionPreference, usePreference } from "@/components/HammerdownFrame";
import { useAuction, type AuctionSetup } from "@/context/AuctionContext";
import type { AdminUser, Franchise, Player } from "@/types/auction";
import { type Defaults, baseline, platformCatalogue, ruleDefaults, SUPPORT, visibleInAuction } from "@/lib/platform";
import { trackAuctions } from "./Overview";
import { DEFAULT_ROOM_ID, scoped, multiRoomEnabled, getSupabase, visitRoom } from "@/lib/supabase";
import dynamic from "next/dynamic";
import { platformRequest, type PlatformData } from "./platformRequest";
import { useDesk, DeskContext, drafts, invalidSetup, newDraft, rebalance, stamp, tabs, teams, type Popup, type Tab } from "./model";
import { Actions, Badge, ModalBox, PanelTitle, Stack } from "./ui";
import { TradeOptions } from "./TradeWindows";
import { tradeRules, validTradeRules, type TradeRules } from "@/lib/tradeRules";
import { AuctionDesk, TeamDialogs } from "./Teams";
import { RulesDialog } from "./Rules";
import {applyHistory} from "./History";
import { worldOptions } from "@/lib/worldCatalogue";
import { catalogueOptions, PoolDialog } from "./Players";
import { RosterDialog } from "./Rosters";
import { stadiumSurface } from "@/lib/stadiumSurface";
import "./admin.css";
import "./desk-refresh.css";
import { TabRefresh } from "@/components/TabRefresh";
import { PauseRequests } from "@/components/PauseRequests";
import { DeskLoading, PanelRecovery } from "@/components/PanelRecovery";
import { isInternational, isIPL, iplTeams, iplHistoryFor } from "@/data/ipl";
import { AuctionCard, hostedSummary, hostedCard, type CardSummary, type HostedSummary } from "./AuctionCard";

import {AccountBar} from "@/components/AccountBar";
import {SurfaceMotion} from "@/components/SurfaceMotion";

function Header({children}:{children:ReactNode}){
 const [bright]=usePreference("hammerdown.bright",false);
 const {moving}=useMotionPreference();
 return <div className="hd ad" style={stadiumSurface()} data-theme={bright?"bright":"dark"} data-motion={moving?"on":"off"}>
 <SurfaceMotion/><AccountBar/><main className="ad-main">{children}</main></div>
}

type Preset = boolean | "international";
function CreateOptions({select}:{select:(ipl:Preset)=>void}) {
  const {catalogue,iplCatalogue}=useDesk();
  const count=useMemo(()=>worldOptions(catalogue??[],iplCatalogue??[])[0].players.length,[catalogue,iplCatalogue]);
  return <>
    <h1>Create <em>auction</em></h1>
    <div className="ad-duo ad-create">
      <button className="ad-preset ad-green" onClick={()=>select(false)}>
        <img className="ad-psl" src="/hammerdown/psl.png" alt="HBL PSL"/>
        <strong>HBL PSL 2027</strong>
        <small>HBL PSL 2027 · SEASON 12 · PKR</small>
        <Stack items={teams}/>
        <PresetStats/>
        <span className="ad-line ad-select"><CalendarDays/>Published 27 Nov 2026<span className="ad-btn ad-go">Select <ArrowRight/></span></span>
      </button>
      <button className="ad-preset ad-green hd-ipl" onClick={()=>select(true)}>
        <img className="ad-psl" src="/ipl/ipl.png" alt="IPL"/>
        <strong>TATA IPL 2027</strong>
        <small>INDIAN PREMIER LEAGUE · MOCK AUCTION · INR</small>
        <Stack items={iplTeams}/>
        <PresetStats ipl/>
        <span className="ad-line ad-select">2026 auction pool<span className="ad-btn ad-go">Select <ArrowRight/></span></span>
      </button>
      <button className="ad-preset ad-green hd-world" onClick={()=>select("international")}>
        <img className="ad-psl" src="/hammerdown/world.svg" alt="International"/>
        <strong>International</strong>
        <small>PSL + IPL + International players · PKR</small>
        <span className="ad-wrap"><Stack items={teams}/><Stack items={iplTeams}/></span>
        <span className="ad-wrap ad-preset-stats"><Badge>{count} players</Badge><Badge>18 teams + custom clubs</Badge><Badge>Direct signings</Badge></span>
        <span className="ad-line ad-select">Build your own league<span className="ad-btn ad-go">Select <ArrowRight/></span></span>
      </button>
    </div>
  </>;
}
function PresetStats({ipl=false}:{ipl?:boolean}){
  const desk=useDesk(), v=desk.defaults || baseline;
  return <span className="ad-wrap ad-preset-stats">{(ipl?[...catalogueOptions(true,desk.iplCatalogue).map(o=>o.label+" "+o.players.length),"8 base prices","10 teams","INR 125 Cr","Squad 18–25"]:[...catalogueOptions(false,desk.catalogue).map(o=>o.label+" "+o.players.length),"4 base prices","0 signings","Budget PKR "+v.purse+" Cr","Squad "+v.minimum+"–"+v.maximum]).map(s=><Badge key={s}>{s}</Badge>)}</span>;
}

function EditAuction({room,save,remove,ipl:preset,direct=false,busy=false}:{direct?:boolean;busy?:boolean;ipl:Preset;room?:AuctionSetup;save:(name:string,start:string,rules:TradeRules,pool:Player[],retain:boolean,draft?:AuctionSetup["settings"]["draft"])=>void;remove?:()=>void}){
  const [draft,format]=useState(direct||!!room?.settings.draft);
  const [seconds,clock]=useState(room?.settings.draft?.seconds??30);
  const [snake,reverse]=useState(room?.settings.draft?.snake??true);
  const ipl=preset===true,world=preset==="international";
  const [retain,allow]=useState(false);
  const [name,setName]=useState(room?.settings.name || (direct?"HBL PSL 2027 Draft":world?"International Auction":ipl?"TATA IPL 2027 Auction":"HBL PSL 2027 Auction"));
  const {defaults, locked, catalogue:psl, iplCatalogue}=useDesk();
  const catalogue=ipl ? iplCatalogue : psl;
  const choices=useMemo(()=>world?worldOptions(psl??[],iplCatalogue??[]):catalogueOptions(ipl,catalogue),[world,ipl,catalogue,psl,iplCatalogue]);
  const [pool,setPool]=useState(world?"world":ipl?"ipl":direct||defaults?.prefill?"large":"empty");
  const [rules,setRules]=useState(()=>tradeRules(room?.settings ?? {
    allowTradesBeforeAuction:world?false:defaults?.before ?? true,allowTradesAfterAuction:defaults?.after ?? true,
  }));
  const last=room?.settings.scheduledStartTime;
  const local=last && Number.isFinite(Date.parse(last)) ? new Date(Date.parse(last)+5*3600000).toISOString() : "";
  const [date,setDate]=useState(local.slice(0,10));
  const [time,setTime]=useState(local.slice(11,16));
  const start=date && time ? date+"T"+time+":00+05:00" : "";
  return <ModalBox title={room?draft?"Edit PSL draft":"Edit auction":draft?"Create PSL draft":"Create auction"}>
    {!preset && multiRoomEnabled && (!room || (draft && !locked)) && <>
      {!room && !direct && <>
      <strong>Room format</strong>
      <div className="ad-duo">{["Auction","PSL draft"].map((label,i)=><button key={label} aria-pressed={draft===!!i} className={"ad-btn "+(draft===!!i?"ad-go":"")} onClick={()=>{
        format(!!i); if(i && pool==="empty")setPool("large");
        if(["HBL PSL 2027 Auction","HBL PSL 2027 Draft"].includes(name))setName("HBL PSL 2027 "+(i?"Draft":"Auction"));
      }}>{label}</button>)}</div>
      </>}
      {draft && <div className="ad-mini">
        <strong>18 rounds · No bidding</strong>
        <p>Three Platinum, three Diamond, three Gold, five Silver, two Emerging and two Supplementary picks per team. The draw sets the first round.</p>
        <label className="ad-field">Pick timer<select value={seconds} onChange={e=>clock(Number(e.target.value))}>{[15,30,45,60,90].map(n=><option key={n} value={n}>{n} seconds</option>)}</select></label>
        <label className="ad-line"><input type="checkbox" checked={snake} onChange={e=>reverse(e.target.checked)}/> Reverse order each round (snake)</label>
      </div>}
    </>}
    {!room && <>
      {world ? <div className="ad-green ad-mini hd-world"><div className="ad-line"><img className="ad-psl" src="/hammerdown/world.svg" alt=""/><div><h3>International</h3><small>18 teams · PKR {defaults?.purse ?? 45} Cr · Squad {defaults?.minimum ?? 16}–{defaults?.maximum ?? 20}</small></div></div>
        <p>Both leagues and extra international players share one pool. New international players start at PKR 60 L. IPL base prices use mock PKR tiers. Retentions keep the previous number of lakhs.</p>
        <label className="ad-line"><input type="checkbox" checked={retain} onChange={e=>allow(e.target.checked)}/> Allow retentions from previous squads</label>
      </div> : ipl ? <div className="ad-green ad-mini hd-ipl"><div className="ad-line"><img src="/ipl/ipl.png" className="ad-psl" alt="IPL"/><h3>TATA IPL 2027 · INR</h3></div><Stack items={iplTeams}/></div> :
      <div className="ad-green ad-mini">
        <div className="ad-line"><img src="/hammerdown/psl.png" alt="" className="ad-psl"/><div><h3>HBL PSL 2027</h3><small>{draft?"18 rounds · 8 franchises":"HBL PSL 2027 · PKR · 8 teams"}</small></div></div>
        <Stack items={teams}/>
      </div>}
    {!world && !draft && <PresetStats ipl={ipl}/>}
      <label className="ad-field">Starting player catalogue
        <select value={pool} onChange={e=>setPool(e.target.value)}>
          {choices.map(c=><option key={c.id} value={c.id}>{c.label} ({c.players.length})</option>)}
          {!draft && <option value="empty">Start empty</option>}
        </select>
      </label>
    </>}
    <label className="ad-field">{draft?"Draft":"Auction"} name<input data-focus maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label>
    {!room && <small>3–100 characters · unique to your dashboard</small>}
    <strong>{draft?"Draft":"Auction"} start <Badge>Required</Badge></strong>
    <div className="ad-line ad-date">
      <label className="ad-field">Date<input type="date" required value={date} onChange={e=>setDate(e.target.value)}/></label>
      <label className="ad-field">Time<input type="time" required value={time} onChange={e=>setTime(e.target.value)}/></label>
      {(date||time) && <button className="ad-btn" onClick={()=>{setDate("");setTime("")}}>Clear</button>}
    </div>
    <small>{start?stamp(start):"You can change this later."} <Badge>Asia/Karachi</Badge></small>
    {!draft && !room?.settings.draft && <TradeOptions rules={rules} set={setRules} locked={!!room && locked}/>}
    <Actions label={busy?"Saving…":room?"Save changes":draft?"Create draft":"Create auction"} disabled={busy || (!draft && !validTradeRules(rules)) || name.trim().length<3 || !start || !Number.isFinite(Date.parse(start))} onSave={()=>save(name.trim(),start,rules,choices.find(c=>c.id===pool)?.players ?? [],retain,draft?{seconds,snake,revision:0}:undefined)}>
      {remove && <button className="ad-btn ad-danger" onClick={remove}><Trash2/>{draft?"Delete draft":"Delete auction"}</button>}
    </Actions>
  </ModalBox>;
}

export default function AdminPage(){
  const {adminUser,authReady,role}=useAuction();
  const [bright]=usePreference("hammerdown.bright",false);
  const {moving}=useMotionPreference();
  const router=useRouter();
  useEffect(()=>{
    if(authReady && (!adminUser || role!=="admin")) router.replace(role==="team_owner"?"/auction#dashboard":"/");
  },[authReady,adminUser,role,router]);
  if(!authReady) return <main className="hd ad" data-theme={bright?"bright":"dark"} data-motion={moving?"on":"off"}><DeskLoading label="Opening your dashboard…"/></main>;
  if(!adminUser || role!=="admin") return null;
  return <Workspace key={adminUser.id} user={adminUser}/>;
}

const Platform=dynamic(()=>import("./Platform").then(m=>m.Platform),{
  loading:()=> <DeskLoading label="Opening platform controls…"/>,
});

function Workspace({user}:{user:AdminUser}){
  const app=useAuction();
  const router=useRouter();
  const [platform,setPlatform]=useState<PlatformData>();
  const [platformIssue,setPlatformIssue]=useState("");
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    let alive=true;
    setPlatformIssue("");
    platformRequest().then(result=>{if(alive)setPlatform(result)})
      .catch(error=>{if(alive)setPlatformIssue(error instanceof Error ? error.message : "Shared defaults unavailable.")});
    return ()=>{alive=false};
  },[user.id,attempt]);
  const defaults: Defaults=platform?.config || baseline;
  const catalogue=useMemo(()=>platformCatalogue(defaults),[defaults]);
  const iplCatalogue=useMemo(()=>platformCatalogue(defaults,true),[defaults.ipl,defaults.ratings]);
  const [directDraft,setDirectDraft]=useState(false);
  const [preset,setPreset]=useState<Preset>(false);
  const [saved,setSaved]=useState<AuctionSetup[]>([]);
  const [hosted,setHosted]=useState<CardSummary[]>([]);
  async function listHosted(){
    if(!multiRoomEnabled)return;
    const {data,error}=await getSupabase()!.from("hd_rooms").select(hostedSummary).eq("host_id",user.id).returns<HostedSummary[]>();
    if(error){notice(error.message);return}
    setHosted(data.filter(row=>row.deleted!=="true").map(hostedCard));
  }
  const [screen,setScreen]=useState("");
  const [popup,setPopup]=useState<Popup|null>(null);
  const [tab,setTab]=useState<Tab>("Teams");
  const [feedback,notice]=useState("");
  const [next,setNext]=useState<"room"|"owner"|"viewer">("room");
  const [invites,setInvites]=useState<Record<string,string>>({});
  const [busy,setBusy]=useState(false);
  const shared:AuctionSetup={settings:app.settings, franchises:app.franchises, players:app.players, tradeOffers:app.tradeOffers};
  const ownsShared=!multiRoomEnabled || (scoped && hosted.some(h=>h.id===shared.settings.id))
    || (!scoped && shared.settings.id!=="psl-12-default" && (user.email?.toLowerCase()===SUPPORT ||
      (typeof window!=="undefined" && new URLSearchParams(location.search).get("legacy")==="1")));
  const all=app.role==="admin" ? [...(shared.settings.deleted||!ownsShared?[]:[shared]),...saved.filter(r=>(!ownsShared||r.settings.id!==shared.settings.id) && !hosted.some(h=>h.id===r.settings.id))] : saved;
  const listing=[...hosted.filter(h=>h.id!==DEFAULT_ROOM_ID),...all.map(r=>({...r.settings,
    status:r===shared?app.auctionStatus:"Draft",franchises:r.franchises}))];
  const draftTab=screen==="drafts";
  const listed=listing.filter(r=>!!r.draft===draftTab);
  const selected=all.find(r=>r.settings.id===screen);
  const room=selected || shared;
  const active=room.settings.id===shared.settings.id;
  const running=["Live","Paused"].includes(app.auctionStatus);
  const locked=active && !["Draft","Configuration","Ready"].includes(app.auctionStatus);
  const close=()=>{setPopup(null);notice("")};
  const show=(kind:Popup["kind"],opts={})=>{notice("");setPopup({kind,...opts})};
  useEffect(()=>{
    const sync=()=>{setPopup(null);setScreen(location.hash.slice(1));const last=sessionStorage.getItem(user.id+":"+location.hash);setTab(tabs.find(t=>t===last)||"Teams");notice("")};
    sync();
    window.addEventListener("hashchange",sync);
    void listHosted();
    drafts(user.id).then(rooms=>{
      setSaved(rooms);
      void trackAuctions(rooms.map(r=>r.settings.id));
    }).catch(()=>notice("Browser storage unavailable. Drafts could not be loaded."));
    return ()=>window.removeEventListener("hashchange",sync);
  },[user.id]);
  const navigate=(id="")=>{
    window.history.pushState(null,"",id?"#"+id:"/admin");
    setScreen(id);setTab(tabs.find(t=>t===sessionStorage.getItem(user.id+":"+location.hash))||"Teams");close();window.scrollTo({top:0,behavior:"instant"});
  };
  const refreshDesk=async()=>{
    if(busy)throw Error("Wait for your changes to save.");
    await Promise.all([
      listHosted(),
      (!selected || active) && (!scoped || DEFAULT_ROOM_ID) && app.refreshAuction(),
      (!selected || !active) && drafts(user.id).then(setSaved),
    ]);
  };
  const write=async (draft?:AuctionSetup,remove?:string)=>{
    if(busy) return false;
    setBusy(true);
    try { setSaved(await drafts(user.id,draft,remove));return true }
    catch {notice("Could not save this draft. Check browser storage and try again.");return false}
    finally {setBusy(false)}
  };
  const save=async (changes:Partial<AuctionSetup>,keepOpen=false)=>{
    if(busy) return;
    if(locked && (changes.settings?.signingsLocked!==undefined && changes.settings.signingsLocked!==room.settings.signingsLocked || changes.settings?.allowTradesBeforeAuction!==undefined && changes.settings.allowTradesBeforeAuction!==room.settings.allowTradesBeforeAuction)) return notice("The auction has started.");
    const updated={...room,...changes};
    if (changes.players && (popup?.kind === "sign" || popup?.kind === "trade")) {
      // Preserve the complete catalogue and ordering when editing a filtered draft.
      const edits = new Map(changes.players.map(p=>[p.id,p]));
      updated.players = room.players.map(p=>edits.get(p.id) ?? p);
    } else if(changes.players && !locked)updated.players=applyHistory(changes.players,updated.settings,updated.franchises);
    const result=locked ? updated : rebalance(room,updated);
    const error=!locked && invalidSetup(result);
    if(error){notice(error);return}
    if(active) app.saveSetup(result);
    else if(!await write(result)) return;
    if(!keepOpen) close();
    else notice("");
  };
  const edit=async (name:string,scheduledStartTime:string,windows:TradeRules,pool:Player[],retain:boolean,format?:AuctionSetup["settings"]["draft"])=>{
    if(!scheduledStartTime || !Number.isFinite(Date.parse(scheduledStartTime)))return notice("Select the date and time.");
    if(listing.some(r=>r.id!==selected?.settings.id && r.name.toLowerCase()===name.toLowerCase())) return notice("Choose a different room name.");
    if(selected && room.settings.draft)return save({settings:{...room.settings,name,scheduledStartTime,
      draft:!locked && format?{...room.settings.draft,seconds:format.seconds,snake:format.snake}:room.settings.draft}});
    if(selected) return save({settings:{...room.settings,name,scheduledStartTime,...windows,...(locked?{allowTradesBeforeAuction:room.settings.allowTradesBeforeAuction}:{})}});
    if(!platform && !platformIssue)return notice("Loading platform defaults. Please try again in a moment.");
    const seed=newDraft(shared.settings,name,scheduledStartTime,preset);
    const settings={...seed.settings,...(preset===true?{}:ruleDefaults(defaults)),...(preset==="international"?{minOverseasSquad:0,maxOverseasSquad:defaults.maximum,minUncappedU23Squad:4,enableRTM:false,rtmCardsPerFranchise:0}:{}),...windows};
    if(preset==="international"){
      settings.allowRetentions=retain;
      settings.maxRetentions=retain?(defaults.retentions || 7):0;
      settings.lastSeason=(pool.length?pool:worldOptions(catalogue,iplCatalogue)[0].players).flatMap(p=>
        p.previousFranchiseId && p.lastPSLPrice ? [{team:p.previousFranchiseId,playerId:p.id,name:p.name,price:p.lastPSLPrice}] : []);
    } else if(preset===true) settings.lastSeason=iplHistoryFor(iplCatalogue);
    if(format && !preset)Object.assign(settings,{draft:format,enableRTM:false,rtmCardsPerFranchise:0,
      allowRetentions:false,maxRetentions:0,maxSignings:0,maxAdditionalSignings:0,maxDirectForeignSignings:0,
      signingsLocked:true,allowTradesBeforeAuction:false,allowTradesAfterAuction:false,
      minSquadSize:18,maxSquadSize:18,minOverseasSquad:3,maxOverseasSquad:6,minUncappedU23Squad:2});
    const players=applyHistory(pool,settings);
    const draft=rebalance({...seed,franchises:[]},{...seed,settings,players});
    const error=invalidSetup(draft);
    if(error)return notice(error);
    if(multiRoomEnabled){
      setBusy(true);
      const {error:problem}=await getSupabase()!.rpc("hd_create",{p_state:{...draft,auctionStatus:"Ready",
        currentPlayerIndex:-1,currentBids:[],eventLogs:[],franchiseStatuses:{},messages:[],watchlists:[],
        rtmState:null,announcementOverlay:null,isTimerRunning:false,timerExpiresAt:null,timer:settings.defaultTimerSeconds,rulePreset:settings.rulePreset}});
      setBusy(false);
      if(problem)return notice(problem.message);
      await trackAuctions([draft.settings.id]);
      visitRoom(draft.settings.id);
      return;
    }
    if(await write(draft)){
      void trackAuctions([draft.settings.id]);
      navigate(draft.settings.id);
    }
  };
  const proceed=(action:typeof next,team?:Franchise)=>{
    if(action==="room") router.push(scoped?"/auction?auction="+encodeURIComponent(DEFAULT_ROOM_ID):"/auction");
    else show(action,{team});
  };
  const activate=(action:typeof next,team?:Franchise)=>{
    if(app.role!=="admin") return notice("Shared auctions require database setup. Your draft is saved on this device.");
    if(action==="room" && !deskRoom.players.length){
      changeTab("Players");
      notice("Add players before opening the room.");
      return;
    }
    if(active) return proceed(action,team);
    setNext(action);show("activate",{team});
  };
  const publish=async ()=>{
    if(running || busy) return;
    if(multiRoomEnabled){
      setBusy(true);
      const {error}=await getSupabase()!.rpc("hd_create",{p_state:{...deskRoom,
        franchises:room.franchises.map(t=>({...t,isClaimed:false,ownerName:"",claimedByUserId:undefined})),
        auctionStatus:"Ready",currentPlayerIndex:-1,currentBids:[],eventLogs:[],franchiseStatuses:{},messages:[],
        watchlists:[],rtmState:null,announcementOverlay:null,isTimerRunning:false,timerExpiresAt:null,
        timer:room.settings.defaultTimerSeconds,rulePreset:room.settings.rulePreset}});
      setBusy(false);
      if(error)return notice(error.message);
      visitRoom(room.settings.id);
      return;
    }
    if(!shared.settings.deleted && !await write(shared)) return;
    // Owner accounts are tied to franchises across the single shared room.
    const franchises=room.franchises.map(t=>{
      const existing=shared.franchises.find(f=>f.id===t.id);
      return {...t,isClaimed:!!existing?.isClaimed,ownerName:existing?.isClaimed?existing.ownerName:""};
    });
    app.saveSetup({...deskRoom,franchises});
    const target=franchises.find(t=>t.id===popup?.team?.id);
    close();proceed(next,target);
  };
  const changeTab=(t:Tab)=>{
    sessionStorage.setItem(user.id+":"+location.hash,t);
    setTab(t);
    requestAnimationFrame(()=>document.getElementById("ad-tabs")?.scrollIntoView({block:"start"}));
  };
  const setInvite=(team:string,url:string)=>setInvites(old=>({...old,[team]:url}));
  const liveId = active && running ? app.currentPlayer?.id : undefined;
  const visiblePlayers = useMemo(() => {
    const hidden = new Set(defaults.hidden);
    return room.players.filter(p => visibleInAuction(p, liveId)
      && (p.status !== "upcoming" || !hidden.has(p.id)));
  }, [room.players, liveId, defaults.hidden]);
  const deskRoom = {...room, players:visiblePlayers};
  return <Header>
    <DeskContext.Provider value={{room:deskRoom,catalogue,iplCatalogue,defaults,active,locked,show,close,save,changeTab,notice,feedback,invites,setInvite,activate,reload:selected?refreshDesk:undefined}}>
    {!room.settings.draft&&<PauseRequests/>}
    {app.roomIssue && <p className="ad-note" role="status">{app.roomIssue} <button onClick={()=>location.reload()}>Retry</button></p>}
    {platformIssue && <p className="ad-note" role="status">{platformIssue} <button onClick={()=>retry(a=>a+1)}>Retry</button></p>}
    {screen==="create" || screen==="platform" || screen==="teams" || selected ? <button className="ad-back" onClick={()=>navigate(selected?.settings.draft?"drafts":"")}><ArrowLeft/> Back to dashboard</button> : null}
    {screen==="platform" && user.email.trim().toLowerCase()===SUPPORT ? (
      platform?.elevated ? <PanelRecovery><Platform data={platform} update={setPlatform}/></PanelRecovery> :
      <section className="ad-empty" role="status"><h1>Super Admin</h1>
        {platformIssue ? "Use Retry above to reconnect." : platform ? "Access could not be verified." : "Verifying access…"}</section>
    ) :
    screen==="create" ? <CreateOptions select={v=>{setDirectDraft(false);setPreset(v);show("create")}}/> : selected ? <PanelRecovery key={screen}><AuctionDesk tab={tab}/></PanelRecovery> :
      <>
        <h1>Welcome, <span>{user.name}</span></h1>
        <div className="ad-wrap"><p className="ad-sub ad-grow">{user.email}</p><a className="ad-btn" href="/career#history"><Crown/>Career & public rooms</a></div>
        <nav className="ad-switch host-rooms">
          <button aria-pressed={screen!=="teams"&&!draftTab} onClick={()=>navigate()}><Gavel/>My auctions</button>
          <button aria-pressed={draftTab} onClick={()=>navigate("drafts")}><Shield/>My drafts <Badge>{listing.filter(r=>r.draft).length}</Badge></button>
          <button aria-pressed={screen==="teams"} onClick={()=>navigate("teams")}><Shield/>My teams</button>
          {user.email.trim().toLowerCase()===SUPPORT && <button onClick={()=>navigate("platform")}><Crown/>Super admin</button>}
        </nav>
        {screen==="teams" ? <>
          <PanelTitle title="My teams"><TabRefresh label="My teams" reload={refreshDesk} disabled={busy}/></PanelTitle>
          {all.flatMap(r=>r.franchises.filter(t=>t.claimedByUserId===user.id)).length ?
            all.map(r=>r.franchises.filter(t=>t.claimedByUserId===user.id).map(t=><button className="ad-auction ad-green" key={r.settings.id+t.id} onClick={()=>navigate(r.settings.id)}>{t.name} · {r.settings.name}</button>)) :
            <div className="ad-empty ad-line"><Shield/>No teams yet. When a league invites you to own a team, it appears here.</div>}
        </> : <>
          <PanelTitle title={draftTab?"PSL drafts":"Auctions"} count={listed.length}>
            <a className="ad-btn" href="/practice">Solo practice</a>
            <TabRefresh label={draftTab?"My drafts":"My auctions"} reload={refreshDesk} disabled={busy}/>
            {multiRoomEnabled && <button className={"ad-btn"+(draftTab?" ad-go":"")} onClick={()=>{setPreset(false);setDirectDraft(true);show("create")}}><Plus/>Create PSL draft</button>}
            {!draftTab && <button className="ad-btn ad-go" onClick={()=>navigate("create")}><Plus/>Create auction</button>}
          </PanelTitle>
          {draftTab && <section className="ad-green ad-banner ad-line">
            <img className="ad-psl" src="/hammerdown/psl.png" alt="PSL"/>
            <div className="ad-grow"><small>SHARED DRAFT · HBL PSL</small><h2>18 rounds, one pick at a time</h2>
            <p>{multiRoomEnabled?"Choose teams and share their private invitations. Spectators join with a separate read-only link.":"Shared drafts require multi-room Supabase setup. Solo practice is available on this device."}</p></div>
            <Stack items={teams}/>
          </section>}
          {!listed.length&&<p className="ad-empty">{draftTab?"No shared PSL drafts yet.":"No auctions yet. Create your first auction above."}</p>}
          {scoped && !draftTab && <a className="ad-btn ad-back" href="/admin?legacy=1">Open original auction dashboard <ArrowRight/></a>}
          {listed.map(h=><AuctionCard key={h.id} room={h} open={()=>all.some(r=>r.settings.id===h.id)?navigate(h.id):visitRoom(h.id)}/>)}
        </>}
      </>}
    {popup && <>
      {(popup.kind==="create"||popup.kind==="edit") && <EditAuction direct={!selected&&directDraft} busy={busy} ipl={selected?(isInternational(selected.settings)?"international":isIPL(selected.settings)):preset} room={selected} save={edit} remove={selected?()=>show("delete"):undefined}/>}
      {popup.kind==="delete" && selected && <ModalBox title={room.settings.draft?"Delete draft":"Delete auction"}><p>{active&&running?"Finish the live room before deleting it.":active?"Delete “"+room.settings.name+"” for everyone? This clears the player list, results and room setup. Team accounts will be kept.":"Delete “"+room.settings.name+"” and its setup from this browser?"}</p>
        <Actions label={room.settings.draft?"Delete draft":"Delete auction"} disabled={busy||(active&&(running||!app.isCloudConnected))} onSave={async()=>{
 if(active){
 const blank=newDraft(room.settings,"No active auction","");
 blank.settings.deleted=true;
 blank.franchises=blank.franchises.map(f=>{const prev=room.franchises.find(t=>t.id===f.id);return {...f,isClaimed:prev?.isClaimed,ownerName:prev?.ownerName||"",claimedByUserId:prev?.claimedByUserId}});
 if(!await app.deleteSharedAuction(blank))return notice("Could not delete this auction. Refresh and try again.");
 }
 if(await write(undefined,room.settings.id))navigate(room.settings.draft?"drafts":"")
 }}/></ModalBox>}
      {popup.kind==="activate" && <ModalBox title="Use the shared room">
        <p>{running?"Finish the live auction before switching rooms.":"This makes "+room.settings.name+" the shared auction. The current setup will be saved as a draft in this browser. Franchise accounts stay with their teams."}</p>
        <Actions label="Use this auction" disabled={busy||running} onSave={publish}/>
      </ModalBox>}
      <TeamDialogs key={"team"+popup.kind} popup={popup}/>
      <RulesDialog key={"rules"+popup.kind} popup={popup}/>
      <PoolDialog key={"pool"+popup.kind} popup={popup}/>
      <RosterDialog key={"squad"+popup.kind} popup={popup}/>
    </>}
    {!popup && feedback && <button className="ad-toast" role="alert" onClick={()=>notice("")}>{feedback} ×</button>}
    </DeskContext.Provider>
  </Header>;
}
