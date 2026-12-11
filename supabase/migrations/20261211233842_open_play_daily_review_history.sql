create table public.open_play_daily_reviews (
  facility_id uuid not null references public.tournament_facilities(id),
  session_date date not null check (session_date >= date '2026-11-26'),
  completed boolean not null default false,
  completed_at timestamptz,
  completed_by uuid,
  completed_by_name text check (char_length(completed_by_name) between 1 and 160),
  roster_uploaded_at timestamptz,
  version bigint not null default 0 check (version >= 0),
  primary key (facility_id, session_date),
  check (
    (completed and completed_at is not null and completed_by is not null and completed_by_name is not null)
    or (not completed and completed_at is null and completed_by is null and completed_by_name is null)
  )
);

create table public.open_play_daily_review_history (
  id bigint generated always as identity primary key,
  facility_id uuid not null,
  session_date date not null,
  action text not null check (action in ('completed', 'reopened', 'reopened_by_import')),
  actor_id uuid not null,
  actor_name text check (char_length(actor_name) between 1 and 160),
  occurred_at timestamptz not null default clock_timestamp(),
  foreign key (facility_id, session_date) references public.open_play_daily_reviews(facility_id, session_date)
);

create index open_play_daily_review_history_day_idx
  on public.open_play_daily_review_history(facility_id, session_date, id);

alter table public.open_play_daily_reviews enable row level security;
alter table public.open_play_daily_review_history enable row level security;
revoke all on public.open_play_daily_reviews, public.open_play_daily_review_history from public, anon, authenticated, service_role;
grant select, insert, update on public.open_play_daily_reviews to service_role;
grant select, insert on public.open_play_daily_review_history to service_role;

create function public.open_play_daily_review_summary(review_facility uuid, range_start date, range_end date)
returns jsonb
language plpgsql stable security invoker
set search_path = ''
as $$
begin
  if review_facility is null or range_start is null or range_end is null
    or range_start < date '2026-11-26' or range_end < range_start or range_end - range_start > 29
    or range_end > (now() at time zone 'America/Los_Angeles')::date then
    raise exception using errcode = '22023', message = 'Invalid open play review date range.';
  end if;

  return (
    with counts as (
      select n.session_date, count(*) as imported,
        count(*) filter (where n.status = 'pending') as pending,
        count(*) filter (where n.status = 'charged') as charged,
        count(*) filter (where n.status in ('reversed', 'skipped')) as reversed
      from public.open_play_no_shows n
      where n.facility_id = review_facility and n.session_date between range_start and range_end
      group by n.session_date
    ), uploads as (
      select distinct u.session_date
      from public.open_play_roster_uploads u
      where u.facility_id = review_facility and u.session_date between range_start and range_end
    ), days as (
      select d.session_date, coalesce(c.imported, 0) as imported, coalesce(c.pending, 0) as pending,
        coalesce(c.charged, 0) as charged, coalesce(c.reversed, 0) as reversed,
        case when c.pending > 0 then 'pending'
          when r.completed then 'completed'
          when c.imported > 0 or u.session_date is not null or r.roster_uploaded_at is not null then 'needs_confirmation'
          else 'not_imported' end as status,
        r.completed_at, r.completed_by_name, coalesce(r.version, 0) as version
      from generate_series(0, range_end - range_start) g(day_offset)
      cross join lateral (select range_start + g.day_offset as session_date) d
      left join counts c on c.session_date = d.session_date
      left join uploads u on u.session_date = d.session_date
      left join public.open_play_daily_reviews r on r.facility_id = review_facility and r.session_date = d.session_date
    )
    select jsonb_build_object(
      'rows', coalesce(jsonb_agg(to_jsonb(days) order by days.session_date desc), '[]'::jsonb),
      'outstanding_count', count(*) filter (where days.status <> 'completed'),
      'last_completed_date', (select max(r.session_date)
        from public.open_play_daily_reviews r where r.facility_id = review_facility and r.completed)
    )
    from days
  );
end;
$$;

create function public.change_open_play_daily_review(
  review_facility uuid, review_date date, review_action text, expected_version bigint,
  recorded_by uuid, recorded_by_name text
)
returns text
language plpgsql security invoker
set search_path = ''
as $$
declare
  current_review public.open_play_daily_reviews%rowtype;
  action_at timestamptz;
begin
  if review_facility is null or review_date is null or recorded_by is null or expected_version is null
    or recorded_by_name is null or char_length(btrim(recorded_by_name)) not between 1 and 160
    or review_action is null or review_action not in ('complete', 'reopen')
    or review_date < date '2026-11-26' or review_date > (now() at time zone 'America/Los_Angeles')::date then
    raise exception using errcode = '22023', message = 'Invalid open play review action.';
  end if;

  -- The existing duplicate guard and both import paths use this same lock.
  perform pg_advisory_xact_lock(hashtextextended(review_facility::text || ':' || review_date::text, 0));
  select * into current_review from public.open_play_daily_reviews
    where facility_id = review_facility and session_date = review_date;
  if coalesce(current_review.version, 0) <> expected_version then return 'changed'; end if;

  action_at := clock_timestamp();
  if review_action = 'complete' then
    if current_review.completed then return 'changed'; end if;
    if exists (select from public.open_play_no_shows n
      where n.facility_id = review_facility and n.session_date = review_date and n.status = 'pending')
      then return 'pending'; end if;

    insert into public.open_play_daily_reviews as r
      (facility_id, session_date, completed, completed_at, completed_by, completed_by_name, version)
    values (review_facility, review_date, true, action_at, recorded_by, recorded_by_name, 1)
    on conflict (facility_id, session_date) do update set
      completed = true, completed_at = excluded.completed_at, completed_by = excluded.completed_by,
      completed_by_name = excluded.completed_by_name, version = r.version + 1;
  else
    if current_review.completed is not true then return 'changed'; end if;
    update public.open_play_daily_reviews
    set completed = false, completed_at = null, completed_by = null, completed_by_name = null, version = version + 1
    where facility_id = review_facility and session_date = review_date;
  end if;

  insert into public.open_play_daily_review_history(facility_id, session_date, action, actor_id, actor_name, occurred_at)
  values (review_facility, review_date, case review_action when 'complete' then 'completed' else 'reopened' end,
    recorded_by, recorded_by_name, action_at);
  return case review_action when 'complete' then 'completed' else 'reopened' end;
end;
$$;

create function public.record_open_play_daily_import(import_facility uuid, import_date date, recorded_by uuid)
returns void
language plpgsql security invoker
set search_path = ''
as $$
declare
  uploaded_at timestamptz := clock_timestamp();
begin
  -- Called inside the import transaction after the caller has locked this date.
  insert into public.open_play_daily_review_history(facility_id, session_date, action, actor_id, occurred_at)
  select r.facility_id, r.session_date, 'reopened_by_import', recorded_by, uploaded_at
  from public.open_play_daily_reviews r where r.facility_id = import_facility and r.session_date = import_date and r.completed;

  insert into public.open_play_daily_reviews as r(facility_id, session_date, roster_uploaded_at, version)
  values (import_facility, import_date, uploaded_at, 1)
  on conflict (facility_id, session_date) do update set
    roster_uploaded_at = excluded.roster_uploaded_at, completed = false, completed_at = null,
    completed_by = null, completed_by_name = null, version = r.version + 1;
end;
$$;

-- Preserve the established roster and fee deduplication logic, including callers on older deployments.
alter function public.import_open_play_no_show_date_roster(uuid, uuid, date, text, jsonb)
  rename to import_open_play_no_show_date_roster_records;
alter function public.import_open_play_no_show_rosters(uuid, uuid, jsonb)
  rename to import_open_play_no_show_roster_records;

create function public.import_open_play_no_show_date_roster(
  import_facility uuid, recorded_by uuid, roster_date date, roster_file text, players jsonb
)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended(import_facility::text || ':' || roster_date::text, 0));
  result := public.import_open_play_no_show_date_roster_records(import_facility, recorded_by, roster_date, roster_file, players);
  perform public.record_open_play_daily_import(import_facility, roster_date, recorded_by);
  return result;
end;
$$;

create function public.import_open_play_no_show_rosters(import_facility uuid, recorded_by uuid, rosters jsonb)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  import_dates date[];
  import_date date;
  result jsonb;
begin
  select array_agg(distinct f.session_date order by f.session_date) into import_dates
  from jsonb_to_recordset(rosters) as f(session_date date);
  foreach import_date in array coalesce(import_dates, array[]::date[]) loop
    perform pg_advisory_xact_lock(hashtextextended(import_facility::text || ':' || import_date::text, 0));
  end loop;

  result := public.import_open_play_no_show_roster_records(import_facility, recorded_by, rosters);
  foreach import_date in array coalesce(import_dates, array[]::date[]) loop
    perform public.record_open_play_daily_import(import_facility, import_date, recorded_by);
  end loop;
  return result;
end;
$$;

revoke all on function
  public.open_play_daily_review_summary(uuid, date, date),
  public.change_open_play_daily_review(uuid, date, text, bigint, uuid, text),
  public.record_open_play_daily_import(uuid, date, uuid),
  public.import_open_play_no_show_date_roster_records(uuid, uuid, date, text, jsonb),
  public.import_open_play_no_show_roster_records(uuid, uuid, jsonb),
  public.import_open_play_no_show_date_roster(uuid, uuid, date, text, jsonb),
  public.import_open_play_no_show_rosters(uuid, uuid, jsonb)
from public, anon, authenticated, service_role;
grant execute on function
  public.open_play_daily_review_summary(uuid, date, date),
  public.change_open_play_daily_review(uuid, date, text, bigint, uuid, text),
  public.import_open_play_no_show_date_roster(uuid, uuid, date, text, jsonb),
  public.import_open_play_no_show_rosters(uuid, uuid, jsonb)
to service_role;

notify pgrst, 'reload schema';
