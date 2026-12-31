import {useMemo,useState} from "react";
import {Trophy,Radio,CalendarDays,Medal,Download} from "lucide-react";
import {scoped} from "@/lib/supabase";
import {useAuction} from "@/context/AuctionContext";
import {useCompetitionPolicy} from "@/lib/useCompetitionPolicy";
import {useSeason} from "./useSeason";
import {LineupPicker,useTeamInputs} from "./MatchDecisions";
import {type Lineup,validLineup,makeSide,matchSides,type Tactic,battingOrder,swapAt,matchSeed,playMatch,tossWinner,type Fixture,type Plan,type Pace,type Pitch,type Side,type Tournament as Competition} from "@/lib/tournament";
import {seasonXI} from "@/lib/matchStats";
import type {Player,Franchise} from "@/types/auction";
import {Crest,Photo} from "../admin/ui";
import {colors} from "../admin/model";
import {SeasonFinish,type PracticeCareer} from "./SeasonFinish";
import {DayReport,Records} from "./MatchExtras";
import {MatchCentre} from "./MatchCentre";
import "./future.css";
import "./match.css";

const defaultPlan:Plan={};
const surfaces:Pitch[]=["Balanced","Flat","Green","Spin-friendly"];
type Props=Pick<ReturnType<typeof useAuction>,"settings"|"players"|"franchises"|"role"|"updateSettings"> &
  Partial<Pick<ReturnType<typeof useAuction>,"activeFranchise"|"serverNow">>;

type TeamSheet=Lineup&{toss?:"Bat"|"Bowl"};
function MatchSetup({solo,reveal,t,fixture,names,clubs,begin,room,owner,admin,min,max,practice}:{solo?:string;reveal:()=>void;room?:string;owner?:string;admin:boolean;min:number;max:number;practice:boolean;t:Competition;fixture:Fixture;names:Map<string,Player>;clubs:Map<string,Franchise>;begin:(plan:Plan,live:boolean,manual:boolean)=>void}){
  const [local,change]=useState<Plan>({pitch:t.defaultPitch});
  const [seen,toss]=useState(false);
  const flipped=seen||t.tossRound===t.played;
  const [requireOwners,requireReady]=useState(false);
  const winner=tossWinner(fixture,matchSeed(t.seed,t.played));
  const aiToss=!!solo&&solo!==winner;
  const [manual,manage]=useState(practice||!!room&&scoped);
  const ids=[fixture.home,fixture.away];
  const involved=!!owner&&ids.includes(owner);
  const {data,submit,busy,error,online,latest}=useTeamInputs<TeamSheet>(room,[t.seed,t.played,"xi"].join("/"),admin,admin||involved);
  function withLineups(choices:Record<string,TeamSheet>){
    const plan:Plan={...local,lineups:{...local.lineups},batting:{...local.batting},sub:{...local.sub}};
    for(const id of ids){
      const base=t.sides.find(s=>s.id===id)!;
      if(choices[id]&&validLineup(base,choices[id],names,min,max)){
        const {xi,attack,captain,vice,toss:call}=choices[id];
        plan.lineups![id]={xi,attack,captain,vice};
        if(flipped&&winner===id&&call)plan.decision=call;
        delete plan.batting![id];delete plan.sub![id];
      }
    }
    if(aiToss)plan.decision=plan.pitch==="Spin-friendly"?"Bat":"Bowl";
    return plan;
  }
  const plan=withLineups(data);
  const ready=ids.filter(id=>data[id]&&plan.lineups?.[id]);
  const waiting=online&&requireOwners&&(ready.length!==2||!flipped||!data[winner]?.toss);
  async function startMatch(live:boolean){
    if(!online){begin(plan,live,live&&manual);return}
    // Read once more at kickoff so an XI saved between polls is included.
    const final=await latest();
    if(final){
      const approved=withLineups(final);
      if(requireOwners&&(!final[winner]?.toss||!ids.every(id=>final[id]&&approved.lineups?.[id])))return;
      begin(approved,live,live&&manual);
    }
  }
  if(!admin){
    if(!involved||!online)return <p className="future-box">Waiting for the host to start the next match.</p>;
    const side=t.sides.find(s=>s.id===owner)!;
    return <section className="future-box"><h2>{clubs.get(side.id)?.name} · Match squad</h2>
      {flipped&&<div className="ad-wrap"><span className="mc-coin">{clubs.get(winner)?.shortName}</span><b>{clubs.get(winner)?.name} won the toss</b>
        {owner===winner&&(["Bat","Bowl"] as const).map(d=><button className="ad-btn" key={d} disabled={busy||!data[winner]} aria-pressed={data[winner]?.toss===d} onClick={()=>submit({...data[winner],toss:d})}>{d} first</button>)}
        {owner===winner&&!data[winner]&&<small>Confirm your XI to choose.</small>}</div>}
      <LineupPicker side={side} names={names} club={clubs.get(side.id)!} min={min} max={max} saved={plan.lineups?.[side.id]} commit={sheet=>submit({...sheet,toss:data[side.id]?.toss})} busy={busy}/>
      {error&&<small role="alert">{error}</small>}<p>Confirm your lineup before the host starts. Your saved XI is the default.</p></section>;
  }
  return <section className="future-box mc-pre">
    <header className="ad-wrap"><h2 className="ad-grow">Match setup</h2>
      <label>Pitch <select aria-label="Pitch" disabled={flipped} value={plan.pitch??"Balanced"} onChange={e=>change({...plan,pitch:e.target.value as Pitch})}>
        {surfaces.map(p=><option key={p}>{p}</option>)}</select></label>
    </header>
    {online&&<div className="match-mode"><b>{ready.length}/2 owners ready</b>
      {ids.map(id=><span key={id}>{clubs.get(id)?.shortName} · {ready.includes(id)?"Ready":"Awaiting XI"}</span>)}
      <label className="ad-line"><input type="checkbox" checked={requireOwners} style={{width:"auto"}} onChange={e=>requireReady(e.target.checked)}/>Wait for both XIs and toss decision</label></div>}
    <div className="match-mode"><button className="ad-btn" aria-pressed={manual} onClick={()=>manage(true)}>Captain mode</button>
      <button className="ad-btn" aria-pressed={!manual} onClick={()=>manage(false)}>Auto-play</button>
      <p>{manual?"Choose openers, the next batter after a wicket and a bowler for every over.":"Use the saved batting and bowling orders. Pause any time for a tactical change."}</p></div>
    {error&&<small role="alert">{error}</small>}
    <p>{plan.pitch==="Green"?"Seamers get extra movement, especially in the powerplay.":plan.pitch==="Spin-friendly"?"Spin bowlers get extra grip.":plan.pitch==="Flat"?"A true bounce favours boundary hitting.":"Even conditions for batters and bowlers."}</p>
    <div className="future-pair match-sheets">{[fixture.home,fixture.away].map(id=>{
      const base=t.sides.find(s=>s.id===id)!,side=matchSides([base],plan,names)[0], club=clubs.get(id)!;
      const order=battingOrder(side,plan);
      return <div className="future-box draft-roster" key={id} style={colors(club)}>
        <div className="ad-line"><Crest team={club}/><b>{club.name}</b></div>
        {solo&&id!==solo?<details><summary>AI captain · Starting XI</summary><ol>{order.map(p=><li key={p}>{names.get(p)?.name}</li>)}</ol></details>:ready.includes(id)?<small>Owner confirmed XI · {order.map(p=>names.get(p)?.name).join(", ")}</small>:
          <LineupPicker side={base} club={club} names={names} min={min} max={max} saved={plan.lineups?.[id]} commit={lineup=>{
            const batting={...plan.batting},sub={...plan.sub};delete batting[id];delete sub[id];
            change({...plan,batting,sub,lineups:{...plan.lineups,[id]:lineup}});
          }}/>}
        {(!solo||solo===id)&&t.detail&&!data[id]&&<details><summary>Phase strategy & tactical substitute</summary>
          {["Powerplay","Middle","Death"].map((label,i)=><label key={label} className="future-line">{label}
            <select aria-label={club.name+" "+label} value={plan.phases?.[id]?.[i]??"Balanced"} onChange={e=>{
              const phases:Tactic[]=[...(plan.phases?.[id]??["Balanced","Balanced","Balanced"])];
              phases[i]=e.target.value as Tactic;
              change({...plan,phases:{...plan.phases,[id]:phases}});
            }}>{["Balanced","Attack","Defend"].map(v=><option key={v}>{v}</option>)}</select>
          </label>)}
          <label className="future-line">Swap
            <select aria-label={club.name+" substitute"} value={JSON.stringify(plan.sub?.[id]??[])} onChange={e=>{
              const batting={...plan.batting},bowling={...plan.bowling};
              delete batting[id];delete bowling[id];
              change({...plan,batting,bowling,sub:{...plan.sub,[id]:JSON.parse(e.target.value)}});
            }}>
              <option value="[]">Keep starting XI</option>
              {base.xi.flatMap(out=>(base.bench??[]).filter(p=>names.get(p)?.primaryRole===names.get(out)?.primaryRole&&names.get(p)?.isOverseas===names.get(out)?.isOverseas)
                .map(p=><option key={out+p} value={JSON.stringify([out,p])}>{names.get(out)?.name} → {names.get(p)?.name}</option>))}
            </select>
          </label>
          <small>One like-for-like swap. Changing it resets this team's batting and bowling orders.</small>
        </details>}
        {(!solo||solo===id)&&!data[id]&&<details><summary>Batting order · {names.get(order[0])?.name} opens</summary>
          {order.map((player,i)=><label key={i} className="future-line">{i+1}
            <select aria-label={club.name+" batting "+(i+1)} value={player} onChange={e=>change({...plan,batting:{...plan.batting,[id]:swapAt(order,i,order.indexOf(e.target.value))}})}>
              {order.map(p=><option key={p} value={p}>{names.get(p)?.name}</option>)}</select></label>)}
        </details>}
      </div>;
    })}</div>
    <div className="ad-wrap">{flipped?<div className="ad-wrap"><span className="mc-coin">{clubs.get(winner)?.shortName}</span>
      <b>{clubs.get(winner)?.name} won the toss</b>
      {aiToss?<strong>AI chose to {plan.decision?.toLowerCase()} first</strong>:data[winner]?.toss?<strong>Owner chose to {data[winner].toss?.toLowerCase()} first</strong>:(["Bat","Bowl"] as const).map(d=><button className="ad-btn" key={d} disabled={requireOwners} aria-pressed={(plan.decision??"Bat")===d} onClick={()=>change({...plan,decision:d})}>{d} first</button>)}
    </div>:<button className="ad-btn" onClick={()=>{toss(true);if(online)reveal()}}>Flip coin</button>}
      <span className="ad-grow"/>
      <button className="ad-btn ad-go" disabled={busy||waiting} onClick={()=>startMatch(true)}><Radio/>Start live match</button>
      <button className="ad-btn" disabled={busy||waiting} onClick={()=>startMatch(false)}>Simulate next</button>
    </div>
    {!flipped&&<small>Flip the coin to see who decides whether to bat or bowl.</small>}
  </section>;
}

function downloadCard(title:string,subtitle:string,lines:string[]){
  const canvas=document.createElement("canvas");
  canvas.width=1080;canvas.height=370+lines.length*84;
  const g=canvas.getContext("2d");
  if(!g)return;
  const gradient=g.createLinearGradient(0,0,1080,canvas.height);
  gradient.addColorStop(0,"#10213c");gradient.addColorStop(1,"#045459");
  g.fillStyle=gradient;g.fillRect(0,0,1080,canvas.height);
  g.fillStyle="#66ffe3";g.fillRect(0,0,1080,12);
  g.font="bold 30px sans-serif";g.fillText("HAMMERDOWN    /    T20 SIMULATION",64,88);
  g.font="bold 66px sans-serif";g.fillStyle="white";g.fillText(title,64,184,950);
  g.font="36px sans-serif";g.fillStyle="#ffbf86";g.fillText(subtitle,64,248,950);
  lines.forEach((text,i)=>{
    g.fillStyle="#ffffff0d";g.fillRect(60,298+i*84,960,76);
    g.fillStyle="white";g.fillText(text,86,348+i*84,910);
  });
  const a=document.createElement("a");a.download="Hammerdown-"+title+".png";a.href=canvas.toDataURL();a.click();
}

export default function Tournament(){
  return <TournamentView app={useAuction()}/>;
}
export function TournamentView({app,practice}:{app:Props;practice?:PracticeCareer}){
  const {settings,franchises,players,role,activeFranchise,updateSettings,serverNow=Date.now}=app;
  const t=settings.tournament,admin=role==="admin";
  const [view,navigate]=useState("Match centre");
  const [index,select]=useState<number|null>(null);
  const [pitch,surface]=useState<Pitch>("Balanced");
  const [pace,speed]=useState<Pace>(1);
  const [conditions,enable]=useState(true);
  const [strict,requireXI]=useState(false);
  const [excluded,exclude]=useState<string[]>([]);
  const [plans,plan]=useState<Record<string,string[]>>({});
  const names=useMemo(()=>new Map(players.map(p=>[p.id,p])),[players]);
  const clubs=useMemo(()=>new Map(franchises.map(f=>[f.id,f])),[franchises]);
  const teams=new Map(franchises.map(f=>[f.id,f.shortName]));
  // Rebuild past results only after a match ends, never on ticks or tactical changes.
  const competition=useSeason(t,players);
  const policy=useCompetitionPolicy(admin&&!t&&!practice);

  const sides=useMemo(()=>t?[]:franchises.map(f=>{
    const side=makeSide(f,players,settings.season==="International"?11:settings.maxOverseasPlayingXI??4,settings.season==="International"?0:settings.minOverseasPlayingXI??0);
    const selected=f.xiSlots?.some(Boolean)?f.xiSlots:f.playingXI;
    if(!side||strict&&!side.xi.every(id=>selected?.includes(id)))return null;
    return {...side,bench:players.filter(p=>p.soldToFranchiseId===f.id&&!side.xi.includes(p.id)).map(p=>p.id)};
  }),[franchises,players,settings,strict,conditions]);
  const next=competition?.games[t?.played??0];
  const planForMatch=t?.plans?.[t.played]??defaultPlan;
  const active=useMemo(()=>t?.live&&next?
    playMatch(next,competition?.upcoming?.sides??t.sides,names,matchSeed(t.seed,t.played),planForMatch,competition?.upcoming?.day):null,
    [next,competition?.upcoming,t?.seed,t?.played,t?.sides,!!t?.live,names,planForMatch]);
  if(t&&!competition)return <div className="future"><p role="status" className="future-box">Calculating standings…</p></div>;
  if(!t||!competition){
    const participating=sides.filter((s,i)=>!excluded.includes(franchises[i].id));
    const n=participating.length,fixtures=n*(n-1)/2;
    const ready=participating.length>=2 && participating.every(Boolean);
    const start=()=>{
      if(!admin || !ready || !policy.tournaments)return;
      updateSettings({tournament:{detail:true,conditions,defaultPitch:pitch,defaultSpeed:pace,seed:crypto.getRandomValues(new Uint32Array(1))[0],played:0,
        sides:(participating as Side[]).map(s=>({...s,attack:plans[s.id]?.every(id=>s.xi.includes(id))?plans[s.id]:s.attack}))}});
    };
    return <div className="future">
      <header className="future-hero"><div><small>T20   /   ROUND ROBIN   /   PLAYOFFS</small><h1>Tournament setup</h1>
        <p>Set the teams and match defaults. Each side can select a different XI before every match.</p>
</div>
        {activeFranchise && <a className="ad-btn" href="#xi">Edit my XI</a>}
        {admin&&!policy.tournaments&&<p>New tournaments are paused.</p>}
        {admin && <button className="ad-btn ad-go" disabled={!ready||!policy.tournaments} onClick={start}>Start tournament · {participating.length} teams</button>}
      </header>
      {admin&&<section className="future-box">
        <div className="ad-wrap"><h2 className="ad-grow">Tournament settings</h2>
          <small>{participating.filter(Boolean).length} / {n} ready · {fixtures} league matches · {n<2?"Select teams":n>=4?"Two semi-finals & final":"Top two play the final"}</small>
        </div>
        <div className="future-awards">
          <label className="ad-field">Default pitch<select aria-label="Default pitch" value={pitch} onChange={e=>surface(e.target.value as Pitch)}>{surfaces.map(p=><option key={p}>{p}</option>)}</select></label>
          <label className="ad-field">Live match speed<select aria-label="Live match speed" value={pace} onChange={e=>speed(Number(e.target.value) as Pace)}>{[1,2,5].map(v=><option value={v} key={v}>{v}×</option>)}</select></label>
          {!practice&&<label className="ad-field">Lineup policy<select aria-label="Lineup policy" value={strict?"saved":"auto"} onChange={e=>requireXI(e.target.value==="saved")}><option value="auto">Fill empty XI spots</option><option value="saved">Require saved XIs</option></select></label>}
        </div>
        <label className="ad-line"><input type="checkbox" checked={conditions} onChange={e=>enable(e.target.checked)}/> Match conditions · weather, form, fatigue and injury cover</label>
        <small>Injured players sit out one match if a same-role reserve with the same overseas status is available.</small>

        <div className="ad-wrap">
          <button className="ad-btn" disabled={!excluded.length} onClick={()=>exclude([])}>Select all</button>
          <button className="ad-btn" disabled={sides.every(Boolean)} onClick={()=>exclude(franchises.filter((_,i)=>!sides[i]).map(f=>f.id))}>Ready teams only</button>
        </div>
      </section>}
      {admin && !ready && <p role="status">Select at least two teams. Exclude any incomplete squads or finish their XI before starting.</p>}
      <div className="future-pair setup-sides">{franchises.map((team,i)=>{
        const side=sides[i];
        return <section className="future-box" key={team.id} style={colors(team)}><div className="ad-line"><Crest team={team}/><h2 className="ad-grow">{team.name}</h2>
          {admin && <label className="ad-line"><input type="checkbox" style={{width:"auto"}} checked={!excluded.includes(team.id)}
            onChange={e=>exclude(e.target.checked?excluded.filter(id=>id!==team.id):[...excluded,team.id])}/> Play</label>}</div>
          {side?<><details><summary>Playing XI · {names.get(side.captain)?.name} (C)</summary><ol>{side.xi.map(id=><li key={id}>{names.get(id)?.name} {side.captain===id?"· C":side.vice===id?"· VC":""}</li>)}</ol></details>
            <details><summary>Bowling rotation · 4 overs each</summary>
            {(plans[team.id]?.every(id=>side.xi.includes(id))?plans[team.id]:side.attack).map((id,j)=><label className="future-line" key={j}>{j+1}
              <select aria-label={team.name+" bowler "+(j+1)} value={id} disabled={!admin||excluded.includes(team.id)} onChange={e=>{
                const next=(plans[team.id]?.every(id=>side.xi.includes(id))?plans[team.id]:side.attack).slice(),idx=next.indexOf(e.target.value);
                if(idx!==-1)next[idx]=id;
                next[j]=e.target.value;plan({...plans,[team.id]:next});
              }}>{side.xi.filter(p=>names.get(p)?.primaryRole!=="Wicketkeeper").map(p=><option key={p} value={p}>{names.get(p)?.name}</option>)}</select>
            </label>)}</details></>:<p role="alert">{strict?"Save a full XI first. ":""}Needs a valid XI with a keeper, five bowling options and the required overseas balance.</p>}
        </section>
      })}</div>
    </div>
  }
  const {results,table,games,total,champion,orange,purple,mvp,stats}=competition;
  const game=results[index??results.length-1]??results[results.length-1];
  const publish=(patch:Partial<Competition>)=>{if(admin)updateSettings({tournament:{...t,...patch}})};
  const run=(played:number,p?:Plan)=>{
    if(!admin)return;
    select(null);navigate("Match centre");
    publish({played,live:undefined,plans:p?{...t.plans,[t.played]:p}:t.plans});
  };
  const begin=(plan:Plan,live:boolean,manual:boolean)=>{
    if(!live){run(t.played+1,plan);return}
    select(null);
    if(!next)return;
    const delay=competition.upcoming?.day?.weather==="Rain delay"?6000:0;
    publish({plans:{...t.plans,[t.played]:plan},live:{manageFrom:manual?0:undefined,at:serverNow()+delay,position:0,teams:[next.home,next.away],paused:false,speed:t.defaultSpeed??1}});
  };
  const best=champion?seasonXI(stats,names):[];
  const fullName=(id:string)=>clubs.get(id)?.name??id;
  const top=champion&&clubs.get(champion);
  const entered=t.sides.find(s=>s.id===activeFranchise?.id);
  const tabs=[["Match centre",Radio],["Fixtures & points",CalendarDays],["Awards",Medal]] as const;
  return <div className="future mc-tournament">
    <header className="future-hero">
      <div><small>{t.friendly?"QUICK PLAY · T20":<>{results.length} / {total} MATCHES · T20</>}</small>
        {top?<div className="future-win" style={colors(top)}><Trophy/><Crest team={top}/><h1>{top.name} {t.friendly?"win the match":"win the title"}</h1></div>:
        next&&<><h1>{teams.get(next.home)} vs {teams.get(next.away)}</h1><p>{active?t.live?.paused?"Strategic timeout":"Live match":"Up next"} · {next.stage}</p></>}
      </div>
      {admin&&!t.friendly&&!champion&&!active&&<button className="ad-btn" onClick={()=>run(total)}>Finish all matches</button>}
      {entered&&<button className="ad-btn" onClick={()=>downloadCard("My tournament XI",fullName(entered.id),entered.xi.map((id,i)=>
        (i+1)+".  "+names.get(id)?.name+(id===entered.captain?" (C)":id===entered.vice?" (VC)":"")+" · "+names.get(id)?.primaryRole))}><Download/>My XI card</button>}
      {top&&t.friendly&&<button className="ad-btn ad-go" onClick={()=>window.location.reload()}>Play again</button>}
      {top&&!t.friendly&&<button className="ad-btn" onClick={()=>downloadCard("Champions",top.name,["T20 · "+total+" matches","Final · "+teams.get(game.home)+" vs "+teams.get(game.away),
        "MVP · "+names.get(mvp.id)?.name,mvp.runs+" runs · "+mvp.wickets+" wickets"])}><Download/>Champion card</button>}
    </header>
    <nav className="ad-wrap mc-nav" aria-label="Tournament">{tabs.map(([label,Icon])=>
      <button key={label} className="ad-btn" aria-pressed={view===label} onClick={()=>{navigate(label);if(label==="Match centre")select(null)}}><Icon/>{label}</button>)}</nav>
    {top&&!t.friendly&&view==="Match centre"&&<SeasonFinish settings={settings} players={players} franchises={franchises} competition={competition} host={admin} practice={practice}/>}
    {active&&t.live&&<div style={{display:view!=="Match centre"||index!==null?"none":undefined}}>
      <MatchCentre key={"live"+t.played} game={active} names={names} clubs={clubs} live={{
        solo:t.friendly?practice?.team:undefined,clock:t.live,sides:matchSides(competition.upcoming?.sides??t.sides,planForMatch,names),plan:planForMatch,now:serverNow,
        room:practice?undefined:settings.id,owner:role==="team_owner"?activeFranchise?.id:undefined,seed:t.seed,match:t.played,
        change:admin?(clock,plan)=>publish({live:clock,plans:{...t.plans,[t.played]:plan}}):undefined,
        finish:admin?()=>run(t.played+1):undefined
      }}/>
    </div>}
    {view==="Match centre"&&<>
      {active&&index!==null&&<button className="ad-btn ad-go" onClick={()=>select(null)}>Back to live match</button>}
      {next&&!active&&index===null&&competition.upcoming?.day&&<DayReport day={competition.upcoming.day} names={names}/>}
      {next&&!active&&index===null&&<MatchSetup solo={t.friendly?practice?.team:undefined} reveal={()=>publish({tossRound:t.played})} key={t.played} t={{...t,sides:competition.upcoming?.sides??t.sides}} fixture={next} names={names} clubs={clubs} begin={begin}
        room={practice?undefined:settings.id} owner={role==="team_owner"?activeFranchise?.id:undefined} admin={admin} practice={!!practice}
        min={settings.season==="International"?0:settings.minOverseasPlayingXI??0} max={settings.season==="International"?11:settings.maxOverseasPlayingXI??4}/> }
      {index!==null&&!active&&<button className="ad-btn" onClick={()=>select(null)}>Back to latest match</button>}
      {game&&(!active||index!==null)&&<MatchCentre key={game.stage+game.home+game.away} plan={t.plans?.[index??results.length-1]} game={game} names={names} clubs={clubs}/>}
    </>}
    {view==="Fixtures & points"&&<div className="future-layout">
      <div className="future-box"><h2>Points table</h2><div className="future-table"><table>
        <thead><tr>{["Team","P","W","L","NRR","Pts"].map(h=><th key={h}>{h}</th>)}</tr></thead>
        <tbody>{table.map((l,i)=><tr className="mc-rank" key={l.team+l.played} style={{animationDelay:i*22+"ms"}}><th>{i+1} · {teams.get(l.team)}</th><td>{l.played}</td><td>{l.won}</td><td>{l.played-l.won}</td><td>{l.nrr.toFixed(3)}</td><td><b>{l.points}</b></td></tr>)}</tbody>
      </table></div></div>
      <div className="future-box"><h2>Fixtures</h2><div className="future-feed">{games.map((g,i)=><button className="future-line" key={i} disabled={!results[i]&&i!==t.played}
        onClick={()=>{select(i===t.played?null:i);navigate("Match centre")}}>
        <span>{g.stage} · {teams.get(g.home)} v {teams.get(g.away)}</span><b>{results[i]?teams.get(results[i].winner)+" won":i===t.played?active?"Live":"Next":"—"}</b></button>)}</div></div>
    </div>}
    {view==="Awards"&&<>
      <Records results={results} names={names} clubs={clubs}/>
      {results.length>0&&<div className="future-pair">{(["runs","wickets"] as const).map(stat=>
        <section key={stat} className="future-box"><h3>{stat==="runs"?"Orange":"Purple"} cap race</h3>
          {stats.slice().sort((a,b)=>b[stat]-a[stat]).slice(0,5).map((s,i)=>
            <div className="ad-line" key={s.id}><small>#{i+1}</small><Photo p={names.get(s.id)!}/>
            <span className="ad-grow">{names.get(s.id)?.name}</span><b>{s[stat]} {stat}</b></div>)}
        </section>)}</div>}
      {!results.length?<p className="future-box">Awards appear after the first match.</p>:<div className="future-awards">{[orange,purple,mvp].map((stat,i)=><div key={i} className="future-box draft-roster" style={colors(clubs.get(stat.team)!)}>
        <small>{["Orange cap","Purple cap","MVP"][i]} · {teams.get(stat.team)}</small><div className="ad-line"><Photo p={names.get(stat.id)!}/><b>{names.get(stat.id)?.name}</b></div>
        {stat.runs} runs · {stat.wickets} wickets</div>)}</div>}
      {champion?<div className="future-box"><div className="ad-wrap"><h2 className="ad-grow">Team of the Tournament</h2>
        <button className="ad-btn" onClick={()=>downloadCard("Team of the Tournament",fullName(champion)+" · Champions",best.map((s,i)=>(i+1)+".  "+names.get(s.id)?.name+" · "+teams.get(s.team)+" · "+s.runs+" runs / "+s.wickets+" wkts"))}><Download/>Download XI</button></div>
        <small>Simulation impact · 1 point per run and 25 per wicket, with spots reserved for each role.</small>
        {best.map((s,i)=><div className="future-row" key={s.id}><b>{i+1}</b><Photo p={names.get(s.id)!}/><div className="ad-grow"><b>{names.get(s.id)?.name}</b><small>{names.get(s.id)?.primaryRole} · {teams.get(s.team)}</small></div>
          <b>{s.runs} runs · {s.wickets} wkts</b></div>)}
      </div>:<p>The tournament XI is announced after the final.</p>}
    </>}
  </div>;
}
