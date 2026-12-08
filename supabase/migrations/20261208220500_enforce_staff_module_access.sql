begin;

create function public.current_staff_access_context()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'staff', exists(select 1 from public.staff_users where user_id=auth.uid()),
    'suspended', exists(select 1 from public.staff_account_suspensions where user_id=auth.uid()),
    'managed', exists(select 1 from public.staff_module_profiles where user_id=auth.uid())
       or exists(select 1 from public.staff_lifecycle_owner where owner_id=auth.uid()),
    'permissions', public.current_staff_module_permissions()
  )
$$;
revoke all on function public.current_staff_access_context() from public, anon, authenticated, service_role;
grant execute on function public.current_staff_access_context() to authenticated;

-- New grants start without operational access. The existing staff rows retain their old grants.
create function public.initialize_staff_module_profile()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.staff_module_profiles(user_id, role) values (new.user_id, 'module_manager')
  on conflict (user_id) do nothing;
  return new;
end
$$;
revoke all on function public.initialize_staff_module_profile() from public, anon, authenticated, service_role;
create trigger initialize_staff_module_profile
  after insert on public.staff_users
  for each row execute function public.initialize_staff_module_profile();

-- Keep direct browser database access no broader than the publishing tools.
create function public.staff_publishing_database_access(write_access boolean)
returns boolean language sql stable security definer set search_path = ''
as $$
  select case when exists(select 1 from public.staff_module_profiles where user_id=auth.uid())
    then coalesce(
      case when write_access then public.current_staff_module_permissions()->>'publishing' = 'manage'
        else public.current_staff_module_permissions()->>'publishing' in ('view','operate','manage') end,
      false)
    else true end
$$;
revoke all on function public.staff_publishing_database_access(boolean) from public, anon, authenticated, service_role;
grant execute on function public.staff_publishing_database_access(boolean) to authenticated;

do $$
declare
  table_name text;
begin
  foreach table_name in array array['tournaments', 'tournament_facilities'] loop
    if to_regclass('public.' || table_name) is null then continue; end if;
    execute format('create policy staff_publishing_module_select on public.%I as restrictive for select to authenticated using ((select public.staff_publishing_database_access(false)))', table_name);
    execute format('create policy staff_publishing_module_insert on public.%I as restrictive for insert to authenticated with check ((select public.staff_publishing_database_access(true)))', table_name);
    execute format('create policy staff_publishing_module_update on public.%I as restrictive for update to authenticated using ((select public.staff_publishing_database_access(true))) with check ((select public.staff_publishing_database_access(true)))', table_name);
    execute format('create policy staff_publishing_module_delete on public.%I as restrictive for delete to authenticated using ((select public.staff_publishing_database_access(true)))', table_name);
  end loop;
end
$$;

notify pgrst, 'reload schema';
commit;
