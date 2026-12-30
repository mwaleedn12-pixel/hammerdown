import {useEffect,useMemo,useState} from "react";
import {Trophy,Play,Pause} from "lucide-react";
import {useAuction} from "@/context/AuctionContext";
import {makeSide,season,type Side,type Match} from "@/lib/tournament";
import type {Player} from "@/types/auction";
import {Crest,Photo} from "../admin/ui";
import "./future.css";

const overs=(n:number)=>Math.floor(n/6)+"."+n%6;

function Scorecard({game,names,teams}:{game:Match;names:Map<string,Player>;teams:Map<string,string>}){
  const balls=game.first.balls.concat(game.second.balls);
  const [position,seek]=useState(balls.length),[playing,play]=useState(false);
  useEffect(()=>{
    if(!playing)return;
    if(position>=balls.length){play(false);return}
    const id=setTimeout(()=>seek(position+1),350);
    return ()=>clearTimeout(id);
  },[playing,position,balls.length]);
  const complete=position===balls.length;
  return <section className="future-box">
    <div className="ad-wrap"><h2>{game.stage} · {teams.get(game.home)} vs {teams.get(game.away)}</h2>
      <button className="ad-btn" onClick={()=>{if(complete)seek(0);play(!playing)}}>{playing?<Pause/>:<Play/>}{playing?"Pause":complete?"Replay":"Play"}</button>
      <button className="ad-btn" onClick={()=>{seek(balls.length);play(false)}}>Full score</button>
    </div>
    <input aria-label="Ball by ball" type="range" value={position} min={0} max={balls.length} onChange={e=>seek(+e.target.value)}/>
    <div className="future-pair">{[game.first,game.second].map((inning,i)=>{
      const delivered=inning.balls.slice(0,Math.max(0,position-(i?game.first.balls.length:0)));
      const last=delivered[delivered.length-1];
      return <div key={inning.team}><small>{teams.get(inning.team)} · {overs(delivered.length)} overs</small>
        <h2>{last?.score??0}/{last?.wickets??0}</h2>
        <details><summary>Batting & bowling</summary>
          {Array.from(new Set(delivered.map(b=>b.bat))).map(id=>{
            const events=delivered.filter(b=>b.bat===id);
            return <div className="future-line" key={id}>{names.get(id)?.name}<b>{events.reduce((s,x)=>s+x.runs,0)} ({events.length})</b></div>
          })}
          <hr/>{Array.from(new Set(delivered.map(b=>b.bowl))).map(id=>{
            const events=delivered.filter(b=>b.bowl===id);
            return <div className="future-line" key={id}>{names.get(id)?.name}<b>{events.filter(b=>b.out).length}/{events.reduce((s,x)=>s+x.runs,0)} · {overs(events.length)}</b></div>
          })}
        </details>
      </div>
    })}</div>
    {complete && <h3>{teams.get(game.winner)} won {game.tieBreak?"· "+game.tieBreak:""}</h3>}
    <details open><summary>Commentary</summary><div className="future-feed">
      {balls.slice(0,position).reverse().map((b,i)=>{
        const n=position-i;
        return <p key={n}><b>{overs(n>game.first.balls.length?n-game.first.balls.length:n)}</b> · {names.get(b.bowl)?.name} to {names.get(b.bat)?.name} — {b.out?"Wicket!":b.runs===6?"Six!":b.runs===4?"Four!":b.runs?b.runs+" run"+(b.runs===1?"":"s"):"Dot ball"}</p>
      })}
    </div></details>
  </section>;
}

export default function Tournament(){
  const {settings,franchises,players,role,activeFranchise,updateSettings}=useAuction();
  const t=settings.tournament, admin=role==="admin";
  const [index,select]=useState<number|null>(null);
  const [excluded,exclude]=useState<string[]>([]);
  const [plans,plan]=useState<Record<string,string[]>>({});
  const names=useMemo(()=>new Map(players.map(p=>[p.id,p])),[players]);
  const teams=new Map(franchises.map(f=>[f.id,f.shortName]));
  const competition=useMemo(()=>t?season(t,players):null,[t,players]);
  const sides=useMemo(()=>franchises.map(f=>makeSide(f,players,settings.maxOverseasPlayingXI??4,
    settings.season==="International"?0:settings.minOverseasPlayingXI??0)),[franchises,players,settings]);
  if(!t||!competition){
    const participating=sides.filter((s,i)=>!excluded.includes(franchises[i].id));
    const ready=participating.length>=2 && participating.every(Boolean);
    const start=()=>{
      if(!admin || !ready)return;
      updateSettings({tournament:{seed:crypto.getRandomValues(new Uint32Array(1))[0],played:0,
        sides:(participating as Side[]).map(s=>({...s,attack:plans[s.id]?.every(id=>s.xi.includes(id))?plans[s.id]:s.attack}))}});
    };
    return <div className="future">
      <header className="future-hero"><div><small>20 OVERS · ROUND ROBIN · PLAYOFFS</small><h1>Tournament setup</h1>
        <p>Check the batting order before starting. Empty spots are filled from each squad. The XI and five-bowler rotation are fixed at the start.</p>
        <p>Simulated outcomes use player roles, past prices and a shared random draw.</p></div>
        {activeFranchise && <a className="ad-btn" href="#xi">Edit my XI</a>}
        {admin && <button className="ad-btn ad-go" disabled={!ready} onClick={start}>Start tournament · {participating.length} teams</button>}
      </header>
      {admin && !ready && <p role="status">Select at least two teams. Exclude any incomplete squads or finish their XI before starting.</p>}
      <div className="future-pair">{franchises.map((team,i)=>{
        const side=sides[i];
        return <section className="future-box" key={team.id}><div className="ad-line"><Crest team={team}/><h2>{team.name}</h2>
          {admin && <label className="ad-line"><input type="checkbox" style={{width:"auto"}} checked={!excluded.includes(team.id)}
            onChange={e=>exclude(e.target.checked?excluded.filter(id=>id!==team.id):[...excluded,team.id])}/> Play</label>}</div>
          {side?<><ol>{side.xi.map(id=><li key={id}>{names.get(id)?.name} {side.captain===id?"· C":side.vice===id?"· VC":""}</li>)}</ol>
            <small>Bowling rotation · 4 overs each</small>
            {(plans[team.id]?.every(id=>side.xi.includes(id))?plans[team.id]:side.attack).map((id,j)=><label className="future-line" key={j}>{j+1}
              <select aria-label={team.name+" bowler "+(j+1)} value={id} disabled={!admin||excluded.includes(team.id)} onChange={e=>{
                const next=(plans[team.id]?.every(id=>side.xi.includes(id))?plans[team.id]:side.attack).slice(),idx=next.indexOf(e.target.value);
                if(idx!==-1)next[idx]=id;
                next[j]=e.target.value;plan({...plans,[team.id]:next});
              }}>{side.xi.filter(p=>names.get(p)?.primaryRole!=="Wicketkeeper").map(p=><option key={p} value={p}>{names.get(p)?.name}</option>)}</select>
            </label>)}</>:<p role="alert">Needs a valid XI with a keeper, five bowling options and the required overseas balance.</p>}
        </section>
      })}</div>
    </div>
  }
  const {results,table,games,total,champion,orange,purple,mvp}=competition;
  const game=results[index??results.length-1];
  const next=games[results.length];
  const run=(played:number)=>{select(null);updateSettings({tournament:{...t,played}})};
  return <div className="future">
    <header className="future-hero"><div><small>T20 · {results.length} / {total} MATCHES</small>
      {champion?<div className="future-win"><Trophy/><h1>{franchises.find(f=>f.id===champion)?.name} win the title</h1></div>:
        <><h1>{teams.get(next.home)} vs {teams.get(next.away)}</h1><p>Up next · {next.stage}</p></>}
      </div>
      {admin && !champion && <div className="ad-wrap"><button className="ad-btn ad-go" onClick={()=>run(t.played+1)}>Simulate next</button>
        <button className="ad-btn" onClick={()=>run(total)}>Finish all matches</button></div>}
    </header>
    {!!results.length && <div className="future-awards">{[orange,purple,mvp].map((stat,i)=><div key={i} className="future-box">
      <small>{["Orange cap","Purple cap","MVP"][i]}</small><div className="ad-line"><Photo p={names.get(stat.id)!}/><b>{names.get(stat.id)?.name}</b></div>
      {stat.runs} runs · {stat.wickets} wickets</div>)}</div>}
    <div className="future-layout">
      <div className="future-box"><h2>Points table</h2><div className="future-table"><table>
        <thead><tr>{["Team","P","W","L","NRR","Pts"].map(h=><th key={h}>{h}</th>)}</tr></thead>
        <tbody>{table.map(l=><tr key={l.team}><th>{teams.get(l.team)}</th><td>{l.played}</td><td>{l.won}</td><td>{l.played-l.won}</td><td>{l.nrr.toFixed(3)}</td><td><b>{l.points}</b></td></tr>)}</tbody>
      </table></div></div>
      <div className="future-box"><h2>Fixtures</h2><div className="future-feed">{games.map((g,i)=><button className="future-line" key={i} disabled={!results[i]} aria-pressed={game===results[i]&&!!game} onClick={()=>select(i)}>
        <span>{g.stage} · {teams.get(g.home)} v {teams.get(g.away)}</span><b>{results[i]?teams.get(results[i].winner)+" won":"—"}</b></button>)}</div></div>
    </div>
    {game&&<Scorecard key={game.stage+game.home+game.away} game={game} names={names} teams={teams}/>}
  </div>
}
