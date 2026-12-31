import {useEffect,useRef,useState} from "react";
import {ArrowUpRight,Bot,Gavel,Layers,Trophy} from "lucide-react";

const cards=[
  ["Auction","PSL, IPL & International","Set a purse and compete for each signing.","/?mode=auction#login",Gavel],
  ["Draft","HBL PSL","Take turns picking your squad across 18 rounds.","/?mode=draft#login",Layers],
  ["Tournament","T20 match centre","Set up a season with your completed squads.","/?mode=tournament#login",Trophy],
  ["Practice","Solo vs AI","Test your decisions against seven AI owners.","/practice",Bot]
] as const;

export function CompetitionModes(){
  const ref=useRef<HTMLElement>(null);
  const [summary,set]=useState<string>();
  useEffect(()=>{
    if(!ref.current||typeof IntersectionObserver==="undefined")return;
    let alive=true;
    const observer=new IntersectionObserver(entries=>{
      if(!entries.some(e=>e.isIntersecting))return;
      observer.disconnect();
      import("@/lib/careerApi").then(m=>m.careerApi<{status:string;available:unknown[]}[]>("hd_browse")).then(rows=>{
        if(alive)set(rows.length+" public rooms · "+rows.filter(r=>r.status==="Live").length+" live · "+rows.reduce((n,r)=>n+r.available.length,0)+" open teams");
      }).catch(()=>{});
    },{rootMargin:"120px"});
    observer.observe(ref.current);
    return ()=>{alive=false;observer.disconnect()};
  },[]);
  return <section id="play" tabIndex={-1} className="hc-modes" ref={ref}>
    <span className="hd-eyebrow">Hammerdown cricket</span><h2>How will you play?</h2>
    <div>{cards.map(([title,kicker,detail,url,Icon],i)=><a key={title} href={url} data-reveal={i*55}>
      <svg className="mode-art" aria-hidden="true" viewBox="0 0 150 100">
        <circle cx="95" cy="52" r="45" fill="none" stroke="currentColor" strokeDasharray="2 5"/>
        <path d="M0 89L72 17 38 90 M56 95L130 6 82 98" fill="currentColor" opacity=".3"/>
        <g transform="rotate(-12 100 50)"><Icon x="65" y="15" width="68" height="68" strokeWidth="1.2"/></g></svg>
      <span><Icon/><ArrowUpRight/></span><small>{kicker}</small><strong>{title}</strong><p>{detail}</p>
    </a>)}</div>
    <footer><span>{summary??"Find a seat or follow the action"}</span><a href="/arena">Solo games ↗</a><a href="/league">Play online ↗</a><a href="/career">Public rooms ↗</a><a href="/career#rankings">Leaderboard ↗</a></footer>
  </section>;
}
