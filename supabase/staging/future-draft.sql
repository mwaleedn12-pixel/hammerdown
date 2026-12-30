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
 elsif op='undo' and status in ('Live','Paused') and k>0 then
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
    'stream',revision+1,'index',case when op in ('undo','pick','auto','tick') then i end))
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
commit;
