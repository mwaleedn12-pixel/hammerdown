import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BellRing, Check, Heart, X } from "lucide-react";
import { useAuction } from "@/context/AuctionContext";
import { dealIds } from "@/app/admin/DealPlayers";
import { leagueMoney, teamName } from "@/app/admin/model";
import { Crest } from "@/app/admin/ui";
import { getNextMinimumIncrement } from "@/lib/rules";
import { dealMode, formats, tradeRules } from "@/lib/tradeRules";
import { ownerDecisions } from "./PauseRequests";

type Notice = ReturnType<typeof ownerDecisions>[number] & {
  kind?: "wishlist" | "outbid" | "result" | "next";
  detail?: string;
};

function nextNotice(app: ReturnType<typeof useAuction>, team: string): Notice | undefined {
  const { auctionStatus, currentPlayer, settings, watchlists = [], players } = app;
  if (auctionStatus !== "Live" || !currentPlayer || settings.autoOpenNext === false) return;
  const nextId = settings.openingQueue?.[0];
  if (!nextId || nextId === currentPlayer.id) return;
  const plan = watchlists.find(w => w.franchiseId === team && w.playerId === nextId);
  if (!plan) return;
  const next = players.find(p => p.id === nextId && p.status === "upcoming");
  if (!next) return;
  return {
    id: ["next", currentPlayer.id, settings.openedAt, nextId].join("-"),
    kind: "next", time: settings.openedAt ?? 0,
    text: "Up next · " + next.name,
    detail: plan.maxIntendedBid ? "Your target " + leagueMoney(settings)(plan.maxIntendedBid) : "On your wishlist",
  };
}

function lotNotice(app: ReturnType<typeof useAuction>, team: string): Notice | undefined {
  const { currentPlayer: player, currentBids = [], watchlists = [], settings } = app;
  if (app.auctionStatus !== "Live" || !app.isTimerRunning || !player ||
      !["live", "upcoming"].includes(player.status)) return;
  const leader = currentBids[currentBids.length - 1];
  if (leader?.franchiseId === team) return;
  const target = watchlists.find(w => w.playerId === player.id && w.franchiseId === team);
  const outbid = leader && currentBids.some(b => b.franchiseId === team);
  if (!target && !outbid) return;
  const money = leagueMoney(settings);
  const next = leader ? leader.amount + getNextMinimumIncrement(leader.amount, settings.basePrices) : player.basePrice;
  return {
    id: ["lot", player.id, settings.openedAt, outbid ? leader.id : "watch"].join("-"),
    time: settings.openedAt ?? 0,
    kind: outbid ? "outbid" : "wishlist",
    text: outbid ? "Outbid on " + player.name + " · " + leader.franchiseName + " leads at " + money(leader.amount)
      : "Wishlist · " + player.name + " is open for bids",
    detail: target?.maxIntendedBid ? (next > target.maxIntendedBid ? "Next bid exceeds your target of " : "Target ") +
      money(target.maxIntendedBid) : undefined,
  };
}

export function OwnerNotifications({ inRoom = false }: { inRoom?: boolean }) {
  const { role, settings, activeFranchise: team } = useAuction();
  if (role !== "team_owner" || !team) return null;
  const scope = "hd.inbox." + settings.id + "." + team.id;
  return <NotificationQueue key={scope} scope={scope} team={team.id} inRoom={inRoom}/>;
}

function NotificationQueue({ scope, team, inRoom }: { scope: string; team: string; inRoom: boolean }) {
  const app = useAuction();
  const { settings, messages, eventLogs, tradeOffers, auctionStatus, serverNow = Date.now } = app;
  const [receipt, setReceipt] = useState<Notice>();
  const [read, setRead] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(scope) || "[]");
      return Array.isArray(saved) ? saved : [];
    } catch { return []; }
  });
  const dismiss = useCallback((id: string, result?: string) => {
    if (id.startsWith("result-")) {
      setReceipt(undefined);
      return;
    }
    if (result) setReceipt({ kind: "result", id: "result-" + id, time: Date.now(), text: result });
    const ids = [id, ...read].slice(0, 150);
    setRead(ids);
    try { localStorage.setItem(scope, JSON.stringify(ids)); } catch { /* Private browsing */ }
  }, [scope, read]);
  const decisions = useMemo(() => ownerDecisions(settings.id, team, messages ?? [], eventLogs ?? [], tradeOffers ?? []),
    [settings.id, team, messages, eventLogs, tradeOffers]);
  if (app.rtmState?.active) return null;
  const open = auctionStatus === "Completed" ? settings.allowTradesAfterAuction === true :
    ["Ready", "Draft", "Configuration"].includes(auctionStatus) && settings.allowTradesBeforeAuction !== false;
  // Keep offers in arrival order so a new trade cannot replace the one under the pointer.
  const pending = decisions.filter(n => !read.includes(n.id) && (n.trade ? open : serverNow() - n.time < 120000));
  const lot = lotNotice(app, team);
  const next = nextNotice(app, team);
  const item = receipt ?? pending[pending.length - 1] ?? [lot,next].find(n => n && !read.includes(n.id));
  if (!item) return null;
  return <SideCard key={item.id} item={item} inRoom={inRoom} dismiss={dismiss}/>;
}

function SideCard({ item, inRoom, dismiss }: {
  item: Notice; inRoom: boolean; dismiss: (id: string, result?: string) => void;
}) {
  const { franchises, players, settings, ownerAction } = useAuction();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const submitting = useRef(false);
  const { trade, id } = item;
  const result = item.kind === "result";
  const duration = result ? 2200 : trade ? 20000 : 6500;
  const sender = trade && franchises.find(f => f.id === trade.fromFranchiseId);
  const money = leagueMoney(settings);
  const enabled = trade && tradeRules(settings).tradeFormats[formats[dealMode(trade)]];
  function assets(receive: boolean) {
    const names = dealIds(trade, receive).map(pid => players.find(p => p.id === pid)?.name);
    const cash = receive ? trade?.offeredCash : trade?.requestedCash;
    if (cash) names.push(money(cash));
    return names.length && names.every(Boolean) ? names.join(" + ") : "";
  }
  const get = trade && assets(true);
  const give = trade && assets(false);
  const blocked = trade && (!sender || !get || !give ? "Check this offer in Trades." : !enabled ? "This trade type is disabled." : "");

  useEffect(() => {
    if (busy || (hover && !result) || focus || error || typeof document === "undefined") return;
    let timer: ReturnType<typeof setTimeout>;
    function schedule() {
      clearTimeout(timer);
      if (!document.hidden) timer = setTimeout(() => dismiss(id), duration);
    }
    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [busy, hover, result, focus, error, dismiss, id, duration]);

  async function respond(op: "accept" | "reject") {
    if (!trade || submitting.current || (op === "accept" && blocked)) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const issue = await ownerAction({ op, id: trade.id });
      if (issue) setError(issue);
      else dismiss(id, op === "accept" ? "Trade accepted" : "Trade declined");
    } catch {
      setError("Could not confirm the trade. Check Trades before retrying.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return <aside className="hd-side-card" aria-label="Owner notification"
    onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
    onFocus={() => setFocus(true)} onBlur={e => setFocus(e.currentTarget.contains(e.relatedTarget))}>
    <div className="hd-side-heading">
      {sender ? <Crest team={sender}/> : <span className="hd-side-icon">
        {result ? <Check size={18}/> : item.kind === "wishlist" || item.kind === "next" ? <Heart size={17}/> : <BellRing size={17}/>}
      </span>}
      <div role="status">
        <small>{trade || result ? "Trade offer" : item.kind === "next" ? "Wishlist · In the queue" : item.kind ? "Live bidding" : "Pause request"}</small>
        <strong>{sender ? teamName(sender) : item.text}</strong>
      </div>
      <button type="button" aria-label="Dismiss notification" disabled={busy} onClick={() => dismiss(id)}><X size={16}/></button>
    </div>
    {trade && <>
      <dl>
        <dt>You get</dt><dd>{get || "Unavailable"}</dd>
        <dt>You give</dt><dd>{give || "Unavailable"}</dd>
      </dl>
      {(error || blocked || busy) && <p role="status">{error || blocked || "Saving…"}</p>}
      <div className="hd-side-actions">
        <a className="hd-side-link" href="#trades" onClick={() => dismiss(id)}>View offer</a>
        <button type="button" disabled={busy} onClick={() => respond("reject")}><X size={14}/>Decline</button>
        <button type="button" className="hd-side-accept" disabled={busy || !!blocked}
          onClick={() => respond("accept")}><Check size={15}/>Accept</button>
      </div>
    </>}
    {item.detail && <p>{item.detail}</p>}
    {item.kind && !result && !inRoom && <a className="hd-side-link" href="#room" onClick={() => dismiss(id)}>Go to bidding →</a>}
  </aside>;
}
