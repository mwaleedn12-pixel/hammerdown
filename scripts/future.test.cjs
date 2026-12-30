const assert=require("node:assert/strict"),fs=require("node:fs"),ts=require("typescript"),path=require("node:path"),Module=require("node:module");
const {PGlite}=require("@electric-sql/pglite");
const resolve=Module._resolveFilename;
Module._resolveFilename=function(id,...args){return resolve.call(this,id.startsWith("@/")?path.resolve("src",id.slice(2)):id,...args)};
require.extensions[".ts"]=(mod,file)=>mod._compile(ts.transpileModule(fs.readFileSync(file,"utf8"),{fileName:file,compilerOptions:{
  target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText,file);
const {baseline,platformCatalogue}=require("@/lib/platform");
const {mergeDraft}=require("@/lib/liveUpdate");
const {makeSide,season,fixtures}=require("@/lib/tournament");
const {eligibleDraft,aiLevel,pickBidder}=require("@/lib/franchiseAI");
const {INITIAL_FRANCHISES}=require("@/data/initialFranchises");
const build=require("./build-rooms.cjs");
const db=new PGlite();
const query=async(q,...args)=>(await db.query(q,args)).rows[0];
const uid=()=>crypto.randomUUID(),host=uid(),r=uid(),room2=uid(),owner=uid(),other=uid();
const login=id=>query("select set_config('qa.uid',$1,false)",id);
const read=async(id=r)=>(await query("select state,revision from hd_rooms where room_id=$1",id));
const act=(rev,op,choice=null)=>query("select hd_psl_draft($1,$2,$3,$4)",r,rev,op,choice);
const assertOk=(condition,text)=>{assert.ok(condition);console.log("PASS",text)};
async function main(){
 await db.exec("create role anon;create role authenticated;create schema auth;create function auth.uid() returns uuid language sql as $$select current_setting('qa.uid')::uuid$$; create table psl_user_roles(user_id uuid,role text,display_name text);");
 await db.exec(build());
 for(const file of ["migrations/20261226180000_compact_live","migrations/20261230110000_fast_live","staging/future-draft","staging/future-draft"])
   await db.exec(fs.readFileSync("supabase/"+file+".sql","utf8"));
 await login(host);
 await query("insert into psl_user_roles values($1,'admin','Host')",host);
 const players=platformCatalogue(baseline);
 const teams=INITIAL_FRANCHISES.map(f=>({...f,remainingPurse:45e7,squadCount:0,isClaimed:false,ownerName:""}));
 const settings={id:r,roomCode:r,season:"HBL PSL 2027",currency:"PKR",minSquadSize:18,maxSquadSize:18,minUncappedU23Squad:2,
   defaultTimerSeconds:30,basePrices:[{price:6e6,increment:250000}],draft:{revision:0,seconds:30,snake:true}};
 const initial={settings,players,franchises:teams,auctionStatus:"Ready",currentBids:[],eventLogs:[],franchiseStatuses:{},isTimerRunning:false,currentPlayerIndex:-1};
 await query("select hd_create($1)",JSON.stringify(initial));
 const delta=async(prev)=>{
   const {data}=await query("select hd_draft_read($1,$2) data",r,prev.revision);
   const merged=mergeDraft({...prev.state,revision:prev.revision},data);
   const current=await read();
   assert.deepEqual(merged,{...current.state,revision:current.revision});
   return JSON.stringify(data).length;
 };
 const {ratingsFor,draftGrade,recommendations,personalities}=require("@/lib/ratings");
 const {catalogueGroups,validateDefaults}=require("@/lib/platform");
 const custom={...ratingsFor(players[0]),overall:93};
 const edited={...baseline,ratings:{["psl/"+players[0].id]:custom}};
 assert.equal(validateDefaults(edited),"");
 assert.equal(catalogueGroups(edited).visible[0].ratings.overall,93);
 assert.equal(players[0].ratings,undefined);
 assert(validateDefaults({...baseline,ratings:{["psl/"+players[0].id]:{...custom,batting:300}}}));
 assert(players.every(p=>Object.values(ratingsFor(p)).every(n=>Number.isInteger(n)&&n>=1&&n<=99)));
 const suggestions=personalities.map(style=>recommendations(players,players,teams[0].id,style)[0]);
 assert(suggestions.every(x=>x.p&&x.reason));
 assert(new Set(suggestions.map(x=>x.p.id)).size>1);
 assert(draftGrade(players.slice(0,18)).grade);
 console.log("PASS simulation estimates, strategy scoring, grade, catalogue separation, validation");
 const ready=await read();
 await act(0,"start");
 await delta(ready);
 const started=(await read()).state;
 const order=started.settings.draft.order;
 assert.deepEqual(order.slice(0,8),order.slice(8,16).reverse());
 assertOk(order.length===144,"PSL lottery and snake across 18 full rounds");
 for(const [id,seat] of [[owner,order[0]],[other,order[1]]])
   await query("insert into hd_seats(room_id,user_id,franchise_id,display_name,role) values($1,$2,$3,'Member','team_owner')",r,id,seat);
 const first=eligibleDraft(players,order[0],1).players[0];
 await login(other);
 await assert.rejects(act(1,"pick",first.id),/available/);
 await assert.rejects(act(1,"pause"),/host/);
 await assert.rejects(act(1,"tick"),/Clock/);
 await login(owner);
 await assert.rejects(act(1,"pick",players.find(p=>p.category==="Silver").id),/eligible/);
 const before=await read();
 const outcomes=await Promise.allSettled([act(1,"pick",first.id),act(1,"pick",first.id)]);
 assertOk(outcomes.filter(x=>x.status==="fulfilled").length===1,"simultaneous picks, owner isolation, wrong tier and early clock rejected");
 const bytes=await delta(before);
 assertOk(bytes<JSON.stringify(before.state).length/10,"compact pick "+bytes+" vs full "+JSON.stringify(before.state).length+" characters");
 const after=await read();
 await login(host);
 await assert.rejects(act(2,"auto"),/has an owner/);
 await act(2,"undo");
 await delta(after);
 assert.equal((await query("select hd_draft_read($1,$2) data",r,before.revision)).data,null);
 assert.equal((await read()).state.players.find(p=>p.id===first.id).status,"upcoming");
 await act(3,"swap","1,2");
 await act(4,"resume");
 await query("insert into hd_lists values($1,$2,$3)",r,order[0],JSON.stringify([{playerId:first.id,priority:"High"}]));
 await query("update hd_rooms set state=jsonb_set(state,'{settings,draft,deadline}','1') where room_id=$1",r);
 await login(owner);await assert.rejects(act(5,"pick",first.id),/available/);
 await act(5,"tick");await login(host);
 assert.equal((await read()).state.settings.draft.picks[0].player,first.id);
 assertOk(true,"undo, slot exchange, resume and timeout wishlist pick");
 await query("delete from hd_seats where room_id=$1 and role='team_owner'",r);
 for(let rev=6;rev<148;rev++)await act(rev,"auto");
 const end=await read();
 await act(148,"auto"); await delta(end);
 const final=(await read()).state;
 assert.equal(final.auctionStatus,"Completed");
 const picks=final.settings.draft.picks;
 assert.equal(new Set(picks.map(p=>p.player)).size,144);
 const sides=final.franchises.map(f=>{
   const squad=final.players.filter(p=>p.soldToFranchiseId===f.id);
   assert.equal(squad.length,18);
   const overseas=squad.filter(p=>p.isOverseas).length;
   assert(overseas>=3 && overseas<=6);
   assert(squad.filter(p=>!p.isOverseas && p.isUncapped).length>=2);
   const side=makeSide(f,final.players,4,3);assert(side);
   return side;
 });
 assertOk(true,"all 8 completed squads have a keeper, local emerging picks and legal overseas balance");
 const t={sides,seed:12345,played:31};
 const result=season(t,final.players);
 assert.deepEqual(result,season(t,final.players));
 for(let count=2;count<=18;count++){
   const games=fixtures(Array.from({length:count},(_,i)=>String(i)));
   assert.equal(games.length,count*(count-1)/2);
   assert.equal(new Set(games.map(g=>[g.home,g.away].sort().join("/"))).size,games.length);
 }
 assert.equal(result.table.reduce((sum,x)=>sum+x.points,0),56);
 assert(result.table.every(x=>Number.isFinite(x.nrr)&&x.played===7));
 assert(result.champion && result.results.length===31);
 for(const m of result.results)for(const x of [m.first,m.second]){
   assert(x.balls.length<=120&&x.wickets<=10);
   for(const id of new Set(x.balls.map(b=>b.bowl)))assert(x.balls.filter(b=>b.bowl===id).length<=24);
 }
 assertOk(true,"2–18 team pairings, 31 matches, points, NRR, bowling limits, deterministic replay and playoffs");
 {
   const {playMatch,matchSeed,ballPosition,rotationOptions,legalRotation,swapAt,tossWinner}=require("@/lib/tournament");
   const {readScore,matchStar,seasonXI,figures}=require("@/lib/matchStats");
   const pool=new Map(final.players.map(p=>[p.id,p]));
   const fixture=result.games[0],seed=matchSeed(t.seed,0);
   const run=plan=>playMatch(fixture,sides,pool,seed,plan);
   assert.deepEqual(run({}),result.results[0]);
   const m=run({pitch:"Green",decision:"Bowl"});
   assert.equal(m.second.team,tossWinner(fixture,seed));
   assert.notDeepEqual(m.first.balls,run({pitch:"Flat",decision:"Bowl"}).first.balls);
   const batting=sides.find(s=>s.id===m.first.team), bowling=sides.find(s=>s.id===m.second.team);
   const choices=rotationOptions(bowling,{},3);
   assert(choices.size>=2);
   for(const lineup of choices.values())assert(legalRotation(lineup,bowling.attack));
   const p={pitch:"Green",decision:"Bowl",batting:{[batting.id]:swapAt(batting.xi,9,10)},
     bowling:{[bowling.id]:Array.from(choices.values())[1]}};
   const changed=run(p);
   assert.deepEqual(changed.first.balls.slice(0,18),m.first.balls.slice(0,18));
   assert.deepEqual(season({...t,played:1,plans:{0:p}},final.players).results[0],changed);
   const clock={at:1000,position:12,speed:5,paused:false};
   assert.equal(ballPosition(clock,2200,140),17);
   assert.equal(ballPosition({...clock,paused:true},4800,140),12);
   assert.equal(ballPosition(clock,900000,140),140);
   assert.equal(ballPosition(clock,900,140),12);
   for(const match of result.results){
     const end=match.first.balls.length+match.second.balls.length;
     assert(readScore(match,end).complete);
     assert.equal(readScore(match,match.first.balls.length).needed,match.first.runs+1);
     for(let i=0;i<=end;i++){
       const score=readScore(match,i);
       assert(Number.isFinite(score.rate)&&Number.isFinite(score.required));
       if(score.last?.out)assert.equal(score.stand,0);
       if(!score.complete){
         const next=score.innings.balls[score.count];
         assert(pool.has(next.partner)&&next.partner!==next.bat);
         if(score.last){
           const previous=score.last;
           const changeEnds=Boolean(previous.runs%2)!==(score.count%6===0);
           assert.equal(changeEnds?next.bat:next.partner,previous.partner);
         }
       }
     }
     const stats=figures(match.first.balls);
     assert.equal(Array.from(stats.batting.values()).reduce((a,b)=>a+b.runs,0),match.first.runs);
     assert.equal(Array.from(stats.bowling.values()).reduce((a,b)=>a+b.wickets,0),match.first.wickets);
     assert(pool.has(matchStar(match).id));
   }
   const best=seasonXI(result.stats,pool);
   assert.equal(new Set(best.map(p=>p.id)).size,11);
   assert(best.some(s=>pool.get(s.id).primaryRole==="Wicketkeeper"));
   console.log("PASS pitch, toss, live speed, timeout, protected overs, deterministic tactics, scorecards and tournament XI");
 }
 // Test pick negotiations and owner-only cover on an isolated room.
 const practice=uid();
 const step=(rev,op,choice=null)=>query("select hd_psl_draft($1,$2,$3,$4)",practice,rev,op,choice);
 const view=async()=>(await read(practice)).state.settings.draft;
 const testRoom=id=>query("select hd_create($1)",JSON.stringify({...initial,settings:{...settings,id,roomCode:id,aiCover:true}}));
 {
 const shared=uid();
 await testRoom(shared);
 const links=async (action="list",club=null)=>(await query("select hd_draft_links($1,$2,$3) data",shared,action,club)).data;
 const firstLinks=await links("generate");
 assert.equal(Object.keys(firstLinks).length,8);
 assert.deepEqual(await links("generate"),firstLinks);
 assert.equal((await query("select hd_code($1) id",shared)).id,shared);
 const teamIds=Object.keys(firstLinks);
 const claim=(team,code)=>query("select hd_private($1,'claim',$2)",shared,JSON.stringify({team,code,name:"Test owner"}));
 await links("cancel",teamIds[0]);
 const allLinks=await links("generate");
 const owners=new Map();
 for(const team of teamIds){
   const id=uid();owners.set(team,id);await login(id);
   await assert.rejects(links(),/host required/);
   if(team===teamIds[0])await assert.rejects(claim(team,firstLinks[team].code),/invalid/);
   await claim(team,allLinks[team].code);
   await assert.rejects(claim(team,allLinks[team].code),/invalid/);
   assert(!JSON.stringify((await read(shared)).state).includes(allLinks[team].code));
 }
 await login(host);
 assert.deepEqual(await links("generate"),{});
 const turn=(rev,op,id=null)=>query("select hd_psl_draft($1,$2,$3,$4)",shared,rev,op,id);
 await turn(0,"start");
 const order=(await read(shared)).state.settings.draft.order;
 for(let i=0;i<8;i++){
   const state=(await read(shared)).state;
   const pick=eligibleDraft(state.players,order[i],1).players[0].id;
   await login(owners.get(order[(i+1)%8]));
   await assert.rejects(turn(i+1,"pick",pick));
   await login(owners.get(order[i]));
   await turn(i+1,"pick",pick);
 }
 await login(host);
 assert.equal((await read(shared)).state.settings.draft.picks.length,8);
 console.log("PASS shared draft viewer code, eight private one-use seats, revoke, wrong turn and eight owner picks");
 }
 await testRoom(practice);
 const snap=await read(practice);
 const ack=await query("select hd_draft_move($1,0,'start',null,$2) data",practice,snap.revision);
 assert.equal(ack.data.revision,snap.revision+1);
 assert.equal(ack.data.fields.draft.order.length,144);
 assert(!ack.data.fields.players);
 console.log("PASS one round trip draft command with compact acknowledgement");
 const start=await view();
 for(const [id,index] of [[owner,0],[other,1]])await query("insert into hd_seats(room_id,user_id,franchise_id,display_name,role) values($1,$2,$3,'Test','team_owner')",practice,id,start.order[index]);
 await login(owner);
 await assert.rejects(step(1,"offer","0,1"));
 await assert.rejects(step(1,"offer","15,17"));
 await step(1,"offer","15,14");
 await assert.rejects(step(2,"accept","15,14"));
 await login(other);
 await step(2,"decline","15,14");
 await login(owner);await step(3,"offer","15,14");
 await login(other);await step(4,"accept","15,14");
 assert.equal((await view()).deadline,start.deadline);
 assert.equal((await view()).order[15],start.order[14]);
 assert.equal((await view()).offers.length,0);
 await login(owner);await query("select hd_cover($1,true)",practice);
 await login(host);await assert.rejects(step(5,"tick"),/Clock/);
 await query("update hd_draft_cover set seen=now()-interval '40 seconds' where room_id=$1",practice);
 const cover=()=>query("select hd_cover($1) ids",practice);
 assert.deepEqual((await cover()).ids,[start.order[0]]);
 await login(owner);await cover();await login(host);await assert.rejects(step(5,"tick"),/Clock/);
 await query("update hd_draft_cover set seen=now()-interval '40 seconds' where room_id=$1",practice);
 await step(5,"tick");
 await step(6,"skip");
 assert.equal((await view()).order[7],start.order[1]);
 await assert.rejects(step(7,"skip"),/deferred/);
 await login(owner);await query("select hd_cover($1,false)",practice);await login(host);
 assert.deepEqual((await cover()).ids,[]);
 console.log("PASS slot consent, stale offers, fixed deadline, skip, disconnect cover, reconnect and opt out");
 const rooms=Array.from({length:5},uid);
 const begin=performance.now();
 await Promise.all(rooms.map(async id=>{
   await testRoom(id);
   const call=(i,op)=>query("select hd_psl_draft($1,$2,$3)",id,i,op);
   await call(0,"start");
   const first=(await read(id)).state.settings.draft.order;
   await query("insert into hd_seats(room_id,user_id,franchise_id,display_name,role) values($1,$2,$3,'Test','team_owner')",id,owner,first[0]);
   await query("update hd_rooms set state=jsonb_set(state,'{settings}',(state->'settings')||$2::jsonb) where room_id=$1",id,JSON.stringify({botBiddingEnabled:true,aiOwners:{[first[1]]:"Medium"},aiStyles:{[first[1]]:"Defensive"}}));
   await call(1,"skip");
   await call(2,"tick");
   const draft=(await read(id)).state.settings.draft;
   assert.equal(draft.picks[0].team,first[1]);
   assert.equal(draft.offers[0].to,first[0]);
   for(let rev=3;rev<8;rev++)await call(rev,"auto");
   assert.equal((await read(id)).state.settings.draft.picks.length,6);
 }));
 console.log("PASS five interleaved PSL rooms, AI offers, 30 picks, local DB elapsed",Math.round(performance.now()-begin),"ms");
 const bot=teams[0], opts={...settings,id:room2,roomCode:room2,botBiddingEnabled:true,aiOwners:{[bot.id]:"Hard"},draft:undefined};
 const lot=players.find(p=>p.category==="Silver");
 assert.equal(aiLevel(opts,{...bot,isClaimed:true}),undefined);
 assert.equal(pickBidder(opts,players,teams,lot,undefined,undefined,{},()=>.99).id,bot.id);
 assert.equal(pickBidder(opts,players,[{...bot,remainingPurse:0}],lot,undefined,undefined,{},()=>.99),undefined);
 await query("select hd_create($1)",JSON.stringify({...initial,settings:opts}));
 await query("update hd_rooms set state=state||$2::jsonb where room_id=$1",room2,JSON.stringify({auctionStatus:"Live",isTimerRunning:true,timerExpiresAt:Date.now()+30000,currentPlayerIndex:players.indexOf(lot)}));
 const bid=()=>query("select hd_ai_bid($1,2,$2,$3)",room2,bot.id,lot.id);
 await login(owner);await assert.rejects(bid());await login(host);
 await bid();await assert.rejects(bid());
 const room=(await read(room2)).state;
 assert.equal(room.currentBids[0].amount,lot.basePrice);
 assert.equal(room.currentBids.length,1);
 assertOk(true,"AI budget, claimed seats, admin-only bids and stale revision protection");
}
main().catch(e=>{console.error(e.message,e.where,e.stack?.slice(0,500));process.exitCode=1}).finally(()=>db.close());
