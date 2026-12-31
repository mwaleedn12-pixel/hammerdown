import {useEffect,useMemo,useRef,useState} from "react";
import type {Franchise,Player} from "@/types/auction";
import type {Ball,Match,MatchDay,Plan,Tactic} from "@/lib/tournament";
import {figures} from "@/lib/matchStats";
import {careerApi} from "@/lib/careerApi";
import {scoped} from "@/lib/supabase";

type Names=Map<string,Player>;
type Clubs=Map<string,Franchise>;

export function DayReport({day,names}:{day:MatchDay;names:Names}){
  return <details className="desk-tool">
    <summary>{day.weather}{day.weather==="Rain delay"?" · Six-second delay before live play":""} · {day.changes.length} injury {day.changes.length===1?'replacement':'replacements'} · Player form</summary>
    {day.changes.map(c=><p key={c.out}>{names.get(c.out)?.name} injured · {names.get(c.replacement)?.name} replaces them this match.</p>)}
    <small>Simulated fitness and form at the start of the match</small>
    <div className="day-grid">{Object.entries(day.readiness).map(([id,s])=>
      <div key={id}><b>{names.get(id)?.name}</b><small>Fitness {s.fitness}% · Form {s.form>0?"+":""}{s.form}</small></div>)}</div>
  </details>;
}

export function Records({results,names,clubs}:{results:Match[];names:Names;clubs:Clubs}){
  const records=useMemo(()=>{
    let total=0,team="",high=0,batter="",best=0,bowler="",sixes=0;
    for(const m of results)for(const inning of [m.first,m.second]){
      if(inning.runs>total){total=inning.runs;team=inning.team}
      const f=figures(inning.balls);
      f.batting.forEach((a,id)=>{if(a.runs>high){high=a.runs;batter=id}});
      f.bowling.forEach((a,id)=>{if(a.wickets>best){best=a.wickets;bowler=id}});
      sixes+=inning.balls.filter(b=>b.runs===6).length;
    }
    return [["Highest total",clubs.get(team)?.shortName,total],["Top innings",names.get(batter)?.name,high],
      ["Most wickets in an innings",names.get(bowler)?.name,best],["Sixes","Tournament",sixes]];
  },[results,names,clubs]);
  if(!results.length)return null;
  return <div className="market-strip">{records.map(([label,name,value])=>
    <div key={label}><small>{label}</small><b>{name||"—"} · {value}</b></div>)}</div>;
}

const phrases=[
  ["No room to score","Beaten for pace","Straight to a fielder"],
  ["Quick single","One tucked away","Strike rotates"],
  ["Back for two","Good running for a pair","Two into the gap"],
  ["Three on the long boundary","They come back for a third"],
  ["Four through the gap!","Races to the rope!","Four, beautifully timed!"],
  [],["Six into the stands!","Clears the rope!","Massive hit for six!"],
  ["Gone! The bowler breaks through","Wicket! A new batter is needed","Out! A huge moment"]
];
export function commentary(b:Ball,i:number){
  const choices=phrases[b.out?7:b.runs];
  const context=b.review==="Overturned"?"DRS · overturned, not out":b.review==="Upheld"?"DRS · "+b.dismissal+" confirmed":b.saved?"Cut off in the field · "+(b.runs||"dot ball"):b.dismissal;
  return (b.delivery&&b.delivery!=="Stock"?b.delivery+" · ":"")+(b.extra?b.extra+" + 1 · ":"")+(context||choices[(i+b.score+b.wickets)%choices.length]);
}

// Only completed deliveries enter the curve. Never read the simulated winner before full time.
export function Chances({game,count,complete,clubs}:{game:Match;count:number;complete:boolean;clubs:Clubs}){
  if(count<1)return null;
  const estimate=(i:number)=>{
    const b=game.second.balls[i-1],left=(game.target?90:120)-i,need=(game.target??game.first.runs+1)-(b?.score??0),wk=10-(b?.wickets??0);
    const par=left*(1.32+Math.min(4,wk)*.035)*Math.min(1,wk*16/Math.max(1,left));
    return Math.min(99,Math.max(1,Math.round(100/(1+Math.exp((need-par)/Math.max(3,Math.sqrt(left)*1.6))))));
  };
  const chance=complete?(game.winner===game.second.team?100:0):estimate(count);
  const pts=Array.from({length:count+1},(_,i)=>i*3+","+(100-(i===count?chance:estimate(i))));
  return <div className="mc-chances"><div className="ad-wrap"><b className="ad-grow">{clubs.get(game.second.team)?.shortName} · {chance}%</b>
    <small>{complete?"Final result":"Win chance · simulation estimate"}</small></div>
    <svg viewBox="0 -3 360 106" preserveAspectRatio="none" role="img" aria-label={"Chasing team "+chance+" percent"}>
      <path d="M0 50H360" stroke="currentColor" strokeDasharray="4 4" opacity=".28"/>
      <polyline stroke="var(--accent)" strokeWidth="2.5" fill="none" points={pts.join(" ")} vectorEffect="non-scaling-stroke"/>
    </svg></div>;
}

export function Crowd({ball,position,playing}:{ball?:Ball;position:number;playing:boolean}){
  const [on,toggle]=useState(false);
  const context=useRef<AudioContext>(),last=useRef(position);
  useEffect(()=>()=>{void context.current?.close()},[]);
  useEffect(()=>{
    const changed=position===last.current+1;
    last.current=position;
    const ctx=context.current;
    if(!on||!ctx||!playing||!changed||!ball||(!ball.out&&ball.runs<4))return;
    // A short, filtered stadium roar generated locally only on boundaries and wickets.
    const length=ball.runs===6?1.12:.75;
    const buf=ctx.createBuffer(1,Math.floor(ctx.sampleRate*length),ctx.sampleRate);
    const data=buf.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
    const noise=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),volume=ctx.createGain();
    noise.buffer=buf;filter.type="bandpass";filter.frequency.value=ball.out?630:950;filter.Q.value=.8;
    volume.gain.setValueAtTime(.001,ctx.currentTime);
    volume.gain.linearRampToValueAtTime(.2,ctx.currentTime+.12);
    volume.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+length);
    noise.connect(filter).connect(volume).connect(ctx.destination);noise.start();
  },[ball,position,on,playing]);
  return <button className="ad-btn" aria-pressed={on} onClick={async()=>{
    try{
      const ctx=context.current??=new AudioContext();
      if(on)await ctx.suspend();else await ctx.resume();
      toggle(!on);
    }catch{toggle(false)}
  }}>Crowd · {on?"On":"Off"}</button>
}

type CallProps={room?:string;owner?:string;host:boolean;teams:string[];stamp:string;plan:Plan;position:number;clubs:Clubs;apply?:(plan:Plan)=>void};
export function Tactics({room,owner,host,teams,stamp,plan,position,clubs,apply}:CallProps){
  const [offers,set]=useState<Record<string,Tactic>>({}),[issue,tell]=useState(""),[busy,wait]=useState(false);
  useEffect(()=>{
    if(!room||!host||!scoped)return;
    let active=true,timer:ReturnType<typeof setTimeout>;
    async function poll(){
      if(typeof document!=="undefined"&&document.hidden){
        timer=setTimeout(poll,3000);
        return;
      }
      try{
        const v=await careerApi<Record<string,Tactic>>("hd_match_call",{r:room,stamp});
        if(active){set(v);tell("")}
      }catch(e){
        if(active){
          tell((e as Error).message);
          timer=setTimeout(poll,10000);
        }
        return;
      }
      if(active)timer=setTimeout(poll,3000);
    }
    void poll();return ()=>{active=false;clearTimeout(timer)};
  },[host,room,stamp]);
  if(!host&&(!owner||!teams.includes(owner)||!room||!scoped))return null;
  async function choose(team:string,choice:Tactic){
    if(host&&apply){
      const calls=(plan.calls??[]).filter(c=>c.team!==team||c.from!==position);
      apply({...plan,calls:[...calls,{team,choice,from:position}]});
    }else if(!host){
      wait(true);tell("");
      try{set(await careerApi("hd_match_call",{r:room,stamp,choice}))}
      catch(e){tell((e as Error).message)}finally{wait(false)}
    }
  }
  return <div className="future-box"><h3>{host?"Team tactics":"Send your tactical call"}</h3>
    <p>{host?"Select a tactic to apply from the next ball. ":"The host can apply your suggestion during this timeout. "}Attack increases scoring and wicket risk. Defend reduces both.</p>
    {teams.filter(t=>host||t===owner).map(id=>{
      const current=(plan.calls??[]).filter(c=>c.team===id&&c.from<=position).slice(-1)[0]?.choice??"Balanced";
      return <div className="ad-wrap" key={id}><div className="ad-grow"><b>{clubs.get(id)?.shortName} · {current}</b>
        {offers[id]&&<small>{host?"Owner suggests ":"Sent · "}{offers[id]}</small>}</div>
        {(["Attack","Balanced","Defend"] as const).map(x=><button className="ad-btn" key={x} disabled={busy}
          aria-pressed={(host?current:offers[id])===x} onClick={()=>choose(id,x)}>{x}</button>)}</div>
    })}
    {issue&&<p role="alert">{issue}</p>}
  </div>;
}
