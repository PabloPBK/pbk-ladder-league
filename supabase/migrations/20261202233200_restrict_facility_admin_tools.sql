create table public.facility_operations_admins (
  user_id uuid primary key references public.staff_users(user_id) on delete cascade
);

alter table public.facility_operations_admins enable row level security;
revoke all on public.facility_operations_admins from public, anon, authenticated, service_role;
grant select on public.facility_operations_admins to service_role;

-- Start with the existing explicitly designated administrators; the two permissions are independent.
insert into public.facility_operations_admins (user_id)
select user_id from public.league_revenue_admins;

notify pgrst, 'reload schema';
