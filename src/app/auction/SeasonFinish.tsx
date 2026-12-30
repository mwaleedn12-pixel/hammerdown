import {useEffect,useMemo,useState} from "react";
import {Archive,ArrowRight,Trophy} from "lucide-react";
import type {AuctionSettings,Franchise,Player} from "@/types/auction";
import {scoped,visitRoom} from "@/lib/supabase";
import {careerApi} from "@/lib/careerApi";
import {makeReport,nextSeason,practiceHistory,practiceKey,type Career,type Cup,type FreshSeason} from "@/lib/career";
import {Crest} from "../admin/ui";

export type PracticeCareer={team:string;start:(season:FreshSeason)=>void};
type Props={settings:AuctionSettings;players:Player[];franchises:Franchise[];competition:Cup;practice?:PracticeCareer;host:boolean};
export function SeasonFinish(props:Props){
  const {competition,settings:s,players,franchises,practice,host}=props;
  const [busy,wait]=useState(false),[notice,tell]=useState("");
  const [saved,mark]=useState(false),[child,setChild]=useState("");
  const [keep,retain]=useState(false),[selections,pick]=useState<Record<string,string>>({});
  const number=(s.careerNumber??1)+1;
  const [name,rename]=useState(()=>(s.name||s.season||'Season').replace(/ · S\d+$/,"").slice(0,88)+" · S"+number);
  const [date,schedule]=useState("");
  const report=useMemo(()=>makeReport({settings:s,players,franchises},competition),[s,players,franchises,competition]);
  const rosters=useMemo(()=>franchises.map(team=>({team,players:players.filter(p=>p.soldToFranchiseId===team.id)
    .sort((a,b)=>(b.ratings?.overall??0)-(a.ratings?.overall??0)||b.basePrice-a.basePrice)})),[franchises,players]);
  useEffect(()=>{
    let valid=true;
    if(practice)mark(practiceHistory().some(row=>row.id===s.id));
    else if(scoped&&host)careerApi<Career>("hd_career").then(data=>{
      const row=data.history.find(row=>row.id===s.id);
      if(valid&&row){mark(true);setChild(row.next??"")}
    }).catch(e=>{if(valid)tell(e.message)});
    return ()=>{valid=false};
  },[s.id,host,!!practice]);
  async function archive(){
    wait(true);tell("");
    try{
      if(practice){
        const team=practice.team;
        const row={id:s.id,team,report,date:new Date().toISOString(),title:report.champion===team,best:report.best===team,master:!s.draft&&report.champion===team};
        localStorage.setItem(practiceKey,JSON.stringify([row,...practiceHistory().filter(x=>x.id!==s.id)].slice(0,100)));
      }else await careerApi("hd_archive",{r:s.id,summary:report});
      mark(true);
    }catch(e){tell((e as Error).message)}finally{wait(false)}
  }
  async function advance(){
    wait(true);tell("");
    try{
      const kept=keep?Object.fromEntries(rosters.map(({team,players})=>[team.id,selections[team.id]||players[0]?.id])):undefined;
      const fresh=nextSeason(props,competition,practice?new Date().toISOString():new Date(date).toISOString(),name,kept);
      if(practice){practice.start(fresh);return}
      const id=await careerApi<string>("hd_successor",{r:s.id,fresh});
      setChild(id);visitRoom(id);
    }catch(e){tell((e as Error).message)}finally{wait(false)}
  }
  if(!host||(!scoped&&!practice))return <a className="ad-btn" href="/career#history"><Trophy/>Season history</a>;
  return <section className="future-box season-finish">
    <div className="ad-wrap"><div className="ad-grow"><small>CAREER · SEASON {number-1}</small>
      <h2>{saved?"Season archived":"Save the season"}</h2>
      <p>{practice?"Practice results stay on this device and don’t count in public rankings.":"Save the final standings and awards for participating owners. Archived scores are permanent."}</p></div>
      {saved?<a className="ad-btn" href={practice?"/career#practice":"/career#history"} target="_blank" rel="noopener"><Trophy/>Season history</a>:
        <button className="ad-btn ad-go" disabled={busy} onClick={archive}><Archive/>Archive season</button>}
    </div>
    {saved&&(child?<button className="ad-btn ad-go" onClick={()=>visitRoom(child)}>Open season {number}</button>:
      <details><summary>Continue to season {number}</summary>
        <p>{practice?"Start a new practice session with these teams.":"Create a private room with the same franchises and owners. The original room stays intact."} Tournament players gain 1–3 estimated rating points based on impact, capped at 99.</p>
        <div className="ad-wrap"><label className="ad-field ad-grow">Season name<input value={name} maxLength={100} onChange={e=>rename(e.target.value)}/></label>
          {!practice&&<label className="ad-field">Local start time<input type="datetime-local" required value={date} onChange={e=>schedule(e.target.value)}/></label>}</div>
        {s.draft?<><label className="ad-line"><input style={{width:"auto"}} type="checkbox" disabled={rosters.some(r=>!r.players.length)} checked={keep} onChange={e=>retain(e.target.checked)}/>Retain one player per team in place of round one</label>
          {rosters.some(r=>!r.players.length)&&<p>Every franchise needs a previous pick for this option.</p>}
          {keep&&<div className="future-pair">{rosters.map(({team,players})=><label key={team.id} className="ad-line"><Crest team={team}/>{team.shortName}
            <select aria-label={team.name+" retention"} value={selections[team.id]||players[0]?.id} onChange={e=>pick({...selections,[team.id]:e.target.value})}>
              {players.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
            </select></label>)}</div>}</>:<p>{practice?"All players return to the practice pool.":"Previous squads and prices will be available in setup. Use signing rules to manage retentions."}</p>}
        <button className="ad-btn ad-go" disabled={busy||name.trim().length<3||(!practice&&!date)} onClick={advance}>Create season {number}<ArrowRight/></button>
      </details>)}
    {notice&&<p role="alert">{notice}</p>}
  </section>;
}
