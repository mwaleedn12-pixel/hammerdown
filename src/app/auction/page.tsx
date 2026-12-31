"use client";
import {StepBack} from "@/components/StepBack";


import {rememberRoom} from "@/components/ContinuePlay";
import { LiveCountdown } from "@/components/LiveCountdown";
import { playerColors } from "@/components/PlayerIdentity";
import { useEffect, useMemo, useRef, useState } from "react";
import { visibleInAuction } from "@/lib/playerVisibility";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  Gavel,
  LayoutGrid,
  ChevronRight,
  Timer,
  Shield,
  Users,
  BookOpen,
  FileSignature,
  ArrowLeftRight,
  Trophy,
  UserRound,
  Target,
} from "lucide-react";
import { useAuction } from "@/context/AuctionContext";
import {
  useMotionPreference,
  usePreference,
} from "@/components/HammerdownFrame";
import {
  DeskContext,
  code,
  colors,
  money,
  roster,
  signed,
  stamp,
  teamName,
  type Popup,
} from "../admin/model";
import { Badge, Crest, PanelTitle, Photo } from "../admin/ui";
import { Rules, RulesDialog } from "../admin/Rules";
import { Standings } from "./Standings";
import { DownloadMenu, Rosters, RosterDialog, Trades } from "../admin/Rosters";
import { FieldMap } from "./FieldMap";
import { PlayerList, Room } from "./Room";
import { SaleAudio } from "@/components/AuctionAnnouncementOverlay";
import { RtmModal, RtmStatus } from "@/components/RtmModal";
import { AccountBar } from "@/components/AccountBar";
import { SurfaceMotion } from "@/components/SurfaceMotion";
import { PauseRequests } from "@/components/PauseRequests";
import { OwnerNotifications } from "@/components/OwnerNotifications";
import { DeskLoading, PanelRecovery } from "@/components/PanelRecovery";

import type { Franchise } from "@/types/auction";
import "../admin/admin.css";
import { competitionMode, stadiumSurface } from "@/lib/stadiumSurface";
import "./room.css";
import "../admin/desk-refresh.css";
import { currency, leagueLogo, isInternational } from "@/data/ipl";
import { ViewerEntry } from "./ViewerEntry";
import { OwnerDashboard } from "./OwnerDashboard";
import { DEFAULT_ROOM_ID, scoped } from "@/lib/supabase";
import { matchesViewerLink } from "@/lib/viewer";
import { hasCompleteSquad, leagueMoney, roleList } from "../admin/model";

const DraftHeader=dynamic(()=>import("./DraftHeader"));
const DraftPanel=dynamic(()=>import("./DraftPanels"));
const DraftRoom=dynamic(()=>import("./DraftRoom"),{loading:()=> <DeskLoading label="Loading draft board…"/>});
const DraftClock=dynamic(()=>import("./DraftRoom").then(m=>m.DraftClock),{ssr:false});
const Strategy=dynamic(()=>import("./AuctionTools").then(m=>m.Strategy));
const Replay=dynamic(()=>import("./AuctionTools").then(m=>m.Replay));
const Tournament=dynamic(()=>import("./Tournament"),{loading:()=> <DeskLoading label="Loading tournament…"/>});
const tabIcons: Record<string, typeof Shield> = {
  wishlist:Target,
  tournament:Trophy,
  room: Gavel,
  squad: Shield,
  xi: Target,
  players: Users,
  rules: BookOpen,
  signings: FileSignature,
  trades: ArrowLeftRight,
  teams: UserRound,
  results: Trophy,
};
const tabs = {
  room: "Auction room",
  squad: "My squad",
  xi: "Playing XI",
  players: "Players",
  wishlist: "Wishlist",
  rules: "Rules",
  signings: "Pre-auction signings",
  trades: "Trades",
  teams: "Teams",
  results: "Results",
  tournament:"Tournament",
};
export default function Auction() {
  const app = useAuction();
  const {
    settings,
    players: rawPlayers,
    franchises,
    tradeOffers,
    activeFranchise: mine,
    auctionStatus,
    role,
    authReady,
  } = app;
  const money = leagueMoney(settings);
  const liveId=["Live","Paused"].includes(auctionStatus) ? app.currentPlayer?.id : undefined;
  const players=useMemo(()=>rawPlayers.filter(p=>visibleInAuction(p,liveId)),[rawPlayers,liveId]);
  const room = useMemo(()=>({ settings, players, franchises, tradeOffers }),[settings, players, franchises, tradeOffers]);
  const totals = useMemo(() => ({
    squad: mine ? roster(players, mine).length : franchises.length,
    signings: players.filter(signed).length,
    results: players.filter(p=>p.status==="sold").length,
    complete: role!=="admin" || hasCompleteSquad({settings,players,franchises}),
  }), [players, mine?.id, franchises, role, settings.minSquadSize]);
  const [requestedTab, setTab] = useState("room"),
    [feedback, notice] = useState("");
  useEffect(()=>{
    if(!feedback.startsWith("Bid confirmed · "))return;
    const id=setTimeout(()=>notice(""),2200);
    return ()=>clearTimeout(id);
  },[feedback]);
  const xiReady = auctionStatus==="Completed" || (!settings.draft && totals.complete);
  const dashboard = !settings.draft && requestedTab === "dashboard" && role === "team_owner" && !!mine;
  const tab = requestedTab==="tournament" && auctionStatus!=="Completed" ? "room" :
    requestedTab==="wishlist" && !mine ? "players" :
    settings.draft && (requestedTab==="signings"||requestedTab==="trades"&&!mine) ? "room" :
    requestedTab === "dashboard" && !dashboard && !settings.draft ? "room" :
    requestedTab==="xi" && !xiReady ? "squad" : requestedTab;
  useEffect(()=>{
    if(authReady&&scoped&&(role==="admin"||role==="team_owner")&&!app.roomUnavailable&&
       (tab==="tournament"||auctionStatus!=="Completed")){
      rememberRoom(DEFAULT_ROOM_ID,tab==="tournament"?"Tournament":settings.draft?"Draft":"Auction");
    }
  },[authReady,role,tab,settings.draft,auctionStatus,app.roomUnavailable]);
  const [popup, setPopup] = useState<Popup | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const [xiRevision,refreshXI]=useState(0);
  const unsavedXI=useRef(false);
  const flushXI=useRef<(() => Promise<boolean>) | null>(null);
  useEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!nav || !active || nav.scrollWidth <= nav.clientWidth) return;
    const room = nav.querySelector<HTMLElement>(".hd-room-tab");
    if (active === room) {
      nav.scrollLeft = 0;
      return;
    }
    nav.scrollLeft += active.getBoundingClientRect().left - nav.getBoundingClientRect().left
      - (nav.clientWidth + (room?.offsetWidth ?? 0) - active.offsetWidth) / 2;
  }, [tab, authReady, role]);
  const { moving } = useMotionPreference();
  const [bright, setBright] = usePreference("hammerdown.bright", false);
  useEffect(() => {
    // Keep the selected auction in copied links and on refresh in a new tab.
    if(scoped && !new URLSearchParams(location.search).has("auction")){
      const url=new URL(location.href);
      url.searchParams.set("auction",DEFAULT_ROOM_ID);
      history.replaceState(history.state,"",url);
    }
    const sync = async () => {
      const key = location.hash.slice(1);
      if (key !== "xi" && unsavedXI.current && flushXI.current) {
        const saved = await flushXI.current();
        if (location.hash.slice(1) !== key) return;
        if (!saved) {
          history.replaceState(history.state, "", "#xi");
          return;
        }
      }
      setTab(key === "dashboard" || Object.hasOwn(tabs, key) ? key : "room");
      window.scrollTo(0,0);
      notice("");
      setPopup(null);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const locked = !["Ready", "Configuration", "Draft"].includes(auctionStatus);
  const close = () => {
    setPopup(null);
    notice("");
  };
  const save = (changes: Partial<typeof room>) => {
    if (role === "admin" && changes.settings) {
      if (!locked) app.updateSettings(changes.settings);
      else if (popup?.kind==="tradeRules") app.updateSettings({
        allowTradesAfterAuction:changes.settings.allowTradesAfterAuction,
        tradeFormats:changes.settings.tradeFormats,
      });
    }
    close();
  };
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if(authReady)return;
    const timer = setTimeout(() => setSlow(true), 6500);
    return () => clearTimeout(timer);
  }, [authReady]);
  if (!authReady)
    return (
      <main className="hd ad ad-empty" data-motion={moving?"on":"off"} data-theme={bright?"bright":"dark"}>
        {slow&&<StepBack/>}
        {slow ? (
          <button className="ad-btn" onClick={() => location.reload()}>
            Slow connection · Retry
          </button>
        ) : (
          <DeskLoading label="Opening the lobby…"/>
        )}
      </main>
    );
  const admin = role === "admin";
  const compact = tab === "room" && !settings.draft;
  if(app.roomUnavailable || settings.deleted){
    return <main className="hd ad stadium" data-motion={moving?"on":"off"} data-theme={bright?"bright":"dark"}>
      <div className="ad-main">
        <section className="ad-panel hd-room-retry">
          <h2>{settings.deleted && !app.roomUnavailable ? "This auction has been removed" : "We couldn’t open this auction"}</h2>
          <p>{app.roomUnavailable ? "Check your connection or reopen the original invitation. We’ll keep trying." : "Open another auction or check the link with your host."}</p>
          <div className="ad-wrap">
            <StepBack/>
            <button className="ad-btn ad-go" onClick={()=>location.reload()}>Try again</button>
            <a className="ad-btn" href={admin ? "/admin?legacy=1" : role==="team_owner"?"/account":"/#home"}>{admin?"Dashboard":role==="team_owner"?"My account":"Back to Hammerdown"}</a>
            {!admin && <a className="ad-btn" href="/join">Use an invitation</a>}
          </div>
        </section>
        {role==="team_owner" && <OwnerDashboard/>}
      </div>
    </main>;
  }
  if (role==="spectator" && (typeof window==="undefined" || !matchesViewerLink(location.href,settings,location.origin)))
    return <ViewerEntry settings={settings} issue={app.roomIssue || undefined}/>;
  const liveRoom = auctionStatus === "Live" || auctionStatus === "Paused";
  const counts: Record<string, string | number> = {
    squad: totals.squad,
    players: players.length,
    rules: "5/5",
    signings: totals.signings,
    trades: tradeOffers.length,
    teams: franchises.length,
    results: totals.results,
  };
  const navigation = (
    <nav ref={navRef} className="ad-tabs" aria-label="Auction room tabs">
      {Object.entries(tabs)
        .filter(([key])=>(key!=="tournament" || auctionStatus==="Completed") &&
          (!settings.draft || !["signings","trades","rules"].includes(key)))
        .filter(([key]) => (key !== "xi" || xiReady)&&(key!=="wishlist"||!!mine))
        .map(([key, label]) => {
          const Icon = tabIcons[key];
          return (
            <button
              key={key}
              className={key === "room" ? "hd-room-tab" : undefined}
              aria-pressed={tab === key}
              onClick={() => (location.hash = key)}
            >
              <Icon />{" "}
              {key==="room" && settings.draft ? "Draft room" : key === "squad" && !mine
                ? "Squads"
                : key === "xi" && !mine
                  ? "Playing XIs"
                  : label}{" "}
              {counts[key] !== undefined && (
                <small className="hd-count">{counts[key]}</small>
              )}
            </button>
          );
        })}
    </nav>
  );
  return (
    <div
      className="hd ad stadium"
      data-room={compact}
      data-mode={competitionMode(settings,tab)}
      style={role==="team_owner"&&mine?stadiumSurface(mine):undefined}
      data-theme={bright ? "bright" : "dark"}
      data-motion={moving ? "on" : "off"}
    >
      <SurfaceMotion />
      {!settings.draft && <SaleAudio/>}
      <DeskContext.Provider
        value={{
          room,
          reload:async()=>{
            if(tab==="xi" && mine && unsavedXI.current)throw Error("Save your XI before refreshing.");
            await app.refreshAuction(tab==="players"||tab==="wishlist");
            if(tab==="xi" && mine && !unsavedXI.current)refreshXI(i=>i+1);
          },
          locked: locked || (role !== "admin" && role !== "team_owner"),
          active: true,
          notice,
          feedback,
          show: (kind, opts) => {
            notice("");
            setPopup({ kind, ...opts });
          },
          close,
          save,
          changeTab: (t) =>
            (location.hash =
              t === "Squads" ? "squad" : t === "Playing XIs" ? "xi" :
              t === "Pre-auction signings" ? "signings" : t.toLowerCase()),
          invites: {},
          setInvite: () => {},
          activate: () => (location.hash = "room"),
        }}
      >
        <main className={compact ? "arena-wide" : "ad-main"}>
          {!compact && (
            <AccountBar room>
              <div className="room-links">
              <StepBack fallback={admin?"/admin":role==="team_owner"&&!dashboard?"#dashboard":"/"}/>
              {dashboard && <a href="#room" className="ad-btn"><Gavel/> Auction room</a>}
              <span className="ad-grow" />
              <span className="hd-indicator" data-lit={auctionStatus === "Live"}>{locked ? auctionStatus : "Lobby"}</span>
              <span className="hd-indicator" data-lit={app.isCloudConnected && !app.roomIssue}>
                {app.roomIssue ? "Local only" : app.isCloudConnected ? "Connected" : "Connecting…"}
              </span>
              {settings.draft && app.latencyMs!=null && app.isCloudConnected && <small>{app.latencyMs} ms</small>}
              {role === "team_owner" && mine && !dashboard && !settings.draft && (
                <a href="#dashboard" className="ad-btn"><LayoutGrid/> Dashboard</a>
              )}
              {admin && (
                <Link href={settings.draft?"/admin#drafts":"/admin"} className="ad-btn"><LayoutGrid/>
                  Dashboard
                </Link>
              )}
              </div>
            </AccountBar>
          )}
          {!compact && app.roomIssue && (
            <p className="ad-note" role="status">
              {app.roomIssue}{" "}
              <button onClick={() => location.reload()}>Retry</button>
            </p>
          )}
          {mine && !compact && !liveRoom && !dashboard && !settings.draft && (
            <section
              className="ad-banner ad-themed ad-wrap hd-owner-banner"
              style={colors(mine)}
            >
              <div className="hd-beams" aria-hidden="true">
                <i />
                <i />
              </div>
              <Crest team={mine} />
              <div className="ad-grow">
                <Badge>Team owner · {mine.ownerName}</Badge>
                <h1>{teamName(mine)}</h1>
                <div className="ad-wrap">
                  <img
                    className="ad-psl"
                    src={leagueLogo(settings)}
                    alt={settings.season}
                  />
                  <strong>{settings.name}</strong>
                  <Badge>{auctionStatus}</Badge>
                </div>
                <small>
                  {stamp(settings.scheduledStartTime)} · {currency(settings)}
                </small>
              </div>
              <a href="#room" className="ad-btn ad-go">
                <Gavel />
                {locked ? "Join the auction" : "Open the lobby"} →
              </a>
            </section>
          )}
          {mine && settings.aiCover && auctionStatus!=="Completed" && <div className="ad-wrap">
            <button className="ad-btn" aria-pressed={app.coverEnabled} onClick={async()=>{
              notice(await app.toggleCover()?"":"Could not change AI cover. Please reconnect and retry.");
            }}>AI cover after 35s offline · {app.coverEnabled?"On":"Off"}</button>
            {compact && feedback.startsWith("Could not change AI") && <small role="alert">{feedback}</small>}
          </div>}
          {settings.draft && <><DraftClock/><DraftHeader tab={tab}/></>}
          {!compact && liveRoom && !settings.draft && <RoomSummary />}
          {!compact && !settings.draft && liveRoom && <RtmStatus/>}
          {!compact && !settings.draft && mine && app.rtmState?.active && <RtmModal />}
          {!compact&&!dashboard&&!settings.draft&&<div className="desk-trail">
            <span>{admin?"Competition hub":mine?"Team dashboard":"Auction"}</span>
            <span> / </span><b>{settings.name||settings.season}</b><span> / </span>{tabs[tab as keyof typeof tabs]}
          </div>}
          {!compact && admin && !settings.draft && <PauseRequests/>}
          {!compact && !settings.draft && <PanelRecovery><OwnerNotifications/></PanelRecovery>}
          <div className={!compact&&!dashboard&&!settings.draft?"desk-split":"desk-flow"}>
          {!compact && !dashboard && !settings.draft && navigation}
          <section key={tab} className="ad-panel">
            <PanelRecovery>
            {tab==="room" && settings.draft ? <DraftRoom/> :
             settings.draft && !["xi","tournament"].includes(tab) ? <DraftPanel tab={tab}/> :
             tab==="tournament" ? <Tournament/> : dashboard && mine ? (
              <OwnerDashboard team={mine}/>
            ) : tab === "results" ? (
              <><Replay key={settings.id}/><Standings /></>
            ) : tab === "players" || tab==="wishlist" ? (
              <PlayerList wishlist={tab==="wishlist"}/>
            ) : tab === "rules" ? (
              <Rules />
            ) : tab === "trades" ? (
              <Trades />
            ) : tab === "signings" ? (
              <Rosters tab="Pre-auction signings" />
            ) : tab === "squad" ? (
              <>{mine&&<Strategy key={settings.id+mine.id} club={mine} players={players} money={money} id={settings.id}/>}<Rosters tab="Squads" /></>
            ) : tab === "xi" ? (
              mine ? (
                <Lineup key={mine.id + settings.id + xiRevision} team={mine} unsaved={unsavedXI} flush={flushXI}/>
              ) : (
                <Rosters tab="Playing XIs" />
              )
            ) : tab === "teams" ? (
              <>
                <PanelTitle
                  title={mine ? "My teams" : "Teams"}
                  count={franchises.length}
                />
                <div className="ad-teams">
                  {franchises.map((f) => (
                    <article
                      key={f.id}
                      className="ad-themed ad-team"
                      style={colors(f)}
                    >
                      <Crest team={f} />
                      <h3>{teamName(f)}</h3>
                      <Badge>
                        {code(f)} · {roster(players, f).length} players
                      </Badge>
                      <strong>{money(f.remainingPurse)}</strong>
                      <small>{f.isClaimed ? f.ownerName : "No owner"}</small>
                      {mine?.id === f.id && (
                        <a className="ad-btn ad-go" href="#squad">
                          My squad →
                        </a>
                      )}
                    </article>
                  ))}
                </div>
              </>
            ) : (
              <Room
                navigation={navigation}
                bright={bright}
                onTheme={() => setBright(!bright)}
              />
            )}
            </PanelRecovery>
          </section>
          </div>
          {popup?.kind === "lock" && admin && !locked ? (
            <RulesDialog popup={popup} />
          ) : (
            popup && <RosterDialog popup={popup} />
          )}
          {feedback && !popup && !compact && (
            <button role="alert" className="ad-toast" onClick={close}>
              {feedback} ×
            </button>
          )}
        </main>
      </DeskContext.Provider>
    </div>
  );
}

function RoomSummary() {
  const app=useAuction();
  const { auctionStatus, currentPlayer, highestBid, isTimerRunning, activeFranchise, settings, rtmState } = app;
  const player = currentPlayer && ["live", "upcoming"].includes(currentPlayer.status) ? currentPlayer : null;
  const bid = player && highestBid?.playerId === player.id ? highestBid : null;
  const paused = auctionStatus === "Paused";
  const money = leagueMoney(settings);
  const state = paused ? "Paused" : rtmState?.active ? "Right to match" : player && !isTimerRunning ? "Bidding closed" : "Live";
  return (
    <a className="hd-room-summary" href="#room" title="Return to the auction room" style={activeFranchise && colors(activeFranchise)}>
      {player ? <Photo p={player}/> : activeFranchise ? <Crest team={activeFranchise}/> : <Gavel/>}
      <div>
        <small><i data-live={!paused}/>{state} · {activeFranchise ? code(activeFranchise) : settings.name}</small>
        <strong>{player?.name || "Waiting for the next player"}</strong>
      </div>
      {player && <div>
        <small>{bid ? bid.franchiseName : "Base price"}</small>
        <strong>{money(bid?.amount ?? player.basePrice)}</strong>
      </div>}
      {player && isTimerRunning && !paused && <LiveCountdown app={app}>{timer=><b data-urgent={timer <= 5}><Timer size={16}/>{timer}s</b>}</LiveCountdown>}
      <span><span>Auction room</span><ChevronRight size={18}/></span>
    </a>
  );
}

function Lineup({ team,unsaved,flush }: {
  team: Franchise;
  unsaved: React.MutableRefObject<boolean>;
  flush: React.MutableRefObject<(() => Promise<boolean>) | null>;
}) {
  const { players, ownerAction, settings } = useAuction();
  const pool = useMemo(()=>roster(players, team),[players, team.id]);
  const byId = useMemo(()=>new Map(pool.map((p) => [p.id, p])),[pool]);
  const [slots, setSlots] = useState(() =>
    Array.from(
      { length: 11 },
      (_, i) => (team.xiSlots ?? team.playingXI)?.[i] || "",
    ),
  );
  const ids = slots.map((id) => (byId.has(id) ? id : ""));
  const [target, setTarget] = useState<number | null>(null);
  const [ground,setGround]=useState(false);
  const [captain, c] = useState(team.captainId),
    [vice, v] = useState(team.viceCaptainId);
  const [message, note] = useState("");
  const [saving, wait] = useState(false);
  const signature = JSON.stringify([slots, captain, vice]);
  const [saved, setSaved] = useState(signature);
  const dirty = signature !== saved;
  const pending = useRef<Promise<boolean> | null>(null);
  const chosen = ids.filter(Boolean).map((id) => byId.get(id)!);
  const bench = pool.filter((p) => !ids.includes(p.id));
  const selected = target === null ? undefined : byId.get(ids[target]);
  const remove = (id: string) => {
    setSlots(ids.map(x => x === id ? "" : x));
    if (captain === id) c(undefined);
    if (vice === id) v(undefined);
    setTarget(null);
    note("");
  };
  const place = (id: string, index: number) => {
    if (saving || index < 0 || index > 10 || !byId.has(id)) return;
    const next = ids.slice(),
      previous = next.indexOf(id);
    if (previous >= 0) next[previous] = next[index];
    else if (next[index]) {
      if (!ground) return;
      if (next[index] === captain) c(undefined);
      if (next[index] === vice) v(undefined);
    }
    next[index] = id;
    if(next.every(Boolean) && !next.some(key=>byId.get(key)?.primaryRole==="Wicketkeeper")){
      note("Choose a wicketkeeper to complete your XI.");
      return;
    }
    setSlots(next);
    setTarget(null);
    note("");
  };
  const drag = (e: React.DragEvent, id: string) =>
    e.dataTransfer.setData("text/plain", id);
  const persist = async () => {
    if(chosen.length===11 && !chosen.some(p=>p.primaryRole==="Wicketkeeper")){
      note("Choose a wicketkeeper to complete your XI.");
      return false;
    }
    wait(true);
    try {
      const error = await ownerAction({
        op: "lineup",
        slots: ids,
        captain: captain && ids.includes(captain) ? captain : undefined,
        vice: vice && ids.includes(vice) ? vice : undefined,
      });
      if (error) { note(error); return false; }
      setSaved(signature);
      note("Saved at " + new Date().toLocaleTimeString());
      return true;
    } catch {
      note("Could not save your XI. Check your connection and try again.");
      return false;
    } finally {
      wait(false);
    }
  };
  function save() {
    if (!pending.current) pending.current = persist().finally(() => { pending.current = null; });
    return pending.current;
  }
  useEffect(() => {
    flush.current = save;
    unsaved.current = saving || dirty;
    return () => { flush.current = null; unsaved.current = false; };
  });
  // Bid updates change the context frequently. Only edits restart this delay.
  useEffect(() => {
    if (!dirty || saving || message) return;
    const timer = setTimeout(() => void flush.current?.(), 1100);
    return () => clearTimeout(timer);
  }, [signature, dirty, saving, message, flush]);
  useEffect(() => {
    if (!dirty && !saving) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty,saving]);
  return (
    <>
      <PanelTitle title="Playing XI" count={chosen.length}>
        <div className="ad-switch" role="group" aria-label="Playing XI view">
          <button aria-pressed={!ground} onClick={()=>{setGround(false);setTarget(null)}}>Batting order</button>
          <button aria-pressed={ground} onClick={()=>{setGround(true);setTarget(null)}}>Ground view</button>
        </div>
      </PanelTitle>
      <fieldset className="hd-xi-board" disabled={saving} aria-busy={saving}>
        <section className="ad-themed ad-sign" style={colors(team)}>
          <div className="ad-line">
            <Crest team={team} />
            <div>
              <h3>{teamName(team)}</h3>
              <small>{ground?"GROUND VIEW":"BATTING ORDER"}</small>
            </div>
          </div>
          <div className="ad-wrap">
            <Badge>Players {chosen.length}/11</Badge>
            {!isInternational(settings) && <Badge>
              Overseas {chosen.filter((p) => p.isOverseas).length}/{settings.maxOverseasPlayingXI ?? 4}
            </Badge>}
            <Badge>
              Keepers{" "}
              {chosen.filter((p) => p.primaryRole === "Wicketkeeper").length}
            </Badge>
            <Badge>Uncapped {chosen.filter((p) => p.isUncapped).length}</Badge>
            <Badge>
              Captain ·{" "}
              {chosen.find((p) => p.id === captain)?.name || "Unassigned"}
            </Badge>
            <Badge>
              Vice · {chosen.find((p) => p.id === vice)?.name || "Unassigned"}
            </Badge>
          </div>
          {ground ? <>
            <FieldMap key={settings.id+"."+team.id} players={chosen} scope={settings.id+"."+team.id} captain={captain} vice={vice}
              selected={selected?.id} select={id=>setTarget(id?ids.indexOf(id):null)}
              add={id=>{
                if(saving || !id || !byId.has(id) || ids.includes(id) || !ids.includes(""))return false;
                place(id,ids.indexOf(""));
                return true;
              }}/>
            <div className="hd-field-actions ad-wrap">
              <div className="ad-grow" role="status">
                <strong>{selected?.name ?? "Field placement"}</strong>
                <small>Drag a fielder or select one and tap the grass. Batting order stays the same.</small>
                <small>Field placement is saved on this device.</small>
              </div>
              {selected && <>
                <button className="ad-btn" aria-label="Captain" aria-pressed={captain===selected.id}
                  onClick={()=>{c(captain===selected.id?undefined:selected.id);if(vice===selected.id)v(undefined);note("")}}>C</button>
                <button className="ad-btn" aria-label="Vice-captain" aria-pressed={vice===selected.id}
                  onClick={()=>{v(vice===selected.id?undefined:selected.id);if(captain===selected.id)c(undefined);note("")}}>VC</button>
                <button className="ad-btn" onClick={()=>remove(selected.id)}>Remove</button>
              </>}
            </div>
          </> : ids.map((id, i) => {
            const p = byId.get(id);
            return (
              <div
                key={i}
                className={
                  "ad-row ad-wrap hd-slot" +
                  (p ? " hd-sweep hd-player-card" : " vacant")
                }
                style={p && playerColors(p)}
                draggable={!!p}
                onDragStart={(e) => drag(e, id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const dropped = e.dataTransfer.getData("text/plain");
                  if (byId.has(dropped)) place(dropped, i);
                }}
              >
                <b className="hd-rank">{i + 1}</b>
                {p ? (
                  <>
                    <Photo p={p} />
                    <strong className="ad-grow">
                      {p.name} {!isInternational(settings) && p.isOverseas ? "✈" : p.isUncapped ? "✳" : ""}
                      <small>{p.primaryRole}</small>
                    </strong>
                    <button
                      aria-label={"Captain · " + p.name}
                      aria-pressed={captain === id}
                      onClick={() => {
                        c(captain === id ? undefined : id);
                        if (vice === id) v(undefined);
                        note("");
                      }}
                    >
                      C
                    </button>
                    <button
                      aria-label={"Vice-captain · " + p.name}
                      aria-pressed={vice === id}
                      onClick={() => {
                        v(vice === id ? undefined : id);
                        if (captain === id) c(undefined);
                        note("");
                      }}
                    >
                      VC
                    </button>
                    <button
                      disabled={!i}
                      onClick={() => place(id, i - 1)}
                      aria-label="Move up"
                    >
                      ↑
                    </button>
                    <button
                      disabled={i === 10}
                      onClick={() => place(id, i + 1)}
                      aria-label="Move down"
                    >
                      ↓
                    </button>
                    <button
                      aria-label={"Remove " + p.name}
                      onClick={() => remove(id)}
                    >
                      ×
                    </button>
                  </>
                ) : (
                  <button
                    className="ad-grow"
                    aria-pressed={target === i}
                    onClick={() => setTarget(target === i ? null : i)}
                  >
                    {target === i
                      ? "Choose from your squad"
                      : "Add at position " + (i + 1)}
                  </button>
                )}
              </div>
            );
          })}
        </section>
        <section className="ad-inset">
          <div className="ad-wrap">
            <h3 className="ad-grow">Squad</h3>
            <small>{bench.length} available</small>
          </div>
          {roleList.map((role) => {
            const group = bench.filter((p) => p.primaryRole === role);
            return (
              group.length > 0 && (
                <div key={role}>
                  <h4>
                    {role} <Badge>{group.length}</Badge>
                  </h4>
                  {group.map((p) => (
                    <div
                      className="ad-row ad-line hd-player-card hd-sweep hd-bench"
                      style={playerColors(p)}
                      key={p.id}
                      draggable
                      onDragStart={(e) => drag(e, p.id)}
                    >
                      <Photo p={p} />
                      <strong className="ad-grow">{p.name}</strong>
                      {!(ground && selected && chosen.length===11) && <button
                        className="ad-btn"
                        disabled={chosen.length === 11}
                        onClick={() => place(p.id, ground ? ids.indexOf("") : target ?? ids.indexOf(""))}
                      >
                        {"+ Add" + (!ground && target !== null ? " at " + (target + 1) : "")}
                      </button>}
                      {ground && selected && <button type="button" className="ad-btn" aria-label={"Replace "+selected.name+" with "+p.name}
                        onClick={()=>place(p.id,target!)}>Replace</button>}
                    </div>
                  ))}
                </div>
              )
            );
          })}
          {!bench.length && <p>No unselected players.</p>}
        </section>
      </fieldset>
      <div className="hd-save-line ad-inset ad-wrap">
        <span role="status" className="ad-grow">
          {saving ? "Saving your XI…" : message || (dirty ? "Saving shortly…" : "Changes save automatically. Drag players to reorder.")}
        </span>
        {dirty && message && !saving && <button className="ad-btn" onClick={()=>{
          const [order,lead,deputy]=JSON.parse(saved);
          setSlots(order); c(lead ?? undefined); v(deputy ?? undefined); setTarget(null); note("");
        }}>Discard edits</button>}
        <button
          className="ad-btn"
          disabled={saving}
          onClick={() => {
            setSlots(Array(11).fill(""));
            setTarget(null);
            c(undefined);
            v(undefined);
            note("");
          }}
        >
          Clear
        </button>
        <DownloadMenu
          team={{ ...team, captainId: captain, viceCaptainId: vice }}
          pool={chosen}
          section="Playing XI"
        />
        <button className="ad-btn ad-go" disabled={saving} onClick={save}>
          {saving ? "Saving…" : dirty && message ? "Retry save" : "Save XI"}
        </button>
      </div>
    </>
  );
}
