import "./draft-links.css";
import {useEffect,useRef,useState} from "react";
import {Check,Copy,Eye,Link2,RefreshCw,Shield,Users} from "lucide-react";
import {scoped,getSupabase} from "@/lib/supabase";
import {viewerLink} from "@/lib/viewer";
import {useAuction} from "@/context/AuctionContext";
import {colors,stamp,teamName,useDesk} from "./model";
import {Crest,PanelTitle} from "./ui";

type Links=Record<string,{code:string;expires:string}>;
export function DraftLinks(){
  const {room,show,locked,active,setInvite}=useDesk();
  const {settings,franchises}=room;
  const {auctionStatus,role}=useAuction();
  const [links,setLinks]=useState<Links>({});
  const [busy,wait]=useState(true);
  const [error,notify]=useState("");
  const [copied,mark]=useState("");
  const [manual,select]=useState("");
  const run=useRef(0);
  const assigned=franchises.filter(t=>t.isClaimed);
  const remaining=franchises.length-assigned.length;
  const watch=viewerLink(settings,typeof location==="undefined"?"":location.origin,scoped);
  const completed=auctionStatus==="Completed";
  const seats=franchises.map(f=>f.id+":"+!!f.isClaimed).join(",");
  const url=(team:string,token:string)=>location.origin+"/join?auction="+encodeURIComponent(settings.id)+"#"+new URLSearchParams({team,invite:token});
  async function update(action="list",club?:string){
    const seq=++run.current;
    wait(true);notify("");mark("");select("");
    if(action==="list")setLinks({});
    try{
      const db=getSupabase();
      if(!active||!scoped||role!=="admin"||!db)throw Error("Open this shared draft from your host dashboard.");
      const {data,error}=await db.rpc("hd_draft_links",{r:settings.id,action,club:club??null});
      if(seq!==run.current)return;
      if(error)throw Error(error.code==="PGRST202"?"Install the latest future-draft.sql to enable team invitations.":error.message);
      const result=data as Links;
      setLinks(result);
      for(const t of franchises)setInvite(t.id,result[t.id]?url(t.id,result[t.id].code):"");
    }catch(e){if(seq===run.current){setLinks({});notify((e as Error).message)}}
    finally{if(seq===run.current)wait(false)}
  }
  useEffect(()=>{void update();return ()=>{run.current++}},[settings.id,seats,active,role]);
  async function copy(id:string,value:string){
    select("");
    try{await navigator.clipboard.writeText(value);mark(id)}
    catch{mark("");select(id)}
  }
  const copyButton=(id:string,value:string,label:string)=><>
    <button className="ad-btn ad-go" onClick={()=>copy(id,value)} disabled={id!=="viewer"&&busy}>
      {copied===id?<Check/>:<Copy/>}{copied===id?"Copied":label}</button>
    {manual===id&&<input className="draft-copy-input" autoFocus readOnly aria-label={label} value={value} onFocus={e=>e.currentTarget.select()}/>}
  </>;
  return <section className="draft-links">
    <PanelTitle title="Franchise invitations" count={franchises.length}>
      <button className="ad-btn" disabled={locked||busy} onClick={()=>show("teams")}><Shield/>Choose teams</button>
      {!completed && remaining>0 && <button className="ad-btn ad-go" disabled={busy||!!error} onClick={()=>update("generate")}><Link2/>Generate missing links</button>}
    </PanelTitle>
    <div className="ad-wrap"><strong>{assigned.length} of {franchises.length} owners joined</strong>
      <small>One private link per team · Valid for 72 hours · Existing links stay valid when you generate missing ones.</small></div>
    {error&&<div className="ad-wrap" role="alert">{error}<button className="ad-btn" onClick={()=>update()}>Retry</button></div>}
    <section className="ad-inset ad-wrap draft-viewers draft-card"><Eye/><div className="ad-grow"><strong>Viewer dashboard</strong>
      <small>Watch every pick · Read only · Code <b>{settings.roomCode}</b></small></div>
      <a className="ad-btn" target="_blank" rel="noopener noreferrer" href={watch}>Preview</a>
      {copyButton("viewer",watch,"Copy viewer link")}</section>
    <div className="draft-clubs">{franchises.map(t=>{
      const invite=links[t.id];
      return <article className="ad-themed draft-card" style={colors(t)} key={t.id}>
        <header className="ad-line"><Crest team={t}/><div className="ad-grow"><strong>{teamName(t)}</strong>
          <small>{t.isClaimed?t.ownerName||"Owner joined":completed?"Draft complete":invite?"Expires "+stamp(invite.expires):settings.aiOwners?.[t.id]?"AI · "+settings.aiOwners[t.id]:"Open seat"}</small></div></header>
        <div className="ad-wrap">{t.isClaimed?<><strong><Users size={16}/> Joined</strong>
          {!locked&&<button className="ad-btn" onClick={()=>show("remove",{team:t})}>Remove owner</button>}</>:!completed&&
          (invite?<>{copyButton(t.id,url(t.id,invite.code),"Copy private link")}
            <button className="ad-btn" disabled={busy} onClick={()=>update("cancel",t.id)}>Revoke</button></>:
            <button className="ad-btn" disabled={busy||!!error} onClick={()=>update("replace",t.id)}><RefreshCw/>Create link</button>)}</div>
      </article>
    })}</div>
  </section>;
}
