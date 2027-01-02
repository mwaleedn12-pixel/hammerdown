"use client";
import {StepBack,useTabTrail,previousPage} from "@/components/StepBack";

import { useEffect, useMemo, useState, type ReactNode } from "react";

import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { useMotionPreference, usePreference } from "@/components/HammerdownFrame";
import { useAuction, type AuctionSetup } from "@/context/AuctionContext";
import type { AdminUser, Franchise } from "@/types/auction";
import { type Defaults, baseline, platformCatalogue, ruleDefaults, SUPPORT, visibleInAuction } from "@/lib/platform";
import { trackAuctions } from "./Overview";
import { DEFAULT_ROOM_ID, scoped, multiRoomEnabled, getSupabase, visitRoom } from "@/lib/supabase";
import dynamic from "next/dynamic";
import { platformRequest, type PlatformData } from "./platformRequest";
import { useDesk, DeskContext, drafts, invalidSetup, newDraft, rebalance, stamp, tabs, type Popup, type Tab } from "./model";
import { Actions, Badge, ModalBox } from "./ui";
import { TradeOptions } from "./TradeWindows";
import { tradeRules, validTradeRules, type TradeRules } from "@/lib/tradeRules";
import { AuctionDesk, TeamDialogs } from "./Teams";
import { RulesDialog } from "./Rules";
import {applyHistory} from "./History";
import { worldOptions } from "@/lib/worldCatalogue";
import { PoolDialog } from "./Players";
import { RosterDialog } from "./Rosters";
import { competitionMode } from "@/lib/stadiumSurface";
import "./admin.css";
import "./competition.css";
import CompetitionHome from "./CompetitionHome";
import {CompetitionWizard,type Creation} from "./CompetitionWizard";
const LocalGame=dynamic(()=>import("../practice/Practice").then(m=>m.Practice),{ssr:false});
import "./desk-refresh.css";

import { PauseRequests } from "@/components/PauseRequests";
import { DeskLoading, PanelRecovery } from "@/components/PanelRecovery";
import { iplHistoryFor } from "@/data/ipl";
import { hostedSummary, hostedCard, type CardSummary, type HostedSummary } from "./AuctionCard";

import {AccountBar} from "@/components/AccountBar";
import {SurfaceMotion} from "@/components/SurfaceMotion";

function Header({children,mode}:{children:ReactNode;mode:string}){
 const [bright]=usePreference("hammerdown.bright",false);
 const {moving}=useMotionPreference();
 return <div className="hd ad" data-mode={mode} data-theme={bright?"bright":"dark"} data-motion={moving?"on":"off"}>
 <SurfaceMotion/><AccountBar/><main className="ad-main">{children}</main></div>
}

function EditAuction({room,save,remove,busy}:{busy:boolean;room:AuctionSetup;save:(name:string,start:string,rules:TradeRules,seconds:number,snake:boolean)=>void;remove:()=>void}){
  const draft=room.settings.draft;
  const [seconds,clock]=useState(draft?.seconds??30);
  const [snake,reverse]=useState(draft?.snake??true);
  const [name,setName]=useState(room.settings.name);
  const {locked}=useDesk();
  const [rules,setRules]=useState(()=>tradeRules(room.settings));
  const last=room?.settings.scheduledStartTime;
  const local=last && Number.isFinite(Date.parse(last)) ? new Date(Date.parse(last)+5*3600000).toISOString() : "";
  const [date,setDate]=useState(local.slice(0,10));
  const [time,setTime]=useState(local.slice(11,16));
  const start=date && time ? date+"T"+time+":00+05:00" : "";
  return <ModalBox title={draft?"Edit PSL draft":"Edit auction"}>
    {!locked && <>
      {draft && <div className="ad-mini">
        <strong>18 rounds · No bidding</strong>
        <p>Three Platinum, three Diamond, three Gold, five Silver, two Emerging and two Supplementary picks per team. The draw sets the first round.</p>
        <label className="ad-field">Pick timer<select value={seconds} onChange={e=>clock(Number(e.target.value))}>{[15,30,45,60,90].map(n=><option key={n} value={n}>{n} seconds</option>)}</select></label>
        <label className="ad-line"><input type="checkbox" checked={snake} onChange={e=>reverse(e.target.checked)}/> Reverse order each round (snake)</label>
      </div>}
    </>}
    <label className="ad-field">{draft?"Draft":"Auction"} name<input data-focus maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label>

    <strong>{draft?"Draft":"Auction"} start <Badge>Required</Badge></strong>
    <div className="ad-line ad-date">
      <label className="ad-field">Date<input type="date" required value={date} onChange={e=>setDate(e.target.value)}/></label>
      <label className="ad-field">Time<input type="time" required value={time} onChange={e=>setTime(e.target.value)}/></label>
      {(date||time) && <button className="ad-btn" onClick={()=>{setDate("");setTime("")}}>Clear</button>}
    </div>
    <small>{start?stamp(start):"You can change this later."} <Badge>Asia/Karachi</Badge></small>
    {!draft && !room?.settings.draft && <TradeOptions rules={rules} set={setRules} locked={!!room && locked}/>}
    <Actions label={busy?"Saving…":"Save changes"} disabled={busy || (!draft && !validTradeRules(rules)) || name.trim().length<3 || !start || !Number.isFinite(Date.parse(start))} onSave={()=>save(name.trim(),start,rules,seconds,snake)}>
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
  const [solo,startSolo]=useState<{room:AuctionSetup;mine:string}>();
  const [saved,setSaved]=useState<AuctionSetup[]>([]);
  const [hosted,setHosted]=useState<CardSummary[]>([]);
  async function listHosted(){
    if(!multiRoomEnabled)return;
    const {data,error}=await getSupabase()!.from("hd_rooms").select(hostedSummary).eq("host_id",user.id).returns<HostedSummary[]>();
    if(error){notice(error.message);return}
    setHosted(data.filter(row=>row.deleted!=="true").map(hostedCard));
  }
  const [screen,setScreen]=useState(()=>typeof location==="undefined"?"":location.hash.slice(1));
  const [popup,setPopup]=useState<Popup|null>(null);
  const [tab,setTab]=useState<Tab>(()=>typeof window==="undefined"?"Teams":tabs.find(t=>t===sessionStorage.getItem(user.id+":"+location.hash))||"Teams");
  const [feedback,notice]=useState("");
  const [next,setNext]=useState<"room"|"owner"|"viewer">("room");
  const [invites,setInvites]=useState<Record<string,string>>({});
  const [busy,setBusy]=useState(false);
  const shared:AuctionSetup={settings:app.settings, franchises:app.franchises, players:app.players, tradeOffers:app.tradeOffers};
  const ownsShared=!multiRoomEnabled || (scoped && hosted.some(h=>h.id===shared.settings.id))
    || (!scoped && shared.settings.id!=="psl-12-default" && (user.email?.toLowerCase()===SUPPORT ||
      (typeof window!=="undefined" && new URLSearchParams(location.search).get("legacy")==="1")));
  const all=app.role==="admin" ? [...(shared.settings.deleted||!ownsShared?[]:[shared]),...saved.filter(r=>(!ownsShared||r.settings.id!==shared.settings.id) && !hosted.some(h=>h.id===r.settings.id))] : saved;
  const listing:CardSummary[]=[...hosted.filter(h=>h.id!==DEFAULT_ROOM_ID),...all.map(r=>({...r.settings,
    status:r===shared?app.auctionStatus:"Draft",franchises:r.franchises,shared:r===shared&&scoped,started:!!r.settings.tournament,playerCount:r.players.length,
    activity:{at:(r===shared?app.eventLogs?.[0]?.timestamp:0)||r.settings.createdAt||0,description:(r===shared?app.eventLogs?.[0]?.description:"")||"Room created"}}))];
  const creating=["create","create-draft","create-auction"].includes(screen);
  const selected=all.find(r=>r.settings.id===screen);
  const room=selected || shared;
  const active=room.settings.id===shared.settings.id;
  const running=["Live","Paused"].includes(app.auctionStatus);
  const locked=active && !["Draft","Configuration","Ready"].includes(app.auctionStatus);
  const close=()=>{setPopup(null);notice("")};
  const show=(kind:Popup["kind"],opts={})=>{notice("");setPopup({kind,...opts})};
  useEffect(()=>{
    const sync=()=>{startSolo(undefined);setPopup(null);setScreen(location.hash.slice(1));const last=sessionStorage.getItem(user.id+":"+location.hash);setTab(tabs.find(t=>t===last)||"Teams");notice("")};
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
    if(id===screen){close();return}
    window.history.pushState({hdInternal:true},"",id?"#"+id:"/admin");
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
  const duplicate=(name:string)=>listing.some(r=>r.id!==selected?.settings.id&&r.name.toLowerCase()===name.toLowerCase());
  const edit=async(name:string,scheduledStartTime:string,windows:TradeRules,seconds:number,snake:boolean)=>{
    if(duplicate(name))return notice("Choose a different room name.");
    const s=room.settings;
    return save({settings:{...s,name,scheduledStartTime,...(s.draft?
      {draft:locked?s.draft:{...s.draft,seconds,snake}}:{...windows,allowTradesBeforeAuction:locked?s.allowTradesBeforeAuction:windows.allowTradesBeforeAuction})}});
  };
  const create=async(options:Creation)=>{
    try{await createRoom(options)}catch(e){setBusy(false);notice(e instanceof Error?e.message:"Unable to save. Refresh your rooms before trying again.")}
  };
  const createRoom=async({name,start:scheduledStartTime,pool,preset,rules:windows,retain,draft:format,ids,purse,visibility,mine,aiOwners,aiStyles}:Creation)=>{
    if(busy)return;
    if(!mine&&duplicate(name))return notice("Choose a different room name.");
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
    if(!format){
      const totalPursePerTeam=Math.round(purse*1e7);
      Object.assign(settings,{totalPursePerTeam,maxQualifyingPurse:totalPursePerTeam+(settings.directSigningBonus??0),
        allowRetentions:retain,maxRetentions:retain?settings.maxRetentions||7:0});
    }
    Object.assign(settings,{aiOwners,aiStyles,botBiddingEnabled:Object.keys(aiOwners).length>0});
    seed.franchises=seed.franchises.filter(f=>ids.includes(f.id));
    const players=applyHistory(pool,settings,seed.franchises);
    const draft=rebalance({...seed,franchises:[]},{...seed,settings,players});
    const error=invalidSetup(draft);
    if(error)return notice(error);
    if(mine)return startSolo({room:draft,mine});
    if(multiRoomEnabled){
      setBusy(true);
      const {error:problem}=await getSupabase()!.rpc("hd_create",{p_state:{...draft,auctionStatus:"Ready",
        currentPlayerIndex:-1,currentBids:[],eventLogs:[],franchiseStatuses:{},messages:[],watchlists:[],
        rtmState:null,announcementOverlay:null,isTimerRunning:false,timerExpiresAt:null,timer:settings.defaultTimerSeconds,rulePreset:settings.rulePreset}});
      if(problem){setBusy(false);return notice(problem.message)}
      if(visibility!=="private"){
        const {error}=await getSupabase()!.rpc("hd_visibility",{r:draft.settings.id,visibility});
        if(error){
          await listHosted();setBusy(false);navigate("rooms");
          notice("Room created. Check Room directory in setup to publish it. "+error.message);return;
        }
      }
      void trackAuctions([draft.settings.id]);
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
  const changeTab=useTabTrail(tab,(t:Tab)=>{
    sessionStorage.setItem(user.id+":"+location.hash,t);
    setTab(t);
    requestAnimationFrame(()=>document.getElementById("ad-tabs")?.scrollIntoView({block:"start"}));
  },solo?"practice":screen);
  const setInvite=(team:string,url:string)=>setInvites(old=>({...old,[team]:url}));
  const liveId = active && running ? app.currentPlayer?.id : undefined;
  const visiblePlayers = useMemo(() => {
    const hidden = new Set(defaults.hidden);
    return room.players.filter(p => visibleInAuction(p, liveId)
      && (p.status !== "upcoming" || !hidden.has(p.id)));
  }, [room.players, liveId, defaults.hidden]);
  const deskRoom = {...room, players:visiblePlayers};
  if(solo)return <LocalGame initial={solo} leave={()=>{startSolo(undefined);navigate()}}/>;
  return <Header mode={selected?competitionMode(room.settings,tab):"hub"}>
    <DeskContext.Provider value={{room:deskRoom,catalogue,iplCatalogue,defaults,active,locked,show,close,save,changeTab,notice,feedback,invites,setInvite,activate,reload:selected?refreshDesk:undefined}}>
    {!room.settings.draft&&<PauseRequests/>}
    {app.roomIssue && <p className="ad-note" role="status">{app.roomIssue} <button onClick={()=>location.reload()}>Retry</button></p>}
    {platformIssue && <p className="ad-note" role="status">{platformIssue} <button onClick={()=>retry(a=>a+1)}>Retry</button></p>}
    {!creating&&<StepBack className="desk-previous" disabled={busy} fallback={screen?"/admin":"/#home"}/>}
    {screen==="platform" && user.email.trim().toLowerCase()===SUPPORT ? (
      platform?.elevated ? <PanelRecovery><Platform data={platform} update={setPlatform}/></PanelRecovery> :
      <section className="ad-empty" role="status"><h1>Super Admin</h1>
        {platformIssue ? "Use Retry above to reconnect." : platform ? "Access could not be verified." : "Verifying access…"}</section>
    ) :
    creating&&!platform&&!platformIssue ? <DeskLoading label="Loading league settings…"/> : creating ? <CompetitionWizard key={screen} entry={screen} create={create} busy={busy} exit={()=>previousPage("/admin")}/> :
    selected ? <PanelRecovery key={screen}><AuctionDesk tab={tab}/></PanelRecovery> :
      <CompetitionHome user={user.name} superAdmin={user.email.trim().toLowerCase()===SUPPORT}
        screen={screen} listing={listing} navigate={navigate} busy={busy} refresh={refreshDesk}
        open={id=>all.some(r=>r.settings.id===id)?navigate(id):visitRoom(id)}/>}
    {popup && <>
      {popup.kind==="edit" && selected && <EditAuction busy={busy} room={selected} save={edit} remove={()=>show("delete")}/>}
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
    {!creating && !popup && feedback && <button className="ad-toast" role="alert" onClick={()=>notice("")}>{feedback} ×</button>}
    </DeskContext.Provider>
  </Header>;
}
