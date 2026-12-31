-- FUTURE branch only. Install after the multi-room schema. No existing room is converted.
begin;
-- Only the authenticated host can recover or issue private seat links.
-- No tokens are written to the public draft state or Realtime stream.
create or replace function public.hd_draft_links(r text, action text default 'list', club text default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare s jsonb;
begin
 select state into s from public.hd_rooms where room_id=r and host_id=auth.uid() for update;
 if s is null or jsonb_typeof(s#>'{settings,draft}') is distinct from 'object'
    or s#>>'{settings,deleted}'='true' then raise exception 'Draft host required'; end if;
 if action in ('replace','cancel') then
   if not exists(select from jsonb_array_elements(s->'franchises') t where t->>'id'=club)
     then raise exception 'Choose a participating franchise'; end if;
   delete from public.hd_invites where room_id=r and team=club;
 end if;
 if action in ('generate','replace') then
   if s->>'auctionStatus' not in ('Ready','Live','Paused') then raise exception 'This draft is closed'; end if;
   insert into public.hd_invites(room_id,team)
     select r,t->>'id' from jsonb_array_elements(s->'franchises') t
       where (action='generate' or t->>'id'=club)
         and not exists(select from public.hd_seats where room_id=r and franchise_id=t->>'id')
     on conflict(room_id,team) do update set token=default,expires=default where hd_invites.expires<=clock_timestamp();
 end if;
 return coalesce((select jsonb_object_agg(i.team,jsonb_build_object('code',i.token,'expires',i.expires))
   from public.hd_invites i where i.room_id=r and i.expires>clock_timestamp()
     and exists(select from jsonb_array_elements(s->'franchises') t where t->>'id'=i.team)
     and not exists(select from public.hd_seats m where m.room_id=r and m.franchise_id=i.team)),'{}');
end $$;
revoke all on function public.hd_draft_links(text,text,text) from public,anon;
grant execute on function public.hd_draft_links(text,text,text) to authenticated;
-- Owner opt-in is bound to membership, never to a reused franchise name.
create table if not exists public.hd_draft_cover(
 room_id text, user_id uuid, seen timestamptz not null,
 primary key(room_id,user_id),
 foreign key(room_id,user_id) references public.hd_seats(room_id,user_id) on delete cascade
);
alter table public.hd_draft_cover enable row level security;
revoke all on public.hd_draft_cover from public,anon,authenticated;
create or replace function public.hd_cover(r text, consent boolean default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare actor public.hd_seats;
begin
 select * into strict actor from public.hd_seats where room_id=r and user_id=auth.uid();
 if actor.role='admin' then
   return coalesce((select jsonb_agg(m.franchise_id) from public.hd_draft_cover c join public.hd_seats m using(room_id,user_id)
     where c.room_id=r and c.seen<now()-interval '35 seconds'),'[]');
 end if;
 if consent is false then delete from public.hd_draft_cover where room_id=r and user_id=auth.uid();
 elsif consent is true then insert into public.hd_draft_cover values(r,auth.uid(),now())
   on conflict(room_id,user_id) do update set seen=now();
 else update public.hd_draft_cover set seen=now() where room_id=r and user_id=auth.uid();
 end if;
 return to_jsonb(exists(select from public.hd_draft_cover where room_id=r and user_id=auth.uid()));
end $$;
revoke all on function public.hd_cover(text,boolean) from public,anon;
grant execute on function public.hd_cover(text,boolean) to authenticated;
create or replace function public.hd_has_cover(r text,f text)
returns boolean language sql security definer set search_path=pg_catalog,public as $$
 select exists(select from public.hd_draft_cover c join public.hd_seats m using(room_id,user_id)
 where c.room_id=r and m.franchise_id=f and c.seen<clock_timestamp()-interval '35 seconds')
$$;
revoke all on function public.hd_has_cover(text,text) from public,anon,authenticated;
create or replace function public.hd_psl_draft(r text, expected int, op text, choice text default null)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare
 s jsonb; d jsonb; actor public.hd_seats; host boolean; ms bigint; status text;
 draw jsonb; turns jsonb; picks jsonb; n int; k int; round_no int; tier text;
 f text; i int; j int; team jsonb; person jsonb; squad int; overseas int; keepers int; young int;
 offers jsonb; proposal jsonb; ai_style text; a int; b int;
 left_ms int; expire_ms bigint; ai text; auto_pick boolean; private_list jsonb; pid text;
begin
 select * into actor from public.hd_seats where room_id=r and user_id=auth.uid();
 if not found then raise exception 'Join the room first'; end if;
 host:=actor.role='admin';
 select state into strict s from public.hd_rooms where room_id=r for update;
 d:=s#>'{settings,draft}'; status:=s->>'auctionStatus';
 if s#>>'{settings,season}' is distinct from 'HBL PSL 2027' or jsonb_typeof(d) is distinct from 'object'
   or (d->>'revision')::int is distinct from expected or expected is null
 then raise exception 'Draft changed. Check the current turn.'; end if;
 if not host and op not in ('pick','tick','offer','accept','decline','cancel') then raise exception 'Only the host can do this'; end if;
 ms:=floor(extract(epoch from clock_timestamp())*1000);
 n:=jsonb_array_length(s->'franchises');
 turns:=d->'order'; picks:=coalesce(d->'picks','[]'); k:=jsonb_array_length(picks);
 offers:=coalesce(d->'offers','[]');
 expire_ms:=coalesce((d->>'deadline')::bigint,0);
 left_ms:=1000*least(90,greatest(15,(d->>'seconds')::int));
 if op='start' and status='Ready' and turns is null then
   if n not between 2 and 8 or jsonb_array_length(s->'players')<n*18
     or exists(select from jsonb_array_elements(s->'players') p where p->>'status' is distinct from 'upcoming' or p->>'soldToFranchiseId' is not null)
     or (select count(*) from jsonb_array_elements(s->'players') p where p->>'primaryRole'='Wicketkeeper')<n
     or (select count(*) from jsonb_array_elements(s->'players') p where p->>'isUncapped'='true' and p->>'isOverseas'='false')<2*n
   then raise exception 'Use a fresh PSL pool with enough players, keepers and emerging talent'; end if;
   select jsonb_agg(t->>'id' order by random()) into draw from jsonb_array_elements(s->'franchises') t;
   select jsonb_agg(draw->>(case when d->>'snake'='true' and rr%2=1 then n-1-ss else ss end) order by rr,ss)
     into turns from generate_series(0,17) rr cross join generate_series(0,n-1) ss;
   if d ? 'retained' then
     if k<>0 then raise exception 'Use a new season'; end if;
     for f in select jsonb_array_elements_text(draw) loop
       pid:=d#>>array['retained',f];
       select ord-1 into strict i from jsonb_array_elements(s->'players') with ordinality x(p,ord)
         where p->>'id'=pid and p->>'previousFranchiseId'=f and p->>'status'='upcoming';
       select ord-1 into strict j from jsonb_array_elements(s->'franchises') with ordinality x(t,ord) where t->>'id'=f;
       s:=jsonb_set(s,array['players',i::text],s->'players'->i||jsonb_build_object('status','sold','soldPrice',0,'soldToFranchiseId',f));
       s:=jsonb_set(s,array['franchises',j::text,'squadCount'],'1');
       picks:=picks||jsonb_build_array(jsonb_build_object('team',f,'player',pid,'auto',false,'retained',true));
     end loop;
   end if;
   d:=d||jsonb_build_object('order',turns,'picks',picks);
   s:=s||'{"currentPlayerIndex":-1,"currentBids":[],"isTimerRunning":false,"timerExpiresAt":null,"franchiseStatuses":{}}';
   status:='Live';
 elsif op='pause' and status='Live' then
   d:=d||jsonb_build_object('left',greatest(0,expire_ms-ms)); status:='Paused';
 elsif op='resume' and status='Paused' then
   left_ms:=coalesce((d->>'left')::int,left_ms); status:='Live';
 elsif op in ('offer','accept','decline','cancel') and status in ('Live','Paused') then
   if actor.role<>'team_owner' or (status='Live' and ms>=expire_ms) then raise exception 'Trade window closed'; end if;
   a:=split_part(choice,',',1)::int; b:=split_part(choice,',',2)::int;
   if a is null or b is null or least(a,b)<=k or a=b or a/n<>b/n or greatest(a,b)>=n*18
     then raise exception 'Choose future slots in the same round'; end if;
   proposal:=jsonb_build_object('give',a,'take',b,'from',turns->>a,'to',turns->>b);
   if (turns->>(case when op in ('offer','cancel') then a else b end)) is distinct from actor.franchise_id
     then raise exception 'Not your exchange'; end if;
   if op='offer' then
     if not exists(select from public.hd_seats where room_id=r and franchise_id=turns->>b)
       then raise exception 'Select another owner'; end if;
     if exists(select from jsonb_array_elements(offers) x where (x->>'give')::int in (a,b) or (x->>'take')::int in (a,b)
         or x->>'from'=actor.franchise_id) then raise exception 'A pick is already reserved'; end if;
     offers:=offers||jsonb_build_array(proposal);
   else
     if not offers @> jsonb_build_array(proposal) then raise exception 'Exchange expired'; end if;
     select coalesce(jsonb_agg(x),'[]') into offers from jsonb_array_elements(offers) x where x<>proposal;
     if op='accept' then
       turns:=jsonb_set(jsonb_set(turns,array[a::text],turns->b),array[b::text],turns->a);
       d:=jsonb_set(d,'{order}',turns);
     end if;
   end if;
 elsif op='skip' and status='Live' and ms<expire_ms and k%n<n-1 then
   if (d->>'skipped')::int=k/n then raise exception 'Round already deferred'; end if;
   -- Defer rather than remove a slot. All teams still finish with eighteen.
   turns:=jsonb_insert(turns-k,array[((k/n+1)*n-1)::text],turns->k);
   d:=d||jsonb_build_object('order',turns,'skipped',k/n);
   offers:='[]';
 elsif op='swap' and status='Paused' then
   offers:='[]';
   -- Exchange two unplayed slots in the same round, preserving every club's quotas.
   i:=split_part(choice,',',1)::int; j:=split_part(choice,',',2)::int;
   if i is null or j is null or least(i,j)<k or i=j or i/n<>j/n or greatest(i,j)>=n*18
     then raise exception 'Select two future picks in the same round'; end if;
   turns:=jsonb_set(jsonb_set(turns,array[i::text],turns->j),array[j::text],turns->i);
   d:=jsonb_set(d,'{order}',turns);
 elsif op='undo' and status in ('Live','Paused') and k>(case when d ? 'retained' then n else 0 end) then
   offers:='[]';
   f:=picks->-1->>'team'; pid:=picks->-1->>'player';
   select ord-1,p into strict i,person from jsonb_array_elements(s->'players') with ordinality x(p,ord)
     where p->>'id'=pid and p->>'soldToFranchiseId'=f;
   select ord-1,t into strict j,team from jsonb_array_elements(s->'franchises') with ordinality x(t,ord) where t->>'id'=f;
   s:=jsonb_set(s,array['players',i::text],(person-array['soldToFranchiseId','soldPrice'])||'{"status":"upcoming"}');
   s:=jsonb_set(s,array['franchises',j::text],(team-array['playingXI','xiSlots','captainId','viceCaptainId'])||
     jsonb_build_object('squadCount',(team->>'squadCount')::int-1));
   d:=d||jsonb_build_object('picks',picks-(-1),'left',left_ms); status:='Paused';
 elsif op in ('pick','tick','auto') and status='Live' and k<n*18 and turns is not null then
   f:=turns->>k; round_no:=k/n+1;
   select ord-1,t into strict j,team from jsonb_array_elements(s->'franchises') with ordinality x(t,ord) where t->>'id'=f;
   if not exists(select from public.hd_seats where room_id=r and franchise_id=f) then
     ai:=s#>>array['settings','aiOwners',f];
   elsif op='tick' and host and s#>>'{settings,aiCover}'='true' and public.hd_has_cover(r,f) then
     ai:='Medium';
   elsif host and op in ('pick','auto') then
     raise exception 'This team has an owner. Wait for their pick or the timer';
   end if;
   ai_style:=s#>>array['settings','aiStyles',f];
   auto_pick:=op<>'pick';
   if op='tick' and ms<expire_ms and ai is null then raise exception 'Clock still running'; end if;
   if op='pick' and (ms>=expire_ms or choice is null or (not host and actor.franchise_id is distinct from f))
     then raise exception 'This pick is no longer available to you'; end if;
   if auto_pick then
     select watchlists into private_list from public.hd_lists where room_id=r and franchise_id=f;
   end if;
   tier:=case when round_no<=3 then 'Platinum' when round_no<=6 then 'Diamond'
     when round_no<=9 then 'Gold' when round_no<=14 then 'Silver' when round_no<=16 then 'Emerging' else 'Supplementary' end;
   select count(*),count(*) filter(where p->>'isOverseas'='true'),count(*) filter(where p->>'primaryRole'='Wicketkeeper'),
     count(*) filter(where p->>'isUncapped'='true' and p->>'isOverseas'='false')
     into squad,overseas,keepers,young from jsonb_array_elements(s->'players') p where p->>'soldToFranchiseId'=f;
   with available as materialized (
     select ord-1 idx,p,
       case when tier='Emerging' then p->>'isUncapped'='true' and p->>'isOverseas'='false'
         when tier='Supplementary' then true else p->>'category'=tier end matches,
       case when p->>'isOverseas'='true' then 1 else 0 end foreigner,
       case when p->>'isUncapped'='true' and p->>'isOverseas'='false' then 1 else 0 end rookie
     from jsonb_array_elements(s->'players') with ordinality x(p,ord)
     where p->>'status'='upcoming' and p->>'soldToFranchiseId' is null
   ), eligible as materialized (
     select *,count(*) over(partition by p->>'primaryRole') role_supply from available where overseas+foreigner<=6 and
       greatest(0,3-overseas-foreigner)+greatest(0,2-young-rookie)<=17-squad
       and (squad<16 or keepers>0 or p->>'primaryRole'='Wicketkeeper')
   )
   select idx,p into i,person from eligible
   where (matches or not exists(select from eligible where matches)) and (auto_pick or p->>'id'=choice)
   order by coalesce((select max(case w->>'priority' when 'High' then 3 when 'Low' then 1 else 2 end)
     from jsonb_array_elements(private_list) w where w->>'playerId'=p->>'id'),0) desc,
     coalesce((select min((w->>'rank')::int) from jsonb_array_elements(private_list) w
       where w->>'playerId'=p->>'id' and w->>'rank' ~ '^[0-9]{1,5}$'),99999),
     (keepers=0 and p->>'primaryRole'='Wicketkeeper') desc,
     (overseas<3 and foreigner=1) desc,
     case when ai is not null then case ai_style
       when 'Youth Focused' then rookie
       when 'Defensive' then (p->>'primaryRole'='Bowler')::int
       when 'Aggressive' then coalesce((p#>>'{ratings,overall}')::int,((p->>'basePrice')::bigint/1000000)::int)
       when 'Tactical' then -role_supply
       else 0 end end desc,
     case when ai='Hard' then coalesce((p->>'lastPSLPrice')::numeric,(p->>'basePrice')::numeric)
       when ai='Easy' then 0 else (p->>'basePrice')::numeric end desc,random() limit 1;
   if person is null then raise exception 'Pick an eligible player for this round'; end if;
   s:=jsonb_set(s,array['players',i::text],person||jsonb_build_object('status','sold','soldPrice',0,'soldToFranchiseId',f));
   s:=jsonb_set(s,array['franchises',j::text],team||jsonb_build_object('squadCount',squad+1));
   d:=jsonb_set(d,'{picks}',picks||jsonb_build_array(jsonb_build_object('team',f,'player',person->>'id','auto',auto_pick)));
   select coalesce(jsonb_agg(x),'[]') into offers from jsonb_array_elements(offers) x
     where least((x->>'give')::int,(x->>'take')::int)>k+1;
   -- Once per round, an AI seat can offer an upcoming pick to a human.
   if k%n=0 and round_no<18 and s#>>'{settings,botBiddingEnabled}'='true' and offers='[]'::jsonb then
     select x,y into a,b from generate_series(round_no*n,(round_no+1)*n-1) x
       cross join generate_series(round_no*n,(round_no+1)*n-1) y
       where x<y and s#>>array['settings','aiOwners',turns->>x] is not null
       and not exists(select from public.hd_seats where room_id=r and franchise_id=turns->>x)
       and exists(select from public.hd_seats where room_id=r and franchise_id=turns->>y)
       order by y-x,x limit 1;
     if a is not null then offers:=jsonb_build_array(jsonb_build_object('give',a,'take',b,'from',turns->>a,'to',turns->>b)); end if;
   end if;
   if k+1=n*18 then status:='Completed'; end if;
 else raise exception 'Action unavailable at this draft stage'; end if;
 d:=d||jsonb_build_object('offers',offers,'revision',expected+1,'deadline',case
    when op in ('offer','accept','decline','cancel') then expire_ms
    when status='Live' then
    floor(extract(epoch from clock_timestamp())*1000)::bigint+left_ms else 0 end);
 -- Mark exactly which row changed. A missed revision always triggers a full read.
 update public.hd_rooms set state=jsonb_set(s,'{settings,draft}',d||jsonb_build_object(
    'stream',case when op='start' and d ? 'retained' then 0 else revision+1 end,'index',case when op in ('undo','pick','auto','tick') then i end))
    ||jsonb_build_object('auctionStatus',status) where room_id=r;
end $$;
revoke all on function public.hd_psl_draft(text,int,text,text) from public,anon;
grant execute on function public.hd_psl_draft(text,int,text,text) to authenticated;
create or replace function public.hd_draft_read(r text, known bigint)
returns jsonb language sql security invoker set search_path=pg_catalog,public as $$
 select jsonb_build_object('revision',revision,'serverMs',floor(extract(epoch from clock_timestamp())*1000),
   'fields',case when revision=known then '{}'::jsonb else
     jsonb_build_object('auctionStatus',state->'auctionStatus','draft',state#>'{settings,draft}',
       'franchises',state->'franchises','player',state->'players'->((state#>>'{settings,draft,index}')::int)) end)
 from public.hd_rooms where room_id=r and (revision=known or
   (revision=known+1 and state#>>'{settings,draft,stream}'=revision::text))
$$;
revoke all on function public.hd_draft_read(text,bigint) from public;
grant execute on function public.hd_draft_read(text,bigint) to authenticated,anon;
-- Confirm the move and its delta in one round trip. Other clients can
-- still observe the identical update via Realtime and hd_draft_read.
create or replace function public.hd_draft_move(r text, expected int, op text, choice text, known bigint)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
  perform public.hd_psl_draft(r,expected,op,choice);
  return public.hd_draft_read(r,known);
end $$;
revoke all on function public.hd_draft_move(text,int,text,text,bigint) from public,anon;
grant execute on function public.hd_draft_move(text,int,text,text,bigint) to authenticated;
-- A host may drive only explicitly assigned unclaimed seats. The client sends
-- the revision and team, never a modified room snapshot or a proposed price.
create or replace function public.hd_ai_bid(r text, expected bigint, f text, pid text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
 s jsonb; cfg jsonb; p jsonb; t jsonb; prev jsonb; amount bigint; inc bigint;
 ms bigint; bid jsonb; entry jsonb; secs int;
begin
 select state into strict s from public.hd_rooms where room_id=r and host_id=auth.uid() and revision=expected for update;
 cfg:=s->'settings'; p:=s->'players'->((s->>'currentPlayerIndex')::int); prev:=s->'currentBids'->-1;
 select x into strict t from jsonb_array_elements(s->'franchises') x where x->>'id'=f;
 ms:=floor(extract(epoch from clock_timestamp())*1000);
 if ((cfg->>'botBiddingEnabled' is distinct from 'true' or coalesce(cfg#>>array['aiOwners',f],'') not in ('Easy','Medium','Hard')
    or t->>'isClaimed'='true' or exists(select from public.hd_seats where room_id=r and franchise_id=f))
      and not (coalesce(cfg->>'aiCover','false')='true' and public.hd_has_cover(r,f)))
    or s->>'auctionStatus' is distinct from 'Live' or s->>'isTimerRunning' is distinct from 'true'
    or s->>'rtmState' is not null or cfg->>'draft' is not null or coalesce((s->>'timerExpiresAt')::bigint,0)<=ms
    or p->>'id' is distinct from pid or p->>'status' is distinct from 'upcoming' or prev->>'franchiseId'=f
    or s->'franchiseStatuses'->>f in ('out','skipped') then raise exception 'AI seat or lot unavailable'; end if;
 amount:=(prev->>'amount')::bigint;
 if amount is null then amount:=(p->>'basePrice')::bigint;
 else
   select (v->>'increment')::bigint into inc from jsonb_array_elements(cfg->'basePrices') v
     where (v->>'price')::bigint<=amount order by (v->>'price')::bigint desc limit 1;
   amount:=amount+coalesce(inc,case when amount<11000000 then 250000 when amount<22000000 then 500000 when amount<42000000 then 1000000 else 1500000 end);
 end if;
 if not public.hd_can_buy(s,f,amount) then raise exception 'AI bid exceeds squad limits'; end if;
 secs:=greatest(1,least(180,(cfg->>'defaultTimerSeconds')::int));
 bid:=jsonb_build_object('id','bid-'||gen_random_uuid(),'playerId',pid,'franchiseId',f,'franchiseName',t->>'name','amount',amount,'timestamp',ms);
 entry:=bid||jsonb_build_object('id','log-'||gen_random_uuid(),'playerName',p->>'name','type','bid',
   'description',(t->>'name')||' (AI) bid '||(cfg->>'currency')||' '||trim_scale(amount/10000000.0)||' Cr for '||(p->>'name'));
 update public.hd_rooms set state=s||jsonb_build_object('currentBids',(s->'currentBids')||jsonb_build_array(bid),
   'eventLogs',(s->'eventLogs')||jsonb_build_array(entry),'timer',secs,'timerExpiresAt',ms+secs*1000,
   'franchiseStatuses',(s->'franchiseStatuses')||jsonb_build_object(f,'active')) where room_id=r;
 return public.hd_live_read(r);
end $$;
revoke all on function public.hd_ai_bid(text,bigint,text,text) from public,anon;
grant execute on function public.hd_ai_bid(text,bigint,text,text) to authenticated;
-- Part 3. Directory entries are opt-in and separate from private invitations.
create table if not exists public.hd_directory(
 room_id text primary key references public.hd_rooms on delete cascade,
 open_teams boolean not null default false, published timestamptz not null default now()
);
create table if not exists public.hd_seasons(
 room_id text primary key references public.hd_rooms on delete cascade,
 report jsonb not null, archived timestamptz not null default now(),
 successor text unique references public.hd_rooms on delete set null
);
create table if not exists public.hd_medals(
 room_id text references public.hd_seasons on delete cascade,user_id uuid,
 team text, wins int not null, title boolean not null, best boolean not null, master boolean not null,
 primary key(room_id,user_id)
);
create index if not exists hd_owner_medals on public.hd_medals(user_id);
create table if not exists public.hd_aliases(user_id uuid primary key, nickname text not null);
create unique index if not exists hd_alias_unique on public.hd_aliases(lower(nickname));
alter table public.hd_directory enable row level security;
alter table public.hd_seasons enable row level security;
alter table public.hd_medals enable row level security;
alter table public.hd_aliases enable row level security;
revoke all on public.hd_directory,public.hd_seasons,public.hd_medals,public.hd_aliases from public,anon,authenticated;

-- Private career profiles and competition policies. The public API exposes only the defaults.
create table if not exists public.hd_profiles(
 user_id uuid primary key, display_name text not null, portrait text
);
create table if not exists public.hd_policy(
 singleton boolean primary key default true check(singleton),
 drafts boolean not null default true, auctions boolean not null default true,
 tournaments boolean not null default true, listings boolean not null default true,
 difficulty text not null default 'Medium' check(difficulty in ('Easy','Medium','Hard')),
 seconds int not null default 30 check(seconds in (15,30,45,60,90))
);
insert into public.hd_policy(singleton) values(true) on conflict do nothing;
create table if not exists public.hd_unlisted(room_id text primary key references public.hd_rooms on delete cascade);
create table if not exists public.hd_unranked(user_id uuid primary key);
alter table public.hd_policy enable row level security;
alter table public.hd_profiles enable row level security;
alter table public.hd_unlisted enable row level security;
alter table public.hd_unranked enable row level security;
revoke all on public.hd_profiles,public.hd_policy,public.hd_unlisted,public.hd_unranked from public,anon,authenticated;

create or replace function public.hd_features() returns jsonb language sql stable security definer set search_path='' as $$
 select to_jsonb(p)-'singleton' from public.hd_policy p where singleton
$$;

create or replace function public.hd_profile(display_name text,portrait text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise insufficient_privilege; end if;
 if coalesce(length(trim(display_name)),0) not between 1 and 36 or
    (portrait is not null and (length(portrait)>48000 or portrait !~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/]+=*$'))
    then raise exception 'Check your name or choose a smaller photo'; end if;
 insert into public.hd_profiles values(auth.uid(),trim(display_name),portrait)
 on conflict(user_id) do update set display_name=excluded.display_name,portrait=excluded.portrait;
end $$;

create or replace function public.hd_archive_status(r text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('next',s.successor) from public.hd_seasons s join public.hd_rooms h using(room_id)
 where h.room_id=r and h.host_id=auth.uid()
$$;
revoke all on function public.hd_archive_status(text) from public,anon,authenticated;
grant execute on function public.hd_archive_status(text) to authenticated;

create or replace function public.hd_recap() returns jsonb language sql stable security definer set search_path='' as $$
 with recent as (
  select room_id,archived from public.hd_medals join public.hd_seasons using(room_id)
  where user_id=auth.uid() order by archived desc limit 1
 ), earned as (
  select room_id,archived from public.hd_medals join public.hd_seasons using(room_id)
  where user_id=auth.uid() and (title or best or master) order by archived desc limit 1
 )
 select jsonb_build_object('history',coalesce(jsonb_agg(jsonb_build_object(
 'title',m.title,'master',m.master,'best',m.best,'report',jsonb_build_object(
 'name',report->'name','champion',report->'champion','table',report->'table')) order by q.archived desc),'[]'))
 from (select * from recent union select * from earned) q join public.hd_medals m using(room_id)
 join public.hd_seasons h using(room_id) where m.user_id=auth.uid()
$$;

create or replace function public.hd_enforce_policy() returns trigger language plpgsql security definer set search_path='' as $$
declare p public.hd_policy;
begin
 select * into p from public.hd_policy where singleton;
 if p.auctions and p.drafts and p.tournaments then return new; end if;
 if tg_op='INSERT' or jsonb_typeof(old.state#>'{settings,draft}') is distinct from jsonb_typeof(new.state#>'{settings,draft}') then
   if jsonb_typeof(new.state#>'{settings,draft}')='object' then
     if not p.drafts then raise exception 'New drafts are paused'; end if;
   elsif not p.auctions then raise exception 'New auctions are paused'; end if;
 end if;
 if not p.tournaments and jsonb_typeof(new.state#>'{settings,tournament}')='object' and
   (tg_op='INSERT' or jsonb_typeof(old.state#>'{settings,tournament}') is distinct from 'object'
    or old.state#>>'{settings,tournament,seed}' is distinct from new.state#>>'{settings,tournament,seed}')
   then raise exception 'New tournaments are paused'; end if;
 return new;
end $$;
drop trigger if exists hd_policy_check on public.hd_rooms;
create trigger hd_policy_check before insert or update of state on public.hd_rooms
 for each row execute function public.hd_enforce_policy();

create or replace function public.hd_control(op text,args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare target text; skip_rows int; rows_json jsonb;
begin
 if auth.uid() is null or hammerdown_private.psl_platform_admin() is not true then raise insufficient_privilege; end if;
 target:=args->>'id';
 skip_rows:=least(100000,greatest(0,(args->>'page')::int))*20;
 if op='save' then
   update public.hd_policy set auctions=(args->>'auctions')::boolean,drafts=(args->>'drafts')::boolean,
   tournaments=(args->>'tournaments')::boolean,listings=(args->>'listings')::boolean,
   difficulty=args->>'difficulty',seconds=(args->>'seconds')::int where singleton;
 elsif op='hide' then
   insert into public.hd_unlisted values(target) on conflict do nothing;
   delete from public.hd_directory where room_id=target;
 elsif op='release' then delete from public.hd_unlisted where room_id=target;
 elsif op='suspend' then
   insert into public.hd_unranked select user_id from public.hd_aliases where user_id=target::uuid on conflict do nothing;
 elsif op='restore' then delete from public.hd_unranked where user_id=target::uuid;
 elsif op='rankings' then
   select jsonb_agg(to_jsonb(x)) into rows_json from (
    select coalesce(a.user_id,u.user_id) id,a.nickname,u.user_id is not null blocked
    from public.hd_aliases a full join public.hd_unranked u using(user_id)
    order by blocked desc,nickname,id limit 21 offset skip_rows
   ) x;
 elsif op in ('rooms','tournaments') then
   select jsonb_agg(to_jsonb(x)) into rows_json from (
    select h.room_id id,h.state#>>'{settings,name}' as name,h.state#>>'{settings,season}' league,
     jsonb_typeof(h.state#>'{settings,draft}')='object' draft,h.state->>'auctionStatus' status,
     jsonb_array_length(h.state->'franchises') teams,h.state#>'{settings,tournament,played}' played,
     (select item->>'name' from jsonb_array_elements(s.report->'table') item where item->>'team'=s.report->>'champion' limit 1) champion,
     d.room_id is not null listed,u.room_id is not null blocked
    from public.hd_rooms h left join public.hd_directory d using(room_id)
    left join public.hd_unlisted u using(room_id) left join public.hd_seasons s using(room_id)
    where h.state#>>'{settings,deleted}' is distinct from 'true' and
      (op='rooms' or jsonb_typeof(h.state#>'{settings,tournament}')='object')
    order by h.room_id limit 21 offset skip_rows
   ) x;
 elsif op is distinct from 'features' then raise exception 'Unknown action';
 end if;
 return jsonb_build_object('policy',public.hd_features(),'rows',coalesce(rows_json,'[]'));
end $$;
revoke all on function public.hd_control(text,jsonb),public.hd_profile(text,text),public.hd_features(),
 public.hd_recap(),public.hd_enforce_policy() from public,anon,authenticated;
grant execute on function public.hd_control(text,jsonb),public.hd_profile(text,text),public.hd_recap() to authenticated;
grant execute on function public.hd_features() to authenticated,anon;

create or replace function public.hd_visibility(r text,visibility text default 'read')
returns text language plpgsql security definer set search_path=pg_catalog,public as $$
declare s jsonb;
begin
 select state into s from public.hd_rooms where room_id=r and host_id=auth.uid() for update;
 if s is null then raise exception 'Host required'; end if;
 if visibility='private' then delete from public.hd_directory where room_id=r;
 elsif visibility in ('watch','open') then
   if not (select listings from public.hd_policy) or exists(select from public.hd_unlisted where room_id=r)
    then raise exception 'Public listing unavailable'; end if;
   if s#>>'{settings,deleted}'='true' or s->>'auctionStatus' not in ('Ready','Live','Paused') then raise exception 'Room unavailable'; end if;
   insert into public.hd_directory(room_id,open_teams) values(r,visibility='open')
     on conflict(room_id) do update set open_teams=excluded.open_teams,published=now();
 end if;
 return coalesce((select case when open_teams then 'open' else 'watch' end from public.hd_directory where room_id=r),'private');
end $$;

create or replace function public.hd_browse()
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
 select coalesce(jsonb_agg(item order by published desc),'[]') from (
 select d.published,jsonb_build_object('id',d.room_id,'name',s#>>'{settings,name}','league',s#>>'{settings,season}',
 'draft',coalesce(jsonb_typeof(s#>'{settings,draft}')='object',false),'status',s->>'auctionStatus','start',s#>>'{settings,scheduledStartTime}',
 'teams',jsonb_array_length(s->'franchises'),'available',case when d.open_teams and s->>'auctionStatus'='Ready' then
 (select coalesce(jsonb_agg(jsonb_build_object('id',t->>'id','name',t->>'name')),'[]')
  from jsonb_array_elements(s->'franchises') t where (t->>'isClaimed') is distinct from 'true'
   and not exists(select from public.hd_invites i where i.room_id=d.room_id and i.team=t->>'id' and expires>now())
   and not exists(select from public.hd_seats m where m.room_id=d.room_id and m.franchise_id=t->>'id'))
 else '[]'::jsonb end) item
 from public.hd_directory d join public.hd_rooms h using(room_id) cross join lateral (select h.state s) a
 where (select listings from public.hd_policy) and not exists(select from public.hd_unlisted where room_id=d.room_id)
 and s->>'auctionStatus' in ('Ready','Live','Paused') and s#>>'{settings,deleted}' is distinct from 'true'
 order by d.published desc limit 100) q
$$;

create or replace function public.hd_open_seat(r text,club text,owner_name text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare s jsonb; ticket uuid;
begin
 select state into s from public.hd_rooms where room_id=r for update;
 if auth.uid() is null or s is null or s->>'auctionStatus' is distinct from 'Ready' or s#>>'{settings,deleted}'='true'
   or not (select listings from public.hd_policy) or exists(select from public.hd_unlisted where room_id=r)
   or not exists(select from public.hd_directory where room_id=r and open_teams)
   or not exists(select from jsonb_array_elements(s->'franchises') t where t->>'id'=club and t->>'isClaimed' is distinct from 'true')
   or exists(select from public.hd_seats where room_id=r and (user_id=auth.uid() or franchise_id=club))
   or exists(select from public.hd_invites where room_id=r and team=club and expires>now())
   then raise exception 'This seat is no longer available. Check public rooms.'; end if;
 delete from public.hd_invites where room_id=r and team=club and expires<=now();
 insert into public.hd_invites(room_id,team) values(r,club) returning token into ticket;
 return public.hd_private(r,'claim',jsonb_build_object('team',club,'code',ticket,'name',coalesce(owner_name,'')));
end $$;

-- One host-confirmed outcome per completed tournament. Freeze the membership for awards.
create or replace function public.hd_archive(r text, summary jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare s jsonb; t jsonb; n int; past jsonb; tab jsonb; champ text; best_id text; result jsonb;
begin
 select state into s from public.hd_rooms where room_id=r and host_id=auth.uid() for update;
 if s is null or s#>>'{settings,deleted}'='true' then raise exception 'Host required'; end if;
 select report into past from public.hd_seasons where room_id=r;
 if found then return past; end if;
 t:=s#>'{settings,tournament}'; n:=jsonb_array_length(t->'sides'); tab:=summary->'table'; champ:=summary->>'champion';
 if s->>'auctionStatus' is distinct from 'Completed' or n is null or n<2 or t->>'seed' is distinct from summary->>'seed'
   or (t->>'played')::int is distinct from (n*(n-1)/2 + case when n>=4 then 3 else 1 end)
   or jsonb_typeof(tab) is distinct from 'array' or jsonb_array_length(tab)<>n or octet_length(summary::text)>100000
   or jsonb_typeof(summary->'awards') is distinct from 'array' or jsonb_array_length(summary->'awards')<>3
   or exists(select from jsonb_array_elements(summary->'awards') a
     where jsonb_typeof(a->'label') is distinct from 'string' or jsonb_typeof(a->'player') is distinct from 'string'
       or jsonb_typeof(a->'stat') is distinct from 'string')
   or (select count(distinct x->>'team') from jsonb_array_elements(tab) x)<>n
   or not exists(select from jsonb_array_elements(tab) x where x->>'team'=champ)
   or exists(select from jsonb_array_elements(tab) x where not exists(select from jsonb_array_elements(t->'sides') v where v->>'id'=x->>'team')
      or jsonb_typeof(x->'name') is distinct from 'string' or jsonb_typeof(x->'team') is distinct from 'string'
      or jsonb_typeof(x->'nrr') is distinct from 'number' or jsonb_typeof(x->'score') is distinct from 'number'
      or jsonb_typeof(x->'won') is distinct from 'number'
      or coalesce((x->>'won')::int,-1) not between 0 and n-1 or coalesce((x->>'score')::int,-1) not between 0 and 100)
   or (select sum((x->>'won')::int) from jsonb_array_elements(tab) x)<>n*(n-1)/2
   then raise exception 'Wait for the final result to sync, then retry.'; end if;
 select x->>'team' into best_id from jsonb_array_elements(tab) x order by (x->>'score')::int desc,(x->>'won')::int desc,x->>'team' limit 1;
 result:=summary||jsonb_build_object('name',s#>>'{settings,name}','league',s#>>'{settings,season}',
   'number',coalesce((s#>>'{settings,careerNumber}')::int,1),'best',best_id,
   'draft',coalesce(jsonb_typeof(s#>'{settings,draft}')='object',false));
 insert into public.hd_seasons(room_id,report) values(r,result);
 insert into public.hd_medals(room_id,user_id,team,wins,title,best,master)
 select r,m.user_id,m.franchise_id,coalesce((x->>'won')::int,0),coalesce(m.franchise_id=champ,false),
   coalesce(m.franchise_id=best_id,false),
   coalesce(not (result->>'draft')::boolean and m.franchise_id=champ,false)
 from public.hd_seats m left join jsonb_array_elements(tab) x on x->>'team'=m.franchise_id
 where m.room_id=r and (m.role='admin' or x is not null);
 return result;
end $$;

create or replace function public.hd_successor(r text,fresh jsonb)
returns text language plpgsql security definer set search_path=pg_catalog,public as $$
declare s jsonb; child text; new_id text; seq int; kept jsonb;
begin
 select state into s from public.hd_rooms where room_id=r and host_id=auth.uid() for update;
 if s is null or s#>>'{settings,deleted}'='true' then raise exception 'Host required'; end if;
 select successor,(report->>'number')::int+1 into child,seq from public.hd_seasons where room_id=r for update;
 if not found then raise exception 'Archive the season first'; end if;
 if child is not null then return child; end if;
 kept:=fresh#>'{settings,draft,retained}';
 if fresh#>'{settings,tournament}' is not null or fresh#>>'{settings,season}' is distinct from s#>>'{settings,season}'
   or fresh#>>'{settings,scheduledStartTime}' is null or jsonb_typeof(fresh#>'{settings,draft}') is distinct from jsonb_typeof(s#>'{settings,draft}')
   or (select jsonb_agg(t->>'id' order by t->>'id') from jsonb_array_elements(s->'franchises') t) is distinct from
      (select jsonb_agg(t->>'id' order by t->>'id') from jsonb_array_elements(fresh->'franchises') t)
   or exists(select from jsonb_array_elements(fresh->'players') p where p->>'status' is distinct from 'upcoming' or p->>'soldToFranchiseId' is not null)
   or (kept is not null and exists(select from jsonb_array_elements(s->'franchises') t where not exists(
      select from jsonb_array_elements(s->'players') p where p->>'soldToFranchiseId'=t->>'id' and p->>'id'=kept->>(t->>'id'))))
   then raise exception 'Check the new season and retained players'; end if;
 -- Never copy a stale owner label from a host tab. Derive the seats under the same room lock.
 fresh:=jsonb_set(fresh,'{franchises}',(
   select jsonb_agg((v-'claimedByUserId')||jsonb_build_object('isClaimed',m.user_id is not null,'ownerName',coalesce(m.display_name,'')) order by ord)
   from jsonb_array_elements(fresh->'franchises') with ordinality f(v,ord)
   left join public.hd_seats m on m.room_id=r and m.franchise_id=v->>'id' and m.role='team_owner'));
 new_id:=public.hd_create(jsonb_set(fresh,'{settings,careerNumber}',to_jsonb(seq)));
 insert into public.hd_seats(room_id,user_id,franchise_id,display_name,role)
   select new_id,user_id,franchise_id,display_name,role from public.hd_seats where room_id=r and role='team_owner';
 update public.hd_seasons set successor=new_id where room_id=r;
 return new_id;
end $$;

create or replace function public.hd_alias(nick text)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if auth.uid() is null then raise exception 'Sign in first'; end if;
 if coalesce(trim(nick),'')='' then delete from public.hd_aliases where user_id=auth.uid(); return; end if;
 if trim(nick) !~ '^[a-zA-Z0-9_ -]{3,24}$' then raise exception 'Use 3–24 letters, digits, spaces, hyphens or underscores.'; end if;
 insert into public.hd_aliases values(auth.uid(),trim(nick)) on conflict(user_id) do update set nickname=excluded.nickname;
exception when unique_violation then raise exception 'Choose a different public name';
end $$;

create or replace function public.hd_career()
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
 select jsonb_build_object('signed',auth.uid() is not null,
 'competitions',(select count(*) from public.hd_seats where user_id=auth.uid()),
 'profile',(select jsonb_build_object('name',display_name,'portrait',portrait) from public.hd_profiles where user_id=auth.uid()),
 'unranked',exists(select from public.hd_unranked where user_id=auth.uid()),
 'nickname',(select nickname from public.hd_aliases where user_id=auth.uid()),
 'history',coalesce((select jsonb_agg(jsonb_build_object('id',m.room_id,'team',m.team,'date',h.archived,
  'report',h.report,'next',h.successor,'title',m.title,'best',m.best,'master',m.master) order by h.archived desc)
  from public.hd_medals m join public.hd_seasons h using(room_id) where m.user_id=auth.uid()),'[]'),
 'leaders',coalesce((select jsonb_agg(to_jsonb(q) order by titles desc,wins desc,best desc,nickname) from (
  select a.nickname,count(*) seasons,sum(m.wins) wins,count(*) filter(where m.title) titles,
    count(*) filter(where m.best) best,count(*) filter(where m.master) masters
  from public.hd_medals m join public.hd_aliases a using(user_id) where m.team is not null
   and not exists(select from public.hd_unranked where user_id=m.user_id)
  group by a.nickname order by titles desc,wins desc,best desc,nickname limit 100
 ) q),'[]'))
$$;

revoke all on function public.hd_visibility(text,text),public.hd_browse(),public.hd_open_seat(text,text,text),
 public.hd_archive(text,jsonb),public.hd_successor(text,jsonb),public.hd_alias(text),public.hd_career() from public,anon,authenticated;
grant execute on function public.hd_visibility(text,text),public.hd_open_seat(text,text,text),public.hd_archive(text,jsonb),
 public.hd_successor(text,jsonb),public.hd_alias(text) to authenticated;
grant execute on function public.hd_browse(),public.hd_career() to anon,authenticated;

-- Keep public auction events beyond the rolling activity window without storing room snapshots.
create table if not exists public.hd_playback(
 room_id text references public.hd_rooms on delete cascade, entry_id text,
 revision bigint not null, entry jsonb not null, primary key(room_id,entry_id)
);
alter table public.hd_playback enable row level security;
revoke all on public.hd_playback from public,anon,authenticated;
create or replace function public.hd_record_events() returns trigger
language plpgsql security definer set search_path='' as $$
declare first_event jsonb; last_event jsonb; item jsonb;
begin
 if new.state->>'auctionStatus' in ('Ready','Draft','Configuration') then
   if old.state->>'auctionStatus' in ('Live','Paused','Completed') then
     delete from public.hd_playback where room_id=new.room_id;
   end if;
   return new;
 end if;
 if jsonb_typeof(new.state#>'{settings,draft}')='object' or new.state->>'auctionStatus' not in ('Live','Paused','Completed') then return new; end if;
 first_event:=new.state#>'{eventLogs,0}';
 last_event:=new.state#>'{eventLogs,-1}';
 if first_event->>'id' is not distinct from old.state#>>'{eventLogs,0,id}' then first_event:=null; end if;
 if last_event->>'id' is not distinct from old.state#>>'{eventLogs,-1,id}' then last_event:=null; end if;
 foreach item in array array[first_event,last_event] loop
   if item->>'type' in ('bid','sold','unsold','rtm','admin') and length(item->>'id') between 1 and 120 then
     insert into public.hd_playback values(new.room_id,item->>'id',new.revision,
       jsonb_build_object('id',item->>'id','timestamp',item->'timestamp','type',item->>'type',
       'playerId',item->>'playerId','playerName',item->>'playerName','description',left(item->>'description',400)))
     on conflict do nothing;
   end if;
 end loop;
 return new;
end $$;
revoke all on function public.hd_record_events() from public,anon,authenticated;
drop trigger if exists hd_record_events on public.hd_rooms;
create trigger hd_record_events after update of state on public.hd_rooms for each row execute function public.hd_record_events();

create or replace function public.hd_replay(r text) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(entry order by revision),'[]') from public.hd_playback
 where room_id=r and public.hd_room_access(r) and exists(
 select from public.hd_rooms where room_id=r and state->>'auctionStatus'='Completed'
 and state#>>'{settings,deleted}' is distinct from 'true')
$$;
revoke all on function public.hd_replay(text) from public;
grant execute on function public.hd_replay(text) to anon,authenticated;

-- Only the two playing owners can send a tactical call. The host applies it during this timeout.
create table if not exists public.hd_calls(
 room_id text references public.hd_rooms on delete cascade, club text,
 stamp text not null, choice text not null, primary key(room_id,club)
);
alter table public.hd_calls enable row level security;
revoke all on public.hd_calls from public,anon,authenticated;
create or replace function public.hd_match_call(r text,stamp text,choice text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare t jsonb; host uuid; team text;
begin
 select state#>'{settings,tournament}',host_id into t,host from public.hd_rooms where room_id=r
  and state->>'auctionStatus'='Completed' and state#>>'{settings,deleted}' is distinct from 'true';
 if auth.uid() is null or t#>>'{live,paused}' is distinct from 'true' or stamp is null or
   stamp is distinct from concat_ws('/',t->>'seed',t->>'played',t#>>'{live,at}',t#>>'{live,position}')
   then raise exception 'Timeout ended. Refresh the match.'; end if;
 if host=auth.uid() then
   return coalesce((select jsonb_object_agg(c.club,c.choice) from public.hd_calls c
     where c.room_id=r and c.stamp=hd_match_call.stamp),'{}');
 end if;
 select franchise_id into team from public.hd_seats where room_id=r and user_id=auth.uid() and role='team_owner';
 if team is null or choice is null or choice not in ('Attack','Balanced','Defend')
    or (t#>'{live,teams}' @> jsonb_build_array(team)) is not true then raise insufficient_privilege; end if;
 insert into public.hd_calls values(r,team,stamp,choice)
 on conflict(room_id,club) do update set stamp=excluded.stamp,choice=excluded.choice;
 return jsonb_build_object(team,choice);
end $$;
revoke all on function public.hd_match_call(text,text,text) from public,anon,authenticated;
grant execute on function public.hd_match_call(text,text,text) to authenticated;

-- Clubhouse and operator dashboard. Owners opt in through their public nickname.
create schema if not exists hd_club;
revoke all on schema hd_club from public,anon,authenticated;
create table if not exists hd_club.links (
 sender uuid not null, recipient uuid not null, accepted boolean not null default false, check(sender<>recipient),
 primary key(sender,recipient)
);
create unique index if not exists club_pair on hd_club.links(least(sender,recipient),greatest(sender,recipient));
create table if not exists hd_club.leagues (
 code uuid primary key default gen_random_uuid(), manager uuid not null, label text not null, created timestamptz default now()
);
create table if not exists hd_club.members (
 code uuid references hd_club.leagues on delete cascade, member uuid, primary key(code,member)
);
create index if not exists clubs_by_member on hd_club.members(member);
create table if not exists hd_club.badges (member uuid primary key);
create table if not exists hd_club.reports (
 ref uuid primary key default gen_random_uuid(), author uuid not null, subject uuid not null, reason text not null,
 filed timestamptz not null default now(), closed boolean default false
);
create unique index if not exists club_filing on hd_club.reports(author,subject) where not closed;
create table if not exists hd_club.audit (
 actor uuid, action text not null, affected text, recorded timestamptz not null default now()
);
revoke all on all tables in schema hd_club from public,anon,authenticated;
create or replace function hd_club.audit_change() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into hd_club.audit(actor,action) values(auth.uid(),tg_table_name||' · '||lower(tg_op));
 return null;
end $$;
do $triggers$
declare rel regclass;
begin
 foreach rel in array array[to_regclass('public.psl_platform_defaults'),to_regclass('public.hd_policy'),
    to_regclass('public.hd_unranked'),to_regclass('public.hd_unlisted'),to_regclass('hammerdown_private.suspended'),
    to_regclass('hammerdown_private.service_status')] loop
  if rel is not null then
    execute format('drop trigger if exists club_audit on %s',rel);
    execute format('create trigger club_audit after insert or update or delete on %s for each row execute function hd_club.audit_change()',rel);
  end if;
 end loop;
end $triggers$;

create or replace function hd_club.card(who uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('name',a.nickname,'verified',exists(select from hd_club.badges b where b.member=who),
    'wins',coalesce(sum(m.wins),0),'titles',count(*) filter(where m.title),'seasons',count(m.team))
 from public.hd_aliases a left join public.hd_medals m on m.user_id=a.user_id and m.team is not null
 where a.user_id=who and not exists(select from public.hd_unranked u where u.user_id=who)
 group by a.nickname
$$;
revoke all on function hd_club.card(uuid) from public,anon,authenticated;
create or replace function public.hd_social(op text,args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); person uuid; ticket uuid; content text:=trim(args->>'text'); nick text:=trim(args->>'name');
begin
 select user_id into person from public.hd_aliases where lower(nickname)=lower(nick);
 if op='profile' then return hd_club.card(person); end if;
 if me is null then raise insufficient_privilege; end if;
 if op in ('request','accept','remove','report') then
   if person is null or person=me or (op<>'remove' and hd_club.card(person) is null) then raise exception 'Check the public name.'; end if;
 end if;
 if op not in ('list','remove','leave','report') and hd_club.card(me) is null then raise exception 'Publish a leaderboard name first.'; end if;
 if op='request' then
   if (select count(*) from hd_club.links where sender=me and not accepted)>=30 then raise exception 'Too many pending requests.'; end if;
   insert into hd_club.links values(me,person,false) on conflict do nothing;
 elsif op='accept' then
   update hd_club.links set accepted=true where sender=person and recipient=me;
   if not found then raise exception 'Invitation no longer available.'; end if;
 elsif op='remove' then
   delete from hd_club.links where (recipient=me and sender=person) or (recipient=person and sender=me);
 elsif op='report' then
   if coalesce(length(content),0) not between 5 and 400 then raise exception 'Enter a short reason.'; end if;
   insert into hd_club.reports(author,subject,reason) values(me,person,content) on conflict do nothing;
 elsif op='create' then
   if coalesce(length(content),0) not between 3 and 50 or (select count(*) from hd_club.leagues where manager=me)>=10 then raise exception 'Use 3–50 characters. Maximum ten leagues.'; end if;
   insert into hd_club.leagues(manager,label) values(me,content) returning code into ticket;
   insert into hd_club.members values(ticket,me);
 elsif op='join' then
   select code into ticket from hd_club.leagues where code::text=lower(content) for update;
   if ticket is null or (select count(*) from hd_club.members where code=ticket)>=50 then raise exception 'Unknown invitation or league full.'; end if;
   insert into hd_club.members values(ticket,me) on conflict do nothing;
 elsif op='leave' then
   delete from hd_club.members where member=me and code::text=content;
   delete from hd_club.leagues where manager=me and code::text=content;
 elsif op<>'list' then raise insufficient_privilege;
 end if;
 return jsonb_build_object('self',hd_club.card(me),'links',coalesce((
   select jsonb_agg(card||jsonb_build_object('state',case when accepted then 'Friend' when recipient=me then 'Incoming' else 'Sent' end))
    from (select l.*,hd_club.card(case when sender=me then recipient else sender end) card
     from hd_club.links l where me in (sender,recipient)) t where card is not null),'[]'),
   'leagues',coalesce((select jsonb_agg(jsonb_build_object('name',g.label,'code',g.code,'mine',g.manager=me,
     'people',coalesce((select jsonb_agg(hd_club.card(m.member)) from hd_club.members m
       where m.code=g.code and hd_club.card(m.member) is not null),'[]')) order by g.created desc)
     from hd_club.leagues g join hd_club.members x using(code) where x.member=me),'[]'));
end $$;
revoke all on function public.hd_social(text,jsonb) from public,anon,authenticated;
grant execute on function public.hd_social(text,jsonb) to anon,authenticated;

create or replace function public.hd_insights(op text,args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare person uuid; snapshots jsonb:='[]'; payload_config jsonb; available boolean:=to_regprocedure('hd_ops.snapshot()') is not null;
begin
 if auth.uid() is null or hammerdown_private.psl_platform_admin() is not true then raise insufficient_privilege; end if;
 if op in ('verify','unverify') then
   select user_id into person from public.hd_aliases where lower(nickname)=lower(trim(args->>'name'));
   if person is null then raise exception 'Public name not found.'; end if;
   if op='verify' then insert into hd_club.badges values(person) on conflict do nothing;
   else delete from hd_club.badges where member=person; end if;
 elsif op='resolve' then
   update hd_club.reports set closed=true where ref::text=args->>'ref' and not closed returning subject into person;
   if not found then raise exception 'Report already handled.'; end if;
 elsif op='snapshot' and available then
   perform hd_ops.snapshot();
 elsif op='recover' and available then
   select payload#>'{psl_platform_defaults,0,config}' into payload_config from hd_ops.snapshots where taken_at=(args->>'date')::timestamptz;
   if jsonb_typeof(payload_config) is distinct from 'object' then raise exception 'No defaults in this snapshot.'; end if;
 elsif op<>'status' then raise insufficient_privilege; end if;
 if op<>'status' then insert into hd_club.audit values(auth.uid(),op,person::text,now()); end if;
 if op='recover' then return payload_config; end if;
 if available then
   select coalesce(jsonb_agg(taken_at order by taken_at desc),'[]') into snapshots
   from (select taken_at from hd_ops.snapshots order by taken_at desc limit 30) s;
 end if;
 return jsonb_build_object('size',pg_database_size(current_database()),'snapshots',snapshots,'available',available,
   'online',(select count(distinct user_id) from public.hd_sessions where until_at>now()),
   'live',(select jsonb_build_object('auctions',count(*) filter(where status='Live' and not draft),
     'drafts',count(*) filter(where status='Live' and draft),'matches',count(*) filter(where active))
     from (select state->>'auctionStatus' status,coalesce(jsonb_typeof(state#>'{settings,draft}')='object',false) draft,
       state#>>'{settings,tournament,live,paused}'='false' active from public.hd_rooms where state#>>'{settings,deleted}' is distinct from 'true') r),
   'periods',(select jsonb_agg(jsonb_build_object('days',d,'rooms',(select count(*) from public.hd_seats where role='admin' and joined>now()-d*interval '1 day'),
       'members',(select count(distinct user_id) from public.hd_seats where joined>now()-d*interval '1 day'),
       'cups',(select count(*) from public.hd_seasons where archived>now()-d*interval '1 day')) order by d) from unnest(array[1,7,30]) d),
   'reports',coalesce((select jsonb_agg(t) from (select r.ref,r.reason,r.filed,coalesce(a.nickname,'Unlisted') as name
       from hd_club.reports r left join public.hd_aliases a on r.subject=a.user_id where not r.closed order by filed limit 50)t),'[]'),
   'audit',coalesce((select jsonb_agg(t) from (select * from hd_club.audit order by recorded desc limit 40)t),'[]'));
end $$;
revoke all on function public.hd_insights(text,jsonb) from public,anon,authenticated;
grant execute on function public.hd_insights(text,jsonb) to authenticated;

commit;
