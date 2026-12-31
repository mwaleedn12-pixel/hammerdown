import {useEffect,useState} from "react";
import {CheckCircle2,Shield,ArrowUpRight} from "lucide-react";
import {missions,readProgress,rewardKey,type Progress as Record} from "@/lib/rewards";
import {Rank,Trophies} from "./Rank";

export default function Progress(){
  const [data,set]=useState<Record|null>();
  useEffect(()=>{
    let timer:number;
    function refresh(){
      try{set(readProgress())}catch{set(null)}
      clearTimeout(timer);
      const date=new Date();
      const tomorrow=new Date(date.getFullYear(),date.getMonth(),date.getDate()+1);
      timer=window.setTimeout(refresh,tomorrow.getTime()-date.getTime()+100);
    }
    function sync(e:StorageEvent){if(!e.key||e.key===rewardKey)refresh()}
    refresh();
    window.addEventListener("storage",sync);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{
      clearTimeout(timer);
      window.removeEventListener("storage",sync);
      document.removeEventListener("visibilitychange",refresh);
    };
  },[]);
  if(data===undefined)return <p role="status">Loading rewards…</p>;
  if(!data)return <p role="alert">Can’t read your solo record. Check browser storage and try refreshing.</p>;
  const {daily,cabinet}=data;
  return <>
    <section className="future-box rewards-summary">
      <Rank solo xp={data.xp} avatar={<Shield/>}/>
      <div className="reward-side">
        <div className="profile-stats">{[["Matches",data.played],["Wins",data.wins],["Win streak",data.streak],["Best streak",data.best]].map(([k,v])=>
          <div key={k}><small>{k}</small><strong>{v}</strong></div>)}</div>
        <p>Earn 20 XP per match, 10 extra per win and 100 per title in Quick Play, practice tournaments and solo seasons.</p>
        <small>Saved in this browser · Separate from shared career rankings</small>
      </div>
    </section>
    <section className="future-box">
      <div className="ad-wrap reward-heading"><h2>Daily challenges</h2>
        <small>{missions.filter(m=>daily[m.id]>=m.target).length} / {missions.length} complete · Resets at local midnight</small></div>
      <div className="reward-missions">{missions.map(m=>{
        const done=daily[m.id]>=m.target;
        return <div key={m.id} data-done={done}>
          <small>{done?<><CheckCircle2/> Earned</>:"Bonus"} · +{m.bonus} XP</small>
          <strong>{m.name}</strong>
          <progress aria-label={m.name} value={Math.min(m.target,daily[m.id])} max={m.target}/>
          <span>{Math.min(m.target,daily[m.id])} / {m.target}</span>
        </div>;
      })}</div>
      <div className="ad-wrap"><a className="ad-btn ad-go" href="/practice#quick">Quick Play <ArrowUpRight/></a>
        <a className="ad-btn" href="/arena">Solo games</a><a className="ad-btn" href="/practice#tournament">Play tournament</a></div>
    </section>
    <section className="future-box"><h2>Franchise trophies · {cabinet.reduce((n,c)=>n+c.count,0)}</h2><Trophies clubs={cabinet}/></section>
  </>;
}
