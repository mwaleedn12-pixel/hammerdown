-- FUTURE branch only. Install after the multi-room schema. No existing room is converted.
begin;
create or replace function public.hd_psl_draft(r text, expected int, op text, choice text default null)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare
 s jsonb; d jsonb; actor public.hd_seats; host boolean; ms bigint; status text;
 draw jsonb; turns jsonb; picks jsonb; n int; k int; round_no int; tier text;
 f text; i int; j int; team jsonb; person jsonb; squad int; overseas int; keepers int; young int;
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
 if not host and op not in ('pick','tick') then raise exception 'Only the host can do this'; end if;
 ms:=floor(extract(epoch from clock_timestamp())*1000);
 n:=jsonb_array_length(s->'franchises');
 turns:=d->'order'; picks:=coalesce(d->'picks','[]'); k:=jsonb_array_length(picks);
 expire_ms:=coalesce((d->>'deadline')::bigint,0);
 left_ms:=1000*least(90,greatest(15,(d->>'seconds')::int));
 if op='start' and status='Ready' and turns is null then
   if n not between 2 and 8 or jsonb_array_length(s->'players')<n*18
     or exists(select from jsonb_array_elements(s->'players') p where p->>'status' is distinct from 'upcoming' or p->>'soldToFranchiseId' is not null)
     or (select count(*) from jsonb_array_elements(s->'players') p where p->>'primaryRole'='Wicketkeeper')<n
     or (select count(*) from jsonb_array_elements(s->'players') p where p->>'isUncapped'='true' and p->>'isOverseas'='false')<2*n
   then raise exception 'Use a fresh PSL pool with enough players, keepers and emerging talent'; end if;
   select jsonb_agg(t->>'id' order by random()) into draw from jsonb_array_elements(s->'franchises') t;
   select jsonb_agg(draw->>(case when d->>'snake'='true' and a%2=1 then n-1-b else b end) order by a,b)
     into turns from generate_series(0,17) a cross join generate_series(0,n-1) b;
   d:=d||jsonb_build_object('order',turns,'picks',picks);
   s:=s||'{"currentPlayerIndex":-1,"currentBids":[],"isTimerRunning":false,"timerExpiresAt":null,"franchiseStatuses":{}}';
   status:='Live';
 elsif op='pause' and status='Live' then
   d:=d||jsonb_build_object('left',greatest(0,expire_ms-ms)); status:='Paused';
 elsif op='resume' and status='Paused' then
   left_ms:=coalesce((d->>'left')::int,left_ms); status:='Live';
 elsif op='swap' and status='Paused' then
   -- Exchange two unplayed slots in the same round, preserving every club's quotas.
   i:=split_part(choice,',',1)::int; j:=split_part(choice,',',2)::int;
   if i is null or j is null or least(i,j)<k or i=j or i/n<>j/n or greatest(i,j)>=n*18
     then raise exception 'Select two future picks in the same round'; end if;
   turns:=jsonb_set(jsonb_set(turns,array[i::text],turns->j),array[j::text],turns->i);
   d:=jsonb_set(d,'{order}',turns);
 elsif op='undo' and status in ('Live','Paused') and k>0 then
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
   elsif host and op in ('pick','auto') then
     raise exception 'This team has an owner. Wait for their pick or the timer';
   end if;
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
     select * from available where overseas+foreigner<=6 and
       greatest(0,3-overseas-foreigner)+greatest(0,2-young-rookie)<=17-squad
       and (squad<16 or keepers>0 or p->>'primaryRole'='Wicketkeeper')
   )
   select idx,p into i,person from eligible
   where (matches or not exists(select from eligible where matches)) and (auto_pick or p->>'id'=choice)
   order by coalesce((select max(case w->>'priority' when 'High' then 3 when 'Low' then 1 else 2 end)
     from jsonb_array_elements(private_list) w where w->>'playerId'=p->>'id'),0) desc,
     (keepers=0 and p->>'primaryRole'='Wicketkeeper') desc,
     (overseas<3 and foreigner=1) desc,
     case when ai='Hard' then coalesce((p->>'lastPSLPrice')::numeric,(p->>'basePrice')::numeric)
       when ai='Easy' then 0 else (p->>'basePrice')::numeric end desc,random() limit 1;
   if person is null then raise exception 'Pick an eligible player for this round'; end if;
   s:=jsonb_set(s,array['players',i::text],person||jsonb_build_object('status','sold','soldPrice',0,'soldToFranchiseId',f));
   s:=jsonb_set(s,array['franchises',j::text],team||jsonb_build_object('squadCount',squad+1));
   d:=jsonb_set(d,'{picks}',picks||jsonb_build_array(jsonb_build_object('team',f,'player',person->>'id','auto',auto_pick)));
   if k+1=n*18 then status:='Completed'; end if;
 else raise exception 'Action unavailable at this draft stage'; end if;
 d:=d||jsonb_build_object('revision',expected+1,'deadline',case when status='Live' then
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
 if cfg->>'botBiddingEnabled' is distinct from 'true' or coalesce(cfg#>>array['aiOwners',f],'') not in ('Easy','Medium','Hard')
    or t->>'isClaimed'='true' or exists(select from public.hd_seats where room_id=r and franchise_id=f)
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
