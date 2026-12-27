import {useMemo, useState} from "react";
import { TabRefresh } from "@/components/TabRefresh";
import { CatalogueRows } from "@/components/CatalogueRows";
import {Camera, Check, Crown, KeyRound, Plus, RotateCcw, Save, Search} from "lucide-react";
import {getSupabase} from "@/lib/supabase";
import {fields, options, baseline, catalogueChanges, catalogueGroups, validateDefaults, SUPPORT, type Defaults} from "@/lib/platform";
import {catalogue} from "@/data/expandedPlayers";
import {iplPlayers, iplTeams} from "@/data/ipl";
import {DeskContext, newDraft, useDesk, type Popup, leagueMoney, roleList} from "./model";
import {Overview} from "./Overview";
import {playerColors} from "@/components/PlayerIdentity";
import {catalogueOptions, PoolDialog} from "./Players";
import {Badge, PanelTitle, Photo} from "./ui";

export type PlatformData={config:Defaults;storage:string;elevated:boolean};
export async function platformRequest(config?:Defaults):Promise<PlatformData>{
  const db=getSupabase();
  if(!db)throw Error("Supabase is unavailable.");
  // Use the signed-in connection. The platform policies check auth.uid(),
  // the account role and confirmed support address again on every write.
  const [account,role]=await Promise.all([db.auth.getUser(),db.rpc("psl_my_role")]);
  const user=account.data.user;
  if(account.error || !user?.email_confirmed_at)throw Error("Confirm your email and sign in again.");
  if(role.error || role.data!=="admin")throw Error("Could not verify auctioneer access.");
  const elevated=user.email?.trim().toLowerCase()===SUPPORT;
  if(config){
    if(!elevated)throw Error("Super Admin access is required.");
    const issue=validateDefaults(config);
    if(issue)throw Error(issue);
    if(JSON.stringify(config).length>3500000)throw Error("Photo storage limit reached. Use smaller pictures.");
  }
  const table=db.from("psl_platform_defaults");
  const result=config ? await table.upsert({id:1,config}).select("config").single()
    : await table.select("config").eq("id",1).maybeSingle();
  if(result.error)throw Error("Could not access shared settings. Check Supabase and retry.");
  const saved={...baseline,...result.data?.config};
  const issue=validateDefaults(saved);
  if(issue)throw Error("Check saved settings. "+issue);
  return {config:saved,elevated,storage:"Supabase"};
}

const pslIds=new Set(catalogue.map(p=>p.id));
const iplIds=new Set(iplPlayers.map(p=>p.id));
const missing=(p:{id:string;photoUrl:string})=>!p.photoUrl;
export function Platform({data,update}:{data:PlatformData;update:(v:PlatformData)=>void}){
  const desk=useDesk();
  const [view,selectView]=useState("Overview");
  const [draft,set]=useState(data.config);
  const [popup,show]=useState<Popup|null>(null);
  const [message,notify]=useState("");
  const [query,search]=useState("");
  const [busy,wait]=useState(false);
  const [hiddenView,viewHidden]=useState(false);
  const [limit,more]=useState(18);
  const [ipl,setIPL]=useState(false);
  const [subset,setSubset]=useState(false);
  const [role,setRole]=useState("");
  const [club,setClub]=useState("");
  const seed=useMemo(()=>newDraft(desk.room.settings,ipl?"IPL catalogue":"PSL catalogue","",ipl),[desk.room.settings,ipl]);
  const money=leagueMoney(seed.settings);
  const original=ipl ? iplIds : pslIds;
  const edits=catalogueChanges(draft,ipl);
  const psl=useMemo(()=>catalogueGroups(draft),[draft.players,draft.hidden]);
  const indian=useMemo(()=>catalogueGroups(draft,true),[draft.ipl]);
  const {all,visible,hidden:held}=ipl ? indian : psl;
  const hiddenIds=useMemo(()=>new Set(edits.hidden),[edits.hidden]);
  const choices=useMemo(()=>catalogueOptions(ipl,visible),[visible,ipl]);
  const smaller=choices[ipl?1:0];
  const list=hiddenView ? held : subset ? smaller.players : visible;
  const filtered=useMemo(()=>{
    const needle=query.trim().toLowerCase();
    return list.filter(p=>(!role || p.primaryRole===role) && (!club || p.previousFranchiseId===club)
      && (!needle || [p.name,p.nationality,p.id,p.lastPSLTeam].join(" ").toLowerCase().includes(needle)));
  },[list,query,role,club]);
  function resetFilters(){search("");setRole("");setClub("");more(18)}
  function openCatalogue(next:boolean){
    setIPL(next);selectView("Player catalogue");viewHidden(false);setSubset(false);resetFilters();
  }
  function changePlayers(next:Pick<Defaults,"players"|"hidden">){
    change(ipl ? {ipl:next} : next);
  }
  const dirty=draft!==data.config;
  function change(partial:Partial<Defaults>){notify("");set(prev=>({...prev,...partial}))}
  async function publish(){
    const problem=validateDefaults(draft);
    if(problem)return notify(problem);
    wait(true);
    try{
      const saved=await platformRequest(draft);
      update(saved);set(saved.config);notify("Defaults saved to "+saved.storage+".");
    } catch(e){notify(e instanceof Error?e.message:"Could not save. Try again.")}
    finally{wait(false)}
  }
  const refresh=<TabRefresh label={view} disabled={busy} reload={async()=>{
    if(dirty)throw Error("Save or discard your edits before refreshing.");
    wait(true);
    try {
      const next=await platformRequest();
      update(next);set(next.config);notify("");
    }finally{wait(false)}
  }}/>;
  return <section className="hd-platform" data-catalogue={view==="Player catalogue"}>
    <div className="hp-banner ad-wrap">
      <span className="hp-icon"><Crown/></span>
      <div className="ad-grow"><Badge>SUPER ADMIN · {data.storage}</Badge>
        <h1>Super Admin</h1><p>Manage PSL and IPL players, auction settings and reviews.</p>
      </div>
      <a className="ad-btn" href="/account"><KeyRound/>Change password</a>
    </div>
    <nav className="ad-tabs hp-nav" aria-label="Super admin">
      {["Overview","Auction defaults","Player catalogue"].map(v=>
        <button key={v} aria-pressed={v===view} onClick={()=>selectView(v)}>{v}</button>)}
    </nav>
    {view!=="Auction defaults" && <div className="hp-leagues" role="group" aria-label="League catalogues">
      {[false,true].map(india=>{
        const group=india?indian:psl;
        return <button key={String(india)} className="ad-btn" data-league={india?"ipl":"psl"}
          aria-pressed={view==="Player catalogue" && india===ipl} onClick={()=>openCatalogue(india)}>
          <img src={india?"/ipl/ipl.png":"/hammerdown/psl.png"} alt=""/>
          <span><strong>{india?"IPL catalogue":"PSL catalogue"}</strong>
            <small>{group.visible.length} available · {group.hidden.length} hidden · {india?"INR":"PKR"}</small>
          </span>
        </button>;
      })}
    </div>}
    {view==="Overview" && <Overview/>}
    {(dirty || message) && <div className="hp-save ad-wrap" role="status">
      <strong className="ad-grow">{message || (dirty?"Unsaved changes":"Defaults up to date")}</strong>
      {dirty ? <>
        <button className="ad-btn" disabled={busy} onClick={()=>{set(data.config);notify("")}}>Discard</button>
        <button className="ad-btn ad-go" disabled={busy} onClick={publish}><Save/>{busy?"Saving…":"Save defaults"}</button>
      </> : <button className="ad-btn" onClick={()=>notify("")}>Dismiss</button>}
    </div>}
    <fieldset disabled={busy}>
    {view==="Auction defaults" && <>
    <PanelTitle title="PSL auction defaults">{refresh}<button className="ad-btn" onClick={()=>change({...baseline,players:draft.players,hidden:draft.hidden})}><RotateCcw/>Reset rules</button></PanelTitle>
    <div className="hp-fields">
      {(Object.keys(fields) as (keyof typeof fields)[]).map(k=>{
        const [label,min,max]=fields[k];
        return <label className="ad-field" key={k}>{label}
          <input type="number" min={min} max={max} step={k==="purse"?0.01:1}
            value={Number.isFinite(draft[k])?draft[k]:""} onChange={e=>change({[k]:e.target.valueAsNumber})}/>
        </label>
      })}
      {(Object.keys(options) as (keyof typeof options)[]).map(k=>
        <button key={k} className="ad-btn" aria-pressed={draft[k]} onClick={()=>change({[k]:!draft[k]})}>
          {draft[k]?<Check/>:"Off · "}{options[k]}
        </button>)}
    </div>
    <p className="ad-sub">Saved rules apply to new PSL auctions. Existing rooms keep their own settings.</p>
    </>}
    {view==="Player catalogue" && <>
    <PanelTitle title={ipl?"IPL players":"PSL players"} count={filtered.length}>
      {refresh}
      <button className="ad-btn" onClick={()=>show({kind:"photos"})}><Camera/>Fill missing photos</button>
      <button className="ad-btn ad-go" onClick={()=>show({kind:"player"})}><Plus/>Add player</button>
    </PanelTitle>
    <div className="ad-switch hp-scope" role="group" aria-label="Catalogue visibility">
      <button aria-pressed={!hiddenView&&!subset} onClick={()=>openCatalogue(ipl)}>Available <Badge>{visible.length}</Badge></button>
      <button aria-pressed={!hiddenView&&subset} onClick={()=>{viewHidden(false);setSubset(true);resetFilters()}}>{smaller.label} <Badge>{smaller.players.length}</Badge></button>
      <button aria-pressed={hiddenView} onClick={()=>{viewHidden(true);setSubset(false);resetFilters()}}>Hidden players <Badge>{held.length}</Badge></button>
    </div>
    <div className="hp-search ad-wrap">
      <label className="ad-line ad-grow"><Search/><input type="search" placeholder="Name, country or ID" aria-label="Find a player" value={query} onChange={e=>{search(e.target.value);more(18)}}/></label>
      <select aria-label="Filter by role" value={role} onChange={e=>{setRole(e.target.value);more(18)}}>
        <option value="">All roles</option>{roleList.map(r=><option key={r}>{r}</option>)}
      </select>
      <select aria-label="Previous team" value={club} onChange={e=>{setClub(e.target.value);more(18)}}>
        <option value="">All previous teams</option>{(ipl?iplTeams:seed.franchises).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      {(role||club||query) && <button className="ad-btn" onClick={resetFilters}>Clear filters</button>}
    </div>
    <p className="ad-sub">{hiddenView ? (ipl?"Restore a player to make them available again.":"Missing portraits are held back until a photo is added. Manually hidden players must also be restored.") :
      "Save defaults to update future imports. Existing auction squads stay unchanged."}</p>
    <CatalogueRows items={filtered} limit={limit} className="hp-players" render={p=>{
        const hidden=hiddenIds.has(p.id);
        return <article key={p.id} className="ad-line hd-player-card hd-sweep" style={playerColors(p)} data-hidden={hiddenView}>
          <Photo p={p}/><div className="ad-grow"><strong>{p.name}</strong><small>{p.nationality} · {money(p.basePrice)}</small>
            <small>{p.primaryRole}{p.isUncapped && !p.isOverseas && <span className="hp-uncapped">✦ Uncapped</span>}</small>
            {p.lastPSLTeam && <small>{p.lastPSLTeam}{p.lastPSLPrice ? " · "+money(p.lastPSLPrice) : ""}</small>}
            {hiddenView && <small>{hidden?"Hidden by admin":"Awaiting photo"} · {p.id}</small>}</div>
          {(ipl || !original.has(p.id) || p.id.startsWith("psl-list-")) && <button className="ad-btn" onClick={()=>show({kind:"player",player:p})}>Edit</button>}
          {(!hiddenView||hidden) && <button className="ad-btn" onClick={()=>changePlayers({players:edits.players,hidden:hidden?edits.hidden.filter(id=>id!==p.id):[...edits.hidden,p.id]})}>{hidden?"Restore":"Hide"}</button>}
        </article>
      }}/>
    {filtered.length===0 && <p>No matching players</p>}
    {filtered.length>limit && <button className="ad-btn" onClick={()=>more(limit+36)}>Show more · {filtered.length-limit} left</button>}
    </>}
    </fieldset>
    {popup && <DeskContext.Provider value={{...desk,canFillPhoto:missing,active:false,locked:false,room:{...seed,players:all},
      close:()=>{show(null);notify("")},feedback:message,notice:notify,save:({players},keep)=>{
        if(!players)return;
        const id=popup.player?.id;
        const previous=new Map(all.map(p=>[p.id,p]));
        const overrides=new Set(edits.players.map(c=>c.id));
        const added=players.filter(p=>!original.has(p.id) || p.id===id ||
          p.photoUrl!==previous.get(p.id)?.photoUrl || overrides.has(p.id));
        const hidden=new Set(edits.hidden);
        if(id && !players.some(p=>p.id===id)){
          if(original.has(id)) hidden.add(id); else hidden.delete(id);
        }
        changePlayers({players:added,hidden:Array.from(hidden)});
        if(popup.kind==="player" && !id)openCatalogue(ipl);
        if(!keep)show(null);
      }}}>
      <PoolDialog popup={popup}/>
    </DeskContext.Provider>}
  </section>;
}
