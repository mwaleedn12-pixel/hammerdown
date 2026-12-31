-- Run after future-draft.sql on the preview project.
begin;
create table if not exists public.hd_match_choices(
  room_id text references public.hd_rooms(room_id) on delete cascade,
  club text, stamp text not null, selection jsonb not null,
  primary key(room_id,club)
);
alter table public.hd_match_choices enable row level security;
revoke all on public.hd_match_choices from public,anon,authenticated;

-- Only a seated owner can submit their own lineup or ball choice.
-- The host validates against the simulated fixture before committing a plan.
create or replace function public.hd_match_choices_for(r text,stamp text,choice jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare t jsonb; host uuid; team text; token text; roster jsonb; slot int;
begin
  select state#>'{settings,tournament}',host_id into t,host from public.hd_rooms
    where room_id=r and state->>'auctionStatus'='Completed'
    and state#>>'{settings,deleted}' is distinct from 'true';
  token:=concat_ws('/',t->>'seed',t->>'played',coalesce(t#>>'{live,at}','xi'));
  if auth.uid() is null or t is null or stamp is distinct from token then
    raise exception 'This match has moved on. Refresh the room.';
  end if;
  if host=auth.uid() then
    return coalesce((select jsonb_object_agg(c.club,c.selection) from public.hd_match_choices c
      where c.room_id=r and c.stamp=hd_match_choices_for.stamp),'{}');
  end if;
  select franchise_id into team from public.hd_seats where room_id=r and user_id=auth.uid() and role='team_owner';
  select s into roster from jsonb_array_elements(t->'sides') s where s->>'id'=team;
  if team is null or roster is null then raise insufficient_privilege;end if;
  if choice is null then
    return coalesce((select jsonb_build_object(team,c.selection) from public.hd_match_choices c
      where c.room_id=r and c.club=team and c.stamp=hd_match_choices_for.stamp),'{}');
  end if;
  if jsonb_typeof(choice)<>'object' or octet_length(choice::text)>6500 then raise insufficient_privilege;end if;
  if t#>>'{live,at}' is null then
    if jsonb_typeof(choice->'xi') is distinct from 'array' or jsonb_typeof(choice->'attack') is distinct from 'array'
      or jsonb_array_length(choice->'xi')<>11 or jsonb_array_length(choice->'attack')<>5
      or (select count(distinct id) from jsonb_array_elements_text(choice->'xi') as entry(id))<>11
      or ((roster->'xi'||coalesce(roster->'bench','[]')) @> (choice->'xi')) is not true
      or ((choice->'xi') @> (choice->'attack')) is not true then raise exception 'Choose eleven squad players and five bowlers.';end if;
    choice:=jsonb_build_object('xi',choice->'xi','captain',choice->'captain','vice',choice->'vice','attack',choice->'attack',
      'toss',case when choice->>'toss' in ('Bat','Bowl') then choice->>'toss' end);
  else
    slot:=(choice->>'position')::int;
    if (t#>'{live,teams}' @> jsonb_build_array(team)) is not true or t#>>'{live,manageFrom}' is null
      or slot is null or slot not between (t#>>'{live,manageFrom}')::int and 240 then raise insufficient_privilege;end if;
    choice:=jsonb_build_object('position',slot,'player',choice->>'player','partner',choice->>'partner',
      'intent',case when choice->>'intent' in ('Balanced','Attack','Defend') then choice->>'intent' end,
      'delivery',case when choice->>'delivery' in ('Stock','Yorker','Swing','Bouncer','Spin') then choice->>'delivery' end,
      'spots',case when jsonb_typeof(choice->'spots')='array' then choice->'spots' end);
  end if;
  insert into public.hd_match_choices values(r,team,stamp,choice)
    on conflict(room_id,club) do update set stamp=excluded.stamp,selection=excluded.selection;
  return jsonb_build_object(team,choice);
end $$;
revoke all on function public.hd_match_choices_for(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.hd_match_choices_for(text,text,jsonb) to authenticated;
commit;
