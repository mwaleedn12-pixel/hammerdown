import {useState,useEffect} from "react";
import {BadgeCheck,RefreshCw,Database} from "lucide-react";
import {careerApi} from "@/lib/careerApi";
import {baseline,validateDefaults,type Defaults} from "@/lib/platform";
import "../auction/future.css";

type Stats={
 online:number;size:number;live:{auctions:number;drafts:number;matches:number};
 periods:{days:number;rooms:number;members:number;cups:number}[];
 snapshots:string[];available:boolean;reports:{name:string;ref:string;reason:string;filed:string}[];
 audit:{actor:string|null;action:string;recorded:string;affected:string|null}[];
};
export default function Insights({restore,dirty}:{restore:(v:Defaults)=>void;dirty:boolean}){
  const [stats,show]=useState<Stats>(),[notice,tell]=useState(""),[busy,wait]=useState(false);
  const [name,set]=useState(""),[date,pick]=useState("");
  const [rev,refresh]=useState(0);
  useEffect(()=>{
    let active=true,loading=false;
    async function read(){
      if(loading||document.hidden)return;
      loading=true;
      try{const result=await careerApi<Stats>("hd_insights",{op:"status"});if(active)show(result)}
      catch(e){if(active)tell((e as Error).message)}
      finally{loading=false}
    }
    void read();const timer=setInterval(read,30000);
    return ()=>{clearInterval(timer);active=false};
  },[rev]);
  async function run(op:string,args:Record<string,string>,message:string){
    if(!confirm(message)||busy)return;
    wait(true);tell("");
    try{
      if(op==="recover"){
        const v={...baseline,...await careerApi<Defaults>("hd_insights",{op,args})};
        const error=validateDefaults(v);if(error)throw Error(error);
        restore(v);tell("Snapshot staged. Review your changes before saving.");
      }else{
        show(await careerApi<Stats>("hd_insights",{op,args}));
        tell("Action completed.");set("");
      }
    }catch(e){tell((e as Error).message)}finally{wait(false);refresh(n=>n+1)}
  }
  return <div className="future">
    <div className="ad-wrap"><h2 className="ad-grow">Platform pulse</h2><button disabled={busy} className="ad-btn" onClick={()=>{tell("");refresh(i=>i+1)}}><RefreshCw/>Refresh</button></div>
    {notice&&<p role="status">{notice}</p>}
    {!stats&&!notice&&<p>Reading shared activity…</p>}
    {stats&&<>
      <div className="market-strip">{Object.entries({Online:stats.online,Auctions:stats.live.auctions,Drafts:stats.live.drafts,"Live matches":stats.live.matches,Database:(stats.size/1048576).toFixed(1)+" MB"}).map(([label,n])=><div key={label}><small>{label}</small><b>{n}</b></div>)}</div>
      <small>Live rooms and signed-in participants · updates every 30 seconds. Open Operations for incidents, account suspensions and service health.</small>
      <div className="future-awards">{stats.periods.map(p=><section className="future-box" key={p.days}><small>LAST {p.days*24===24?"24 HOURS":p.days+" DAYS"}</small>
        <h2>{p.rooms} new rooms</h2><p>{p.members} distinct people joined · {p.cups} seasons archived</p></section>)}</div>
      <div className="future-pair">
        <section className="future-box"><h2>Owner reports · {stats.reports.length}</h2>
          {!stats.reports.length&&<p>No open reports.</p>}
          {stats.reports.map(r=><div className="future-box" key={r.ref}><strong>{r.name} · {new Date(r.filed).toLocaleDateString()}</strong>
            <p style={{overflowWrap:"anywhere"}}>{r.reason}</p><button disabled={busy} className="ad-btn" onClick={()=>run("resolve",{ref:r.ref},"Mark this report as reviewed?")}>Mark reviewed</button></div>)}
          <h3>Public verification</h3><input aria-label="Public nickname" placeholder="Owner nickname" value={name} onChange={e=>set(e.target.value)}/>
          <div className="ad-wrap">{["verify","unverify"].map(op=><button key={op} disabled={busy||!name.trim()} className="ad-btn" onClick={()=>run(op,{name},(op==="verify"?"Verify ":"Remove verification for ")+name+"?")}><BadgeCheck/>{op==="verify"?"Verify":"Remove badge"}</button>)}</div>
        </section>
        <section className="future-box"><h2>Backups</h2>
          {stats.available?<><button disabled={busy} className="ad-btn" onClick={()=>run("snapshot",{},"Create an application snapshot now?")}><Database/>Take snapshot</button>
            <p>Recover player catalogues and platform defaults for review. Live rooms stay unchanged.</p>
            <select aria-label="Backup date" value={date} onChange={e=>pick(e.target.value)}><option value="">Choose a snapshot</option>{stats.snapshots.map(d=><option key={d} value={d}>{new Date(d).toLocaleString()}</option>)}</select>
            <button disabled={busy||!date||dirty} className="ad-btn" onClick={()=>run("recover",{date},"Load saved defaults for review? You must still publish them separately.")}>Review saved defaults</button>
            {dirty&&<small>Save or discard pending changes before loading a snapshot.</small>}</>:<p>Install the recovery monitor migration to enable snapshots.</p>}
        </section>
      </div>
      <section className="future-box"><h2>Admin activity</h2>
      {!stats.audit.length&&<p>No recorded changes yet.</p>}
      {stats.audit.map((v,i)=><div className="ad-wrap" key={i}><strong className="ad-grow">{v.action.replaceAll("_"," ")}</strong><span title={v.actor||""}>{v.actor?.slice(0,8)||"System"}</span><small>{new Date(v.recorded).toLocaleString()}</small></div>)}</section>
    </>}
  </div>;
}
