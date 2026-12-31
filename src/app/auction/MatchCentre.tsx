import {useEffect,useMemo,useRef,useState} from "react";
import {ResultCard} from "@/components/ResultCard";
import {MatchReport} from "./MatchReport";
import {FastForward,Pause,Play,Maximize2,Minimize2} from "lucide-react";
import type {Franchise,Player} from "@/types/auction";
import {nextAppeal,playerEnergy} from "@/lib/captain";
import {MatchDecision,ReviewDecision} from "./MatchDecisions";
import {nextDecision,ballMs,ballPosition,battingOrder,bowlingOrder,rotationOptions,swapAt,type Match,type MatchClock,type Pace,type Plan,type Side} from "@/lib/tournament";
import {figures,matchStar,overs,readScore} from "@/lib/matchStats";
import {Crest,Photo} from "../admin/ui";
import {colors} from "../admin/model";
import {Tactics,Chances,Crowd,DayReport,commentary} from "./MatchExtras";
import {MatchGround} from "./MatchGround";
import "./match.css";

type Clubs=Map<string,Franchise>;
type Roster=Map<string,Player>;
type Control={solo?:string;room?:string;owner?:string;seed:number;match:number;clock:MatchClock;plan:Plan;sides:Side[];now:()=>number;change?:(clock:MatchClock,plan:Plan)=>void;finish?:()=>void};

function Timeout({live,game,position,names}:{live:Control;game:Match;position:number;names:Roster}){
  const {plan,clock,change}=live;
  const {innings,chase,count,wickets}=readScore(game,position);
  const bat=live.sides.find(t=>t.id===innings.team)!;
  const field=live.sides.find(t=>t.id===(chase?game.first.team:game.second.team))!;
  const order=battingOrder(bat,plan);
  const next=count?wickets+2:0, over=Math.ceil(count/6);
  const options=rotationOptions(field,plan,over);
  return <div className="future-box mc-timeout">
    <small>STRATEGIC TIMEOUT · COMPLETED DELIVERIES STAY FIXED</small>
    <div className="future-pair">
      {next<10?<label>{count?"Next batter":"Opening batter"}
        <select value={order[next]} onChange={e=>change?.(clock,{...plan,batting:{...plan.batting,[bat.id]:swapAt(order,next,order.indexOf(e.target.value))}})}>
          {order.slice(next).map(id=><option value={id} key={id}>{names.get(id)?.name}</option>)}
        </select></label>:<p>Batting order locked for this innings.</p>}
      {over<(chase&&game.target?15:20)?<label>Bowler · over {over+1}
        <select value={bowlingOrder(field,plan)[over]} onChange={e=>change?.(clock,{...plan,bowling:{...plan.bowling,[field.id]:options.get(e.target.value)!}})}>
          {Array.from(options.keys()).map(id=><option key={id} value={id}>{names.get(id)?.name}</option>)}
        </select></label>:<p>Final over in progress.</p>}
    </div>
    <p>Only unused batting slots and legal over swaps are available. Each bowler gets up to four overs and cannot bowl consecutive overs.</p>
  </div>;
}

function Figures({game,names,clubs,position}:Pick<Props,"game"|"names"|"clubs">&{position:number}){
  const [expanded,toggle]=useState<Record<string,boolean>>({});
  return <div className="future-pair">{[game.first,game.second].map((inning,i)=>{
    const count=Math.min(inning.balls.length,Math.max(0,position-(i?game.first.balls.length:0)));
    const last=inning.balls[count-1],open=expanded[inning.team];
    return <details className="future-box" key={inning.team} onToggle={e=>{
      const visible=e.currentTarget.open;
      toggle(old=>({...old,[inning.team]:visible}));
    }}>
      <summary>{clubs.get(inning.team)?.shortName} · {last?.score??0}/{last?.wickets??0} ({overs(count)})</summary>
      {open&&<InningsStats delivered={inning.balls.slice(0,count)} names={names}/>}
    </details>;
  })}</div>;
}
function InningsStats({delivered,names}:{delivered:Match["first"]["balls"];names:Roster}){
  const {batting,bowling}=figures(delivered);
  return <>
      <small>Extras · {delivered.filter(b=>b.extra).length}</small>
      <small>BATTING · RUNS (BALLS)</small>
      {Array.from(batting).map(([id,a])=><div className="future-line" key={id}>{names.get(id)?.name}<b>{a.runs}{a.out?"":"*"} ({a.balls})</b></div>)}
      <small>BOWLING · WICKETS / RUNS</small>
      {Array.from(bowling).map(([id,f])=><div className="future-line" key={id}>{names.get(id)?.name}<b>{f.wickets}/{f.runs} · {overs(f.balls)}</b></div>)}
  </>;
}

type Props={game:Match;names:Roster;clubs:Clubs;live?:Control;plan?:Plan};
export function MatchCentre({game,names,clubs,live,plan}:Props){
  const balls=useMemo(()=>game.first.balls.concat(game.second.balls),[game]);
  const length=balls.length;
  const [replay,setReplay]=useState<MatchClock>({at:0,position:length,speed:1,paused:true});
  const panel=useRef<HTMLElement>(null);
  const [cinema,expandScreen]=useState(false);
  useEffect(()=>{
    if(!cinema)return;
    const leave=()=>{if(!document.fullscreenElement)expandScreen(false)};
    const key=(e:KeyboardEvent)=>{if(e.key==="Escape")expandScreen(false)};
    document.addEventListener("fullscreenchange",leave);
    document.addEventListener("keydown",key);
    return ()=>{document.removeEventListener("fullscreenchange",leave);document.removeEventListener("keydown",key)};
  },[cinema]);
  function toggleScreen(){
    if(cinema){if(document.fullscreenElement===panel.current)void document.exitFullscreen().catch(()=>{});expandScreen(false)}
    else {expandScreen(true);void panel.current?.requestFullscreen?.().catch(()=>{})}
  }
  const [highlights,filter]=useState(false);
  const clock=live?.clock??replay, now=live?.now??Date.now;
  const [,refresh]=useState(0);
  const next=useMemo(()=>clock.manageFrom===undefined?length:nextDecision(game,clock.manageFrom),[game,clock.manageFrom,length]);
  const review=useMemo(()=>clock.manageFrom===undefined||!live?undefined:nextAppeal(game,live.plan,clock.manageFrom,next),[clock.manageFrom,game,live?.plan,next]);
  const stop=review??next;
  const position=ballPosition(clock,now(),stop);
  const {innings,chase,count,runs,wickets,needed,rate,required,stand,standBalls,remaining,complete:ended}=readScore(game,position);
  const rain=!!live&&!clock.paused&&clock.at>now()&&game.day?.weather==="Rain delay";
  const deciding=!!live&&!rain&&position===stop&&(stop<length||review!==undefined);
  const complete=ended&&!deciding;
  const Panel=review!==undefined?ReviewDecision:MatchDecision;
  const until=clock.at+(stop-clock.position)*ballMs/clock.speed+20000;
  const finish=live?.finish;
  const saved=useRef(false);
  useEffect(()=>{
    if(complete){
      if(finish&&!saved.current){saved.current=true;finish()}
      return;
    }
    if(clock.paused||deciding)return;
    const due=rain?clock.at:clock.at+(position+1-clock.position)*ballMs/clock.speed;
    const timer=setTimeout(()=>refresh(i=>i+1),Math.max(5,due-now()+2));
    return ()=>clearTimeout(timer);
  },[clock,position,complete,finish,now,rain,deciding]);
  const move=(paused:boolean,speed=clock.speed,start=ballPosition(clock,now(),length))=>{
    const next={...clock,at:now(),position:Math.min(start,stop),speed,paused};
    if(live)live.change?.(next,live.plan);
    else setReplay(next);
  };
  const bat=clubs.get(innings.team)!,field=clubs.get(chase?game.first.team:game.second.team)!;
  const ball=innings.balls[count-1];
  const star=complete?matchStar(game):null;
  const crease=complete||deciding?undefined:innings.balls[count];
  const current=useMemo(()=>figures(innings.balls.slice(0,count)),[innings,count]);
  const bowler=crease&&current.bowling.get(crease.bowl);
  const lastOver=innings.balls.slice(Math.max(0,count-6),count);
  const [all,expand]=useState(false);
  const visible=useMemo(()=>{
    const rows=[];
    for(let i=position-1;i>=0&&(all||rows.length<12);i--){
      const b=balls[i];
      if(!highlights||b.out||b.runs>=4)rows.push({b,i});
    }
    return rows;
  },[position,balls,all,highlights]);
  const firstBall=position-count+Math.floor(Math.max(0,count-1)/6)*6;
  const tight=chase&&!complete&&remaining<=12&&needed<=remaining*3;
  const stage=<div className="mc-stage" data-tight={tight} style={colors(bat)}>
      <div className="mc-ribbon">
        <b>{bat.shortName} <strong>{runs}/{wickets}</strong> · {overs(count)} ov</b>
        <span>{complete?"Full time":tight?"Final stretch":count<36?"Powerplay":count>=96?"Death overs":"Middle overs"}</span>
        <b>{chase?"Target "+(game.target??game.first.runs+1):field.shortName+" • Fielding"}</b>
      </div>
      <MatchGround bat={bat} field={field} ball={ball} position={position} ms={ballMs/clock.speed} spots={(live?.plan??plan)?.overs?.[firstBall]?.spots} power={count<=36}/>
      <div className="mc-strip">
        <div className="ad-line"><Crest team={bat}/><div><small>{bat.shortName} BATTING · {overs(count)} OV</small><strong>{runs}/{wickets}</strong></div></div>
        <div className="mc-stats"><div><small>Run rate</small>{rate.toFixed(2)}</div>
          <div><small>Stand</small>{stand} ({standBalls})</div>
          <div><small>{chase?"Required":"Balls left"}</small>{chase?complete?"—":required.toFixed(2):remaining}</div></div>
        <p>{complete?clubs.get(game.winner)?.name+" won"+(game.tieBreak?" · "+game.tieBreak:""):chase?needed+" needed from "+remaining+" balls · Target "+(game.target??game.first.runs+1):"First innings · "+field.shortName+" fielding"}</p>
        <div className="mc-balls">{lastOver.map((b,i)=><b key={i} data-edge={b.out?"w":b.runs>=4?"b":""} title={b.extra??b.dismissal}>{b.extra?(b.extra==="Wide"?"Wd":"Nb")+"+"+(b.out?"W":b.runs):b.out?"W":b.runs||"·"}</b>)}</div>
        {ball?.review&&<strong className="mc-review" role="status">DRS · {ball.review}</strong>}
        {ball&&<div className="ad-line"><Photo p={names.get(ball.bat)!}/><div><small>LAST DELIVERY</small><b>{names.get(ball.bowl)?.name} to {names.get(ball.bat)?.name}</b></div></div>}
      </div>
    </div>;
  return <section className="future-box mc" ref={panel} data-cinema={cinema} aria-label="Match centre">
    <header className="ad-wrap">
      <div className="ad-grow"><small>{live?deciding?"CAPTAIN DECISION":clock.paused?"TIMEOUT":"LIVE SIMULATION":"REPLAY"} · {game.stage} · {game.pitch} pitch</small>
        <h2>{clubs.get(game.home)?.name} vs {clubs.get(game.away)?.name}</h2>
        <p>{clubs.get(game.toss)?.shortName} won the toss and chose to {game.decision.toLowerCase()}.</p></div>
      <button className="ad-btn" onClick={toggleScreen}>{cinema?<Minimize2/>:<Maximize2/>}{cinema?"Exit cinema":"Cinema"}</button>
      <Crowd ball={ball} position={position} playing={!clock.paused&&!deciding}/>
      {rain&&<div className="mc-rain" role="status">Rain delay · Covers on. Play starts automatically.</div>}
      {!rain&&!deciding&&(!live||live.change)&&<div className="ad-wrap">
        <button className="ad-btn ad-go" onClick={()=>move(!clock.paused&&!complete,clock.speed,complete?0:ballPosition(clock,now(),length))}>
          {clock.paused||complete?<Play/>:<Pause/>}{live?clock.paused?"Resume":"Strategic timeout":complete?"Replay":clock.paused?"Play":"Pause"}</button>
        {([1,2,5] as Pace[]).map(n=><button key={n} className="ad-btn" aria-pressed={clock.speed===n} onClick={()=>move(clock.paused,n)}>{n}×</button>)}
        <button className="ad-btn" onClick={()=>live?finish?.():move(true,clock.speed,length)}><FastForward/>{live?"Instant result":"Full score"}</button>
      </div>}
    </header>
    {live&&deciding&&<Panel solo={live.solo} until={until} now={now} key={live.match+"-"+position+"-"+clock.at} game={game} position={position} sides={live.sides} plan={live.plan} names={names} clubs={clubs}
      owner={live.owner} room={live.room} stamp={[live.seed,live.match,clock.at].join("/")}
      resume={live.change?(plan,automatic)=>live.change?.({...clock,at:Math.max(clock.at+1,live.now()),position,paused:false,manageFrom:automatic?undefined:review!==undefined?position:position+1},plan):undefined}/>}
    {game.day&&<DayReport day={game.day} names={names}/>}
    {live&&!live.solo&&!deciding&&clock.paused&&!complete&&<Tactics key={clock.at} host={!!live.change} room={live.room} owner={live.owner}
      teams={[game.home,game.away]} stamp={[live.seed,live.match,clock.at,position].join("/")}
      plan={live.plan} position={position} clubs={clubs} apply={plan=>live.change?.(clock,plan)}/>}
    {live?.change&&!live.solo&&!deciding&&clock.paused&&!complete&&<Timeout live={live} game={game} position={position} names={names}/>}
    {stage}
    {ball&&<div className="mc-ticker" key={position}><b>{overs(count)}</b><span>{names.get(ball.bowl)?.name} to {names.get(ball.bat)?.name} · {commentary(ball,position-1)}</span></div>}
    {complete&&<>
      <MatchReport game={game} names={names}/>
      <ResultCard label="Match card" title="Match result" subtitle={clubs.get(game.winner)?.name+" won"}
        lines={[game.stage+" · "+game.pitch+" pitch",...[game.first,game.second].map(inn=>
          clubs.get(inn.team)?.name+"   "+inn.runs+"/"+inn.wickets+"   ("+overs(inn.balls.length)+" ov)"),
          ...(game.tieBreak?[game.tieBreak]:game.target?["Target · "+game.target]:[])]}/>
    </>}
    {chase&&game.target&&<p>Rain adjustment · Standard D/L · {game.target} from 15 overs</p>}
    {chase&&<Chances game={game} count={count} complete={complete} clubs={clubs}/>}
    {complete&&game.superOvers?.map((pair,i)=><div key={i} className="future-box">
      <small>SUPER OVER {i+1}</small>{pair.map(innings=><div className="ad-wrap" key={innings.team}>
        <b>{clubs.get(innings.team)?.name} · {innings.runs}/{innings.wickets}</b>
        <div className="mc-balls">{innings.balls.map((b,j)=><b key={j}>{b.out?"W":b.runs}</b>)}</div>
      </div>)}</div>)}
    {crease&&<div className="future-awards mc-crease">
      {[crease.bat,crease.partner,crease.bowl].map((id,i)=>{
        const player=names.get(id)!,a=current.batting.get(id);
        return <div key={id} className="ad-line"><Photo p={player}/><div className="ad-grow">
          <small>{["ON STRIKE","NON-STRIKER","BOWLING"][i]}</small><b>{player.name}</b>
          <small>Energy {playerEnergy(innings.balls.slice(0,count),id,game.day?.readiness[id]?.fitness)}% · Form {game.day?.readiness[id]?.form??0}</small>
        </div><b>{i===2?(bowler?.wickets??0)+"/"+(bowler?.runs??0)+" ("+overs(bowler?.balls??0)+")":(a?.runs??0)+" ("+(a?.balls??0)+")"}</b></div>;
      })}
    </div>}
    {!live&&<input aria-label="Ball by ball" type="range" min={0} max={length} value={position} onChange={e=>move(true,clock.speed,+e.target.value)}/>}
    {star&&<div className="future-last" style={colors(clubs.get(star.team)!)}><Photo p={names.get(star.id)!}/>
      <div className="ad-grow"><small>PLAYER OF THE MATCH</small><b>{names.get(star.id)?.name}</b></div>
      {star.runs} runs · {star.wickets} wickets</div>}
    <Figures game={game} clubs={clubs} names={names} position={position}/>
    <div className="ad-wrap"><h3 className="ad-grow">Commentary</h3>
      <button className="ad-btn" aria-pressed={highlights} onClick={()=>filter(!highlights)}>Highlights</button>
      <button className="ad-btn" aria-pressed={all} onClick={()=>expand(!all)}>{all?"Latest 12":"All deliveries"}</button></div>
    <div className="future-feed">{visible.map(({b,i})=>{
      const second=i>=game.first.balls.length;
      const label=(clubs.get(second?game.second.team:game.first.team)?.shortName)+" · "+overs(i+1-(second?game.first.balls.length:0));
      return <p key={i}><b>{label}</b> · {names.get(b.bowl)?.name} to {names.get(b.bat)?.name} — {commentary(b,i)} · {b.score}/{b.wickets}</p>
    })}{!visible.length&&<p>{highlights?"Boundaries and wickets will appear here.":"Waiting for the first delivery."}</p>}</div>
  </section>;
}
