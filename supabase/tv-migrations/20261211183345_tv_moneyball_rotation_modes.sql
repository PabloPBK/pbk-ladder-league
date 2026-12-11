alter table public.tv_screens drop constraint tv_screens_display_mode_check;
alter table public.tv_screens add constraint tv_screens_display_mode_check
  check (display_mode in (
    'single', 'slideshow', 'daily_schedule', 'dupr_season', 'dupr_daily',
    'zz2_circuit', 'milp_circuit', 'circuit_rotation', 'moneyball_events', 'all_tournament_rotation'
  ));
