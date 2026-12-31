import {useEffect,useState} from "react";
import {BadgeCheck,Flag,Users} from "lucide-react";
import {careerApi} from "@/lib/careerApi";
import {tier,points} from "@/lib/ownerLevel";

type Card={name:string;verified:boolean;wins:number;seasons:number;titles:number};
type Social={self:Card|null;links:(Card&{state:string})[];leagues:{name:string;code:string;mine:boolean;people:Card[]}[]};
const xp=(card:Card)=>points(card.seasons,card.wins,card.titles);
function CardLine({card}:{card:Card}){
  return <div className="ad-grow"><b>{card.name} {card.verified&&<BadgeCheck size={17} aria-label="Verified"/>}</b>
    <small>{tier(xp(card))} · {xp(card)} XP · {card.titles} titles · {card.wins} wins</small></div>;
}
export default function Clubhouse({signed}:{signed:boolean}){
  const [data,set]=useState<Social>(),[name,type]=useState(""),[text,edit]=useState(""),[reason,report]=useState("");
  const [busy,wait]=useState(false),[msg,tell]=useState(""),[profile,select]=useState<Card>();
  async function action(op:string,args:Record<string,string>={}){
    wait(true);tell("");
    try{
      if(op==="profile"){
        select(undefined);report("");
        const card=await careerApi<Card|null>("hd_social",{op,args});
        if(card)select(card);else tell("No public profile found.");
      }else{
        set(await careerApi<Social>("hd_social",{op,args}));
        if(op==="report"){report("");tell("Report sent for review.")}
        if(op==="join"||op==="create")edit("");
      }
    }catch(e){tell((e as Error).message)}finally{wait(false)}
  }
  useEffect(()=>{
    const value=new URLSearchParams(location.search).get("owner")||"";
    type(value);
    void (async()=>{if(signed)await action("list");if(value)await action("profile",{name:value})})();
  },[signed]);
  const linked=data?.links.find(l=>l.name===profile?.name);
  return <>
    <section className="future-hero"><div><small>WEEKLY CHALLENGE</small><h2>Win on a limited purse</h2>
      <p>One fixed draw for the week. A new contest starts every Monday UTC.</p></div><a className="ad-btn" href="/league">Play online</a><a className="ad-btn ad-go" href="/arena#challenge">Play challenge</a></section>
    <section className="future-box">
      <h2>Find an owner</h2>
      <form className="ad-wrap" onSubmit={e=>{e.preventDefault();action("profile",{name:name.trim()})}}>
        <label className="ad-grow">Public nickname<input required maxLength={24} value={name} onChange={e=>type(e.target.value)}/></label>
        <button className="ad-btn" disabled={busy}>Look up</button>
      </form>
      {!signed?<a href="/#login">Sign in to join the clubhouse</a>:!data?.self&&<a href="#rankings">Publish a nickname on the leaderboard to join</a>}
      {profile&&<><div className="ad-wrap"><CardLine card={profile}/>
        {data?.self&&profile.name!==data.self.name&&(linked?<b>{linked.state}</b>:<button disabled={busy} className="ad-btn ad-go" onClick={()=>action("request",{name:profile.name})}>Add friend</button>)}</div>
        {signed&&profile.name!==data?.self?.name&&<details><summary>Report this profile</summary>
          <input value={reason} maxLength={400} placeholder="Reason for reporting" onChange={e=>report(e.target.value)}/>
          <button disabled={busy||reason.trim().length<5} className="ad-btn" onClick={()=>action("report",{name:profile.name,text:reason})}><Flag/>Send report</button></details>}</>}
      {msg&&<p role="status">{msg}</p>}
    </section>
    {data&&<div className="future-pair">
      <section className="future-box"><div className="ad-wrap"><Users/><h2>Friends</h2></div>
        {!data.links.length&&<p>Look up a public name to send a request.</p>}
        {data.links.map(l=><div key={l.name} className="ad-wrap"><CardLine card={l}/><b>{l.state}</b>
          {l.state==="Incoming"&&<button className="ad-btn ad-go" disabled={busy} onClick={()=>action("accept",{name:l.name})}>Accept</button>}
          <button className="ad-btn" disabled={busy} onClick={()=>action("remove",{name:l.name})}>{l.state==="Friend"?"Remove":l.state==="Incoming"?"Decline":"Cancel"}</button>
        </div>)}
      </section>
      <section className="future-box"><h2>Private leagues</h2>
        <p>Compare all-time shared results with invited owners. Anyone with your code can join.</p>
        <input placeholder="League name or invite code" maxLength={50} value={text} onChange={e=>edit(e.target.value)}/>
        <div className="ad-wrap">{["create","join"].map(op=><button className="ad-btn" key={op} disabled={!data.self||busy||text.trim().length<3} onClick={()=>action(op,{text})}>{op==="create"?"Create league":"Join with code"}</button>)}</div>
        {data.leagues.map(l=><section key={l.code} className="future-box"><h3>{l.name}</h3>
          <label>Invitation code<input readOnly value={l.code} onFocus={e=>e.target.select()}/></label>
          {l.people.slice().sort((a,b)=>xp(b)-xp(a)).map((c,i)=><div className="ad-wrap" key={c.name}><b>#{i+1}</b><CardLine card={c}/></div>)}
          <button className="ad-btn" disabled={busy} onClick={()=>{if(!l.mine||confirm("Close this league for all members?"))action("leave",{text:l.code})}}>{l.mine?"Close league":"Leave league"}</button>
        </section>)}
      </section>
    </div>}
  </>;
}
