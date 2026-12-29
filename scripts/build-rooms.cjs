// Assemble a staging migration with the same owner validations as the legacy room.
const fs=require("node:fs");
const read=name=>fs.readFileSync("supabase/"+name+".sql","utf8").replace(/\r/g,"");
function section(s,begin,end) {
 const a=s.indexOf(begin),b=s.indexOf(end,a+1);
 if(a<0||b<a)throw Error("SQL template changed: "+begin);
 return s.slice(a,b);
}
function build(){
 const clips={};
 for(const file of fs.readdirSync("public/anthems").sort()){
   const m=/^([a-z0-9_]+)(?:-\d\d)?\.mp3$/.exec(file);
   if(m)(clips[m[1]]??=[]).push(file.slice(0,-4));
 }
 const owner=section(read("owner_actions"),"create or replace function public.psl_owner_action","revoke all on function public.psl_owner_action")
   .replace("psl_owner_action(command","hd_owner(command")
   .replace("public.psl_user_roles where","public.hd_seats where room_id=command->>'room' and")
   .replaceAll("public.psl_auction_rooms","public.hd_rooms")
   .replaceAll("'psl12-main'","command->>'room'");
 const base=read("role_security");
 const check=section(base,"  -- Further changes are limited","  INSERT INTO public.psl_auction_rooms(room_id,state)")
   .replace("IF v_team_purse IS NULL","IF NOT public.hd_can_buy(v_old,v_team,v_amount::bigint) OR v_team_purse IS NULL");
 const write=`create function public.hd_save(p_room_id text, p_state jsonb, expected bigint)
 returns void language plpgsql security definer set search_path=pg_catalog,public as $$
 ${section(base,"DECLARE v_role TEXT := public.psl_my_role(); v_team TEXT; v_owner_name","BEGIN").replace(":= public.psl_my_role()","")}
 rev bigint;
 begin
   select role,franchise_id,display_name into strict v_role,v_team,v_owner_name from public.hd_seats where user_id=auth.uid() and room_id=p_room_id;
   select state,revision into strict v_old,rev from public.hd_rooms where room_id=p_room_id for update;
   if rev is distinct from expected then raise exception 'Room changed. Refresh before retrying.'; end if;
   if v_role='team_owner' then
     if v_old#>>'{rtmState,active}'='true' or v_old->'franchises' is distinct from p_state->'franchises' then raise exception 'Bid unavailable'; end if;
     ${check}
   else
     if v_old#>>'{rtmState,active}'='true' then raise exception 'Wait for the RTM decision'; end if;
     if v_old ? 'lastClip' then p_state:=jsonb_set(p_state,'{lastClip}',v_old->'lastClip'); end if;
     if p_state->>'isTimerRunning'='true' and (p_state->'timerExpiresAt' is distinct from v_old->'timerExpiresAt' or v_old->>'isTimerRunning'<>'true') then
       p_state:=jsonb_set(p_state,'{timerExpiresAt}',to_jsonb(floor(extract(epoch from clock_timestamp())*1000)::bigint+greatest(1,least(180,(p_state->>'timer')::int))*1000));
     end if;
   end if;
   update public.hd_rooms set state=p_state where room_id=p_room_id;
 end $$;`;
 return ["begin;",read("staging/rooms"),read("staging/clock").replace("__CLIPS__",JSON.stringify(clips)),owner,write,
 `do $$
 declare fn record;
 begin
  for fn in select oid::regprocedure sig,proname from pg_proc where pronamespace='public'::regnamespace and proname in
   ('hd_room_access','hd_code','hd_can_buy','hd_create','hd_private','hd_visit','hd_owner','hd_save','hd_step','hd_tick','hd_revision') loop
    execute format('revoke all on function %s from public,anon,authenticated',fn.sig);
    if fn.proname in ('hd_room_access','hd_code') then execute format('grant execute on function %s to authenticated,anon',fn.sig);
    elsif fn.proname in ('hd_create','hd_private','hd_visit','hd_owner','hd_save','hd_step') then execute format('grant execute on function %s to authenticated',fn.sig); end if;
  end loop;
 end $$;
 commit;`].join("\n");
}
function upgrade(sql){
 // Update only existing routines. No room, grant or scheduler reset.
 const step=section(sql,"create function public.hd_step(","end $$;").replace("create function","create or replace function")+"end $$;";
 const ownerFn=section(sql,"create or replace function public.hd_owner(","end $$;")+"end $$;";
 const oldFn=section(read("owner_actions"),"create or replace function public.psl_owner_action","revoke all on function public.psl_owner_action");
 const rtm=section(read("rtm"),"create or replace function public.psl_rtm_choice","revoke all on function public.psl_rtm_choice");
 const tick=section(sql,"create function public.hd_tick(","end $$;").replace("create function","create or replace function")+"end $$;";
 return ["begin;",oldFn,rtm,ownerFn,step,tick,
   "revoke all on function public.hd_tick() from public,anon,authenticated;",
   "revoke all on function public.hd_step(text,text,bigint,bigint,text), public.hd_owner(jsonb), public.psl_owner_action(jsonb), public.psl_rtm_choice(text,bigint,bigint,text,text) from public,anon;",
   "grant execute on function public.hd_step(text,text,bigint,bigint,text), public.hd_owner(jsonb), public.psl_owner_action(jsonb), public.psl_rtm_choice(text,bigint,bigint,text,text) to authenticated;",
   "commit;"].join("\n");
}
module.exports=build;
module.exports.upgrade=upgrade;
if(require.main===module) {
 fs.mkdirSync("build",{recursive:true});
 const sql=build();
 if(process.argv.includes("--squad-upgrade")) {
   const buy=section(sql,"create function public.hd_can_buy(","create function public.hd_step(").replace("create function","create or replace function");
   const owner=section(sql,"create or replace function public.hd_owner(","end $$;")+"end $$;";
   const guard=`do $$ begin
 if to_regprocedure('public.hd_can_buy(jsonb,text,bigint)') is null or to_regprocedure('public.hd_owner(jsonb)') is null
 then raise exception 'Install the multi-auction rooms first'; end if;
end $$;`;
   fs.writeFileSync("supabase/migrations/20261229190000_squad_limits.sql",[
     "-- Hammerdown multi-auction upgrade. Run between auctions. Retains room data and grants.",
     "begin;",guard,buy,owner,"commit;",""].join("\n"));
 }
 fs.writeFileSync("build/rooms-staging.sql",sql);
 fs.writeFileSync("build/auction-rules-upgrade.sql",upgrade(sql));
 // Existing installations only need the roster routines, not a room reinstall.
 const begin=sql.indexOf("create or replace function public.hd_owner(");
 const end=sql.indexOf("end $$;",begin);
 if(begin<0 || end<0)throw Error("Missing hd_owner definition");
 fs.writeFileSync("build/roster-upgrade.sql",read("owner_actions").replace(/commit;\s*$/,()=>
   sql.slice(begin,end+7)+"\nrevoke all on function public.hd_owner(jsonb) from public,anon;\ngrant execute on function public.hd_owner(jsonb) to authenticated;\ncommit;\n"));
}
