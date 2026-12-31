import {useEffect,useState} from "react";
import {Activity,Radio,Users,MessageSquare,RefreshCw} from "lucide-react";
import {getSupabase} from "@/lib/supabase";
import {PanelTitle,Badge} from "./ui";
import "./operations.css";

type Member={id:string;name:string;email:string;last_seen:string|null;suspended:boolean;protected:boolean};
type Review={ref:string;body:string;rating:number;featured:boolean;submitted_at:string};
type Snapshot={
  active:number;maintenance:boolean;announcement:string;snapshot:string|null;
  health:null|{clock_ok:boolean;checked_at:string;backup_ok:boolean;overdue:number;failed_jobs:number};
  rooms:{room_id:string;name:string;members:number;status:string}[];
  issues:{observed:string;name:string;category:string;elapsed:number}[];
};
const date=(value:string|null)=>value?new Date(value).toLocaleString():"—";
const categories:Record<string,string>={slow_read:"Slow room load",slow_bid:"Slow bid",bid_unconfirmed:"Unconfirmed bid",save_failed:"Save failed",sync_failed:"Sync failed"};
async function request<T>(op:string,args:Record<string,unknown>={}):Promise<T>{
  const result=await getSupabase()?.rpc("hd_operations",{op,args});
  if(!result || result.error){
    if(result?.error?.code==="PGRST202")throw Error("Install the platform operations migration in Supabase to enable these controls.");
    throw Error(result?.error?.code==="P0001"?result.error.message:"Unable to verify this action. Check your connection and permissions.");
  }
  return result.data as T;
}
type Tab="status"|"members"|"reviews";
export function Operations(){
  const [tab,select]=useState<Tab>("status");
  const [snapshot,setSnapshot]=useState<Snapshot>();
  const [members,setMembers]=useState<Member[]>([]);
  const [reviews,setReviews]=useState<Review[]>([]);
  const [page,move]=useState(0);
  const [search,edit]=useState("");
  const [query,filter]=useState("");
  const [draft,setDraft]=useState<{maintenance:boolean;announcement:string}>();
  const [issue,report]=useState("");
  const [busy,setBusy]=useState(false);
  const [loading,wait]=useState(true);
  const [revision,refresh]=useState(0);
  useEffect(()=>{
    let stopped=false,reading=false;
    async function load(silent=false){
      if(reading || (silent && document.hidden))return;
      reading=true;
      if(!silent)wait(true);
      try{
        const rows=await request<Snapshot|Member[]|Review[]>(tab,{page,query});
        if(stopped)return;
        if(tab==="status")setSnapshot(rows as Snapshot);
        if(tab==="members")setMembers(rows as Member[]);
        if(tab==="reviews")setReviews(rows as Review[]);
        report("");
      }catch(e){if(!stopped)report((e as Error).message)}
      finally{reading=false;if(!stopped)wait(false)}
    }
    void load();
    const poll=tab==="status"?setInterval(()=>{if(!document.hidden&&navigator.onLine!==false)void load(true)},30000):undefined;
    return ()=>{stopped=true;clearInterval(poll)};
  },[tab,page,query,revision]);
  async function change(op:string,args:Record<string,unknown>,confirmText:string){
    if(busy || !window.confirm(confirmText))return;
    setBusy(true);
    try{
      await request(op,args);
      if(op==="publish")setDraft(undefined);
      refresh(n=>n+1);
    }catch(e){report((e as Error).message)}
    finally{setBusy(false)}
  }
  const current=draft??snapshot;
  const size=tab==="members"?members.length:reviews.length;
  const health=snapshot?.health;
  return <section className="hd-ops" aria-busy={loading||busy}>
    <PanelTitle title="Platform operations">
      <button className="ad-btn" disabled={loading||busy} onClick={()=>refresh(n=>n+1)}><RefreshCw/>Refresh</button>
    </PanelTitle>
    <div className="ad-wrap">
      {(["status","members","reviews"] as const).map((t,i)=>
        <button className={tab===t?"ad-btn ad-go":"ad-btn"} key={t} disabled={busy} aria-pressed={tab===t}
         onClick={()=>{select(t);move(0);setMembers([]);setReviews([]);refresh(n=>n+1)}}>
          {[<Activity key="a"/>,<Users key="b"/>,<MessageSquare key="c"/>][i]}{["Monitoring","Accounts","Moderation"][i]}
        </button>)}
    </div>
    {loading && <p role="status">Checking Supabase…</p>}
    {issue && <p className="ad-note" role="alert">{issue}</p>}
    {tab==="status" && snapshot && current && <>
      <div className="hd-metrics">
        <article><small>Active rooms</small><strong>{snapshot.rooms.length}</strong>Live or paused</article>
        <article><small>Online accounts</small><strong>{snapshot.active}</strong>Hosts and owners</article>
        <article><small>Latest recovery copy</small><strong>{!snapshot.snapshot?"Unavailable":Date.now()-Date.parse(snapshot.snapshot)>7*3600000?"Overdue":"Recent"}</strong>{date(snapshot.snapshot)}</article>
        <article><small>Scheduler check</small><strong>{!health?"Unavailable":Date.now()-Date.parse(health.checked_at)>12*60000?"Stale":health.clock_ok && !health.overdue && !health.failed_jobs?"Healthy":"Check jobs"}</strong>{date(health?.checked_at??null)}</article>
      </div>
      <div className="ad-duo">
        <section className="ad-inset"><h3>Auction monitor</h3><p>Multi-auction rooms · refreshes every 30 seconds</p>
          {!snapshot.rooms.length && <p>No active rooms.</p>}
          {snapshot.rooms.map(r=><div className="ad-row ad-wrap" key={r.room_id}><strong className="ad-grow">{r.name}</strong><Badge>{r.status}</Badge>{r.members} online</div>)}
        </section>
        <section className="ad-inset"><h3>Service messages</h3>
          <label>Announcement for all users
          <textarea rows={3} maxLength={240} placeholder="Leave blank to clear the banner" value={current.announcement}
            onChange={e=>setDraft({maintenance:current.maintenance,announcement:e.target.value})}/></label>
          <label className="ad-wrap"><input type="checkbox" checked={current.maintenance}
            onChange={e=>setDraft({maintenance:e.target.checked,announcement:current.announcement})}/>Maintenance mode</label>
          <p>Blocks auction access until switched off. Finish active auctions first.</p>
          <button className="ad-btn ad-go" disabled={busy||loading||!draft}
            onClick={()=>draft && change("publish",draft,draft.maintenance?"Put Hammerdown into maintenance and block auction access?":"Keep the site open and update the public banner?")}>
            <Radio/>Publish</button>
        </section>
      </div>
      <section className="ad-inset"><h3>Recent performance reports</h3>
        <p>Latest 30 reports from room members over seven days. Slow live requests exceed 800 ms.</p>
        {health && <p>{health.overdue} overdue timers · {health.failed_jobs} failed jobs</p>}
        {!!snapshot.issues.length && <div className="ad-wrap">
          <Badge>{snapshot.issues.filter(x=>x.category==="slow_bid").length} slow bids</Badge>
          <Badge>{snapshot.issues.filter(x=>x.category==="slow_read").length} slow reads</Badge>
          <Badge>Longest reported wait {Math.max(...snapshot.issues.map(x=>x.elapsed||0))} ms</Badge>
        </div>}
        {!snapshot.issues.length && <p>No reports received.</p>}
        {snapshot.issues.map((item,i)=><div key={i} className="ad-row ad-wrap">
          <strong className="ad-grow">{item.name}</strong><Badge>{categories[item.category]}</Badge>
          {item.elapsed>0?item.elapsed+" ms":""} <small>{date(item.observed)}</small></div>)}
      </section>
    </>}
    {tab==="members" && <form className="ad-wrap" onSubmit={e=>{e.preventDefault();move(0);filter(search.trim());setMembers([]);refresh(n=>n+1)}}>
      <input className="ad-grow" aria-label="Account name or email" placeholder="Name or email" value={search} onChange={e=>edit(e.target.value)}/>
      <button className="ad-btn" disabled={busy}>Search</button></form>}
    {tab!=="status" && !loading && <>
      {!size && !issue && <p>No matching records.</p>}
      {tab==="members"?members.slice(0,20).map(m=><article key={m.id} className="ad-inset ad-wrap">
        <div className="ad-grow"><strong>{m.name} · {m.email}</strong><p>Last login {date(m.last_seen)}</p></div>
        <Badge>{m.protected?"Super Admin":m.suspended?"Suspended":"Active"}</Badge>
        {!m.protected && <button className="ad-btn" disabled={busy} onClick={()=>change(m.suspended?"restore":"suspend",{id:m.id},
          (m.suspended?"Restore auction access for ":"Suspend auction access for ")+m.email+"?")}>{m.suspended?"Restore access":"Suspend"}</button>}
      </article>):reviews.slice(0,20).map(r=><article key={r.ref} className="ad-inset ad-wrap">
        <div className="ad-grow"><strong>{r.rating}/5 · {date(r.submitted_at)}</strong><p>{r.body||"Rating only"}</p></div>
        <Badge>{r.featured?"Public":"Hidden"}</Badge>
        <button className="ad-btn" disabled={busy} onClick={()=>change("moderate",{ref:r.ref,at:r.submitted_at,visible:!r.featured},
          r.featured?"Hide this review from the landing page?":"Publish this review on the landing page?")}>{r.featured?"Hide":"Publish"}</button>
      </article>)}
      <div className="ad-wrap"><button className="ad-btn" disabled={busy||!page} onClick={()=>move(page-1)}>Previous</button>
        Page {page+1}<button className="ad-btn" disabled={busy||size<=20} onClick={()=>move(page+1)}>Next</button></div>
    </>}
  </section>
}
