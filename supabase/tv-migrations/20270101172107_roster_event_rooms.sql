create table public.roster_event_rooms (
  event_id uuid primary key references public.roster_events(id) on delete restrict,
  state jsonb not null check (jsonb_typeof(state) = 'object'),
  revision integer not null default 1 check (revision > 0),
  updated_at timestamptz not null default now()
);
alter table public.roster_event_rooms enable row level security;
revoke all on table public.roster_event_rooms from public, anon, authenticated;
grant select, insert, update on table public.roster_event_rooms to service_role;
