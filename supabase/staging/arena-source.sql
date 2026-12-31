-- Template for scripts/build-arena.cjs. Run generated arena.sql after future-draft.sql.
begin;
create schema if not exists hd_games;
revoke all on schema hd_games from public,anon,authenticated;
create table if not exists hd_games.pool(id text primary key, player text, role text, country text, skill int, kind text);
insert into hd_games.pool
 select a->>0,a->>1,a->>2,a->>3,(a->>4)::int,a->>5 from jsonb_array_elements('/*seed*/[]'::jsonb) a
 on conflict(id) do update set skill=excluded.skill;
create index if not exists game_pool on hd_games.pool(kind,role,country);
create table if not exists hd_games.rooms(
 id uuid primary key default gen_random_uuid(),owner_id uuid not null, mode text not null, ranked boolean default false,
 phase text default 'lobby', round_no int default 0, season int default 1, deadline timestamptz,
 choices jsonb default '{}', results jsonb default '[]', created timestamptz default now(),
 version int default 0, updated timestamptz default now(), reactions int default 0, cover boolean default true
);
create index if not exists game_queue on hd_games.rooms(mode,phase,created);
create table if not exists hd_games.seats(
 room uuid references hd_games.rooms on delete cascade, seat int check(seat between 1 and 4), member uuid, label text,
 token uuid default gen_random_uuid(), ready boolean default false, seen timestamptz default now(),
 funds int default 100, squad jsonb default '[]', pick text, bid int, automated boolean default false,
 primary key(room,seat),unique(room,member)
);
create index if not exists game_members on hd_games.seats(member);
create table if not exists hd_games.mail(room uuid references hd_games.rooms on delete cascade, seat int, recipient uuid, primary key(room,seat));
create table if not exists hd_games.votes(room uuid references hd_games.rooms on delete cascade,season int, voter uuid, team int,at_time timestamptz,primary key(room,season,voter));
create table if not exists hd_games.awards(room uuid references hd_games.rooms on delete cascade,season int,member uuid,points int,win boolean,value int,earned timestamptz default now(),primary key(room,season,member));
create index if not exists game_standings on hd_games.awards(earned,member);
create table if not exists hd_games.style(member uuid primary key,skin text);
revoke all on all tables in schema hd_games from public,anon,authenticated;

create or replace function hd_games.deal(r uuid) returns void language plpgsql set search_path=pg_catalog,hd_games as $$
declare g rooms; options jsonb; role_name text;
begin
 select * into strict g from rooms where id=r;
 role_name:=(array['Wicketkeeper','Batter','Bowler','All-Rounder','Batter','Bowler','All-Rounder','Bowler','Batter','All-Rounder','Bowler'])[g.round_no+1];
 select jsonb_object_agg(s.seat::text,possible.cards) into options from seats s
 cross join lateral (select jsonb_agg(to_jsonb(cards)) cards from (
    select id,player,skill,role,country from pool p where p.role=role_name and
      p.kind=case when g.mode='legends' then 'classic' else 'open' end and
      (g.mode<>'world' or p.country=s.label) and not exists(
        select from seats other,jsonb_array_elements(other.squad) old where other.room=r and old->>'id'=p.id)
    order by md5(p.id||case when g.mode='challenge' then date_trunc('week',g.created at time zone 'UTC')::text else r::text||g.season end||':'||g.round_no)
    limit 7) cards) possible where s.room=r;
 update rooms set choices=options,deadline=clock_timestamp()+interval '35 seconds' where id=r;
end $$;

create or replace function hd_games.settle(r uuid) returns void language plpgsql set search_path=pg_catalog,hd_games as $$
declare g rooms;s seats;selected jsonb;cost int;worker boolean; auto_round boolean; tally jsonb; draw int[]; a int;b int;
 winner int; losses int; game int; x int;y int; games jsonb:='[]'; first_winner int; second_winner int;
begin
 select * into strict g from rooms where id=r for update;
 if g.phase<>'live' then return; end if;
 loop
   select * into g from rooms where id=r;
   auto_round:=g.mode='knockout' or (g.mode='mini' and g.round_no<8);
   if not auto_round and exists(select from seats where room=r and member is not null and pick is null and
      (clock_timestamp()<g.deadline or (not g.cover and seen<clock_timestamp()-interval '20 seconds'))) then return; end if;
   for s in select * from seats where room=r order by
      coalesce(bid,case when member is null then least(6,funds-10+g.round_no) else 0 end) desc,mod(seat+g.round_no,4) loop
     worker:=s.pick is null;
     select p into selected from jsonb_array_elements(g.choices->s.seat::text) p
       where not exists(select from seats other,jsonb_array_elements(other.squad) old where other.room=r and old->>'id'=p->>'id')
       -- A fallback after losing a contest must not take another owner's uncontested choice.
       and (worker or p->>'id'=s.pick or not exists(select from seats pending where pending.room=r and pending.pick=p->>'id'))
       order by (p->>'id'=s.pick) desc nulls last,(p->>'skill')::int desc,p->>'id' limit 1;
     if selected is null then raise exception 'No eligible card for round %',g.round_no+1; end if;
     cost:=case when auto_round or g.mode='world' then 0 when worker then least(case when s.member is null then 6 else 1 end,s.funds-10+g.round_no)
       when selected->>'id'=s.pick then s.bid else 1 end;
     update seats set squad=squad||jsonb_build_array(selected||jsonb_build_object('cost',cost)),
      automated=automated or (worker and not auto_round),funds=funds-cost,pick=null,bid=null where room=r and seat=s.seat;
   end loop;
   update rooms set round_no=round_no+1 where id=r returning * into g;
   if g.round_no=11 then exit;end if;
   perform hd_games.deal(r);
   if g.mode<>'knockout' and (g.mode<>'mini' or g.round_no>=8) then return; end if;
 end loop;
 select jsonb_object_agg(seat::text,(select sum((p->>'skill')::int) from jsonb_array_elements(squad) p)) into tally from seats where room=r;
 for game in 1..3 loop
   a:=case game when 1 then 1 when 2 then 2 else first_winner end;
   b:=case game when 1 then 4 when 2 then 3 else second_winner end;
   x:=70+(tally->>a::text)::int/10+floor(random()*51)::int;
   y:=70+(tally->>b::text)::int/10+floor(random()*51)::int;
   if x=y then if random()<0.5 then x:=x+1;else y:=y+1;end if;end if;
   winner:=case when x>y then a else b end;
   if game=1 then first_winner:=winner;elsif game=2 then second_winner:=winner;end if;
   games:=games||jsonb_build_array(jsonb_build_object('a',a,'b',b,'x',x,'y',y,'winner',winner));
 end loop;
 update rooms set phase='done',deadline=null,choices='{}',results=games where id=r;
 if g.ranked and not exists(select from seats where room=r and member is null) then
   insert into awards(room,season,member,points,win,value)
    select r,g.season,member,case when automated then 0 when seat=winner then 50 when seat in (first_winner,second_winner) then 20 else 10 end,
      not automated and seat=winner,(tally->>seat::text)::int from seats where room=r on conflict do nothing;
 end if;
end $$;
create or replace function public.hd_arena(op text,args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=pg_catalog,hd_games as $$
declare me uuid:=auth.uid();g rooms;s seats;other seats;r uuid:=(args->>'room')::uuid;
 m text:=args->>'mode';t int:=(args->>'seat')::int;amount int:=(args->>'bid')::int;
 friend uuid;item text:=args->>'pick';week_start timestamptz:=date_trunc('week',now() at time zone 'UTC') at time zone 'UTC';
 info jsonb;score int;playing boolean;nonce uuid; mode_labels text[];
begin
 if me is null and op not in ('read','home') then raise insufficient_privilege;end if;
 if me is not null and to_regclass('hammerdown_private.suspended') is not null then
   execute 'select exists(select from hammerdown_private.suspended where member=$1)' into playing using me;
   if playing then raise insufficient_privilege;end if;
 end if;
 if op in ('home','style') then
   select coalesce(sum(points),0) into score from awards where member=me;
   if op='style' then
     if item is null or item not in ('Ocean','Solar','Aurora') or (item='Solar' and score<50) or (item='Aurora' and score<150) then raise exception 'Badge locked.';end if;
     insert into style values(me,item) on conflict(member) do update set skin=excluded.skin;
   end if;
   return jsonb_build_object('signed',me is not null,'coins',score,'skin',(select skin from style where member=me),
    'wins',(select count(*) from awards where member=me and win),'played',(select count(*) from awards where member=me),
    'games',coalesce((select jsonb_agg(q) from (select h.id,h.mode,h.phase,h.ranked,h.season,z.label,z.seat
      from rooms h join seats z on z.room=h.id where z.member=me order by h.updated desc limit 30)q),'[]'),
    'inbox',coalesce((select jsonb_agg(q) from (select h.id,h.mode,z.label,z.seat,z.token from mail n
       join rooms h on n.room=h.id join seats z on z.room=h.id and z.seat=n.seat
       where n.recipient=me and z.member is null and h.phase='lobby')q),'[]'),
    'leaders',coalesce((select jsonb_agg(q) from (select a.nickname,sum(w.points) as score,count(*) filter(where w.win) wins,
       max(w.value) valuation,count(*) games,st.skin from awards w join public.hd_aliases a on a.user_id=w.member left join style st on st.member=w.member
       where w.earned>=case when args->>'season'='month' then date_trunc('month',now() at time zone 'UTC') at time zone 'UTC' else week_start end
       and not exists(select from public.hd_unranked u where u.user_id=w.member)
       group by a.nickname,st.skin order by score desc,wins desc,a.nickname limit 50)q),'[]'));
 end if;
 if op in ('create','queue') then
   if m is null or m not in ('mega','mini','legends','blind','career','world','knockout','challenge') then raise exception 'Select a mode.';end if;
   if not (select auctions from public.hd_policy) then raise exception 'New rooms are paused.'; end if;
   perform pg_advisory_xact_lock(hashtext('hd-games-'||m));
   if op='queue' then
     if m='knockout' then raise exception 'Knockout is unranked.';end if;
     if hd_club.card(me) is null then raise exception 'Publish a public nickname in Career before joining ranked games.';end if;
     -- Release stale ranked seats under the same room lock as start and bid.
     for nonce in select h.id from rooms h where h.ranked and h.phase='lobby' and h.mode=m
       and exists(select from seats z where z.room=h.id and z.member is not null and z.seen<now()-interval '15 minutes')
       for update loop
       update seats set member=null,ready=false,token=gen_random_uuid() where room=nonce and seen<now()-interval '15 minutes';
       select member into friend from seats where room=nonce and member is not null order by seat limit 1;
       if friend is null then delete from rooms where id=nonce;
       else update rooms set owner_id=friend,version=version+1,updated=now() where id=nonce; end if;
     end loop;
     select h.* into g from rooms h join seats z on z.room=h.id where z.member=me and h.ranked and h.mode=m and h.phase='lobby' limit 1;
     if found then return jsonb_build_object('id',g.id);end if;
     select * into g from rooms h where h.ranked and h.mode=m and h.phase='lobby' and h.updated>now()-interval '15 minutes'
       and exists(select from seats z where z.room=h.id and z.member is null) order by created limit 1 for update;
     if found then
       update seats set member=me,seen=now() where room=g.id and seat=(select min(seat) from seats where room=g.id and member is null);
       update rooms set version=version+1,updated=now() where id=g.id;
       return jsonb_build_object('id',g.id);
     end if;
   end if;
   if (select count(*) from rooms where owner_id=me and created>now()-interval '1 hour')>=30 then raise exception 'Room limit reached. Reopen a recent room.'; end if;
   insert into rooms(owner_id,mode,ranked,cover) values(me,m,op='queue',op='queue' or coalesce((args->>'cover')::boolean,true)) returning * into g;
   mode_labels:=case when m='world' then array['Pakistan','India','England','Australia'] else array['Islamabad United','Karachi Kings','Lahore Qalandars','Multan Sultans'] end;
   insert into seats(room,seat,member,label,funds) select g.id,i,case when i=1 then me end,mode_labels[i],
     case m when 'mini' then 24 when 'challenge' then 55 else 100 end from generate_series(1,4)i;
   return jsonb_build_object('id',g.id);
 end if;
 if op='read' then
   select * into g from rooms where id=r;
   if g.phase='live' and g.deadline<=clock_timestamp() and me is not null and exists(select from seats where room=r and member=me) then
     select * into g from rooms where id=r for update;
     if g.phase='live' and g.deadline<=clock_timestamp() then
       if not g.cover and exists(select from seats where room=r and member=me and pick is null and seen<now()-interval '20 seconds') then
         update rooms set deadline=clock_timestamp()+interval '15 seconds',version=version+1 where id=r;
       else
         perform hd_games.settle(r);
       end if;
       update rooms set version=version+1,updated=now() where id=r and round_no<>g.round_no;
       select * into g from rooms where id=r;
     end if;
   end if;
 else
   select * into g from rooms where id=r for update;
 end if;
 if g.id is null then raise exception 'Room unavailable. Check your link.';end if;
 select * into s from seats where room=r and member=me;
 if op='claim' and not g.ranked and g.phase='lobby' and s.member is null then
    update seats set member=me,seen=now(),token=gen_random_uuid() where room=r and seat=t and token::text=args->>'invite' and member is null;
    if not found then raise exception 'Invalid or already claimed invitation.';end if;
    delete from mail where room=r and seat=t;
 elsif op in ('react','vote') then
   if op='vote' and (t is null or t not between 1 and 4 or g.phase='done') then raise exception 'Voting closed.';end if;
   insert into votes values(r,g.season,me,case when op='vote' then t end,case when op='react' then now() end)
    on conflict(room,season,voter) do update set team=coalesce(excluded.team,votes.team),at_time=coalesce(excluded.at_time,votes.at_time)
    where op='vote' or votes.at_time is null or votes.at_time<now()-interval '3 seconds';
   if found and op='react' then update rooms set reactions=reactions+1 where id=r;end if;
 elsif op='read' then
   if s.member is not null and s.seen<now()-interval '8 seconds' then update seats set seen=now() where room=r and member=me;end if;
 elsif s.member is null then raise insufficient_privilege;
 elsif op='ready' and g.phase='lobby' then
    update seats set ready=not ready,seen=now() where room=r and member=me;
 elsif op='leave' and g.phase='lobby' then
    update seats set member=null,token=gen_random_uuid(),ready=false where room=r and member=me;
    if g.owner_id=me then
     select member into friend from seats where room=r and member is not null order by seat limit 1;
     if friend is null then delete from rooms where id=r;else update rooms set owner_id=friend where id=r;end if;
    end if;
    update rooms set version=version+1,updated=now() where id=r;
    return jsonb_build_object('left',true);
 elsif op='transfer' and g.owner_id=me and t<>s.seat then
    select member into friend from seats where room=r and seat=t;
    if friend is null then raise exception 'Pick another owner.';end if;
    update rooms set owner_id=friend where id=r;
    if g.phase='lobby' then update seats set token=gen_random_uuid() where room=r and member is null;end if;
 elsif op in ('invite','revoke') and not g.ranked and g.phase='lobby' and g.owner_id=me then
    update seats set token=gen_random_uuid() where room=r and seat=t and member is null;
    if not found then raise exception 'Team unavailable.';end if;
    delete from mail where room=r and seat=t;
    if op='invite' then
      select user_id into friend from public.hd_aliases where lower(nickname)=lower(trim(args->>'name'));
      if not exists(select from hd_club.links where accepted and ((sender=me and recipient=friend) or (sender=friend and recipient=me))) then raise exception 'Choose an accepted friend.';end if;
      insert into mail values(r,t,friend);
    end if;
 elsif op='start' and (g.owner_id=me or g.ranked) and g.phase='lobby' then
    if exists(select from seats where room=r and ((member is not null and (not ready or seen<now()-interval '45 seconds')) or (g.ranked and member is null))) then raise exception 'Waiting for all owners to be online and ready.';end if;
    delete from mail where room=r;
    update rooms set phase='live' where id=r;
    perform hd_games.deal(r);perform hd_games.settle(r);
 elsif op='bid' and g.phase='live' then
    if g.round_no is distinct from (args->>'round')::int or g.season is distinct from (args->>'season')::int or s.pick is not null then raise exception 'Pick already locked or round changed.';end if;
    if g.deadline<=clock_timestamp() then raise exception 'Time expired. Sync the round.';end if;
    if amount is null or amount<1 or amount>s.funds-10+g.round_no or not exists(select from jsonb_array_elements(g.choices->s.seat::text) x where x->>'id'=item)
      then raise exception 'Invalid offer or squad reserve.';end if;
    update seats set pick=item,bid=case when g.mode='world' then 0 else amount end,seen=now() where room=r and member=me;
    perform hd_games.settle(r);
 elsif op='rematch' and g.phase='done' and g.owner_id=me then
    update seats set ready=false,automated=false,token=gen_random_uuid(),funds=case g.mode when 'mini' then 24 when 'challenge' then 55 else 100 end,
     squad=case when g.mode='career' then jsonb_build_array(squad->0,squad->1,squad->2) else '[]'::jsonb end where room=r;
    update rooms set season=season+1,ranked=false,phase='lobby',results='[]',reactions=0,round_no=case when mode='career' then 3 else 0 end where id=r;
 else raise insufficient_privilege;end if;
 if op<>'read' then update rooms set version=version+1,updated=now() where id=r returning * into g;end if;
 select * into s from seats where room=r and member=me;
 info:=jsonb_build_object('id',r,'mode',g.mode,'phase',g.phase,'season',g.season,'ranked',g.ranked,'round',g.round_no,'cover',g.cover,
   'me',s.seat,'host',coalesce(g.owner_id=me,false),'version',g.version,'reactions',g.reactions,
   'seconds',greatest(0,ceil(extract(epoch from g.deadline-clock_timestamp()))),
   'members',(select jsonb_agg(jsonb_build_object('seat',z.seat,'online',z.member is not null and z.seen>now()-interval '25 seconds',
     'locked',z.pick is not null,'ready',z.ready,'human',z.member is not null,'host',z.member=g.owner_id,
     'votes',(select count(*) from votes where room=r and season=g.season and team=z.seat)) order by z.seat) from seats z where z.room=r));
 if op='read' and g.version=(args->>'version')::int then return info;end if;
 return info||jsonb_build_object('results',g.results,'cards',coalesce(g.choices->s.seat::text,'[]'),
   'teams',(select jsonb_agg(jsonb_build_object('name',z.label,'squad',z.squad,'funds',z.funds,'automated',z.automated,
    'bid',case when g.mode<>'blind' or z.member=me then z.bid end,
    'invite',case when g.phase='lobby' and g.owner_id=me and z.member is null and not g.ranked then z.token end) order by z.seat)
    from seats z where z.room=r));
end $$;
revoke all on function hd_games.deal(uuid),hd_games.settle(uuid),public.hd_arena(text,jsonb) from public,anon,authenticated;
grant execute on function public.hd_arena(text,jsonb) to anon,authenticated;
commit;
