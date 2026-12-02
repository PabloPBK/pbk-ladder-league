create function public.open_play_no_show_date_range_report(
  report_facility uuid,
  report_start date,
  report_end date,
  by_session_date boolean
)
returns jsonb
language sql stable security invoker
set search_path = ''
as $$
  with bounds as (
    select report_start::timestamp at time zone 'America/Los_Angeles' as starts_at,
           (report_end + 1)::timestamp at time zone 'America/Los_Angeles' as ends_at
  ),
  events as (
    select n.id, n.session_date, n.session_time, n.session_name, n.player_name,
           n.resolved_at as recorded_at, n.staff_name, n.notes,
           case when n.status = 'skipped' then 'Exception' else 'Charge' end as event,
           case when n.status = 'skipped' then 0 else n.charge_cents end as amount_cents,
           n.skip_reason as reason
    from public.open_play_no_shows n cross join bounds d
    where n.facility_id = report_facility
      and n.resolved_at is not null
      and (
        (by_session_date and n.session_date between report_start and report_end)
        or (not by_session_date and n.resolved_at >= d.starts_at and n.resolved_at < d.ends_at)
      )
      and (n.status in ('charged', 'skipped') or n.reversal_cents > 0)
    union all
    select n.id, n.session_date, n.session_time, n.session_name, n.player_name,
           n.reversed_at, n.reversal_staff_name, n.notes,
           case when n.reversal_cents = 0 then 'Exception' else 'Refund' end,
           n.reversal_cents, n.reversal_reason
    from public.open_play_no_shows n cross join bounds d
    where n.facility_id = report_facility
      and n.reversed_at is not null
      and (
        (by_session_date and n.session_date between report_start and report_end)
        or (not by_session_date and n.reversed_at >= d.starts_at and n.reversed_at < d.ends_at)
      )
  )
  select coalesce(jsonb_agg(to_jsonb(events) order by recorded_at, event, id), '[]'::jsonb)
  from events;
$$;

revoke all on function public.open_play_no_show_date_range_report(uuid,date,date,boolean) from public, anon, authenticated;
grant execute on function public.open_play_no_show_date_range_report(uuid,date,date,boolean) to service_role;

create or replace function public.open_play_no_show_daily_report(report_facility uuid, report_date date)
returns jsonb
language sql stable security invoker
set search_path = ''
as $$
  select public.open_play_no_show_date_range_report(report_facility, report_date, report_date, false);
$$;

notify pgrst, 'reload schema';
