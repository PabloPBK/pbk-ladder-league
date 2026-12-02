alter table public.open_play_no_shows alter column session_time drop not null;

create unique index open_play_no_shows_date_only_player_idx
  on public.open_play_no_shows (facility_id, session_date, player_key)
  where session_time is null;

create function public.skip_duplicate_date_only_open_play_no_show()
returns trigger language plpgsql
set search_path = ''
as $$
begin
  -- Serialize imports for this facility and day, including the older session-based importer.
  perform pg_advisory_xact_lock(hashtextextended(new.facility_id::text || ':' || new.session_date::text, 0));
  if exists (
    select 1 from public.open_play_no_shows existing
    where existing.facility_id = new.facility_id
      and existing.session_date = new.session_date
      and (new.session_time is null or existing.session_time is null)
      and (
        existing.player_key = new.player_key
        or ((existing.player_email is null or new.player_email is null)
          and lower(regexp_replace(btrim(normalize(existing.player_name, NFKC)), '[[:space:]]+', ' ', 'g'))
            = lower(regexp_replace(btrim(normalize(new.player_name, NFKC)), '[[:space:]]+', ' ', 'g')))
      )
  ) then
    return null;
  end if;
  return new;
end;
$$;

revoke all on function public.skip_duplicate_date_only_open_play_no_show() from public, anon, authenticated;
create trigger open_play_no_shows_prevent_daily_duplicates
  before insert on public.open_play_no_shows for each row
  execute function public.skip_duplicate_date_only_open_play_no_show();

create function public.import_open_play_no_show_date_roster(
  import_facility uuid, recorded_by uuid, roster_date date, roster_file text, players jsonb
)
returns jsonb
language sql security invoker
set search_path = ''
as $$
  with candidates as (
    select * from jsonb_to_recordset(players) as p(player_name text, player_email text, player_key text)
  ),
  added as (
    insert into public.open_play_no_shows (
      facility_id, session_date, session_time, session_name, source_file, imported_by, player_name, player_email, player_key
    )
    select import_facility, roster_date, null, 'Open Play', roster_file, recorded_by, player_name, player_email, player_key
    from candidates
    order by player_email is null, player_key
    on conflict (facility_id, session_date, player_key) where session_time is null do nothing
    returning id
  )
  select jsonb_build_object('added', count(*), 'duplicates', (select count(*) from candidates) - count(*))
  from added;
$$;

revoke all on function public.import_open_play_no_show_date_roster(uuid,uuid,date,text,jsonb) from public, anon, authenticated;
grant execute on function public.import_open_play_no_show_date_roster(uuid,uuid,date,text,jsonb) to service_role;

notify pgrst, 'reload schema';
