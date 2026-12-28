-- Requires platform.sql, account.sql and the multi-room schema.
-- No Auth credentials are changed. Restrictions are enforced on auction writes,
-- including calls from clients that signed in before suspension.
begin;
create table hammerdown_private.service_status(
 id boolean primary key default true check(id), announcement text not null default '' check(length(announcement)<=240),
 maintenance boolean not null default false
);
insert into hammerdown_private.service_status default values;
create table hammerdown_private.suspended(
 member uuid primary key references auth.users(id) on delete cascade, since timestamptz not null default now()
);
create table hammerdown_private.incidents(
 room text not null, actor uuid not null, category text not null,
 observed timestamptz not null default now(), elapsed int not null,
 primary key(room,actor,category)
);
create index hd_recent_issues on hammerdown_private.incidents(observed desc);
alter table hammerdown_private.service_status enable row level security;
alter table hammerdown_private.suspended enable row level security;
alter table hammerdown_private.incidents enable row level security;
revoke all on hammerdown_private.service_status,hammerdown_private.suspended,hammerdown_private.incidents from public,anon,authenticated;

create function public.hd_service_status() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('announcement',announcement,'maintenance',maintenance,
   'suspended',exists(select from hammerdown_private.suspended where member=auth.uid()),
   'operator',coalesce(hammerdown_private.psl_platform_admin(),false))
 from hammerdown_private.service_status
$$;

create function hammerdown_private.guard_write() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is not null and exists(select from hammerdown_private.suspended where member=auth.uid())
 then raise exception 'Auction access suspended'; end if;
 if (select maintenance from hammerdown_private.service_status for share) and
    hammerdown_private.psl_platform_admin() is not true then raise exception 'Maintenance in progress'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
do $$
declare t text;
begin
 foreach t in array array['hd_rooms','hd_seats','hd_invites','hd_lists','hd_chat','psl_auction_rooms',
 'psl_franchise_invites','psl_private_team_state','psl_auction_owner_messages','psl_reviews','psl_viewer_reviews'] loop
   if to_regclass('public.'||t) is not null then
     execute format('create trigger hd_service_guard before insert or update or delete on public.%I for each row execute function hammerdown_private.guard_write()',t);
   end if;
 end loop;
end $$;

-- Only a seated member can report a slow request or failed action.
-- Keep a single latest report per category and actor. Never log request bodies.
create function public.hd_report(r text,kind text,ms integer) returns void language plpgsql security definer set search_path='' as $$
begin
 if kind not in ('slow_read','slow_bid','bid_unconfirmed','sync_failed','save_failed') or kind is null or
    not exists(select from public.hd_seats where room_id=r and user_id=auth.uid()) then raise insufficient_privilege; end if;
 insert into hammerdown_private.incidents as log(room,actor,category,elapsed)
 values(r,auth.uid(),kind,least(120000,greatest(0,ms)))
 on conflict(room,actor,category) do update set observed=now(),elapsed=excluded.elapsed
 where log.observed<now()-interval '1 minute';
end $$;

create function public.hd_operations(op text default 'status',args jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare member_id uuid; page_offset int; result jsonb; health jsonb; snapshot_time timestamptz;
begin
 if auth.uid() is null or hammerdown_private.psl_platform_admin() is not true then raise insufficient_privilege; end if;
 page_offset:=greatest(0,least(100000,coalesce((args->>'page')::int,0)))*20;
 if op='publish' then
   perform 1 from hammerdown_private.service_status for update;
   if (args->>'maintenance')::boolean and
     (exists(select from public.hd_rooms where state->>'auctionStatus' in ('Live','Paused')) or
      exists(select from public.psl_auction_rooms where state->>'auctionStatus' in ('Live','Paused') and coalesce(state#>>'{settings,deleted}','false')<>'true'))
   then raise exception 'Finish live and paused auctions first'; end if;
   update hammerdown_private.service_status set announcement=trim(args->>'announcement'),maintenance=(args->>'maintenance')::boolean;
   return public.hd_service_status();
 elsif op in ('suspend','restore') then
   member_id:=(args->>'id')::uuid;
   if member_id=auth.uid() or not exists(select from auth.users where id=member_id and deleted_at is null
     and lower(email)<>'support.hammerdown@gmail.com' and not is_anonymous) then raise insufficient_privilege; end if;
   if op='suspend' then
     if exists(select from public.hd_rooms where host_id=member_id and state->>'auctionStatus' in ('Live','Paused'))
       then raise exception 'This account is hosting an active auction'; end if;
     insert into hammerdown_private.suspended(member) values(member_id) on conflict do nothing;
   else delete from hammerdown_private.suspended where member=member_id;
   end if;
   return 'true';
 elsif op='members' then
   select jsonb_agg(t) into result from (
    select u.id,u.email,u.last_sign_in_at as last_seen,
      coalesce(nullif(p.display_name,''),u.raw_user_meta_data->>'display_name','Member') as name,
      s.member is not null as suspended, u.id=auth.uid() as protected
    from auth.users u left join public.psl_user_roles p on p.user_id=u.id
      left join hammerdown_private.suspended s on s.member=u.id
    where u.deleted_at is null and not u.is_anonymous and
      (coalesce(u.email,'')||' '||coalesce(p.display_name,'')) ilike '%'||left(coalesce(args->>'query',''),80)||'%'
    order by u.created_at desc,u.id limit 21 offset page_offset) t;
   return coalesce(result,'[]');
 elsif op='reviews' then
   select jsonb_agg(t) into result from (
    select * from (select 'm'||md5(user_id::text) as ref,body,rating,submitted_at,featured from public.psl_reviews
     union all select 'v'||md5(viewer_key::text),body,rating,submitted_at,featured from public.psl_viewer_reviews) a
     order by submitted_at desc,ref limit 21 offset page_offset) t;
   return coalesce(result,'[]');
 elsif op='moderate' then
   if left(args->>'ref',1)='v' then
    update public.psl_viewer_reviews set featured=(args->>'visible')::boolean
     where 'v'||md5(viewer_key::text)=args->>'ref' and submitted_at=(args->>'at')::timestamptz;
   else
    update public.psl_reviews set featured=(args->>'visible')::boolean
     where 'm'||md5(user_id::text)=args->>'ref' and submitted_at=(args->>'at')::timestamptz;
   end if;
   if not found then raise exception 'Review changed. Refresh first'; end if;
   return 'true';
 elsif op is distinct from 'status' then raise exception 'Unknown operation';
 end if;
 if to_regclass('hd_ops.checks') is not null then
   select to_jsonb(c) into health from hd_ops.checks c order by checked_at desc limit 1;
 end if;
 if to_regclass('hd_ops.snapshots') is not null then
   select max(taken_at) into snapshot_time from hd_ops.snapshots;
 end if;
 return public.hd_service_status() || jsonb_build_object('health',health,'snapshot',snapshot_time,
  'active',(select count(distinct user_id) from public.hd_sessions where until_at>now()),
  'rooms',coalesce((select jsonb_agg(t) from (
    select h.room_id,h.state#>>'{settings,name}' as name,h.state->>'auctionStatus' as status,
      (select count(distinct user_id) from public.hd_sessions where room_id=h.room_id and until_at>now()) as members
    from public.hd_rooms h where h.state->>'auctionStatus' in ('Live','Paused') order by h.updated_at desc) t),'[]'),
  'issues',coalesce((select jsonb_agg(t) from (
    select i.category,i.elapsed,i.observed,coalesce(h.state#>>'{settings,name}','Closed auction') as name
    from hammerdown_private.incidents i left join public.hd_rooms h on h.room_id=i.room
    where observed>now()-interval '7 days' order by observed desc limit 30) t),'[]'));
end $$;
revoke all on function hammerdown_private.guard_write(),public.hd_operations(text,jsonb),public.hd_report(text,text,integer),public.hd_service_status() from public,anon,authenticated;
grant execute on function public.hd_operations(text,jsonb),public.hd_report(text,text,integer) to authenticated;
grant execute on function public.hd_service_status() to anon,authenticated;
notify pgrst,'reload schema';
commit;
