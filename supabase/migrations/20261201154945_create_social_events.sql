create table public.social_events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  event_date date not null,
  start_time time without time zone,
  location text not null check (char_length(btrim(location)) between 1 and 160),
  description text not null default '' check (char_length(description) <= 2000),
  registration_url text not null default '' check (char_length(registration_url) <= 2048),
  status text not null default 'draft' check (status in ('draft', 'published')),
  updated_at timestamptz not null default now()
);

create index social_events_published_date_idx on public.social_events (event_date, start_time, id)
  where status = 'published';

alter table public.social_events enable row level security;
revoke all on table public.social_events from public, anon, authenticated, service_role;
grant select, insert, update on table public.social_events to service_role;
