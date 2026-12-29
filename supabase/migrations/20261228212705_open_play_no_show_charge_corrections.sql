begin;

alter table public.open_play_no_shows
  add column charge_corrections jsonb not null default '[]'::jsonb
  check (jsonb_typeof(charge_corrections) = 'array');

-- Correct the historical record, not the underlying payment. Keep the charge date,
-- original reviewer, status, reversal, and notes unchanged.
create function public.correct_open_play_no_show_charge(
  target_facility uuid, target_id uuid, actor_id uuid, actor_name text,
  correction_reason text, new_cents integer, expected_version integer, expected_status text
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_entry public.open_play_no_shows%rowtype;
begin
  if actor_id is null or actor_name is null or char_length(btrim(actor_name)) not between 1 and 100
    or correction_reason is null or char_length(btrim(correction_reason)) not between 1 and 500
    or new_cents is null or new_cents not between 1 and 1000000
    or expected_version is null or expected_version < 0
    or expected_status is null or expected_status not in ('charged', 'reversed') then
    return 'invalid';
  end if;

  select * into current_entry from public.open_play_no_shows
   where facility_id = target_facility and id = target_id for update;

  if not found or current_entry.status <> expected_status
    or jsonb_array_length(current_entry.charge_corrections) <> expected_version
    or not (current_entry.status = 'charged' or
       (current_entry.status = 'reversed' and coalesce(current_entry.reversal_cents, 0) > 0)) then
    return 'conflict';
  end if;
  if new_cents < coalesce(current_entry.reversal_cents, 0) then
    return 'below_refund';
  end if;
  if current_entry.charge_cents is not distinct from new_cents then
    return 'unchanged';
  end if;

  update public.open_play_no_shows
     set charge_cents = new_cents,
         charge_corrections = charge_corrections || jsonb_build_array(jsonb_build_object(
           'previous_cents', current_entry.charge_cents,
           'corrected_cents', new_cents,
           'corrected_at', clock_timestamp(),
           'corrected_by', actor_id,
           'staff_name', btrim(actor_name),
           'reason', btrim(correction_reason)
         ))
   where id = target_id and facility_id = target_facility;
  return 'saved';
end;
$$;

revoke all on function public.correct_open_play_no_show_charge(uuid, uuid, uuid, text, text, integer, integer, text) from public, anon, authenticated;
grant execute on function public.correct_open_play_no_show_charge(uuid, uuid, uuid, text, text, integer, integer, text) to service_role;

create or replace function public.open_play_no_show_player_groups(
  report_facility uuid, queue_status text, group_offset integer, group_limit integer, name_query text
)
returns table (player_key text, entries jsonb)
language sql
stable
security invoker
set search_path = ''
as $$
  with outcomes as (
    select case when player_email is not null and left(n.player_key, 6) = 'email:'
                  then n.player_key else 'entry:' || id::text end as group_key,
           id, session_date, session_time, session_name, player_name, player_email,
           claimed_by, staff_name, claimed_at, resolved_at, skip_reason, status,
           charge_cents, reversal_cents, reversed_at, reversal_staff_name, reversal_reason,
           notes, notes_updated_at, notes_staff_name, charge_corrections
    from public.open_play_no_shows n
    where facility_id = report_facility
      and ((queue_status = 'charged' and status = 'charged')
        or (queue_status = 'reversed' and status in ('reversed', 'skipped')))
  ),
  groups as (
    select group_key, max(coalesce(reversed_at, resolved_at)) as latest_outcome
    from outcomes
    group by group_key
    having coalesce(name_query, '') = '' or bool_or(strpos(lower(player_name), lower(name_query)) > 0)
    order by latest_outcome desc, group_key
    offset group_offset limit least(group_limit, 101)
  )
  select g.group_key, jsonb_agg(to_jsonb(c) - 'group_key' order by c.session_date desc, c.session_time desc, c.id)
  from groups g join outcomes c using (group_key)
  group by g.group_key, g.latest_outcome
  order by g.latest_outcome desc, g.group_key
$$;

revoke all on function public.open_play_no_show_player_groups(uuid, text, integer, integer, text) from public, anon, authenticated;
grant execute on function public.open_play_no_show_player_groups(uuid, text, integer, integer, text) to service_role;

notify pgrst, 'reload schema';
commit;
