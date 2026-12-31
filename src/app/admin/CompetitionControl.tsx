import {useEffect,useState} from "react";
import {Check,ChevronLeft,ChevronRight,Eye,RefreshCw} from "lucide-react";
import {careerApi} from "@/lib/careerApi";
import type {Policy} from "@/lib/useCompetitionPolicy";
import {viewerLink} from "@/lib/viewer";
import "../auction/future.css";

type Item={id:string;name:string;league:string;draft:boolean;status:string;teams:number;
  played:number|null;champion:string|null;listed:boolean;blocked:boolean;nickname?:string};
type Snapshot={policy:Policy;rows:Item[]};
const labels={rooms:"Rooms",tournaments:"Tournaments",rankings:"Leaderboard",features:"Feature access"};
const options={auctions:"New auctions",drafts:"New PSL drafts",tournaments:"New tournaments",listings:"Public room directory"};
const call=(op:string,args:Record<string,unknown>)=>careerApi<Snapshot>("hd_control",{op,args});

export default function CompetitionControl(){
  const [view,show]=useState<keyof typeof labels>("rooms"),[page,move]=useState(0),[version,refresh]=useState(0);
  const [snapshot,set]=useState<Snapshot>(),[draft,edit]=useState<Policy>();
  const [busy,wait]=useState(false),[error,tell]=useState(""),[notice,say]=useState("");
  useEffect(()=>{
    let current=true;
    wait(true);tell("");set(undefined);
    call(view,{page}).then(v=>{if(current){set(v);edit(v.policy)}})
      .catch(e=>{if(current)tell(e.message)}).finally(()=>{if(current)wait(false)});
    return ()=>{current=false};
  },[view,page,version]);
  async function act(op:string,args:Record<string,unknown>){
    if(busy)return;
    wait(true);say("");tell("");
    try{
      await call(op,args);
      say(op==="save"?"Competition settings saved.":"Visibility updated.");
      refresh(v=>v+1);
    }catch(e){tell((e as Error).message);wait(false)}
  }
  const ranks=view==="rankings";
  return <section className="future competition-control" aria-busy={busy}>
    <div className="ad-wrap">
      {(Object.keys(labels) as (keyof typeof labels)[]).map(k=><button key={k} disabled={busy} className="ad-btn"
        aria-pressed={k===view} onClick={()=>{say("");show(k);move(0)}}>{labels[k]}</button>)}
      <span className="ad-grow"/><button aria-label="Refresh competition control" disabled={busy} className="ad-btn"
        onClick={()=>{say("");refresh(v=>v+1)}}><RefreshCw/></button>
    </div>
    {error&&<p role="alert">{error}</p>}
    {(busy||notice)&&<span role="status">{busy?"Working…":notice}</span>}
    {snapshot&&draft&&(view==="features"?<section className="future-box">
      <h2>Shared competitions</h2>
      <p>Existing games and local practice continue. Pausing the directory hides listings and stops public claims until re-enabled.</p>
      <div className="future-pair">{(Object.keys(options) as (keyof typeof options)[]).map(k=>
        <label key={k} className="policy-toggle"><input type="checkbox" checked={draft[k]} disabled={busy}
          onChange={e=>edit({...draft,[k]:e.target.checked})}/><b className="ad-grow">{options[k]}</b>
          <small>{draft[k]?"Enabled":"Paused"}</small></label>)}</div>
      <h2>Creation defaults</h2>
      <div className="hc-fields">
        <label>AI difficulty<select disabled={busy} value={draft.difficulty} onChange={e=>edit({...draft,difficulty:e.target.value as Policy["difficulty"]})}>
          {["Easy","Medium","Hard"].map(x=><option key={x}>{x}</option>)}</select></label>
        <label>Draft pick timer<select disabled={busy} value={draft.seconds} onChange={e=>edit({...draft,seconds:Number(e.target.value)})}>
          {[15,30,45,60,90].map(x=><option value={x} key={x}>{x} seconds</option>)}</select></label>
      </div>
      <div><button disabled={busy||draft===snapshot.policy} className="ad-btn ad-go" onClick={()=>act("save",draft)}><Check/>Save settings</button></div>
    </section>:<>
      <p>{ranks?"Hiding an owner keeps their private awards and history intact.":"Blocking a listing removes public access from the directory. After release, the host can list it again."}</p>
      {!snapshot.rows.length&&<p>No entries on this page.</p>}
      {snapshot.rows.slice(0,20).map(x=><div key={x.id} className="control-row ad-wrap">
        <div className="ad-grow"><b>{ranks?x.nickname||"Hidden owner":x.name||x.league}</b>
          <small>{ranks?(x.blocked?"Hidden":"Eligible"): [x.league,x.draft?"Draft":"Auction",x.status,x.teams+" teams",
            x.played!=null?x.played+" matches":"",x.champion?"Winner · "+x.champion:"",x.blocked?"Blocked":x.listed?"Listed":"Private"].filter(Boolean).join(" · ")}</small>
        </div>
        {!ranks&&<a className="ad-btn" target="_blank" rel="noopener" href={viewerLink({id:x.id,roomCode:""},location.origin,true)}><Eye/>View</a>}
        <button disabled={busy} className="ad-btn" onClick={()=>act(ranks?x.blocked?"restore":"suspend":x.blocked?"release":"hide",{id:x.id})}>
          {ranks?x.blocked?"Restore":"Hide scores":x.blocked?"Allow listing":"Block listing"}</button>
      </div>)}
      <div className="ad-wrap"><button className="ad-btn" disabled={busy||!page} onClick={()=>move(page-1)}><ChevronLeft/>Previous</button>
        Page {page+1}<button className="ad-btn" disabled={busy||snapshot.rows.length<=20} onClick={()=>move(page+1)}>Next<ChevronRight/></button></div>
    </>)}
  </section>;
}
