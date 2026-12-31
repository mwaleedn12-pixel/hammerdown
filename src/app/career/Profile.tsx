import {useState} from "react";
import {Award,Camera,Medal,Trophy} from "lucide-react";
import {careerStats,type Career} from "@/lib/career";
import {Rank,Trophies} from "./Rank";
import {trophy,type Cabinet} from "@/lib/rewards";
import {points} from "@/lib/ownerLevel";
import {careerApi} from "@/lib/careerApi";

async function thumbnail(file:File){
  if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>5*1024*1024)throw Error("Select a JPG, PNG or WebP under 5 MB.");
  const img=new Image();
  img.src=URL.createObjectURL(file);
  try{
    await img.decode();
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=192;
    const side=Math.min(img.width,img.height);
    canvas.getContext("2d")!.drawImage(img,(img.width-side)/2,(img.height-side)/2,side,side,0,0,192,192);
    return canvas.toDataURL("image/jpeg",.82);
  }finally{URL.revokeObjectURL(img.src)}
}

export default function Profile({data,reload}:{data:Career;reload:()=>void}){
  const name=data.profile?.name||data.nickname||"Team owner";
  const [display,rename]=useState(name),[photo,change]=useState(data.profile?.portrait??null);
  const [editing,edit]=useState(false),[error,tell]=useState(""),[busy,wait]=useState(false);
  const stats=careerStats(data.history);
  const xp=points(stats.owned,stats.wins,stats.titles);
  const cabinet:Cabinet=[];
  let streak=0,best=0;
  for(const entry of data.history.filter(r=>r.team).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date))){
    streak=entry.title?streak+1:0;
    best=Math.max(best,streak);
    if(entry.title)trophy(cabinet,entry.report.table.find(c=>c.team===entry.team)?.name??entry.team!);
  }
  const rank=data.leaders.findIndex(x=>x.nickname===data.nickname)+1;
  const latest=data.history.find(x=>x.team&&Array.isArray(x.report.development));
  const growth=latest?.report.development?.filter(p=>p.team===latest.team);
  async function update(action:()=>Promise<void>){
    wait(true);tell("");
    try{await action()}catch(e){tell((e as Error).message)}finally{wait(false)}
  }
  return <>
    <section className="future-box profile-card">
      <div className="ad-wrap">

        <div className="ad-grow"><small>OWNER PROFILE</small><h2>{name}</h2>
          <a href="#rankings">{data.unranked?"Scores hidden":!data.nickname?"Join the global leaderboard":rank?"Global rank #"+rank:"Outside the top 100"}</a></div>
        <button disabled={busy} className="ad-btn" onClick={()=>{edit(!editing);rename(name);change(data.profile?.portrait??null);tell("")}}>{editing?"Cancel":"Edit profile"}</button>
      </div>
      <Rank xp={xp} avatar={photo?<img alt="" src={photo}/>:display.trim().slice(0,2).toUpperCase()}/>
      <small>Earn 20 XP per shared season, 10 per league win and 100 per title as an owner.</small>
      <a className="ad-btn" href="/arena#career">Start or resume franchise career</a>
      {editing&&<><p>Your name and photo stay private. Choose a public nickname separately on the leaderboard.</p>
        <form onSubmit={e=>{e.preventDefault();update(async()=>{await careerApi("hd_profile",{display_name:display.trim(),portrait:photo});reload()})}}>
          <label>Display name<input required maxLength={36} value={display} onChange={e=>rename(e.target.value)}/></label>
          <label className="ad-btn"><Camera/>Choose photo<input className="profile-file" type="file" disabled={busy} accept="image/jpeg,image/png,image/webp" onChange={e=>{
            const file=e.target.files?.[0];e.target.value="";
            if(file)update(async()=>change(await thumbnail(file)));
          }}/></label>
          {photo&&<button type="button" className="ad-btn" disabled={busy} onClick={()=>change(null)}>Remove</button>}
          <button className="ad-btn ad-go" disabled={busy||!display.trim()}>Save profile</button>
        </form>{error&&<p role="alert">{error}</p>}</>}
      <div className="profile-stats">{[["Competitions",data.competitions??stats.owned+stats.hosted],["Seasons played",stats.owned],["Hosted only",stats.hosted],["Titles",stats.titles],
        ["League win rate",stats.rate===null?"—":stats.rate+"%"],["Best squad rating",stats.peak||"—"]].map(([k,v])=>
        <div key={k}><small>{k}</small><strong>{v}</strong></div>)}</div>
      <p>{stats.wins} wins in {stats.played} league matches · Results from archived shared seasons · <a href="#history">Season history →</a></p>
    </section>
    <section className="future-box"><div className="ad-wrap"><h2 className="ad-grow">Trophy cabinet</h2><a href="#achievements">Achievements →</a></div>
      <p>Consecutive titles · {streak} current · {best} best</p>
      <Trophies clubs={cabinet}/>
      <div className="future-awards">{([["title","Champion",Trophy],["best","Best Squad",Medal],["master","Auction Master",Award]] as const).map(([key,label,Icon])=>{
        const earned=data.history.filter(x=>x[key]);
        return <div className={"future-box"+(earned.length?" career-medal":"")} key={key}><Icon/><b>{label} · {earned.length}</b>
          <small>{earned[0]?.report.name||"Not earned yet"}</small></div>;
      })}</div>
    </section>
    <section className="future-box"><h2>Player development</h2>
      {latest&&growth?.length?<><p>{latest.report.name} · Top changes in simulated overall ratings {latest.next?"for the next season":"if this season continues"}.</p>
        {growth.map((p,i)=><div className="ad-wrap" key={i}><b className="ad-grow">{p.name}</b>{p.before} → {p.after}<small>+{p.after-p.before}</small></div>)}</>:
        <p>Archive a new season as a team owner to see your squad’s projected ratings.</p>}
    </section>
  </>;
}
