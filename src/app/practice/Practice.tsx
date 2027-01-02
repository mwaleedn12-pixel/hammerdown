"use client";
import {useEffect,useRef,useState} from "react";
import {ArrowUpRight,Check,ChevronRight,Gavel,History,Layers,Trophy,Zap} from "lucide-react";
import {useSecondsLeft} from "@/components/useSecondsLeft";
import {GameNav} from "@/components/GameNav";
import {useMotionPreference,usePreference} from "@/components/HammerdownFrame";
import dynamic from "next/dynamic";
import {DEFAULT_SETTINGS,type AuctionSetup} from "@/context/AuctionContext";
import {newDraft,teams,colors,code,teamName,leagueMoney,limits} from "../admin/model";
import {Crest,Photo} from "../admin/ui";

import {baseline,platformCatalogue} from "@/lib/platform";
import {eligibleDraft,pickBidder} from "@/lib/franchiseAI";
import {personalities,recommendations} from "@/lib/ratings";
import {getNextMinimumIncrement,validateBid} from "@/lib/rules";
import type {AuctionSettings,Player,WatchlistItem} from "@/types/auction";
import "../admin/admin.css";
import "../auction/room.css";
import "../admin/desk-refresh.css";
import "../auction/future.css";

const loadDraft=()=>import("../auction/DraftRoom").then(m=>m.DraftView);
const DraftView=dynamic(loadDraft,{loading:()=> <p role="status">Opening draft board…</p>});
const loadCup=()=>import("../auction/Tournament").then(m=>m.TournamentView);
const LocalCup=dynamic(loadCup,{loading:()=> <p>Opening match centre…</p>});
function shuffle<T>(list:T[]){
  const a=list.slice();
  for(let i=a.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [a[i],a[j]]=[a[j],a[i]];
  }
  return a;
}
function start(base:AuctionSettings,mine:string,level:"Easy"|"Medium"|"Hard",draft:boolean){
  const {settings,franchises}=newDraft(base,"Solo practice","");
  const bots=franchises.filter(t=>t.id!==mine);
  settings.botBiddingEnabled=true;
  settings.aiOwners=Object.fromEntries(bots.map(t=>[t.id,level]));
  settings.aiStyles=Object.fromEntries(bots.map((t,i)=>[t.id,personalities[i%5]]));
  const order=shuffle(franchises.map(t=>t.id));
  if(draft)settings.draft={snake:true,seconds:30,revision:0,picks:[],deadline:Date.now()+30000,
    order:Array.from({length:18},(_,r)=>r%2?order.slice().reverse():order).flat()};
  const pool=shuffle(platformCatalogue(baseline));
  return {settings,franchises:franchises.map(t=>({...t,isClaimed:t.id===mine,squadCount:0,remainingPurse:45e7})),
    players:pool,lot:0,amount:0,leader:"",passed:false,result:"",mine,deadline:Date.now()+10000};
}
type Game=ReturnType<typeof start>;
function draftPick(g:Game,items:WatchlistItem[],id?:string):Game{
  const d=g.settings.draft!,picks=d.picks!,team=d.order![picks.length];
  if(!team || (id && team!==g.mine))return g;
  const pool=eligibleDraft(g.players,team,Math.floor(picks.length/g.franchises.length)+1).players;
  const ai=g.settings.aiOwners?.[team];
  const wanted=team===g.mine && items.map(w=>pool.find(p=>p.id===w.playerId)).find(Boolean);
  const offset=ai==="Easy"?4:ai==="Medium"?2:1;
  const best=id||wanted?[]:recommendations(pool,g.players,team,g.settings.aiStyles?.[team],offset);
  const p=id?pool.find(p=>p.id===id):wanted||best[Math.floor(Math.random()*Math.min(best.length,offset))]?.p;
  if(!p)return {...g,result:"No eligible players remain. Start a new practice session."};
  return {...g,settings:{...g.settings,draft:{...d,revision:d.revision+1,deadline:Date.now()+d.seconds*1000,
    picks:[...picks,{team,player:p.id,auto:!id}]}},
    players:g.players.map(x=>x===p?{...x,status:"sold",soldToFranchiseId:team,soldPrice:0}:x),
    franchises:g.franchises.map(t=>t.id===team?{...t,squadCount:t.squadCount+1}:t)};
}
function nextPractice(fresh:Pick<AuctionSetup,'settings'|'franchises'|'players'>,mine:string):Game{
  const {settings,franchises}=fresh;
  const draft=settings.draft;
  const players=shuffle(fresh.players).map(p=>({...p}));
  if(draft){
    const order=shuffle(franchises.map(t=>t.id));
    draft.order=Array.from({length:18},(_,i)=>i%2&&draft.snake?order.slice().reverse():order).flat();
    draft.picks=[];
    draft.deadline=Date.now()+draft.seconds*1000;
    if(draft.retained)for(const team of order){
      const p=players.find(p=>p.id===draft.retained![team])!;
      Object.assign(p,{status:"sold",soldToFranchiseId:team,soldPrice:0});
      franchises.find(t=>t.id===team)!.squadCount=1;
      draft.picks.push({player:p.id,team,auto:false,retained:true});
    }
  }
  return {settings,players,franchises:franchises.map(t=>({...t,isClaimed:t.id===mine})),lot:0,amount:0,leader:"",passed:false,result:"",mine,deadline:Date.now()+10000};
}
function closeLot(g:Game,p:Player):Game{
  const winner=g.franchises.find(t=>t.id===g.leader);
  return {...g,result:p.name+(winner?" → "+winner.name+" · "+leagueMoney(g.settings)(g.amount):" · Unsold"),
    players:g.players.map(x=>x!==p?x:winner?{...x,soldToFranchiseId:g.leader,status:"sold",soldPrice:g.amount}:{...x,status:"unsold"}),
    franchises:g.franchises.map(t=>t===winner?{...t,squadCount:t.squadCount+1,remainingPurse:t.remainingPurse-g.amount}:t)};
}
function nextPrice(g:Game){
  return g.amount?g.amount+getNextMinimumIncrement(g.amount,g.settings.basePrices):g.players[g.lot].basePrice;
}
// Once the human passes there is no input to wait for. Settle using the
// same increment, purse and eligibility checks as the timed AI.
function pass(g:Game,p:Player){
  let state={...g,passed:true};
  const active=state.players.filter(x=>x.soldToFranchiseId);
  for(let i=0;i<512;i++){
    const next=pickBidder(state.settings,active,state.franchises,p,state.leader,state.amount,{});
    if(!next)break;
    state={...state,amount:nextPrice(state),leader:next.id};
  }
  return closeLot(state,p);
}
function Countdown({end}:{end:number}){
  const seconds=useSecondsLeft(end);
  return <b data-urgent={seconds<=5}>{seconds}s</b>;
}

export function Practice({initial,leave}:{initial?:{room:AuctionSetup;mine:string};leave?:()=>void}={}){

  const [bright]=usePreference("hammerdown.bright",false);
  const {moving}=useMotionPreference();
  const settings=initial?.room.settings??DEFAULT_SETTINGS;
  const [mine,choose]=useState(initial?.mine??teams[0].id);
  const [level,difficulty]=useState<"Easy"|"Medium"|"Hard">("Medium");
  const [game,play]=useState<Game|undefined>(()=>initial?nextPractice({...initial.room,settings:{...initial.room.settings,draft:initial.room.settings.draft&&{...initial.room.settings.draft}},franchises:initial.room.franchises.map(f=>({...f}))},initial.mine):undefined);
  const money=leagueMoney(game?.settings??settings);
  const [items,list]=useState<WatchlistItem[]>([]);
  const [fast,speed]=useState(false);
  const [cup,openCup]=useState(false);
  const [building,progress]=useState(0);
  const [paused,park]=useState<{game:Game;cup:boolean;at:number;level:typeof level;items:typeof items}>();
  const [fromSquad,markSquad]=useState(false);
  const chosen=teams.find(team=>team.id===mine)??teams[0];
  const previewRun=useRef(0);
  // Keep the game itself in memory. History only stores a marker, never a squad.
  const practiceStep=useRef(false);
  function enterGame(){
    if(initial||practiceStep.current)return;
    if(history.state?.hdPractice){practiceStep.current=true;return}
    history.pushState({hdInternal:true,hdPractice:true},"",location.pathname+location.search);
    practiceStep.current=true;
  }
  const leaving=useRef(false);
  function closeGame(){
    previewRun.current++;
    progress(0);
    if(leave){leave();return}
    if(game&&!leaving.current)park({game,cup,at:Date.now(),level,items});
    leaving.current=false;
    play(undefined);openCup(false);list([]);markSquad(false);
    if(location.hash)history.replaceState(history.state,"",location.pathname+location.search);
    window.scrollTo(0,0);
  }
  function back(){
    if(cup&&fromSquad){openCup(false);return}
    if(practiceStep.current && history.state?.hdPractice){
      history.back();
      return;
    }
    closeGame();
  }
  function resume(){
    if(!paused)return;
    enterGame();
    const game=paused.game,elapsed=Date.now()-paused.at;
    const {draft,tournament}=game.settings;
    const live=tournament?.live;
    const settings={...game.settings};
    if(draft?.deadline)settings.draft={...draft,deadline:draft.deadline+elapsed};
    if(tournament&&live)settings.tournament={...tournament,live:{...live,at:live.at+elapsed}};
    choose(game.mine);difficulty(paused.level);list(paused.items);openCup(paused.cup);
    play({...game,settings,deadline:game.deadline+elapsed});park(undefined);
  }
  function launch(kind:string){
    enterGame();
    park(undefined);
    if(kind==="draft"||kind==="auction")play(start(settings,mine,level,kind==="draft"));
    else void preview(kind==="quick");
    window.scrollTo(0,0);
  }
  const controls=useRef({closeGame,resume});
  controls.current={closeGame,resume};
  useEffect(()=>{
    if(initial)return;
    function sync(event:PopStateEvent){
      if(location.pathname!=="/practice")return;
      const inside=!!event.state?.hdPractice;
      if(inside===practiceStep.current)return;
      practiceStep.current=inside;
      if(inside)controls.current.resume();
      else controls.current.closeGame();
    }
    window.addEventListener("popstate",sync);
    return ()=>{
      window.removeEventListener("popstate",sync);
    };
  },[initial]);
  const opened=useRef(false);
  useEffect(()=>{
    if(!initial&&!opened.current&&["#tournament","#quick"].includes(location.hash)){
      opened.current=true;
      const quick=location.hash==="#quick";
      history.replaceState(history.state,"",location.pathname+location.search);
      enterGame();
      void preview(quick);
    }
  },[]);
  async function preview(quick=false){
    const run=++previewRun.current;
    // Fetch the match view while drafting, without blocking the next paint.
    void loadCup().catch(()=>{});
    progress(1);
    let nextYield=performance.now()+8;
    let g=start(settings,mine,level,true);
    const total=g.settings.draft!.order!.length;
    for(let i=0;i<total;i++){
      if(performance.now()>=nextYield){
        progress(i+1);
        await new Promise(resolve=>setTimeout(resolve,0));
        if(previewRun.current!==run)return;
        nextYield=performance.now()+8;
      }
      g=draftPick(g,[]);
      if(g.result)break;
    }
    if(quick&&!g.result){
      const {makeSide}=await import("@/lib/tournament");
      const opponent=g.franchises.filter(f=>f.id!==mine);
      const sides=[g.franchises.find(f=>f.id===mine)!,opponent[Math.floor(Math.random()*opponent.length)]].map(f=>{
        const side=makeSide(f,g.players);
        return side&&{...side,bench:g.players.filter(p=>p.soldToFranchiseId===f.id&&!side.xi.includes(p.id)).map(p=>p.id)};
      });
      if(sides[0]&&sides[1])g={...g,settings:{...g.settings,tournament:{friendly:true,seed:crypto.getRandomValues(new Uint32Array(1))[0],detail:true,conditions:true,played:0,defaultSpeed:2,sides:[sides[0],sides[1]]}}};
    }
    if(previewRun.current!==run)return;
    progress(0);play(g);openCup(!g.result);
  }
  const d=game?.settings.draft;
  const turn=d?.order?.[d.picks!.length];
  const me=game?.franchises.find(t=>t.id===mine);
  const p=game?.players[game.lot];
  const completed=d?!turn:!p||game?.franchises.every(t=>t.squadCount>=game.settings.maxSquadSize);
  useEffect(()=>{
    if(!game||cup||completed||game.result||!p)return;
    if(d){
      const delay=turn===mine?Math.max(0,d.deadline!-Date.now()):!d.picks?.length?1850:fast?240:1600;
      const timer=setTimeout(()=>play(draftPick(game,items)),delay);
      return ()=>clearTimeout(timer);
    }
    const g=game;
    const close=setTimeout(()=>play(closeLot(g,p)),Math.max(0,g.deadline-Date.now()));
    const tick=setTimeout(()=>{
      if(Date.now()>=g.deadline)return;
      const bot=pickBidder(g.settings,g.players,g.franchises,p,g.leader,g.amount,{});
      if(bot)play({...g,amount:nextPrice(g),leader:bot.id,deadline:Date.now()+10000});
      else if(g.passed||g.leader===mine)play(closeLot(g,p));
    },fast?450:1250);
    return ()=>{clearTimeout(close);clearTimeout(tick)};
  },[game,items,fast,turn,d,p,mine,completed,cup]);
  const bid=game&&me&&p&&!d&&!completed?validateBid(nextPrice(game),p,me,game.amount||null,game.players,
    game.settings.minSquadSize,game.settings.maxSquadSize,limits(game.settings).tiers[0].price,game.settings):null;
  return <div className="hd ad stadium" data-mode={cup?"tournament":"practice"} data-theme={bright?"bright":"dark"} data-room="false" data-motion={moving?"on":"off"}><main className="ad-main">
    <GameNav page="/practice" onBack={game||building?back:undefined}>
      {game&&<>
      <strong className="ad-grow">{cup?game?.settings.tournament?.friendly?"QUICK MATCH":"TOURNAMENT":"SOLO PRACTICE"} · {game?.settings.season??"PSL"}{game?.settings.careerNumber?" · S"+game.settings.careerNumber:""}</strong>

      {!cup&&!completed&&<button className="ad-btn" onClick={()=>speed(!fast)}>AI pace · {fast?"Fast":"Normal"}</button>}
      {completed&&!cup&&<button className="ad-btn ad-go" onClick={()=>{markSquad(true);openCup(true)}}>Open tournament</button>}
      <button className="ad-btn" onClick={()=>{if(leave)return leave();leaving.current=true;if(practiceStep.current)history.back();else closeGame()}}>Leave practice</button>
      </>}
    </GameNav>
    {building>0?<section className="future"><div className="future-box"><h2 role="status">Drafting practice squads…</h2><progress aria-label="Players drafted" max="144" value={building}/></div></section>
    :game&&cup?<LocalCup practice={{team:mine,start:fresh=>{list([]);markSquad(false);play(nextPractice(fresh,mine));openCup(false);window.scrollTo(0,0)}}} app={{settings:game.settings,players:game.players,franchises:game.franchises,role:"admin",
      updateSettings:patch=>play(current=>current&&({...current,settings:{...current.settings,...patch}}))}}/>
    :!game||!me?<section className="future training" style={colors(chosen)}>
      <header className="training-hero">
        <div><small>PSL &nbsp; / &nbsp; SOLO PRACTICE</small><h1>Pick your franchise</h1>
          <p>Take on seven AI owners. Choose your team, then pick a format.</p>
        </div>
        <a className="ad-btn" href="/career#practice"><History/>Practice history</a>
      </header>
      {paused&&<button className="training-resume" onClick={resume}>
        <Crest team={paused.game.franchises.find(t=>t.id===paused.game.mine)!}/>
        <strong>Resume {paused.cup?"match centre":paused.game.settings.draft?"draft":"auction"}</strong><ChevronRight/>
      </button>}
      <div className="practice-sides" role="group" aria-label="Choose a franchise">{teams.map(t=>
        <button key={t.id} style={colors(t)} aria-pressed={mine===t.id} aria-label={teamName(t)} className="training-team" onClick={()=>choose(t.id)}>
          <span className="training-code">{code(t)}</span>
          <span className="training-check">{mine===t.id&&<Check/>}</span>
          <Crest team={t}/><strong>{teamName(t)}</strong>
        </button>)}</div>
      <section className="training-setup">
        <div className="training-row"><h2>Choose a format</h2>
          <label>AI difficulty <select aria-label="Difficulty" value={level} onChange={e=>difficulty(e.target.value as typeof level)}>{["Easy","Medium","Hard"].map(l=><option key={l}>{l}</option>)}</select></label>
        </div>
        <div className="training-formats">{([
          ["draft",Layers,"Start draft","Take turns picking players."],
          ["auction",Gavel,"Start auction","Bid for your squad."],
          ["quick",Zap,"Quick match","Play a single T20."],
          ["cup",Trophy,"Tournament preview","Auto-draft eight teams."]
        ] as const).map(([kind,Icon,title,description])=>
          <button key={kind} aria-label={title} className="training-format"
            onPointerEnter={()=>{if(kind==="draft")void loadDraft().catch(()=>{})}}
            onClick={()=>launch(kind)}>
            <span><Icon/><ArrowUpRight/></span><strong>{title}</strong><p>{description}</p>
          </button>)}</div>
        <p>Practice stays in this tab. Refreshing clears the session.</p>
      </section>
    </section>:d?<>{game.result&&<p role="alert">{game.result}</p>}<DraftView app={{...game,activeFranchise:me,auctionStatus:completed?"Completed":"Live",role:"team_owner",
      watchlists:items,standIns:[],wishlistBusy:false,wishlistIssue:"",refreshAuction:async()=>{},saveWishlist:async next=>{
        list(next.slice().sort((a,b)=>(a.rank??99999)-(b.rank??99999)));return true},
      toggleWatchlist:(_,playerId)=>list(items.some(w=>w.playerId===playerId)?items.filter(w=>w.playerId!==playerId):
        [...items,{playerId,franchiseId:mine,priority:"Medium",addedAt:Date.now()}])}}
      local={(op,id)=>{if(op==="pick"&&id&&Date.now()<d.deadline!)play(draftPick(game,items,id))}}/></>:
    <section className="future draft-stadium">
      <header className="future-hero"><div><small>{me.name} · {money(me.remainingPurse)} left · {me.squadCount} signed</small>
        <h1>{completed||!p?"Practice complete":p.name}</h1>
        {!completed&&p&&<p>{p.primaryRole} · {p.nationality} · Base {money(p.basePrice)}</p>}</div>
        {!completed&&p&&<div className="future-turn" style={colors(me)}><Photo p={p} full/>
          <h2>{money(game.amount||p.basePrice)}</h2>{!game.result&&<Countdown end={game.deadline}/>}</div>}</header>
      {game.result?<div className="future-last"><b className="ad-grow">{game.result}</b>
        <button className="ad-btn ad-go" onClick={()=>play({...game,result:"",lot:game.lot+1,passed:false,amount:0,leader:"",deadline:Date.now()+10000})}>Next player</button></div>:
      !completed&&<div className="ad-wrap"><strong>{game.franchises.find(t=>t.id===game.leader)?.name||"Opening bid"}</strong>
        <button className="ad-btn ad-go" disabled={!bid?.valid||game.leader===mine||game.passed}
          onClick={()=>{if(Date.now()<game.deadline)play({...game,amount:nextPrice(game),leader:mine,deadline:Date.now()+10000})}}>Bid {money(nextPrice(game))}</button>
        <button className="ad-btn" disabled={game.passed||game.leader===mine} onClick={()=>{if(p && Date.now()<game.deadline)play(pass(game,p))}}>Pass</button>{bid?.reason}</div>}
      <div className="future-pair">{game.franchises.map(t=><details key={t.id} className="future-box">
        <summary><Crest team={t}/> {t.name} · {t.squadCount} · {money(t.remainingPurse)}</summary>
        {game.players.filter(x=>x.soldToFranchiseId===t.id).map(x=><p key={x.id}>{x.name} · {money(x.soldPrice!)}</p>)}</details>)}</div>
    </section>}
  </main></div>;
}
