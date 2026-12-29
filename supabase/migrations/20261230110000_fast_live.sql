-- Hammerdown: incremental live transitions. Requires compact_live and the
-- existing room tables. No change to room data, bidding rules or access.
begin;
create or replace function public.hd_emit_update() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  -- Materialize each large, possibly compressed row once per trigger.
  a jsonb:=old.state || '{}'::jsonb;
  z jsonb:=new.state || '{}'::jsonb;
  p jsonb; idx int; b int; e int; nb int; ne int;
  diff jsonb; patch_settings jsonb; patch_player jsonb; first_event jsonb; shift_queue boolean:=false;
  bid_keys text[]:=array['currentBids','eventLogs','franchiseStatuses','timer','timerExpiresAt'];
  live_keys text[]:=array['currentBids','franchiseStatuses','timer','timerExpiresAt','isTimerRunning',
    'rtmState','announcementOverlay','currentPlayerIndex','franchises','lastClip'];
begin
  if a->>'auctionStatus'='Live' and z->>'auctionStatus'='Live' then
    b:=jsonb_array_length(coalesce(a->'currentBids','[]'));
    nb:=jsonb_array_length(coalesce(z->'currentBids','[]'));
    e:=jsonb_array_length(coalesce(a->'eventLogs','[]'));
    ne:=jsonb_array_length(coalesce(z->'eventLogs','[]'));
    if ne=e+1 and nb in (b,b+1)
      and z->'eventLogs'->-1->>'type' in ('bid','skip','out')
      and (z->'eventLogs') - e = a->'eventLogs'
      and (z->'currentBids') - b = a->'currentBids'
      and z - bid_keys = a - bid_keys then
      p:=jsonb_build_object('bidCount',b,'logCount',e,'event',z->'eventLogs'->e,
        'bid',z->'currentBids'->b,'franchiseStatuses',z->'franchiseStatuses',
        'timer',z->'timer','timerExpiresAt',z->'timerExpiresAt');
    else
      -- Only emit a delta when it exactly reconstructs the new snapshot.
      -- Unrelated edits, history rewrites and large payloads use the old
      -- full-refresh path. No private fields are included.
      <<transition>>
      begin
        idx:=coalesce((a->>'currentPlayerIndex')::int,-1);
        if idx<0 or a->'players'->idx->>'id' is null then exit transition; end if;
        if z->'players' is distinct from a->'players' then
          patch_player:=z->'players'->idx;
          if patch_player->>'id' is distinct from a->'players'->idx->>'id'
            or jsonb_set(a->'players',array[idx::text],patch_player,false) is distinct from z->'players'
            then exit transition; end if;
        end if;
        if z->'eventLogs' is distinct from a->'eventLogs' then
          if ne<>e+1 or (z->'eventLogs')-0 is distinct from a->'eventLogs' then exit transition; end if;
          first_event:=z->'eventLogs'->0;
        end if;
        if z->'settings' is distinct from a->'settings' then
          if (z->'settings')-array['openedAt','openingQueue'] is distinct from
             (a->'settings')-array['openedAt','openingQueue'] then exit transition; end if;
          patch_settings:=(select coalesce(jsonb_object_agg(key,value),'{}') from jsonb_each(z->'settings')
             where key in ('openedAt','openingQueue'));
          if jsonb_typeof(a#>'{settings,openingQueue}')='array' and
             (a#>'{settings,openingQueue}')-0 = patch_settings->'openingQueue' then
            patch_settings:=patch_settings-'openingQueue';
            shift_queue:=true;
          end if;
        end if;
        if z - (live_keys || array['players','eventLogs','settings']) is distinct from
           a - (live_keys || array['players','eventLogs','settings']) then exit transition; end if;
        select coalesce(jsonb_object_agg(key,value),'{}') into diff from jsonb_each(z)
          where key=any(live_keys) and value is distinct from a->key;
        if exists(select from unnest(live_keys) k where a ? k and not z ? k) then exit transition; end if;
        p:=jsonb_build_object('kind','lot','index',idx,'id',a->'players'->idx->>'id',
          'bidCount',b,'logCount',e,'fields',diff,'player',patch_player,'opening',patch_settings,
          'shiftQueue',shift_queue,'prepend',first_event);
        if octet_length(p::text)>24576 then p:=null; end if;
      end transition;
    end if;
  end if;
  insert into public.hd_live_updates(room_id,revision,patch) values(new.room_id,new.revision,p)
    on conflict(room_id) do update set revision=excluded.revision,patch=excluded.patch;
  return new;
end $$;
revoke all on function public.hd_emit_update() from public,anon,authenticated;
commit;
