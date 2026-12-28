"use client";

import { PlayerPortrait } from "./PlayerPortrait";
import { useEffect, useRef, useState } from "react";
import { Clock, Shield, ArrowUpRight } from "lucide-react";
import { useAuction } from "@/context/AuctionContext";
import { getNextMinimumIncrement } from "@/lib/rules";
import type { RtmChoice } from "@/types/auction";

export function RtmStatus(){
  const {rtmState:r,franchises,settings,players}=useAuction();
  if(!r?.active)return null;
  const team=franchises.find(f=>f.id===r.originalFranchiseId);
  const player=players.find(p=>p.id===r.playerId);
  const raising=r.stage==="awaiting_raise";
  const amount=r.revisedBidAmount??r.initialBidAmount;
  return <aside className="hd-rtm-status" role="status" style={{"--club":team?.primaryColor||"#7bbaff"} as React.CSSProperties}>
    {team?.logo && <img alt="" src={team.logo}/>}
    <div><strong>{r.stage==="prompt_rtm"?"RTM available":"RTM exercised"} · {player?.name}</strong>
      <small>{r.answer ? "Confirming decision…" : raising ? "Waiting for "+r.highestBidderFranchiseName+" to set the final bid" :
        "Waiting for confirmation from "+r.originalFranchiseName}</small></div>
    <b>{settings.currency} {amount>=1e7?amount/1e7+" Cr":amount/1e5+" L"}</b>
  </aside>;
}

export function RtmModal() {
  const {
    rtmState: r,
    serverNow=Date.now,
    settings,
    franchises,
    players,
    activeFranchise,
    role,
    auctionStatus,
    respondRtm,
  } = useAuction();
  const ref = useRef<HTMLDialogElement>(null);
  const [now, tick] = useState(serverNow);
  const [error, report] = useState("");
  const [sending, send] = useState(false);
  const [price, edit] = useState("");
  const raising = r?.stage === "awaiting_raise";
  const acting = raising ? r?.highestBidderFranchiseId : r?.originalFranchiseId;
  const eligible = !!r?.active && !!acting && role === "team_owner" &&
    activeFranchise?.id === acting && !r.answer && auctionStatus === "Live";
  const seconds = Math.max(0, Math.ceil(((r?.expiresAt ?? 0) - now) / 1000));
  const visible = eligible && seconds > 0;
  useEffect(() => {
    const dialog = ref.current;
    if (!visible || !dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [visible]);
  useEffect(() => {
    if (!eligible) return;
    report("");
    edit("");
    tick(serverNow());
    const interval = setInterval(() => {
      tick(serverNow());
      if (serverNow() >= (r?.expiresAt ?? 0)) clearInterval(interval);
    }, 250);
    return () => clearInterval(interval);
  }, [eligible, r?.expiresAt, r?.stage, serverNow]);
  if (!r || !visible) return null;
  const old = franchises.find((f) => f.id === r.originalFranchiseId);
  const player = players.find((p) => p.id === r.playerId);
  const initial = r.stage === "prompt_rtm";
  const min =
    r.initialBidAmount +
    getNextMinimumIncrement(r.initialBidAmount, settings.basePrices);
  const amount = r.revisedBidAmount ?? r.initialBidAmount;
  const money = (n: number) =>
    (settings.currency || "PKR") +
    " " +
    (n >= 1e7 ? n / 1e7 + " Cr" : n / 1e5 + " L");
  const offer = Math.round(Number(price)*1e5);
  const validOffer = Number.isSafeInteger(offer) && offer>min && offer<=(activeFranchise?.remainingPurse??0);
  const busy = sending;
  async function choose(choice: RtmChoice) {
    if (busy || (raising && !validOffer)) return;
    send(true);
    try {
      report(
        await respondRtm(
          choice,
          choice === "raise" ? offer : undefined,
        ),
      );
    } catch {
      report("Unable to confirm. Check your connection.");
    } finally {
      send(false);
    }
  }
  return (
    <dialog
      ref={ref}
      aria-label="Right to match"
      className="rtm-sheet"
      onCancel={(e) => e.preventDefault()}
      style={
        {
          "--club": old?.primaryColor || "#75c9ff",
          "--trim": old?.secondaryColor || "#ffb352",
        } as React.CSSProperties
      }
    >
      <header>
        {old?.logo ? <img alt="" src={old.logo} /> : <Shield />}
        <div>
          <small>RIGHT TO MATCH · LAST SEASON</small>
          <h2>{r.originalFranchiseName}</h2>
        </div>
        <b>
          <Clock /> <span data-final={seconds<=5}>{seconds}s</span>
        </b>
      </header>
      <progress max="30" value={seconds} />
      <section>
        <div className="rtm-player">
          {player && <PlayerPortrait player={player} className="rtm-portrait" />}
          <div>
            <h3>{player?.name}</h3>
            <p>
              {player?.primaryRole} · {player?.nationality}
            </p>
          </div>
        </div>
        <div className="rtm-offer">
          <div>
            <small>{r.revisedBidAmount ? "FINAL PRICE" : "LEADING BID"}</small>
            <h2>{money(amount)}</h2>
            <p>{r.highestBidderFranchiseName}</p>
          </div>
          <div>
            <small>RTM CARDS</small>
            <h2>{old?.rtmCardsLeft ?? 2}</h2>
            <p>{money(old?.remainingPurse ?? 0)} left</p>
          </div>
        </div>
        <strong>
          {raising
            ? "Set your final bid"
            : initial
              ? "Use a right-to-match card?"
              : "Match the final price?"}
        </strong>
        <p>{raising ? r.highestBidderFranchiseName : r.originalFranchiseName} to decide</p>
        {raising && (
          <label>
            Enter a price above {money(min)} in lakh
            <input
              type="number"
              min={(min+1) / 1e5}
              step="0.00001"
              inputMode="decimal"
              placeholder={"Above "+min/1e5}
              value={price}
              onChange={(e) => edit(e.target.value)}
            />
            {price && <small>{validOffer ? money(offer) : "Enter more than the next bid, within your purse."}</small>}
          </label>
        )}
        {error && <p role="alert">{error}</p>}
          <footer>
            {!raising && <button disabled={busy} onClick={()=>choose(initial?"decline":"pass")}>Decline</button>}
            <button
              disabled={busy || (raising && !validOffer)}
              onClick={() =>
                choose(raising ? "raise" : initial ? "exercise" : "match")
              }
            >
              {raising
                ? "Raise bid"
                : initial
                  ? "Use RTM"
                  : "Match " + money(amount)}{" "}
              <ArrowUpRight />
            </button>
          </footer>
      </section>
    </dialog>
  );
}
