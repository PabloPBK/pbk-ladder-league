alter table public.league_session_revenue
  add column complimentary_count integer check (complimentary_count between 0 and 10000),
  add column session_prize_cents integer check (session_prize_cents between 0 and 99999999),
  add column season_prize_cents integer check (season_prize_cents between 0 and 99999999);
