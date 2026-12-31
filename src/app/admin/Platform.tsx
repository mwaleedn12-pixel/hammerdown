import {useTabTrail} from "@/components/StepBack";import {useMemo, useState} from "react";
import { TabRefresh } from "@/components/TabRefresh";
import { CatalogueRows } from "@/components/CatalogueRows";
import {Camera, Check, Crown, KeyRound, Plus, RotateCcw, Save, Search} from "lucide-react";
import {platformRequest, type PlatformData} from "./platformRequest";
import {fields, options, baseline, catalogueChanges, catalogueGroups, validateDefaults, type Defaults} from "@/lib/platform";
import {catalogue} from "@/data/expandedPlayers";
import {iplPlayers, iplTeams} from "@/data/ipl";
import {DeskContext, newDraft, useDesk, type Popup, leagueMoney, roleList} from "./model";
import {Overview} from "./Overview";
import dynamic from "next/dynamic";
const Insights=dynamic(()=>import("./Insights"));
const Operations=dynamic(()=>import("./Operations").then(m=>m.Operations));
const CompetitionControl=dynamic(()=>import("./CompetitionControl"));
import {playerColors} from "@/components/PlayerIdentity";
import {catalogueOptions, PoolDialog} from "./Players";
import {ratingsFor,ratingKeys} from "@/lib/ratings";
import {ModalBox,Badge, PanelTitle, Photo} from "./ui";

const pslIds=new Set(catalogue.map(p=>p.id));
const iplIds=new Set(iplPlayers.map(p=>p.id));
const missing=(p:{id:string;photoUrl:string})=>!p.photoUrl;
export function Platform({data,update}:{data:PlatformData;update:(v:PlatformData)=>void}){
  const desk=useDesk();
  const [view,setView]=useState("Overview");
  const selectView=useTabTrail(view,setView);
  const [draft,set]=useState(data.config);
  const [rating,rate]=useState<{name:string;key:string;values:ReturnType<typeof ratingsFor>}>();
  const [popup,show]=useState<Popup|null>(null);
  const [message,notify]=useState("");
  const [query,search]=useState("");
  const [busy,wait]=useState(false);
  const [hiddenView,viewHidden]=useState(false);
  const [ipl,setIPL]=useState(false);
  const [subset,setSubset]=useState(false);
  const [role,setRole]=useState("");
  const [club,setClub]=useState("");
  const seed=useMemo(()=>newDraft(desk.room.settings,ipl?"IPL catalogue":"PSL catalogue","",ipl),[desk.room.settings,ipl]);
  const money=leagueMoney(seed.settings);
  const original=ipl ? iplIds : pslIds;
  const edits=catalogueChanges(draft,ipl);
  const psl=useMemo(()=>catalogueGroups(draft),[draft.players,draft.hidden,draft.ratings]);
  const indian=useMemo(()=>catalogueGroups(draft,true),[draft.ipl,draft.ratings]);
  const {all,visible,hidden:held}=ipl ? indian : psl;
  const hiddenIds=useMemo(()=>new Set(edits.hidden),[edits.hidden]);
  const choices=useMemo(()=>catalogueOptions(ipl,visible),[visible,ipl]);
  const [delta,adjust]=useState(1);
  const [dupes,onlyDuplicates]=useState(false);
  const matches=useMemo(()=>{
    const count=new Map<string,number>();
    const key=(p:typeof all[number])=>(p.name+" "+p.nationality).normalize("NFKD").toLowerCase().replace(/[^a-z0-9]/g,"");
    all.forEach(p=>count.set(key(p),(count.get(key(p))||0)+1));
    return new Set(all.filter(p=>count.get(key(p))!>1).map(p=>p.id));
  },[all]);
  const smaller=choices[ipl?1:0];
  const list=hiddenView ? held : subset ? smaller.players : visible;
  const filtered=useMemo(()=>{
    const needle=query.trim().toLowerCase();
    return list.filter(p=>(!dupes||matches.has(p.id)) && (!role || p.primaryRole===role) && (!club || p.previousFranchiseId===club)
      && (!needle || [p.name,p.nationality,p.id,p.lastPSLTeam].join(" ").toLowerCase().includes(needle)));
  },[list,query,role,club,dupes,matches]);
  function resetFilters(){onlyDuplicates(false);search("");setRole("");setClub("");}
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
        <h1>Super Admin</h1><p>Manage players, competitions and platform access.</p>
      </div>
      <a className="ad-btn" href="/account"><KeyRound/>Change password</a>
    </div>
    <nav className="ad-tabs hp-nav" aria-label="Super admin">
      {["Overview","Auction defaults","Player catalogue","Competitions","Insights","Operations"].map(v=>
        <button key={v} aria-pressed={v===view} onClick={()=>selectView(v)}>{v}</button>)}
    </nav>
    {view==="Competitions" && data.elevated && <CompetitionControl/>}
    {view==="Insights"&&data.elevated&&<Insights dirty={dirty} restore={v=>{set(v);notify("Review recovered defaults and catalogue before saving.")}}/>}
    {view==="Operations" && data.elevated && <Operations/>}
    {(view==="Overview" || view==="Player catalogue") && <div className="hp-leagues" role="group" aria-label="League catalogues">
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
    <PanelTitle title="PSL auction defaults">{refresh}<button className="ad-btn" onClick={()=>change({...baseline,ratings:draft.ratings,players:draft.players,hidden:draft.hidden})}><RotateCcw/>Reset rules</button></PanelTitle>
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
      <label className="ad-line ad-grow"><Search/><input type="search" placeholder="Name, country or ID" aria-label="Find a player" value={query} onChange={e=>{search(e.target.value);}}/></label>
      <select aria-label="Filter by role" value={role} onChange={e=>{setRole(e.target.value);}}>
        <option value="">All roles</option>{roleList.map(r=><option key={r}>{r}</option>)}
      </select>
      <select aria-label="Previous team" value={club} onChange={e=>{setClub(e.target.value);}}>
        <option value="">All previous teams</option>{(ipl?iplTeams:seed.franchises).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      {(role||club||query) && <button className="ad-btn" onClick={resetFilters}>Clear filters</button>}
    </div>
    <details className="ad-sub">
      <summary>Catalogue tools · {matches.size} potential duplicates</summary>
      <p>Checks names and countries within this catalogue, including hidden players. Review both visibility tabs. No automatic merges.</p>
      <div className="ad-wrap">
        <button className="ad-btn" aria-pressed={dupes} onClick={()=>onlyDuplicates(!dupes)}>{dupes?"Show all":"Possible duplicates only"}</button>
        <select aria-label="Adjust simulation ratings" value={delta} onChange={e=>adjust(+e.target.value)}>
          {[-5,-2,-1,1,2,5].map(n=><option key={n} value={n}>{n>0?"+":""}{n} to all SIM attributes</option>)}
        </select>
        <button className="ad-btn" disabled={!filtered.length} onClick={()=>{
          if(!confirm("Adjust every simulation rating by "+delta+" for "+filtered.length+" filtered players? Review before saving."))return;
          const ratings={...draft.ratings};
          for(const p of filtered){
            const next={...ratingsFor(p)};
            for(const attr of ratingKeys)next[attr]=Math.max(1,Math.min(99,next[attr]+delta));
            ratings[(ipl?"ipl/":"psl/")+p.id]=next;
          }
          change({ratings});
        }}>Stage edits · {filtered.length}</button>
        <button className="ad-btn" disabled={!filtered.length} onClick={()=>{
          if(!confirm((hiddenView?"Restore ":"Hide ")+filtered.length+" filtered players? Players without photos still require a portrait."))return;
          const ids=new Set(edits.hidden);
          for(const p of filtered)if(hiddenView)ids.delete(p.id);else ids.add(p.id);
          changePlayers({players:edits.players,hidden:Array.from(ids)});
        }}>{hiddenView?"Restore filtered players":"Hide filtered players"}</button>
      </div>
    </details>
    <p className="ad-sub">{hiddenView ? (ipl?"Restore a player to make them available again.":"Missing portraits are held back until a photo is added. Manually hidden players must also be restored.") :
      "Save defaults to update future imports. Existing auction squads stay unchanged."}</p>
    <CatalogueRows items={filtered} className="hp-players" render={p=>{
        const hidden=hiddenIds.has(p.id);
        return <article key={p.id} className="ad-line hd-player-card hd-sweep" style={playerColors(p)} data-hidden={hiddenView}>
          <Photo p={p}/><div className="ad-grow"><strong>{p.name}</strong><small>{p.nationality} · {money(p.basePrice)}</small>
            <small>{p.primaryRole}{p.isUncapped && !p.isOverseas && <span className="hp-uncapped">✦ Uncapped</span>}</small>
            {p.lastPSLTeam && <small>{p.lastPSLTeam}{p.lastPSLPrice ? " · "+money(p.lastPSLPrice) : ""}</small>}
            {hiddenView && <small>{hidden?"Hidden by admin":"Awaiting photo"} · {p.id}</small>}</div>
          <button className="ad-btn" onClick={()=>rate({name:p.name,key:(ipl?"ipl/":"psl/")+p.id,values:ratingsFor(p)})}>OVR {ratingsFor(p).overall}</button>
          {(ipl || !original.has(p.id) || p.id.startsWith("psl-list-")) && <button className="ad-btn" onClick={()=>show({kind:"player",player:p})}>Edit</button>}
          {(!hiddenView||hidden) && <button className="ad-btn" onClick={()=>changePlayers({players:edits.players,hidden:hidden?edits.hidden.filter(id=>id!==p.id):[...edits.hidden,p.id]})}>{hidden?"Restore":"Hide"}</button>}
        </article>
      }}/>
    {filtered.length===0 && <p>No matching players</p>}
    </>}
    </fieldset>
    {rating && <ModalBox title={rating.name} onClose={()=>rate(undefined)}>
      <small>Simulation estimates · applied to new rooms after publishing</small>
      {ratingKeys.map(k=><label key={k} className="ad-line"><b className="ad-grow">{k==="power"?"Power hitting":k}</b>
        <input type="range" min="1" max="99" value={rating.values[k]} onChange={e=>rate({...rating,values:{...rating.values,[k]:Number(e.target.value)}})}/>
        <strong>{rating.values[k]}</strong></label>)}
      <div className="ad-wrap"><button className="ad-btn" onClick={()=>{const ratings={...draft.ratings};delete ratings[rating.key];change({ratings});rate(undefined)}}>Reset estimate</button>
      <button className="ad-btn ad-go" onClick={()=>{change({ratings:{...draft.ratings,[rating.key]:rating.values}});rate(undefined)}}>Apply ratings</button></div>
    </ModalBox>}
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
        changePlayers({players:added.map(({ratings,...profile})=>profile),hidden:Array.from(hidden)});
        if(popup.kind==="player" && !id)openCatalogue(ipl);
        if(!keep)show(null);
      }}}>
      <PoolDialog popup={popup}/>
    </DeskContext.Provider>}
  </section>;
}
