const assert=require("node:assert/strict"),fs=require("node:fs");
const {PGlite}=require("@electric-sql/pglite");
const build=require("./build-rooms.cjs");
const db=new PGlite();
const query=async(q,...args)=>(await db.query(q,args)).rows[0];
const ids=Array.from({length:5},()=>crypto.randomUUID());
async function main(){
 await db.exec("create role anon;create role authenticated;create schema auth;create function auth.uid() returns uuid language sql as $$select current_setting('qa.uid')::uuid$$;create table psl_user_roles(user_id uuid,role text,display_name text);");
 await db.exec(build());
 for(const file of ["future-draft","arena","arena"])await db.exec(fs.readFileSync("supabase/staging/"+file+".sql","utf8"));
 const login=i=>query("select set_config('qa.uid',$1,false)",ids[i]);
 let room;
 async function rpc(i,op,args={}){
  await login(i);return (await query("select hd_arena($1,$2) data",op,JSON.stringify({room,...args}))).data;
 }
 for(let i=0;i<5;i++){await login(i);await query("select hd_alias($1)","Owner"+i)}
 for(const mode of ["mega","mini","world","blind","career","knockout","legends","challenge"]){
  room=(await rpc(0,"create",{mode})).id;
  let host=await rpc(0,"read");
  const invite=host.teams[1].invite;
  assert(!(await rpc(4,"read")).teams[1].invite);
  await assert.rejects(rpc(1,"claim",{invite:"wrong",seat:2}));
  await rpc(1,"claim",{invite,seat:2});
  await assert.rejects(rpc(2,"claim",{invite,seat:2}));
  await assert.rejects(rpc(0,"start"));
  await rpc(0,"ready");await rpc(1,"ready");await rpc(4,"vote",{seat:1});
  host=await rpc(0,"start");
  while(host.phase==="live"){
    const round=host.round,season=1,pick=host.cards[0].id;
    const args={round,season,pick,bid:1};
    await assert.rejects(rpc(4,"bid",args));await assert.rejects(rpc(0,"bid",{...args,bid:999}));
    await rpc(0,"bid",args);
    await assert.rejects(rpc(0,"bid",args));
    const other=await rpc(1,"read");
    if(mode==="blind")assert.equal(other.teams[0].bid,null);
    if(mode==="mega"&&!round){
      await query("update hd_games.rooms set deadline=now()-interval '1 second' where id=$1",room);
    }else await rpc(1,"bid",{...args,pick:other.cards[0].id});
    host=await rpc(0,"read");
    assert.equal(host.round,round+1);
  }
  assert.equal(host.results.length,3);assert.equal(new Set(host.teams.flatMap(t=>t.squad.map(x=>x.id))).size,44);
  assert(host.teams.every(t=>t.funds>=0&&t.squad.length===11));
  await rpc(0,"transfer",{seat:2});
  await assert.rejects(rpc(0,"rematch"));
  assert.equal((await rpc(1,"rematch")).round,mode==="career"?3:0);
  console.log("PASS",mode);
 }
 for(let i=0;i<4;i++){
   const id=(await rpc(i,"queue",{mode:"mini"})).id;
   if(i)assert.equal(id,room);room=id;await rpc(i,"ready");
 }
 let game=await rpc(3,"start");
 while(game.phase==="live"){
  for(let i=0;i<4;i++)game=await rpc(i,"bid",{pick:game.cards[i].id,round:game.round,season:1,bid:5});
 }
 const profile=await rpc(0,"home");
 assert.equal(profile.played,1);assert.equal(profile.leaders.length,4);
 console.log("PASS four-owner ranked queue and rewards");
 room=(await rpc(0,"create",{mode:"mega",cover:false})).id;
 const host=await rpc(0,"read");
 await rpc(1,"claim",{seat:2,invite:host.teams[1].invite});
 const before=await rpc(0,"read");
 await rpc(0,"leave");
 const after=await rpc(1,"read",{version:before.version});
 assert(after.host&&after.teams[0].invite);
 await rpc(1,"ready");
 const start=await rpc(1,"start");
 await query("update hd_games.rooms set deadline=now()-interval '2 seconds' where id=$1",room);
 await query("update hd_games.seats set seen=now()-interval '30 seconds' where room=$1",room);
 await assert.rejects(rpc(1,"bid",{round:0,season:1,bid:1,pick:start.cards[0].id}));
 const recovered=await rpc(1,"read");
 assert(recovered.seconds>0&&recovered.round===0);
 assert.equal((await rpc(1,"bid",{round:0,season:1,bid:1,pick:start.cards[0].id})).round,1);
 console.log("PASS host succession, offline wait, late bid rejection and resumed timer");
}
main().catch(e=>{console.error(e.message,e.where,e.stack?.slice(0,200));process.exitCode=1}).finally(()=>db.close());
