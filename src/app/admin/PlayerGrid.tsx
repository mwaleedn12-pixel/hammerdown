import { CatalogueRows } from "@/components/CatalogueRows";
import { memo, useDeferredValue, useId, useMemo, useState, type ReactNode } from "react";
import { Download, Search, SlidersHorizontal, Star, Users, X } from "lucide-react";
import type { Player, WatchlistItem } from "@/types/auction";
import { TabRefresh } from "@/components/TabRefresh";
import { isIPL,isInternational,currency } from "@/data/ipl";
import { CountryFilter,playerCountry } from "@/components/CountryFilter";
import { useDesk, leagueMoney, roles, roleList, signed } from "./model";
import { Photo } from "./ui";

import { playerColors } from "@/components/PlayerIdentity";

export async function exportRows(rows: object[], sheet: string) {
  const x = await import("xlsx");
  const wb = x.utils.book_new();
  x.utils.book_append_sheet(wb, x.utils.json_to_sheet(rows), sheet);
  x.writeFile(wb, "Hammerdown - " + sheet + ".xlsx");
}
type GridProps = {
  wishlist?:boolean;
  players: Player[];
  mine?: string;
  history?: boolean;
  action?: (p: Player) => ReactNode;
  watched?: Set<string>;
  plans?: Map<string,WatchlistItem>;
  liveId?: string;
};

export function PlayerGrid(props:GridProps) {
  const {players,watched}=props;
  const {reload}=useDesk();
  const [localView,setView]=useState("All players");
  const view=props.wishlist===undefined?localView:props.wishlist?"Wishlist":"All players";
  const select=(label:string)=>{
    if(props.wishlist!==undefined){location.hash=label==="Wishlist"?"wishlist":"players";return}
    setView(label);
  };
  const id=useId();
  const wishlist=useMemo(()=>watched ? players.filter(p=>watched.has(p.id)) : [],[players,watched]);
  if(!watched)return <FilteredGrid {...props}/>;
  const tabs=[{name:"All players",list:players,Icon:Users},{name:"Wishlist",list:wishlist,Icon:Star}];
  const index=Math.max(0,tabs.findIndex(t=>t.name===view));
  const {name:label,list}=tabs[index];
  const saved=label==="Wishlist";
  return <>
    <div className="ad-wrap hd-player-views">
      <div className="ad-switch" role="tablist" aria-label="Players">
        {tabs.map(({name,list,Icon},i)=>{
          const selected=index===i;
          return <button key={name} role="tab" type="button" id={id+i} aria-selected={selected}
            aria-controls={id+"-panel"} tabIndex={selected?0:-1}
            onClick={()=>select(name)}
            onKeyDown={event=>{
              if(!["ArrowRight","ArrowLeft","Home","End"].includes(event.key))return;
              event.preventDefault();
              const next=event.key==="Home"?0:event.key==="End"?tabs.length-1:
                (index+(event.key==="ArrowRight"?1:-1)+tabs.length)%tabs.length;
              select(tabs[next].name);
              document.getElementById(id+next)?.focus();
            }}>
            <Icon/>{name} <b>{list.length}</b>
          </button>
        })}
      </div>
      {reload && watched && <TabRefresh label={label} reload={reload}/>}
    </div>
    <section id={id+"-panel"} role="tabpanel" aria-labelledby={id+index} className="hd-player-view">
      {saved && !wishlist.length
        ? <div className="ad-empty"><Star/>Your wishlist is empty. Star a player in All players to save them here.
            <button className="ad-btn" onClick={()=>select("All players")}>Browse players</button></div>
        : <FilteredGrid key={label} {...props} players={list} plans={saved?props.plans:undefined}/>}
    </section>
  </>;
}

function FilteredGrid({players,mine,history=false,action,liveId,plans}:GridProps) {
  const {room:{settings, franchises}}=useDesk();
  const [expanded, expand] = useState(false);
  const money=useMemo(()=>leagueMoney(settings),[settings.season,settings.currency]);
  const local=isIPL(settings)?"Indian":"Pakistani";
  const world=isInternational(settings);
  const [query, search] = useState(""),
    [sort, order] = useState("Name (A–Z)"),
    [filters, select] = useState(["", "", ""]),
    [uncapped, toggle] = useState(false),
    [status, setStatus] = useState("");
  const active = filters.filter(Boolean).length + Number(uncapped) + Number(!!status);
  const reset = () => {
    search("");
    select(["", "", ""]);
    toggle(false);
    setStatus("");
  };
  const { tiers, counts, rows } = useMemo(() => {
    const tiers = Array.from(new Set(players.map(p => p.basePrice))).sort((a,b) => b-a);
    const prices = new Map(tiers.map(t=>[t,money(t)]));
    const counts = new Map<string,number>();
    const rows = players.map(p => {
      const state = p.id === liveId || p.status === "live" ? "Live"
        : signed(p) ? "Signed" : p.status === "sold" ? "Sold"
        : p.status === "unsold" ? "Unsold" : "Available";
      const labels = [p.primaryRole, prices.get(p.basePrice)!, world ? playerCountry(p) : p.isOverseas ? "Overseas" : local, state];
      if (mine && p.soldToFranchiseId === mine) labels.push("Yours");
      if (p.isUncapped) labels.push("Uncapped");
      for (const key of labels) counts.set(key, (counts.get(key) || 0) + 1);
      return { p, labels, text: (p.name + " " + p.nationality).toLowerCase() };
    });
    return { tiers, counts, rows };
  }, [players, mine, liveId, local, money, world]);
  const count = (key:string) => key ? counts.get(key) ?? 0 : players.length;
  const groups = [
    {
      label: "Role",
      options: ["", ...roleList],
    },
    {
      label: "Base price",
      options: ["", ...tiers.map(money)],
    },
    {
      label: world ? "Country" : "Players",
      options: ["", local, "Overseas"],
    },
  ];
  const statuses = ["", "Available", "Signed", "Sold", "Unsold", ...(count("Live") || status === "Live" ? ["Live"] : []), ...(mine ? ["Yours"] : [])];
  const needle = useDeferredValue(query.trim().toLowerCase());
  const ordered = useMemo(() => rows.slice().sort(({p:a},{p:b}) => {
    if (sort === "Name (Z–A)") return b.name.localeCompare(a.name);
    const delta = sort === "Price (high first)" ? b.basePrice - a.basePrice
      : sort === "Price (low first)" ? a.basePrice - b.basePrice : 0;
    return delta || a.name.localeCompare(b.name);
  }), [rows,sort]);
  const visible = useMemo(() => {
    return ordered.filter(({p, text, labels}) =>
      text.includes(needle) &&
      (history || (filters.every((key,i) => !key || key === labels[i]) &&
        (!uncapped || p.isUncapped) && (!status || labels.includes(status))))
    ).map(row => row.p);
  }, [ordered, needle, history, filters, uncapped, status]);
  return (
    <>
      <div className="ad-wrap hd-player-search">
        <label>
          <Search />
          <input
            type="search"
            aria-label="Search name or country"
            placeholder="Search name or country"
            value={query}
            onChange={(e) => {search(e.target.value);}}
            onKeyDown={e=>{if(e.key==="Escape" && query){e.stopPropagation();search("");}}}
          />
        </label>
        <select
          aria-label="Sort players"
          value={sort}
          onChange={(e) => order(e.target.value)}
        >
          {[
            "Name (A–Z)",
            "Name (Z–A)",
            "Price (high first)",
            "Price (low first)",
          ].map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
        <button
          className="ad-btn"
          disabled={!visible.length}
          onClick={() =>
            exportRows(
              visible.map((p) => ({
                Name: p.name,
                Role: p.primaryRole,
                Country: p.nationality,
                [(history ? "Last price" : "Base price")+" ("+currency(settings)+")"]:
                  p.basePrice,
                Uncapped: p.isUncapped ? "Yes" : "No",
                "Batting hand": p.battingStyle,
                "Bowling style": p.bowlingStyle,
              })),
              history ? "Last season" : "Players",
            )
          }
        >
          <Download />
          Export to Excel ({visible.length})
        </button>
      </div>
      <div className="hd-pool-toolbar">
        {!history && <button className="ad-btn hd-filter-trigger" aria-expanded={expanded} onClick={() => expand(!expanded)}>
          <SlidersHorizontal/> Filters {active || ""}
        </button>}
        <span role="status">{visible.length} of {players.length} players</span>
        {!!(active || query) && <button className="ad-btn" onClick={reset}><X/> Clear all</button>}
      </div>
      {!history && (
        <div className="hd-catalogue-filters" data-expanded={expanded}>
          {groups.map(({ label, options }, i) => (
            <div key={label}>
              <strong>{label}</strong>
              <div>
                {world && i===2 ? <CountryFilter players={players} value={filters[2]}
                  onChange={country=>select([filters[0],filters[1],country])}/> : options.map((o) => (
                  <button
                    key={o}
                    aria-pressed={filters[i] === o}
                    onClick={() =>
                      select(filters.map((v, j) => (i === j ? o : v)))
                    }
                  >
                    {!o
                      ? i
                        ? "Any"
                        : "All"
                      : i === 0
                        ? roles[o as Player["primaryRole"]] +
                          " " +
                          (o === "Wicketkeeper"
                            ? "Keepers"
                            : o === "All-Rounder"
                              ? "All-rounders"
                              : o + "s")
                        : o === "Overseas"
                          ? "✈ Overseas"
                          : o}
                    <b>{count(o)}</b>
                  </button>
                ))}
                {i === 2 && (
                  <button
                    aria-pressed={uncapped}
                    onClick={() => toggle(!uncapped)}
                  >
                    🌟 Uncapped only{" "}
                    <b>{count("Uncapped")}</b>
                  </button>
                )}
              </div>
            </div>
          ))}
          <div>
            <strong>Status</strong>
            <div>
              {statuses.map((o) => (
                <button
                  key={o}
                  aria-pressed={status === o}
                  onClick={() => setStatus(o)}
                >
                  {o || "All"}
                  <b>{count(o)}</b>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      {!visible.length && <p className="ad-empty">No players match these filters.</p>}
      <CatalogueRows items={visible} className="hd-catalogue-grid" render={p => (
        <article key={p.id} className="hd-sweep hd-player-card" style={playerColors(p)}>
          <CardDetails world={world} p={p} plan={plans?.get(p.id)} money={money} live={p.id===liveId} history={history}
            club={p.soldToFranchiseId && (franchises.find(f=>f.id===p.soldToFranchiseId)?.shortName || p.soldToFranchiseId)}/>
          {action?.(p)}
        </article>
      )}/>
    </>
  );
}

// Reuse portraits and details across room updates, keeping action handlers current.
const CardDetails = memo(function CardDetails({p, plan, money, live, history, club, world}:{
  world:boolean;
  p: Player; plan?: WatchlistItem; money: (amount:number)=>string;
  live: boolean; history: boolean; club?: string;
}) {
  return <>
            <Photo p={p} />
            <div>
              <strong>{p.name}</strong>
              <div className="hd-tags">
                <em>
                  {roles[p.primaryRole]} {p.primaryRole}
                </em>
                {!world && p.isOverseas && <em>✈ Overseas</em>}
                {p.isUncapped && <em className="uncapped">🌟 Uncapped</em>}
                <span>
                  {p.nationality}
                </span>
                {!history && (p.status !== "upcoming" || live) && (
                  <em>{live ? "Live" : signed(p) ? "🔒 Signed" : p.status}
                    {club && " · " + club}</em>
                )}
              </div>
              <small>
                {[p.battingStyle, p.bowlingStyle].filter(Boolean).join(" · ")}
              </small>
              {plan && <small className="hd-saved-price">
                {plan.priority} priority
                {plan.maxIntendedBid ? " · Target "+money(plan.maxIntendedBid) : ""}
              </small>}
            </div>
            <aside>
              <small>{history ? "Last price" : p.status === "sold" ? "Sold" : "Base"}</small>
              <b>{money(!history && p.status === "sold" ? p.soldPrice ?? p.currentPrice : p.basePrice)}</b>
            </aside>
  </>;
});
