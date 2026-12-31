import {useEffect,useState} from "react";
import {Check,ChevronRight,ShieldCheck} from "lucide-react";
import {careerApi} from "@/lib/careerApi";
import {scoped} from "@/lib/supabase";
import {battingOrder,decisionAt,rotationOptions,swapAt,validLineup,type Lineup,type Match,type Plan,type Side} from "@/lib/tournament";
import type {Franchise,Player} from "@/types/auction";
import {Crest,Photo} from "../admin/ui";
import {colors} from "../admin/model";

type Roster=Map<string,Player>;
type Clubs=Map<string,Franchise>;
type Choice={position:number;player:string;partner?:string};
export function useTeamInputs<T>(room:string|undefined,stamp:string,host:boolean,active:boolean){
  const [inbox,save]=useState<{stamp:string;data:Record<string,T>}>();
  const [busy,wait]=useState(false),[error,tell]=useState("");
  const online=!!room&&scoped&&active;
  const data=inbox?.stamp===stamp?inbox.data:{};
  useEffect(()=>{
    if(!online)return;
    let stop=false,timer:ReturnType<typeof setTimeout>;
    const controller=new AbortController();
    async function read(){
      try{
        const result=await careerApi<Record<string,T>>("hd_match_choices_for",{r:room,stamp},controller.signal);
        if(!stop){
          save(prev=>prev?.stamp===stamp&&JSON.stringify(prev.data)===JSON.stringify(result)?prev:{stamp,data:result});
          tell("");
        }
      }catch(e){
        if(!stop)tell((e as Error).message.includes("future-draft.sql")?"Install match-controls.sql to enable owner selections.":(e as Error).message);
      }
      if(!stop&&host)timer=setTimeout(read,stamp.endsWith("/xi")?2500:1200);
    }
    if(host||!busy)void read();
    return ()=>{stop=true;clearTimeout(timer);controller.abort()};
  },[room,stamp,host,online,busy]);
  async function latest(){
    if(!online||!host)return data;
    wait(true);
    try{
      const response=await careerApi<Record<string,T>>("hd_match_choices_for",{r:room,stamp});
      save({stamp,data:response});tell("");
      return response;
    }catch(e){
      if((e as Error).message.includes("future-draft.sql"))return data;
      tell((e as Error).message);
      return null;
    }finally{wait(false)}
  }
  async function submit(choice:T){
    if(!online||host||busy)return false;
    wait(true);
    try{
      const response=await careerApi<Record<string,T>>("hd_match_choices_for",{r:room,stamp,choice});
      save({stamp,data:response});tell("");return true;
    }catch(e){tell((e as Error).message);return false}finally{wait(false)}
  }
  return {data,submit,error,busy,online,latest};
}

export function LineupPicker({side,names,club,min,max,commit,saved,busy}:{side:Side;names:Roster;club:Franchise;min:number;max:number;commit:(xi:Lineup)=>void|Promise<boolean>;saved?:Lineup;busy?:boolean}){
  const [draft,set]=useState<Lineup>();
  const current=draft??saved??side;
  const {xi,captain,vice,attack}=current;
  const eligible=side.xi.concat(side.bench??[]);
  const fielders=xi.filter(id=>names.get(id)?.primaryRole!=="Wicketkeeper");
  function swap(i:number,id:string){
    const order=xi.slice(),from=xi[i],other=xi.indexOf(id);
    if(other!==-1)order[other]=from;
    order[i]=id;
    const replace=(p:string)=>p===from&&other<0?id:p;
    const bowlers=Array.from(new Set([...attack.map(replace),...order])).filter(p=>names.get(p)?.primaryRole!=="Wicketkeeper").slice(0,5);
    set({xi:order,captain:replace(captain),vice:replace(vice),attack:bowlers});
  }
  const foreign=xi.filter(id=>names.get(id)?.isOverseas).length;
  const legal=validLineup(side,current,names,min,max);
  return <details className="playing-selector" style={colors(club)}>
    <summary><ShieldCheck size={16}/> Choose playing XI {saved&&!draft?"· Confirmed":draft?"· Unsaved":""}</summary>
    <p>Swap any starter with a reserve or change the batting order. This applies to the next match only.</p>
    <div className="xi-select-list">{xi.map((id,i)=><label key={i}>
      <b>{i+1}</b><Photo p={names.get(id)!}/>
      <select aria-label={club.name+" XI slot "+(i+1)} value={id} onChange={e=>swap(i,e.target.value)}>
        {eligible.map(p=><option key={p} value={p}>{names.get(p)?.name} · {names.get(p)?.primaryRole}{xi.includes(p)?"":" · Bench"}</option>)}
      </select>
    </label>)}</div>
    <div className="match-pair">{(["captain","vice"] as const).map(key=><label key={key}>{key==="captain"?"Captain":"Vice-captain"}
      <select value={current[key]} onChange={e=>set({...current,[key]:e.target.value})}>
        {xi.map(p=><option key={p} disabled={p===(key==="captain"?vice:captain)} value={p}>{names.get(p)?.name}</option>)}
      </select></label>)}</div>
    <strong>Bowling options</strong>
    {attack.map((id,i)=><label key={i} className="future-line">{i+1}
      <select aria-label={club.name+" attack "+(i+1)} value={id} onChange={e=>{
        const p=e.target.value,next=attack.slice(),j=attack.indexOf(p);
        if(j!==-1)next[j]=id;
        next[i]=p;set({...current,attack:next});
      }}>{fielders.map(p=><option key={p} value={p}>{names.get(p)?.name}</option>)}</select>
    </label>)}
    <small>{max<11?foreign+" overseas · allowed "+min+"–"+max+" · ":""}Keeper {xi.some(p=>names.get(p)?.primaryRole==="Wicketkeeper")?"✓":"required"} · {attack.length}/5 bowlers</small>
    <div className="ad-wrap"><button className="ad-btn" onClick={()=>set(undefined)}>Discard edits</button>
      <button className="ad-btn ad-go" disabled={!legal||busy} onClick={async e=>{
        const panel=e.currentTarget.closest("details");
        const sent=commit({xi,attack,captain,vice});
        if(sent&&!(await sent))return;
        set(undefined);
        if(panel)panel.open=false;
      }}><Check/> {busy?"Saving…":"Confirm XI"}</button></div>
  </details>;
}

type Props={game:Match;position:number;sides:Side[];plan:Plan;clubs:Clubs;names:Roster;owner?:string;room?:string;stamp:string;resume?:(p:Plan,automatic:boolean)=>void};
export function MatchDecision({game,position,sides,plan,clubs,names,owner,room,stamp,resume}:Props){
  const turn=decisionAt(game,position)!;
  const bat=sides.find(s=>s.id===turn.bat)!,field=sides.find(s=>s.id===turn.field)!;
  const innings=turn.chase?game.second:game.first;
  const last=innings.balls[turn.count-1];
  const order=battingOrder(bat,plan);
  const options=turn.over>=0?rotationOptions(field,plan,turn.over):new Map<string,string[]>();
  const [chosen,choose]=useState<Record<string,Choice>>({});
  const tasks=[...(turn.batter>=0&&turn.batter<10?[bat]:[]),...(turn.over>=0?[field]:[])];
  const host=!!resume;
  const {data,submit,busy,error,online}=useTeamInputs<Choice>(room,stamp,host,host||tasks.some(t=>t.id===owner));
  function candidates(team:Side){return team===bat?order.slice(turn.batter):Array.from(options.keys())}
  function pick(team:Side){
    const row=data[team.id],pool=candidates(team);
    if(row?.position===position&&pool.includes(row.player)&&
      (team!==bat||turn.batter!==0||row.partner&&row.partner!==row.player&&pool.includes(row.partner)))return row;
  }
  function selection(team:Side):Choice{
    const pool=candidates(team);
    return pick(team)??chosen[team.id]??{position,player:pool[0],partner:pool[1]};
  }
  function proceed(automatic=false){
    const next={...plan};
    for(const team of tasks){
      const {player,partner}=selection(team);
      if(team===bat){
        const list=swapAt(order,turn.batter,order.indexOf(player));
        if(turn.batter===0&&partner){const i=list.indexOf(partner);[list[1],list[i]]=[partner,list[1]];}
        next.batting={...plan.batting,[team.id]:list};
      }else next.bowling={...plan.bowling,[team.id]:options.get(player)!};
    }
    resume?.(next,automatic);
  }
  const ready=host&&online&&tasks.length>0&&tasks.every(t=>pick(t));
  useEffect(()=>{if(ready)proceed()},[ready]);
  return <section className="match-stop future-box" aria-label="Captain decisions">
    <div className="ad-wrap"><h3 className="ad-grow">{turn.chase?"Chase":"First innings"} · {turn.over>=0?"Over "+(turn.over+1):"Wicket down"}</h3><small>PLAY PAUSED</small></div>
    <div className="captain-score" role="status">
      <b>{clubs.get(bat.id)?.shortName} {last?.score??0}/{last?.wickets??0}</b>
      <span>{Math.floor(turn.count/6)}.{turn.count%6} overs</span>
      {turn.chase&&<span>Target {game.target??game.first.runs+1}</span>}
      {last?.out&&<span>Out · {names.get(last.bat)?.name}</span>}
    </div>
    <div className="match-tasks">{tasks.map(team=>{
      const club=clubs.get(team.id)!,batting=team===bat;
      const action=batting?(turn.batter?"Next batter":"Opening pair"):"Bowler for over "+(turn.over+1);
      const selected=selection(team),submitted=pick(team);
      const canEdit=(host||owner===team.id&&online)&&!submitted;
      return <article key={team.id} style={colors(club)}>
        <div className="ad-line"><Crest team={club}/><div><small>{club.name}</small><b>{action}</b></div></div>
        {canEdit?(batting&&!turn.batter?["player","partner"] as const:["player"] as const).map(key=>
          <label key={key} className="match-pick"><Photo p={names.get(selected[key]!)!}/>
            <select aria-label={action+" "+key} value={selected[key]} disabled={busy} onChange={e=>{
              const next={...selected,[key]:e.target.value};
              if(next.player===next.partner)next[key==="player"?"partner":"player"]=selected[key]!;
              choose({...chosen,[team.id]:next});
            }}>{candidates(team).map(id=><option value={id} key={id}>{names.get(id)?.name} · {names.get(id)?.primaryRole}</option>)}</select>
          </label>):<p>{submitted?"Confirmed · "+names.get(submitted.player)?.name:"Waiting for "+club.shortName}</p>}
        {!batting&&canEdit&&<small>{4-innings.balls.slice(0,turn.count).filter(b=>b.bowl===selected.player).length/6} overs left for {names.get(selected.player)?.name}</small>}
        {!host&&canEdit&&<button className="ad-btn ad-go" disabled={busy} onClick={()=>submit(selected)}>Lock choice</button>}
      </article>;
    })}</div>
    {error&&<small role="alert">{error}</small>}
    {host&&<div className="ad-wrap"><button className="ad-btn" onClick={()=>proceed(true)}>Auto-play rest</button>
      <button className="ad-btn ad-go" onClick={()=>proceed()}>Continue play <ChevronRight/></button></div>}
    {host&&online&&<small>Owner choices apply automatically. Continue play fills any missing choices with the selections above.</small>}
  </section>;
}
