begin;

create table public.staff_lifecycle_owner (
  owner_id uuid primary key references public.staff_users(user_id) on delete restrict,
  singleton boolean not null unique default true check (singleton)
);
create table public.staff_account_suspensions (
  user_id uuid primary key references public.staff_users(user_id) on delete restrict,
  suspended_by uuid not null,
  suspended_at timestamptz not null default now()
);
create table public.staff_account_audit (
  id bigint generated always as identity primary key,
  actor_id uuid not null,
  target_id uuid,
  target_email text not null,
  action text not null check (action in ('grant','suspend','reactivate','invite_requested','invite_sent','invite_failed','reset_requested','reset_sent','reset_failed')),
  previous_values jsonb not null default '{}'::jsonb,
  new_values jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.staff_lifecycle_owner enable row level security;
alter table public.staff_account_suspensions enable row level security;
alter table public.staff_account_audit enable row level security;
revoke all on public.staff_lifecycle_owner, public.staff_account_suspensions, public.staff_account_audit from public, anon, authenticated, service_role;
grant select on public.staff_lifecycle_owner, public.staff_account_suspensions, public.staff_account_audit to service_role;
grant insert on public.staff_account_audit to service_role;

create function public.current_staff_account_suspended()
returns boolean language sql security definer stable set search_path = ''
as $$
  select exists (select 1 from public.staff_account_suspensions where user_id = (select auth.uid()))
$$;
revoke all on function public.current_staff_account_suspended() from public, anon, authenticated, service_role;
grant execute on function public.current_staff_account_suspended() to authenticated;

-- Keep the old permissive policies and intersect authenticated access with account status.
do $$
declare relation record;
begin
  for relation in select distinct schemaname, tablename from pg_policies
    where schemaname = 'public'
  loop
    execute format('create policy staff_account_active on %I.%I as restrictive for all to authenticated using (not (select public.current_staff_account_suspended())) with check (not (select public.current_staff_account_suspended()))',
      relation.schemaname, relation.tablename);
  end loop;
end;
$$;

create function public.staff_lifecycle_account(actor uuid, requested_email text)
returns jsonb language plpgsql security definer stable set search_path = ''
as $$
declare result jsonb;
begin
  if not exists (select 1 from public.staff_lifecycle_owner where owner_id = actor) then
    raise exception using errcode = '42501', message = 'Staff lifecycle owner required';
  end if;
  select jsonb_build_object('id', u.id, 'email', u.email,
    'staff', exists (select 1 from public.staff_users s where s.user_id = u.id))
    into result from auth.users u
    where lower(u.email) = lower(requested_email);
  return result;
end;
$$;
revoke all on function public.staff_lifecycle_account(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.staff_lifecycle_account(uuid, text) to service_role;

create function public.apply_staff_lifecycle_action(actor uuid, target uuid, operation text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  target_email text;
  was_suspended boolean;
  is_staff boolean;
begin
  if not exists (select 1 from public.staff_lifecycle_owner where owner_id = actor) then
    raise exception using errcode = '42501', message = 'Staff lifecycle owner required';
  end if;
  if exists (select 1 from public.staff_lifecycle_owner where owner_id = target) then
    raise exception using errcode = '42501', message = 'The owner account is protected';
  end if;
  select email into target_email from auth.users where id = target for update;
  if not found or target_email is null then raise exception 'Staff account unavailable'; end if;
  select exists(select 1 from public.staff_users where user_id = target) into is_staff;
  select exists(select 1 from public.staff_account_suspensions where user_id = target) into was_suspended;

  case operation
    when 'grant' then
      if is_staff then return false; end if;
      insert into public.staff_users(user_id) values (target);
      insert into public.staff_account_audit(actor_id, target_id, target_email, action, previous_values, new_values)
        values (actor, target, target_email, operation, '{"staff":false}', '{"staff":true}');
    when 'suspend' then
      if not is_staff then raise exception 'Staff account unavailable'; end if;
      if was_suspended then return false; end if;
      insert into public.staff_account_suspensions(user_id, suspended_by) values (target, actor);
      insert into public.staff_account_audit(actor_id, target_id, target_email, action, previous_values, new_values)
        values (actor, target, target_email, operation, '{"suspended":false}', '{"suspended":true}');
    when 'reactivate' then
      if not is_staff then raise exception 'Staff account unavailable'; end if;
      if not was_suspended then return false; end if;
      delete from public.staff_account_suspensions where user_id = target;
      insert into public.staff_account_audit(actor_id, target_id, target_email, action, previous_values, new_values)
        values (actor, target, target_email, operation, '{"suspended":true}', '{"suspended":false}');
    else
      raise exception 'Unsupported staff action';
  end case;
  return true;
end;
$$;
revoke all on function public.apply_staff_lifecycle_action(uuid, uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.apply_staff_lifecycle_action(uuid, uuid, text) to service_role;
notify pgrst, 'reload schema';

commit;
