create table public.roster_event_prizes (
  event_id uuid primary key references public.roster_events(id) on delete restrict,
  budget jsonb not null check (jsonb_typeof(budget) = 'object'),
  revision integer not null default 1 check (revision > 0),
  updated_at timestamptz not null default now()
);
alter table public.roster_event_prizes enable row level security;
revoke all on table public.roster_event_prizes from public, anon, authenticated;
grant select, insert, update on table public.roster_event_prizes to service_role;
