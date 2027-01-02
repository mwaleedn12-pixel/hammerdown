// Render the branch screens without a browser session or network.
const React=require("react"),renderer=require("react-test-renderer"),assert=require("assert/strict");
const Module=require("module"),path=require("path"),fs=require("fs"),ts=require("typescript");
const original=Module._resolveFilename;
Module._resolveFilename=function(id,...args){return original.call(this,id.startsWith("@/")?path.resolve("src",id.slice(2)):id,...args)};
require.extensions[".tsx"]=require.extensions[".ts"]=(m,file)=>m._compile(ts.transpileModule(fs.readFileSync(file,"utf8"),{fileName:file,compilerOptions:{
 jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText,file);
require.extensions[".css"]=()=>{};
const stub=(id,exports)=>require.cache[require.resolve(id)]={exports};
let app,request;
stub("@/context/AuctionContext",{useAuction:()=>app});
stub("@/lib/supabase",{scoped:false,multiRoomEnabled:false,getSupabase:()=>({rpc:(name,args)=>{request={name,args};return Promise.resolve({error:null})}})});
const {platformCatalogue,baseline}=require("@/lib/platform");
const {INITIAL_FRANCHISES}=require("@/data/initialFranchises");
const {eligibleDraft}=require("@/lib/franchiseAI");
const Draft=require("@/app/auction/DraftRoom").default,Tournament=require("@/app/auction/Tournament").default;
const {act}=renderer;
const {playerSearch}=require("@/lib/playerSearch");
const sample={name:"René O’Brien",primaryRole:"All-Rounder",nationality:"South Africa"};
assert(playerSearch("africa  rene O'BRIEN allrounder")(sample));
assert(playerSearch("  ")(sample));
assert(!playerSearch("rene bowler")(sample));
const players=platformCatalogue(baseline).map(p=>({...p})),teams=INITIAL_FRANCHISES.slice(0,2).map(t=>({...t,isClaimed:true}));
const {recommendations,personalities}=require("@/lib/ratings");
for(const style of personalities){
  const squad=players.slice(0,8).map(p=>({...p,soldToFranchiseId:teams[0].id}));
  const pool=players.slice(8);
  const all=recommendations(pool,squad,teams[0].id,style);
  for(const n of [0,1,2,3,4,12]){
    assert.deepEqual(recommendations(pool,squad,teams[0].id,style,n),all.slice(0,n));
  }
}
const order=Array.from({length:18},()=>teams.map(t=>t.id)).flat();
const draft={order,seconds:30,revision:1,deadline:Date.now()+30000,picks:[]};
app={players,franchises:teams,role:"admin",auctionStatus:"Live",settings:{draft,id:"mock",season:"HBL PSL 2027"},
 watchlists:[],refreshAuction:async()=>{},updateSettings:patch=>{app.settings={...app.settings,...patch}}};
const text=node=>node.children?node.children.map(text).join(""):node;
let view;
const render=C=>act(()=>{const el=React.createElement(C);if(view)view.update(el);else view=renderer.create(el)});
const buttons=label=>view.root.findAllByType("button").filter(b=>text(b).trim().startsWith(label));
async function main(){
 try{
   render(Draft);
   assert(!buttons("Pick").length);
   assert(buttons("Auto-pick now")[0].props.disabled);
   for(const role of ["spectator","team_owner"]){
     app.role=role;app.activeFranchise=role==="team_owner"?teams[1]:undefined;render(Draft);
     assert(!buttons("Pick").length && !buttons("Undo").length);
   }
   app.activeFranchise=teams[0];render(Draft);
   assert.equal(buttons("Pick now")[0].props.disabled,true);
   await act(async()=>{await buttons("Pick").find(b=>!b.props.disabled).props.onClick()});
   assert.equal(request.name,"hd_psl_draft");
   assert.equal(request.args.choice,eligibleDraft(players,order[0],1).players[0].id);
   console.log("PASS host, spectator, off-turn and on-turn draft controls");
   const avail=eligibleDraft(players,order[0],1).players.slice(0,2);
   const watchlists=avail.map((p,i)=>({franchiseId:teams[0].id,playerId:p.id,priority:i?"Medium":"High"}));
   let saved;
   app.watchlists=watchlists;
   app.saveWishlist=async next=>{saved=next;return true};
   app.settings={...app.settings,draft:{...draft,offers:[{give:3,take:2,from:order[3],to:order[2]}]}};
   render(Draft);
   await act(async()=>view.root.findAllByType("button").find(b=>b.props["aria-label"]===avail[1].name+" up").props.onClick());
   assert.equal(saved[1].rank,1);
   assert.equal(saved[1].priority,"High");
   assert.equal(saved[0].rank,2);
   await act(async()=>{await buttons("Accept")[0].props.onClick()});
   assert.equal(request.args.op,"accept");
   assert.equal(request.args.choice,"3,2");
   app.role="spectator";app.activeFranchise=undefined;render(Draft);
   assert(!buttons("Accept").length&&!text(view.root).includes("Private shortlist"));
   app.role="team_owner";app.activeFranchise=teams[0];
   console.log("PASS ranked private shortlist, trade consent and spectator privacy");
   for(const [i,id] of order.entries()){
     const p=eligibleDraft(players,id,Math.floor(i/2)+1).players[0];
     assert(p);
     Object.assign(p,{status:"sold",soldToFranchiseId:id});
   }
   app.auctionStatus="Completed";render(Tournament);
   assert(!buttons("Start tournament").length);
   app.role="admin";app.activeFranchise=undefined;render(Tournament);
   assert(!buttons("Start tournament")[0].props.disabled);
   const field=(label,value)=>act(()=>view.root.findByProps({"aria-label":label}).props.onChange({target:{value}}));
   field("Lineup policy","saved");
   assert(buttons("Start tournament")[0].props.disabled);
   field("Lineup policy","auto");
   field("Default pitch","Green");
   field("Live match speed","2");
   act(()=>buttons("Start tournament")[0].props.onClick());render(Tournament);
   assert.equal(app.settings.tournament.defaultPitch,"Green");
   assert.equal(app.settings.tournament.defaultSpeed,2);
   assert.equal(view.root.findByProps({"aria-label":"Pitch"}).props.value,"Green");
   console.log("PASS saved XI enforcement and host tournament defaults");
   await act(async()=>buttons("Simulate next")[0].props.onClick());render(Tournament);
   assert.equal(app.settings.tournament.played,1);
   act(()=>buttons("Finish all")[0].props.onClick());render(Tournament);
   assert(text(view.root).includes("win the title"));
   act(()=>buttons("Replay")[0].props.onClick());
   assert(buttons("Pause").length);
   act(()=>buttons("Full score")[0].props.onClick());
   assert(buttons("Replay").length);
   console.log("PASS two-team tournament creation, host controls, simulation and replay");
   act(()=>buttons("Awards")[0].props.onClick());
   assert(text(view.root).includes("Team of the Tournament"));
   act(()=>buttons("Fixtures & points")[0].props.onClick());
   assert(text(view.root).includes("Points table"));
   act(()=>buttons("Match centre")[0].props.onClick());
   let now=10000;
   app.serverNow=()=>now;
   // This series asserts elapsed balls at fixed timestamps. Keep rain delays out of that clock.
   app.settings.tournament={...app.settings.tournament,played:0,seed:12345};
   render(Tournament);
   act(()=>buttons("Flip coin")[0].props.onClick());
   act(()=>buttons("Bowl first")[0].props.onClick());
   act(()=>buttons("Auto-play")[0].props.onClick());
   await act(async()=>buttons("Start live match")[0].props.onClick());render(Tournament);
   assert.equal(app.settings.tournament.plans[0].decision,"Bowl");
   act(()=>buttons("5×")[0].props.onClick());render(Tournament);
   now+=1200;
   act(()=>buttons("Strategic timeout")[0].props.onClick());render(Tournament);
   assert.equal(app.settings.tournament.live.position,5);
   assert(text(view.root).includes("Bowler · over 2"));
   app.role="spectator";render(Tournament);
   assert(!buttons("Resume").length&&!buttons("Instant result").length);
   assert(!buttons("Finish all").length);
   app.role="admin";render(Tournament);
   act(()=>buttons("Resume")[0].props.onClick());render(Tournament);
   act(()=>buttons("Instant result")[0].props.onClick());render(Tournament);
   assert(!app.settings.tournament.live);
   assert.equal(app.settings.tournament.played,1);
   assert(text(view.root).includes("PLAYER OF THE MATCH"));
   console.log("PASS live match speed, timeout, viewer controls, result, standings and awards");
   app.settings.tournament={...app.settings.tournament,played:0,live:undefined};
   render(Tournament);
   act(()=>buttons("Captain mode")[0].props.onClick());
   await act(async()=>buttons("Start live match")[0].props.onClick());render(Tournament);
   assert(text(view.root).includes("Opening pair"));
   assert(text(view.root).includes("Bowler for over 1"));
   act(()=>buttons("Continue play")[0].props.onClick());render(Tournament);
   now+=8000;render(Tournament);
   if(buttons("Accept wicket").length){
     act(()=>buttons("Accept wicket")[0].props.onClick());render(Tournament);
   }
   assert(text(view.root).includes("PLAY PAUSED"));
   assert(text(view.root).includes("Bowler for over 2")||text(view.root).includes("Next batter"));
   act(()=>buttons("Auto-play rest")[0].props.onClick());render(Tournament);
   assert.equal(app.settings.tournament.live.manageFrom,undefined);
   act(()=>buttons("Instant result")[0].props.onClick());render(Tournament);
   assert.equal(app.settings.tournament.played,1);
   console.log("PASS captain mode opening pair, first over, next decision and auto-play");
   const db=require("@/lib/supabase"),offline={...db},inbox={};
   Object.assign(db,{scoped:true,multiRoomEnabled:true,getSupabase:()=>({rpc:(name,{stamp,choice})=>{
     assert.equal(name,"hd_match_choices_for");
     const rows=inbox[stamp]??={};
     const id=app.activeFranchise?.id;
     if(choice)rows[id]=choice;
     const result=Promise.resolve({data:id?{[id]:rows[id]}:{...rows}});
     result.abortSignal=()=>result;
     return result;
   }})});
   const mount=async(role,team)=>{
     act(()=>view.unmount());view=null;
     app.role=role;app.activeFranchise=team;
     await act(async()=>{view=renderer.create(React.createElement(Tournament))});
   };
   app.settings.tournament={...app.settings.tournament,played:0,plans:{},conditions:false};
   await mount("team_owner",teams[0]);
   assert.equal(buttons("Confirm XI").length,1);
   assert(!buttons("Start live match").length);
   await act(async()=>buttons("Confirm XI")[0].props.onClick({currentTarget:{closest:()=>null}}));
   await mount("admin");
   assert(text(view.root).includes("Owner confirmed XI"));
   act(()=>buttons("Flip coin")[0].props.onClick());
   const t=app.settings.tournament;
   assert.equal(t.tossRound,0);
   const {matchSeed,tossWinner,season}=require("@/lib/tournament");
   const winner=tossWinner(season(t,players).games[0],matchSeed(t.seed,0));
   inbox[t.seed+"/0/xi"][teams[1].id]=t.sides[1];
   await mount("team_owner",teams.find(f=>f.id!==winner));
   assert.equal(buttons("Bowl first").length,0);
   await mount("team_owner",teams.find(f=>f.id===winner));
   await act(async()=>buttons("Bowl first")[0].props.onClick());
   await mount("admin");
   await act(async()=>buttons("Start live match")[0].props.onClick());
   assert.equal(Object.keys(app.settings.tournament.plans[0].lineups).length,2);
   assert.equal(app.settings.tournament.plans[0].decision,"Bowl");
   await mount("spectator");
   assert(!buttons("Lock choice").length&&!buttons("Continue play").length);
   for(const team of teams){
     await mount("team_owner",team);
     assert.equal(buttons("Lock choice").length,1);
     await act(async()=>{await buttons("Lock choice")[0].props.onClick()});
     assert(!buttons("Lock choice").length);
   }
   await mount("admin");
   assert.equal(app.settings.tournament.live.manageFrom,1);
   const deadline=now-21000;
   const ids=t.sides.map(s=>s.id);
   const lastRows=inbox[t.seed+"/0/"+deadline]={};
   const rightBowler=t.sides.find(s=>s.id===winner).attack[2];
   lastRows[winner]={position:0,player:rightBowler,delivery:"Stock"};
   app.settings.tournament={...app.settings.tournament,played:0,plans:{0:{decision:"Bowl"}},live:{position:0,at:deadline,manageFrom:0,speed:1,paused:false,teams:ids}};
   await mount("admin");
   assert.equal(app.settings.tournament.plans[0].bowling[winner][0],rightBowler);
   console.log("PASS timeout preserves latest submitted bowling choice");
   Object.assign(db,offline);
   app.settings.tournament={...app.settings.tournament,played:0,plans:{},live:{position:0,at:now-21000,manageFrom:0,speed:1,paused:false}};
   await mount("admin");
   assert.equal(app.settings.tournament.live.manageFrom,1);
   assert.equal(app.settings.tournament.plans[0].overs[0].spots.length,9);
   console.log("PASS owner-only toss and automatic 20 second fallback");
   console.log("PASS shared captain controls, last-second XI, isolated owners, viewer and automatic resume");
   const {competitionMode}=require("@/lib/stadiumSurface");
   assert.equal(competitionMode(app.settings,"room"),"draft");
   assert.equal(competitionMode(app.settings,"tournament"),"tournament");
   assert.equal(competitionMode({season:"International"},"room"),"world");
   assert.equal(competitionMode({currency:"INR"},"room"),"ipl");
   assert.equal(competitionMode({currency:"PKR"},"room"),"psl");

   // Compare the compact worker input against full players. A live clock change must not replay the season.
   const {useSeason}=require("@/app/auction/useSeason");

   const replay={...app.settings.tournament,played:6};
   const reference=season(replay,players);
   let called=0,output;
   global.Worker=class {};
   stub("@/lib/startSeasonWorker",{startSeasonWorker:()=>({
     postMessage(input){
       called++;
       assert.equal(input[1].length,22);
       assert(!input[1].some(p=>"photoUrl" in p));
       this.onmessage({data:season(...input)});
     },terminate(){}
   })});
   function Replay(){output=useSeason(replay,players);return null}
   await act(async()=>{view.update(React.createElement(Replay))});
   assert.deepEqual(output,reference);
   replay.live={at:21,position:3,speed:1,paused:false};
   replay.plans={...replay.plans,6:{pitch:"Green"}};
   await act(async()=>{view.update(React.createElement(Replay))});
   assert.equal(called,1);
   assert.deepEqual(output,reference);
   delete global.Worker;
   {
     const {useSecondsLeft}=require("@/components/useSecondsLeft");
     let current=500000,deadline=0,listener;
     const now=()=>current;
     const shown=[];
     function Stage(){
       shown.push(useSecondsLeft(deadline,now));
       return null;
     }
     global.document={hidden:false,
       addEventListener(name,fn){if(name==="visibilitychange")listener=fn},
       removeEventListener(name,fn){if(fn===listener)listener=undefined}
     };
     render(Stage);
     assert.equal(listener,undefined);
     current+=90000;
     deadline=current+18000;
     render(Stage);
     assert.equal(shown[1],18,"The first active render must use the new deadline");
     global.document.hidden=true;
     act(()=>listener());
     current+=14000;
     global.document.hidden=false;
     act(()=>listener());
     assert.equal(shown.at(-1),4);
     deadline=current+30000;
     render(Stage);
     assert.equal(shown.at(-1),30,"A fresh bid restores the clock");
     deadline=0;
     render(Stage);
     assert.equal(shown.at(-1),0);
     assert.equal(listener,undefined);
     delete global.document;
     console.log("PASS idle clock, RTM deadline, hidden tab, reset and cleanup");
   }
   const {ProxyBid}=require("@/app/auction/AuctionTools");
   require("@/app/admin/model").useDesk=()=>({room:{settings:app.settings}});
   const bids=[];
   Object.assign(app,{isTimerRunning:true,auctionStatus:"Live",placeBid:async(id,n)=>{bids.push([id,n]);return {success:true}}});
   const props={app,club:teams[0],next:1e6,safe:8e6,limit:2e6,blocked:false,leading:false};
   function Auto(){return React.createElement(ProxyBid,props)}
   const tick=()=>act(async()=>{await new Promise(resolve=>setTimeout(resolve,620))});
   global.document={hidden:false};
   render(Auto);
   act(()=>buttons("Authorize up to")[0].props.onClick());
   await tick();
   assert.deepEqual(bids,[[teams[0].id,1e6]]);
   render(Auto);await tick();assert.equal(bids.length,1);
   app.highestBid={id:"over"};props.next=3e6;render(Auto);
   assert.equal(buttons("Stop proxy").length,0);
   assert(buttons("Authorize up to")[0].props.disabled);
   props.next=15e5;render(Auto);
   act(()=>buttons("Authorize up to")[0].props.onClick());
   app.isTimerRunning=false;render(Auto);
   await tick();assert.equal(bids.length,1);
   delete global.document;
   console.log("PASS proxy consent, no duplicate, price cap and pause cancellation");
   console.log("PASS distinct mode selection, compact replay parity and live clock isolation");
 } finally{if(view)act(()=>view.unmount())}
}
main().catch(e=>{console.error(e);process.exitCode=1});
