begin;

create table public.staff_module_role_templates (
  role text primary key,
  defaults jsonb not null
);
insert into public.staff_module_role_templates(role, defaults) values
  ('full_admin', '{"leagues":"manage","facility":"manage","open_play":"manage","tv":"manage","pb101":"manage","players":"manage","club_rating":"manage","publishing":"manage","revenue":"manage"}'),
  ('shift_manager', '{"leagues":"operate","facility":"operate","open_play":"operate","tv":"operate","pb101":"operate","players":"view","club_rating":"view","publishing":"view","revenue":"none"}'),
  ('module_manager', '{"leagues":"none","facility":"none","open_play":"none","tv":"none","pb101":"none","players":"none","club_rating":"none","publishing":"none","revenue":"none"}'),
  ('coach', '{"leagues":"view","facility":"view","open_play":"none","tv":"none","pb101":"none","players":"view","club_rating":"operate","publishing":"none","revenue":"none"}'),
  ('front_desk', '{"leagues":"operate","facility":"none","open_play":"none","tv":"none","pb101":"none","players":"none","club_rating":"none","publishing":"none","revenue":"none"}'),
  ('read_only', '{"leagues":"view","facility":"view","open_play":"none","tv":"view","pb101":"view","players":"view","club_rating":"view","publishing":"view","revenue":"none"}');

create table public.staff_module_profiles (
  user_id uuid primary key references public.staff_users(user_id) on delete restrict,
  role text not null references public.staff_module_role_templates(role),
  overrides jsonb not null default '{}'::jsonb,
  revision uuid not null default gen_random_uuid(),
  updated_at timestamptz not null default now()
);
alter table public.staff_module_role_templates enable row level security;
alter table public.staff_module_profiles enable row level security;
revoke all on public.staff_module_role_templates, public.staff_module_profiles from public, anon, authenticated, service_role;
grant select on public.staff_module_role_templates, public.staff_module_profiles to service_role;

alter table public.staff_account_audit drop constraint staff_account_audit_action_check;
alter table public.staff_account_audit add constraint staff_account_audit_action_check
  check (action in ('grant','suspend','reactivate','invite_requested','invite_sent','invite_failed','reset_requested','reset_sent','reset_failed','module_permissions'));

create function public.save_staff_module_profile(actor uuid, target uuid, new_role text, new_overrides jsonb, expected_revision uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  profile public.staff_module_profiles%rowtype;
  defaults jsonb;
  target_email text;
begin
  if not exists (select 1 from public.staff_lifecycle_owner o where o.owner_id = actor)
    or exists (select 1 from public.staff_account_suspensions s where s.user_id = actor) then
    raise exception using errcode = '42501', message = 'Staff lifecycle owner required';
  end if;
  if exists (select 1 from public.staff_lifecycle_owner o where o.owner_id = target) then
    raise exception using errcode = '42501', message = 'Owner permissions are protected';
  end if;
  select u.email into target_email from auth.users u where u.id = target for update;
  if not found or target_email is null or not exists (select 1 from public.staff_users s where s.user_id = target) then
    raise exception 'The target must have staff access';
  end if;
  select t.defaults into defaults from public.staff_module_role_templates t where t.role = new_role;
  if not found or new_overrides is null or jsonb_typeof(new_overrides) <> 'object' then
    raise exception using errcode = '22023', message = 'Invalid staff role or overrides';
  end if;
  if exists (select 1 from jsonb_each(new_overrides) as kv(key, value)
    where not (defaults ? kv.key) or kv.value is null
      or kv.value not in ('"none"'::jsonb, '"view"'::jsonb, '"operate"'::jsonb, '"manage"'::jsonb)) then
    raise exception using errcode = '22023', message = 'Invalid module or access level';
  end if;
  select p.* into profile from public.staff_module_profiles p where p.user_id = target;
  if expected_revision is distinct from profile.revision then
    raise exception using errcode = '40001', message = 'Permissions changed. Reload the directory before saving.';
  end if;
  if profile.role = new_role and profile.overrides = new_overrides then return; end if;
  insert into public.staff_module_profiles(user_id, role, overrides)
    values(target,new_role,new_overrides)
    on conflict(user_id) do update
    set role=excluded.role, overrides=excluded.overrides, revision=gen_random_uuid(), updated_at=now();
  insert into public.staff_account_audit(actor_id,target_id,target_email,action,previous_values,new_values)
    values(actor,target,target_email,'module_permissions',
    case when profile.user_id is null then '{}'::jsonb else jsonb_build_object('role',profile.role,'overrides',profile.overrides) end,
    jsonb_build_object('role',new_role,'overrides',new_overrides));
end;
$$;
revoke all on function public.save_staff_module_profile(uuid, uuid, text, jsonb, uuid) from public, anon, authenticated, service_role;
grant execute on function public.save_staff_module_profile(uuid, uuid, text, jsonb, uuid) to service_role;

create function public.current_staff_module_permissions()
returns jsonb language plpgsql security definer stable set search_path = ''
as $$
declare
  me uuid := auth.uid();
  effective jsonb;
  module_names jsonb;
  legacy_front_desk boolean;
begin
  if me is null or not exists(select 1 from public.staff_users s where s.user_id = me)
    or exists(select 1 from public.staff_account_suspensions s where s.user_id = me) then return null;
  end if;
  select defaults into module_names from public.staff_module_role_templates where role='full_admin';
  if exists(select 1 from public.staff_lifecycle_owner o where o.owner_id = me) then return module_names; end if;
  select t.defaults || p.overrides into effective
    from public.staff_module_profiles p join public.staff_module_role_templates t on t.role=p.role
    where p.user_id=me;
  select coalesce(u.raw_app_meta_data->>'operations_role'='front_desk',false) into legacy_front_desk
    from auth.users u where u.id=me;
  return (select jsonb_object_agg(m.key,case
    when legacy_front_desk and m.key <> 'leagues' then 'none'
    when legacy_front_desk and effective->>m.key = 'manage' then 'operate'
    else coalesce(effective->>m.key,'none') end)
    from jsonb_each(module_names) m);
end;
$$;
revoke all on function public.current_staff_module_permissions() from public, anon, authenticated, service_role;
grant execute on function public.current_staff_module_permissions() to authenticated;
notify pgrst, 'reload schema';
commit;
