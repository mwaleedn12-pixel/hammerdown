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
