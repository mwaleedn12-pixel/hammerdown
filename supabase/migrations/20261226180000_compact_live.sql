-- Additive upgrade for multi-auction rooms. Old clients continue to use hd_rooms.
begin;
create index if not exists hd_host_rooms on public.hd_rooms(host_id);
create index if not exists hd_active_rooms on public.hd_rooms(room_id) where state->>'auctionStatus'='Live';
create table if not exists public.hd_live_updates(
  room_id text primary key references public.hd_rooms(room_id) on delete cascade,
  revision bigint not null,
  patch jsonb
);
alter table public.hd_live_updates enable row level security;
revoke all on public.hd_live_updates from anon,authenticated,public;
grant select on public.hd_live_updates to anon,authenticated;
drop policy if exists hd_updates_read on public.hd_live_updates;
create policy hd_updates_read on public.hd_live_updates for select using(public.hd_room_access(room_id));

-- One bounded event per room. A null patch tells subscribers to read a new snapshot.
create or replace function public.hd_emit_update() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  p jsonb;
  b int := jsonb_array_length(coalesce(old.state->'currentBids','[]'));
  e int := jsonb_array_length(coalesce(old.state->'eventLogs','[]'));
  nb int := jsonb_array_length(coalesce(new.state->'currentBids','[]'));
  ne int := jsonb_array_length(coalesce(new.state->'eventLogs','[]'));
  keys text[] := array['currentBids','eventLogs','franchiseStatuses','timer','timerExpiresAt'];
begin
  if old.state->>'auctionStatus'='Live' and ne=e+1 and nb in (b,b+1)
     and new.state->'eventLogs'->-1->>'type' in ('bid','skip','out')
     and (new.state->'eventLogs') - e = old.state->'eventLogs'
     and (new.state->'currentBids') - b = old.state->'currentBids'
     and new.state - keys = old.state - keys then
    p:=jsonb_build_object('bidCount',b,'logCount',e,'event',new.state->'eventLogs'->e,
      'bid',new.state->'currentBids'->b,'franchiseStatuses',new.state->'franchiseStatuses',
      'timer',new.state->'timer','timerExpiresAt',new.state->'timerExpiresAt');
  end if;
  insert into public.hd_live_updates(room_id,revision,patch) values(new.room_id,new.revision,p)
    on conflict(room_id) do update set revision=excluded.revision, patch=excluded.patch;
  return new;
end $$;
revoke all on function public.hd_emit_update() from public,anon,authenticated;
drop trigger if exists hd_stream on public.hd_rooms;
create trigger hd_stream after update on public.hd_rooms for each row execute function public.hd_emit_update();

create or replace function public.hd_live_read(r text) returns jsonb
language sql security invoker set search_path=pg_catalog,public as $$
  select jsonb_build_object('room_id',h.room_id,'revision',h.revision,'patch',u.patch,
    'serverMs',floor(extract(epoch from clock_timestamp())*1000))
  from public.hd_rooms h left join public.hd_live_updates u using(room_id,revision)
  where h.room_id=r
$$;
revoke all on function public.hd_live_read(text) from public;
grant execute on function public.hd_live_read(text) to authenticated,anon;

-- Rebuild the move under the room lock and delegate all price, purse and history
-- validation and timer resets to the existing authoritative save routine.
create or replace function public.hd_live_move(r text,expected bigint,move jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  f text; s jsonb; rev bigint; player jsonb; action text:=move->>'type';
  team text; bid jsonb; entry jsonb; ms bigint; amount bigint; description text;
begin
  select franchise_id into strict f from public.hd_seats where room_id=r and user_id=auth.uid() and role='team_owner';
  select state,revision into strict s,rev from public.hd_rooms where room_id=r for update;
  if rev is distinct from expected then raise exception 'Room changed. Check the new price.'; end if;
  player:=s->'players'->(s->>'currentPlayerIndex')::int;
  ms:=floor(extract(epoch from clock_timestamp())*1000);
  if action is null or action not in ('bid','skip','out') or f is null or f is distinct from move->>'team'
     or s->>'auctionStatus' is distinct from 'Live' or s->>'isTimerRunning' is distinct from 'true'
     or coalesce((s->>'timerExpiresAt')::bigint,0)<=ms or player->>'status' is distinct from 'upcoming'
     or player->>'id' is distinct from move->>'player' or s#>>'{settings,openedAt}' is distinct from move->>'lot'
     or s->'currentBids'->-1->>'id' is distinct from move->>'previousBid'
     or s->'currentBids'->-1->>'franchiseId'=f or s->'franchiseStatuses'->>f='out'
     then raise exception 'Bid no longer available. Refresh the room.'; end if;
  select value->>'name' into strict team from jsonb_array_elements(s->'franchises') where value->>'id'=f;
  if action='bid' then
    amount:=(move#>>'{bid,amount}')::bigint;
    if amount is null or amount<=0 then raise exception 'Invalid amount'; end if;
    bid:=jsonb_build_object('id','bid-'||gen_random_uuid(),'amount',amount,'timestamp',ms,
      'franchiseId',f,'franchiseName',team,'playerId',player->>'id');
    s:=jsonb_set(s,'{currentBids}',s->'currentBids'||jsonb_build_array(bid));
    description:='bid '||coalesce(s#>>'{settings,currency}','PKR')||' '||trim_scale(amount/10000000.0)||' Cr for';
  else
    description:=case when action='skip' then 'skipped' else 'withdrew from' end;
  end if;
  entry:=jsonb_strip_nulls(jsonb_build_object('id','log-'||gen_random_uuid(),'timestamp',ms,
    'type',action,'playerId',player->>'id','playerName',player->>'name','franchiseId',f,
    'franchiseName',team,'amount',amount,'description',team||' '||description||' '||(player->>'name')||'.'));
  s:=s||jsonb_build_object('eventLogs',coalesce(s->'eventLogs','[]')||jsonb_build_array(entry),
    'franchiseStatuses',coalesce(s->'franchiseStatuses','{}')||jsonb_build_object(f,
      case action when 'bid' then 'active' when 'skip' then 'skipped' else 'out' end));
  perform public.hd_save(r,s,expected);
  return public.hd_live_read(r);
end $$;
revoke all on function public.hd_live_move(text,bigint,jsonb) from public,anon;
grant execute on function public.hd_live_move(text,bigint,jsonb) to authenticated;
do $$ begin
  if exists(select from pg_publication where pubname='supabase_realtime' and not puballtables)
     and not exists(select from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='hd_live_updates') then
    alter publication supabase_realtime add table public.hd_live_updates;
  end if;
end $$;
notify pgrst,'reload schema';
commit;
