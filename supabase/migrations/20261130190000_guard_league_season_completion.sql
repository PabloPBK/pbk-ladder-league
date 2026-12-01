begin;

-- A linked listing owns the editable schedule. The original table remains
-- the source for seasons without a listing and provides saved session numbers.
create function public.league_listing_session_times(p_season_id uuid)
returns table(event_date date, start_time text, end_time text)
language sql stable set search_path = ''
as $$
  select (entry->>'date')::date, entry->>'start_time', min(entry->>'end_time')
  from public.league_listings as listing
  cross join lateral jsonb_array_elements(listing.registration_sessions) as entry
  where listing.season_id = p_season_id and listing.status in ('draft', 'published')
    and entry->>'date' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    and entry->>'start_time' is not null
  group by 1, 2;
$$;

revoke all on function public.league_listing_session_times(uuid) from public, anon, authenticated;
grant execute on function public.league_listing_session_times(uuid) to service_role;

create function public.guard_league_season_completion()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  final_date date;
begin
  if new.status <> 'complete' or old.status = 'complete' then
    return new;
  end if;

  if exists (select 1 from public.league_events where season_id = old.id and status = 'active') then
    raise exception 'Finish the running League Night before completing this season.' using errcode = 'PT409';
  end if;

  select max(event_date) into final_date from public.league_events where season_id = old.id;
  if final_date is null
    or exists (select 1 from public.league_events where season_id = old.id and status is distinct from 'complete')
    or exists (
      select 1 from public.league_listing_session_times(old.id) as planned
      group by planned.event_date
      having count(*) > (
        select count(*) from public.league_events as event
        where event.season_id = old.id and event.event_date = planned.event_date and event.status = 'complete'
      )
    )
    or (
      not exists (select 1 from public.league_listings where season_id = old.id and status in ('draft', 'published'))
      and exists (
        select 1 from public.league_season_schedule as planned
        where planned.season_id = old.id and not exists (
          select 1 from public.league_events as event
          where event.season_id = planned.season_id and event.event_date = planned.event_date
            and event.session_number = planned.session_number and event.status = 'complete'
        )
      )
    ) then
    raise exception 'Finish all scheduled sessions before completing this season.' using errcode = 'PT409';
  end if;

  new.end_date := final_date;
  return new;
end;
$$;

-- Writes that could change completion eligibility take a lock on the parent.
-- The completion UPDATE and its checks therefore see one consistent state.
create function public.lock_league_season_for_event()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  season_status text;
begin
  if tg_op <> 'INSERT' then
    if tg_op = 'DELETE' then
      perform id from public.seasons where id = old.season_id for share;
      return old;
    end if;
    if old.season_id is distinct from new.season_id then
      perform id from public.seasons where id in (old.season_id, new.season_id) order by id for share;
    end if;
  end if;

  select status into season_status from public.seasons where id = new.season_id for share;
  if season_status in ('complete', 'archived') and new.status <> 'complete' then
    raise exception 'A league night cannot be started in a completed or archived season.' using errcode = 'PT409';
  end if;
  return new;
end;
$$;

create function public.lock_league_season_for_schedule()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform id from public.seasons where id = old.season_id for share;
    return old;
  elsif tg_op = 'UPDATE' then
    perform id from public.seasons where id in (old.season_id, new.season_id) order by id for share;
  else
    perform id from public.seasons where id = new.season_id for share;
  end if;
  return new;
end;
$$;

revoke all on function public.guard_league_season_completion() from public, anon, authenticated, service_role;
revoke all on function public.lock_league_season_for_event() from public, anon, authenticated, service_role;
revoke all on function public.lock_league_season_for_schedule() from public, anon, authenticated, service_role;

create trigger guard_league_season_completion before update of status on public.seasons
for each row execute function public.guard_league_season_completion();

create trigger lock_league_season_for_event
before insert or delete or update of season_id, status, event_date, session_number on public.league_events
for each row execute function public.lock_league_season_for_event();

create trigger lock_league_season_for_listing
before insert or delete or update of season_id, status, registration_sessions on public.league_listings
for each row execute function public.lock_league_season_for_schedule();

create trigger lock_league_season_for_schedule
before insert or delete or update on public.league_season_schedule
for each row execute function public.lock_league_season_for_schedule();

commit;
