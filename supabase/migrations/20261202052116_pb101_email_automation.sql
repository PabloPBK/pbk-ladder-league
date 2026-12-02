create table public.pb101_email_automation (
  id integer primary key default 1 check (id = 1),
  enabled_at timestamptz,
  enabled_by uuid,
  last_cron_at timestamptz,
  last_successful_run_at timestamptz,
  worker_error text,
  gmail_checked_at timestamptz,
  gmail_verified_at timestamptz,
  gmail_error text,
  last_test_at timestamptz,
  last_test_message_id text,
  last_test_started_at timestamptz
);
insert into public.pb101_email_automation (id) values (1);

create table public.pb101_email_templates (
  email_type text primary key check (email_type in ('welcome','day_2','day_4','day_6','day_9')),
  subject text not null check (length(subject) between 1 and 180),
  body text not null check (length(body) between 1 and 20000),
  updated_at timestamptz not null default now(),
  updated_by uuid not null
);

alter table public.pb101_email_automation enable row level security;
alter table public.pb101_email_templates enable row level security;
revoke all on public.pb101_email_automation, public.pb101_email_templates from public, anon, authenticated;
grant select, update on public.pb101_email_automation to service_role;
grant select, insert, update on public.pb101_email_templates to service_role;

alter table public.pb101_email_log
  add column attempt_count integer not null default 0,
  add column claimed_at timestamptz,
  add column submission_started_at timestamptz,
  add column retry_at timestamptz,
  add column retry_safe boolean not null default false,
  add column status_changed_at timestamptz;

create index pb101_email_ready_index on public.pb101_email_log
  (scheduled_at, created_at) where status = 'pending';

create or replace function public.claim_pb101_email(p_email_id uuid)
returns setof public.pb101_email_log
language sql set search_path = ''
as $$
  update public.pb101_email_log as m
  set status = 'processing', attempt_count = attempt_count + 1, claimed_at = now(),
      submission_started_at = null, retry_safe = false, status_changed_at = now()
  from public.pb101_email_automation as a
  where a.id = 1 and m.id = p_email_id and m.status = 'pending'
    and m.created_at >= a.enabled_at and m.scheduled_at <= now()
    and coalesce(m.retry_at, m.scheduled_at) <= now()
    and (m.scheduled_at at time zone 'America/Los_Angeles')::date =
      (now() at time zone 'America/Los_Angeles')::date
  returning m.*;
$$;
revoke execute on function public.claim_pb101_email(uuid) from public, anon, authenticated;
grant execute on function public.claim_pb101_email(uuid) to service_role;

create function public.pb101_reserve_email_submission(p_email_id uuid)
returns boolean
language plpgsql set search_path = ''
as $$
declare
  guest public.pb101_guests%rowtype;
  target public.pb101_email_log%rowtype;
begin
  select * into target from public.pb101_email_log where id = p_email_id;
  select * into guest from public.pb101_guests where id = target.guest_id for share;
  perform 1 from public.pb101_email_automation
    where id = 1 and enabled_at <= target.created_at for share;
  if not found then return false; end if;
  if guest.id is null or guest.email_consent_at is null or guest.email_opted_out
    or guest.status in ('converted','declined','paused')
    or guest.membership_decision in ('converted','declined')
    or lower(guest.email) is distinct from lower(target.recipient_email) then
    return false;
  end if;
  update public.pb101_email_log
  set submission_started_at = now()
  where id = p_email_id and status = 'processing' and submission_started_at is null
    and (scheduled_at at time zone 'America/Los_Angeles')::date =
      (now() at time zone 'America/Los_Angeles')::date;
  return found;
end;
$$;
revoke execute on function public.pb101_reserve_email_submission(uuid) from public, anon, authenticated;
grant execute on function public.pb101_reserve_email_submission(uuid) to service_role;

create function public.pb101_cancel_ineligible_emails()
returns trigger
language plpgsql set search_path = ''
as $$
declare
  reason text;
begin
  reason := case
    when (new.membership_decision is distinct from old.membership_decision and new.membership_decision = 'converted')
      or (new.status is distinct from old.status and new.status = 'converted')
      then 'Guest converted to membership.'
    when (new.membership_decision is distinct from old.membership_decision and new.membership_decision = 'declined')
      or (new.status is distinct from old.status and new.status = 'declined')
      then 'Guest declined membership.'
    when new.status = 'paused' and new.status is distinct from old.status
      then 'Guest is paused.'
    when (new.email_opted_out and new.email_opted_out is distinct from old.email_opted_out)
       or (new.email_consent_at is null and old.email_consent_at is not null)
      then 'Guest has no email consent.'
    when lower(new.email) is distinct from lower(old.email)
      then 'Guest email changed after scheduling.'
  end;
  if reason is not null then
    update public.pb101_email_log
      set status = 'cancelled', error_message = reason, status_changed_at = now()
      where guest_id = new.id
        and (status = 'pending' or (status = 'failed' and retry_safe)
          or (status = 'processing' and submission_started_at is null));
  end if;
  return new;
end;
$$;
revoke execute on function public.pb101_cancel_ineligible_emails() from public, anon, authenticated;
create trigger pb101_cancel_ineligible_emails
  after update of membership_decision, status, email, email_opted_out, email_consent_at
  on public.pb101_guests for each row execute function public.pb101_cancel_ineligible_emails();

create function public.pb101_email_counts()
returns jsonb
language sql stable set search_path = ''
as $$
select jsonb_build_object(
  'pending', count(*) filter (where m.status = 'pending'),
  'due', count(*) filter (where m.status = 'pending'
    and coalesce(m.retry_at, m.scheduled_at) <= now()
    and (m.scheduled_at at time zone 'America/Los_Angeles')::date = (now() at time zone 'America/Los_Angeles')::date),
  'overdue', count(*) filter (where m.status = 'pending'
    and (m.scheduled_at at time zone 'America/Los_Angeles')::date < (now() at time zone 'America/Los_Angeles')::date),
  'held', count(*) filter (where m.status = 'pending' and (a.enabled_at is null or m.created_at < a.enabled_at)),
  'sent', count(*) filter (where m.status = 'sent'),
  'failed', count(*) filter (where m.status = 'failed'),
  'cancelled', count(*) filter (where m.status = 'cancelled'),
  'processing', count(*) filter (where m.status = 'processing'),
  'last_sent_at', max(m.sent_at) filter (where m.status = 'sent')
)
from public.pb101_email_automation a left join public.pb101_email_log m on true where a.id = 1;
$$;
revoke execute on function public.pb101_email_counts() from public, anon, authenticated;
grant execute on function public.pb101_email_counts() to service_role;

create function public.pb101_email_list(
  p_history boolean, p_search text, p_type text, p_status text,
  p_from date, p_to date, p_offset integer
)
returns table (
  id uuid, guest_name text, recipient_email text, email_type text, subject text, scheduled_at timestamptz,
  status text, sent_at timestamptz, error_message text, retry_eligible boolean, held boolean,
  activity_at timestamptz
)
language sql stable set search_path = ''
as $$
select m.id, concat_ws(' ', g.first_name, g.last_name), m.recipient_email, m.email_type,
  m.subject, m.scheduled_at, m.status, m.sent_at, m.error_message,
  coalesce(a.enabled_at <= m.created_at and m.status = 'failed' and m.retry_safe
    and (m.scheduled_at at time zone 'America/Los_Angeles')::date = (now() at time zone 'America/Los_Angeles')::date, false),
  m.status = 'pending' and (a.enabled_at is null or m.created_at < a.enabled_at),
  coalesce(m.sent_at, m.status_changed_at)
from public.pb101_email_log m
join public.pb101_guests g on g.id = m.guest_id
cross join public.pb101_email_automation a
cross join lateral (select case when p_history then coalesce(m.sent_at, m.status_changed_at, m.scheduled_at)
  else m.scheduled_at end as filter_time) t
where a.id = 1
  and (not p_history or m.status in ('sent','failed','cancelled'))
  and (p_type is null or m.email_type = p_type)
  and (p_status is null or m.status = p_status)
  and (p_search is null or strpos(lower(concat_ws(' ', g.first_name, g.last_name, m.recipient_email)), lower(p_search)) > 0)
  and (p_from is null or t.filter_time >= p_from::timestamp at time zone 'America/Los_Angeles')
  and (p_to is null or t.filter_time < (p_to + 1)::timestamp at time zone 'America/Los_Angeles')
order by case when p_history then t.filter_time end desc,
  case when not p_history then t.filter_time end asc, m.id
limit 41 offset greatest(p_offset, 0);
$$;
revoke execute on function public.pb101_email_list(boolean,text,text,text,date,date,integer) from public, anon, authenticated;
grant execute on function public.pb101_email_list(boolean,text,text,text,date,date,integer) to service_role;

create function public.pb101_retry_failed_email(p_email_id uuid)
returns boolean
language plpgsql set search_path = ''
as $$
begin
  update public.pb101_email_log m
  set status = 'pending', retry_at = now(), retry_safe = false, attempt_count = 0, status_changed_at = now()
  from public.pb101_email_automation a, public.pb101_guests g
  where m.id = p_email_id and m.status = 'failed' and m.retry_safe
    and a.id = 1 and m.created_at >= a.enabled_at
    and (m.scheduled_at at time zone 'America/Los_Angeles')::date = (now() at time zone 'America/Los_Angeles')::date
    and g.id = m.guest_id and g.email_consent_at is not null and not g.email_opted_out
    and g.status not in ('converted','declined','paused')
    and coalesce(g.membership_decision,'') not in ('converted','declined')
    and lower(g.email) = lower(m.recipient_email);
  return found;
end;
$$;
revoke execute on function public.pb101_retry_failed_email(uuid) from public, anon, authenticated;
grant execute on function public.pb101_retry_failed_email(uuid) to service_role;

create function public.pb101_set_email_automation(p_enable boolean, p_staff_id uuid)
returns boolean
language plpgsql set search_path = ''
as $$
begin
  update public.pb101_email_automation a
  set enabled_at = case when p_enable then coalesce(a.enabled_at, clock_timestamp()) else null end,
      enabled_by = case when p_enable then coalesce(a.enabled_by, p_staff_id) else null end
  where a.id = 1 and (
    not p_enable or (
      a.gmail_error is null and a.worker_error is null
      and a.last_successful_run_at > now() - interval '35 minutes'
      and a.gmail_verified_at > now() - interval '90 minutes'
      and a.last_test_at > now() - interval '24 hours'
      and exists (select 1 from public.pb101_google_oauth o
        where o.id = 1 and o.updated_at <= a.gmail_verified_at and o.updated_at <= a.last_test_at)
    )
  );
  return found;
end;
$$;
revoke execute on function public.pb101_set_email_automation(boolean,uuid) from public, anon, authenticated;
grant execute on function public.pb101_set_email_automation(boolean,uuid) to service_role;

notify pgrst, 'reload schema';
