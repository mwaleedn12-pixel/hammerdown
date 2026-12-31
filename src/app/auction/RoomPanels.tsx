import { isInternational } from "@/data/ipl";
import { supportsAnthems, clipCountFor, hasClip } from "@/lib/anthem";
import { tradeRules, validTradeRules } from "@/lib/tradeRules";
import { useEffect, useMemo, useState } from "react";
import { ArrowRightLeft, Check, Gavel, Trophy } from "lucide-react";
import { useAuction } from "@/context/AuctionContext";
import type { Franchise } from "@/types/auction";
import {
  code,
  colors,
  cost,
  leagueMoney,
  limits,
  roles,
  roster,
  teamName,
} from "../admin/model";
import { Crest, Photo } from "../admin/ui";

export function CountdownLabel({ from }: { from?: number }) {
  const {serverNow=Date.now}=useAuction();
  const [now, tick] = useState(serverNow);
  useEffect(() => {
    let handle:ReturnType<typeof setTimeout>;
    const refresh=()=>{
      clearTimeout(handle);
      if(typeof document!=="undefined"&&document.hidden)return;
      const current=serverNow();
      tick(current);
      handle=setTimeout(refresh,1002-((current-(from??0))%1000));
    };
    refresh();
    if(typeof document!=="undefined")document.addEventListener("visibilitychange",refresh);
    return ()=>{
      clearTimeout(handle);
      if(typeof document!=="undefined")document.removeEventListener("visibilitychange",refresh);
    };
  }, [serverNow,from]);
  return (
    <span>
      {from
        ? "Opened " + Math.max(0, Math.floor((now - from) / 1000)) + "s ago"
        : new Date(now).toLocaleTimeString("en-GB")}
    </span>
  );
}
export function SquadStats({
  team,
  detail = false,
}: {
  team: Franchise;
  detail?: boolean;
}) {
  const { settings, players } = useAuction();
  const pool = useMemo(()=>roster(players, team),[players,team.id]),
    money = leagueMoney(settings);
  return (
    <div className="hd-squad-stats" data-world={isInternational(settings)}>
      <span>
        Squad
        <b>
          {pool.length}
          <small>/{settings.maxSquadSize}</small>
        </b>
      </span>
      {detail && (
        <>
          <span>
            Spent<b>{money(pool.reduce((n, p) => n + cost(p), 0))}</b>
          </span>
          <span>
            Balance<b>{money(team.remainingPurse)}</b>
          </span>
        </>
      )}
      {!isInternational(settings) && <span>
        Overseas
        <b>
          {pool.filter((p) => p.isOverseas).length}
          <small>/{limits(settings).max}</small>
        </b>
      </span>}
      <span>
        Uncapped
        <b>
          {pool.filter((p) => p.isUncapped).length}
          {settings.minUncappedU23Squad>0 && <small>/{settings.minUncappedU23Squad}</small>}
        </b>
      </span>
    </div>
  );
}
export function SquadSheet({
  team,
  clubs,
  select,
}: {
  team: Franchise;
  clubs: Franchise[];
  select: (f: Franchise) => void;
}) {
  const { settings, players } = useAuction();
  const money = leagueMoney(settings),
    pool = useMemo(()=>roster(players,team),[players,team.id]);
  const index = clubs.findIndex((f) => f.id === team.id);
  const step = (by: number) =>
    select(clubs[(index + by + clubs.length) % clubs.length]);
  return (
    <>
      <div className="ad-line">
        <button
          aria-label="Previous team"
          className="ad-btn"
          onClick={() => step(-1)}
        >
          ‹
        </button>
        <div className="hd-partners ad-grow">
          {clubs.map((f) => (
            <button
              key={f.id}
              aria-pressed={f.id === team.id}
              style={colors(f)}
              onClick={() => select(f)}
            >
              <Crest team={f} />
              {code(f)}
            </button>
          ))}
        </div>
        <button
          aria-label="Next team"
          className="ad-btn"
          onClick={() => step(1)}
        >
          ›
        </button>
      </div>
      <div className="ad-themed ad-inset ad-wrap" style={colors(team)}>
        <Crest team={team} />
        <SquadStats team={team} detail />
      </div>
      {pool.map((p, i) => (
        <div className="ad-row ad-line" key={p.id}>
          <b className="hd-rank">{i + 1}</b>
          <Photo p={p} />
          <strong className="ad-grow">
            {p.name} {!isInternational(settings) && p.isOverseas ? "✈" : ""}
            <small>
              {roles[p.primaryRole]} {p.primaryRole}
            </small>
          </strong>
          <b>{p.additionalSigning ? "Additional signing" : money(cost(p))}</b>
        </div>
      ))}
      <div className="ad-wrap">
        <span className="ad-grow">
          {pool.length} signed ·{" "}
          {Math.max(0, settings.minSquadSize - pool.length)} needed
        </span>
        <strong>Total {money(pool.reduce((n, p) => n + cost(p), 0))}</strong>
      </div>
    </>
  );
}

export function RoomSettings({ close }: { close: () => void }) {
  const { settings, updateSettings, franchises } = useAuction();
  const clipCount = franchises.filter(f => hasClip(f.id)).length;
  const trackCount = franchises.reduce((total, f) => total + clipCountFor(f.id), 0);
  const [auto, setAuto] = useState(settings.autoCloseBidding !== false);
  const [advance, setAdvance] = useState(settings.autoOpenNext !== false);
  const [allOut, setAllOut] = useState(settings.autoSellOnAllOut!==false);
  const [music, setMusic] = useState(supportsAnthems(settings.season) && settings.playTeamAnthem !== false);
  const [postTrades, setPostTrades] = useState(!!settings.allowTradesAfterAuction);
  const missingFormat=postTrades && !validTradeRules({...tradeRules(settings),allowTradesAfterAuction:true});
  const [delay, setDelay] = useState(settings.openingDelaySeconds ?? 5);
  const [duration, change] = useState(String(settings.defaultTimerSeconds || 30));
  const seconds=Number(duration);
  const invalidTime=!Number.isInteger(seconds)||seconds<5||seconds>180;
  const toggle = (label:string,enabled: boolean, set: (value: boolean) => void, yesNo = false) => (
    <button
      type="button"
      className="ad-btn"
      role="switch"
      aria-label={label}
      aria-checked={enabled}
      onClick={() => set(!enabled)}
    >
      {yesNo ? (enabled ? "Yes" : "No") : (enabled ? "On" : "Off")}
    </button>
  );
  return (
    <>
      <section className="ad-inset ad-wrap hd-auto">
        <Gavel />
        <div className="ad-grow">
          <strong>Automatic sold / unsold</strong>
          <small>
            When time expires, award the player to the top bidder or mark them
            unsold.
          </small>
        </div>
        {toggle("Automatic sold / unsold",auto, setAuto)}
      </section>
      {auto && (
        <label className="ad-line">
          <input
            type="checkbox"
            checked={allOut}
            onChange={(e) => setAllOut(e.target.checked)}
          />{" "}
          Close early when all other online owners skip or opt out
        </label>
      )}
      <label className="ad-field">
        Bidding time in seconds
        <input
          type="number"
          min={5}
          max={180}
          inputMode="numeric"
          value={duration}
          aria-invalid={invalidTime}
          onChange={(e) => change(e.target.value)}
        />
        {invalidTime&&<small role="alert">Enter a whole number from 5 to 180 seconds.</small>}
      </label>
      <div className="timer-presets" role="group" aria-label="Bidding time presets">
        {[10,15,30,60].map(n=><button key={n} className="ad-btn" type="button"
          aria-pressed={seconds===n} onClick={()=>change(String(n))}>{n} s</button>)}
      </div>
      <section className="ad-inset ad-wrap hd-auto">
        <Gavel />
        <div className="ad-grow">
          <strong>Auto-open next player</strong>
          <small>{advance?"Continue the selected group after each result.":"Hold the remaining queue until you open the next player."}</small>
        </div>
        {toggle("Auto-open next player",advance, setAdvance)}
      </section>
      <section className="ad-inset ad-wrap">
        <div className="ad-grow">
          <strong>Interval between players</strong>
          <small>Wait before opening the next lot.</small>
        </div>
        <div className="ad-tabs">
          {[2, 5, 10, 15].map((n) => (
            <button
              key={n}
              aria-pressed={n === delay}
              onClick={() => setDelay(n)}
            >
              {n} s
            </button>
          ))}
        </div>
      </section>
      {supportsAnthems(settings.season) && <section className="ad-inset ad-wrap hd-auto">
        <Trophy />
        <div className="ad-grow">
          <strong>Team anthem</strong>
          <small>{clipCount ? `${trackCount} clips across ${clipCount} of ${franchises.length} teams. Each sale plays 5.5 s of the winning team's music and keeps the card visible for at least 6 s.` : "No team clips installed. Sales will use the usual auction sounds."}</small>
        </div>
        {toggle("Team anthem",music, setMusic)}
      </section>}
      <section className="ad-inset ad-wrap hd-auto">
        <ArrowRightLeft />
        <div className="ad-grow">
          <strong>Post-auction trades</strong>
          <small>
            {missingFormat ? "Enable a trade type in Edit auction first." : postTrades
              ? "Teams can trade players after the auction finishes."
              : "Post-auction trades are disabled."}
          </small>
        </div>
        {toggle("Post-auction trades", postTrades, setPostTrades, true)}
      </section>
      <div className="ad-actions">
        <button className="ad-btn" onClick={close}>
          Cancel
        </button>
        <button
          className="ad-btn ad-go"
          disabled={missingFormat || invalidTime}
          onClick={() => {
            updateSettings({
              defaultTimerSeconds: seconds,
              openingDelaySeconds: delay,
              autoOpenNext: advance,
              autoCloseBidding: auto,
              autoSellOnAllOut: allOut,
              playTeamAnthem: music,
              allowTradesAfterAuction: postTrades,
            });
            close();
          }}
        >
          <Check />
          Save
        </button>
      </div>
    </>
  );
}
