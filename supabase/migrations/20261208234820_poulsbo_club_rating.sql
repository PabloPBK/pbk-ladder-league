-- A fresh, independent Club Rating program. No Lynnwood records are copied.
-- The service client selects one schema after checking the staff account's workspace.
BEGIN;
CREATE SCHEMA pbk_poulsbo_rating;
REVOKE ALL ON SCHEMA pbk_poulsbo_rating FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA pbk_poulsbo_rating TO service_role;

CREATE TABLE pbk_poulsbo_rating.club_rating_announcement_emails (
  id uuid default gen_random_uuid() not null,
  campaign_key text not null,
  club_rating_player_id uuid not null,
  recipient_email text not null,
  historical_status text not null,
  subject text not null,
  message_body text not null,
  delivery_status text default 'pending'::text not null,
  gmail_message_id text,
  sent_at timestamp with time zone,
  last_error text,
  created_at timestamp with time zone default now() not null,
  CONSTRAINT club_rating_announcement_emai_campaign_key_club_rating_play_key UNIQUE (campaign_key, club_rating_player_id),
  CONSTRAINT club_rating_announcement_emails_delivery_status_check CHECK ((delivery_status = ANY (ARRAY['pending'::text, 'sending'::text, 'sent'::text, 'failed'::text, 'cancelled'::text]))),
  CONSTRAINT club_rating_announcement_emails_pkey PRIMARY KEY (id)
);
ALTER TABLE pbk_poulsbo_rating.club_rating_announcement_emails ENABLE ROW LEVEL SECURITY;

CREATE TABLE pbk_poulsbo_rating.club_rating_games (
  id uuid default gen_random_uuid() not null,
  club_rating_player_id uuid not null,
  source_record_id text,
  session_date date not null,
  game_number integer,
  rating_before numeric(5,3),
  rating_after numeric(5,3),
  rating_change numeric(6,3),
  game_data jsonb default '{}'::jsonb not null,
  notes text,
  created_at timestamp with time zone default now() not null,
  session_id uuid,
  video_id uuid,
  CONSTRAINT club_rating_game_number_positive CHECK (((game_number IS NULL) OR (game_number > 0))),
  CONSTRAINT club_rating_games_pkey PRIMARY KEY (id),
  CONSTRAINT club_rating_games_source_unique UNIQUE (club_rating_player_id, source_record_id)
);
ALTER TABLE pbk_poulsbo_rating.club_rating_games ENABLE ROW LEVEL SECURITY;

CREATE TABLE pbk_poulsbo_rating.club_rating_historical_baseline (
  club_rating_player_id uuid,
  full_name text,
  historical_total_games integer,
  historical_period_games integer,
  historical_rating_status text,
  historical_club_rating numeric(5,3),
  historical_qualification_date date,
  historical_period_start date,
  historical_period_deadline date,
  captured_at timestamp with time zone
);
ALTER TABLE pbk_poulsbo_rating.club_rating_historical_baseline ENABLE ROW LEVEL SECURITY;

CREATE TABLE pbk_poulsbo_rating.club_rating_history (
  id uuid default gen_random_uuid() not null,
  club_rating_player_id uuid not null,
  source_record_id text,
  rating_date date not null,
  previous_rating numeric(5,3),
  new_rating numeric(5,3),
  rating_change numeric(6,3),
  reason text,
  notes text,
  source_data jsonb default '{}'::jsonb not null,
  created_at timestamp with time zone default now() not null,
  CONSTRAINT club_rating_history_pkey PRIMARY KEY (id),
  CONSTRAINT club_rating_history_source_unique UNIQUE (club_rating_player_id, source_record_id)
);
ALTER TABLE pbk_poulsbo_rating.club_rating_history ENABLE ROW LEVEL SECURITY;

CREATE TABLE pbk_poulsbo_rating.club_rating_legacy_scores (
  source_record_id text not null,
  source_session_id text not null,
  club_rating_player_id uuid not null,
  session_date date not null,
  scores numeric[] not null,
  CONSTRAINT club_rating_legacy_scores_club_rating_player_id_source_sess_key UNIQUE (club_rating_player_id, source_session_id),
  CONSTRAINT club_rating_legacy_scores_pkey PRIMARY KEY (source_record_id),
  CONSTRAINT club_rating_legacy_scores_scores_check CHECK (((array_ndims(scores) = 1) AND (cardinality(scores) = 6) AND (array_position(scores, NULL::numeric) IS NULL) AND ((0)::numeric <= ALL (scores)) AND ((8)::numeric >= ALL (scores)))),
  CONSTRAINT club_rating_legacy_scores_session_date_check CHECK ((session_date < '2026-11-17'::date))
);
ALTER TABLE pbk_poulsbo_rating.club_rating_legacy_scores ENABLE ROW LEVEL SECURITY;

CREATE TABLE pbk_poulsbo_rating.club_rating_notifications (
  id uuid default gen_random_uuid() not null,
  session_id uuid,
  club_rating_player_id uuid not null,
  notification_type text not null,
  recipient_email text not null,
  subject text not null,
  message_body text not null,
  delivery_status text default 'pending'::text not null,
  gmail_message_id text,
  attempts integer default 0 not null,
  last_error text,
  created_at timestamp with time zone default now() not null,
  sent_at timestamp with time zone,
  automatic_renewal_delivery boolean default false not null,
  CONSTRAINT club_rating_notifications_delivery_status_check CHECK ((delivery_status = ANY (ARRAY['pending'::text, 'sending'::text, 'sent'::text, 'failed'::text, 'cancelled'::text]))),
  CONSTRAINT club_rating_notifications_notification_type_check CHECK ((notification_type = ANY (ARRAY['first_session'::text, 'initial_qualification'::text, 'optional_improvement'::text, 'mandatory_renewal'::text, 'historical_transition'::text, 'renewal_extended'::text, 'podplay_update'::text, 'missing_email'::text]))),
  CONSTRAINT club_rating_notifications_pkey PRIMARY KEY (id),
  CONSTRAINT club_rating_notifications_session_id_club_rating_player_id__key UNIQUE (session_id, club_rating_player_id, notification_type)
);
ALTER TABLE pbk_poulsbo_rating.club_rating_notifications ENABLE ROW LEVEL SECURITY;

CREATE TABLE pbk_poulsbo_rating.club_rating_players (
  id uuid default gen_random_uuid() not null,
  pbk_player_id text not null,
  league_player_id uuid,
  full_name text not null,
  email text,
  club_rating numeric(5,3),
  dupr_rating numeric(4,2),
  qualification_date date,
  period_start date,
  period_deadline date,
  total_games integer default 0 not null,
  games_this_period integer default 0 not null,
  games_needed integer default 6 not null,
  rating_status text default 'provisional'::text not null,
  email_opted_out boolean default false not null,
  email_consent_at timestamp with time zone,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  requalification_started_at timestamp with time zone,
  requalification_started_by uuid,
  previous_qualified_rating numeric,
  CONSTRAINT club_rating_games_needed_nonnegative CHECK ((games_needed >= 0)),
  CONSTRAINT club_rating_period_games_nonnegative CHECK ((games_this_period >= 0)),
  CONSTRAINT club_rating_players_league_player_id_key UNIQUE (league_player_id),
  CONSTRAINT club_rating_players_pbk_player_id_key UNIQUE (pbk_player_id),
  CONSTRAINT club_rating_players_pkey PRIMARY KEY (id),
  CONSTRAINT club_rating_total_games_nonnegative CHECK ((total_games >= 0)),
  CONSTRAINT poulsbo_rating_no_shared_league_player CHECK (league_player_id IS NULL)
);
ALTER TABLE pbk_poulsbo_rating.club_rating_players ENABLE ROW LEVEL SECURITY;

CREATE TABLE pbk_poulsbo_rating.club_rating_podplay_updates (
  id uuid default gen_random_uuid() not null,
  club_rating_player_id uuid not null,
  session_id uuid,
  rating numeric(5,3),
  status text default 'pending'::text not null,
  created_at timestamp with time zone default now() not null,
  completed_at timestamp with time zone,
  player_email_missing boolean default false not null,
  staff_notes text,
  action_type text default 'rating_update'::text not null,
  completed_by uuid,
  CONSTRAINT club_rating_podplay_updates_action_type_check CHECK ((action_type = ANY (ARRAY['rating_update'::text, 'rating_removal'::text, 'rating_restoration'::text]))),
  CONSTRAINT club_rating_podplay_updates_pkey PRIMARY KEY (id),
  CONSTRAINT club_rating_podplay_updates_rating_update_required CHECK (((action_type <> 'rating_update'::text) OR ((session_id IS NOT NULL) AND (rating IS NOT NULL)))),
  CONSTRAINT club_rating_podplay_updates_session_id_club_rating_player_i_key UNIQUE (session_id, club_rating_player_id),
  CONSTRAINT club_rating_podplay_updates_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'completed'::text])))
);
ALTER TABLE pbk_poulsbo_rating.club_rating_podplay_updates ENABLE ROW LEVEL SECURITY;

CREATE TABLE pbk_poulsbo_rating.club_rating_score_corrections (
  id uuid default gen_random_uuid() not null,
  session_id uuid not null,
  video_id uuid not null,
  game_id uuid not null,
  club_rating_player_id uuid not null,
  original_rating numeric not null,
  corrected_rating numeric not null,
  correction_reason text not null,
  corrected_by uuid not null,
  corrected_at timestamp with time zone default now() not null,
  CONSTRAINT club_rating_score_corrections_pkey PRIMARY KEY (id),
  CONSTRAINT valid_corrected_rating CHECK (((corrected_rating >= (0)::numeric) AND (corrected_rating <= (8)::numeric))),
  CONSTRAINT valid_correction_reason CHECK (((char_length(TRIM(BOTH FROM correction_reason)) >= 10) AND (char_length(TRIM(BOTH FROM correction_reason)) <= 500)))
);
ALTER TABLE pbk_poulsbo_rating.club_rating_score_corrections ENABLE ROW LEVEL SECURITY;

CREATE TABLE pbk_poulsbo_rating.club_rating_session_history (
  id uuid default gen_random_uuid() not null,
  session_id uuid not null,
  club_rating_player_id uuid not null,
  session_date date not null,
  session_name text,
  player_name text not null,
  game_count integer default 0 not null,
  individual_game_ratings jsonb default '[]'::jsonb not null,
  selected_game_ratings jsonb default '[]'::jsonb not null,
  qualifying_session boolean default false not null,
  session_average numeric(5,3),
  official_rating_before numeric(5,3),
  official_rating_after numeric(5,3),
  rating_action text default 'none'::text not null,
  created_at timestamp with time zone default now() not null,
  CONSTRAINT club_rating_session_history_pkey PRIMARY KEY (id),
  CONSTRAINT club_rating_session_history_rating_action_check CHECK ((rating_action = ANY (ARRAY['none'::text, 'initial_qualification'::text, 'optional_improvement'::text, 'mandatory_renewal'::text, 'historical_transition'::text, 'requalification'::text]))),
  CONSTRAINT club_rating_session_history_session_id_club_rating_player_i_key UNIQUE (session_id, club_rating_player_id),
  CONSTRAINT valid_history_game_count CHECK ((game_count >= 0))
);
ALTER TABLE pbk_poulsbo_rating.club_rating_session_history ENABLE ROW LEVEL SECURITY;

CREATE TABLE pbk_poulsbo_rating.club_rating_session_players (
  id uuid default gen_random_uuid() not null,
  session_id uuid not null,
  club_rating_player_id uuid not null,
  source_record_id text,
  attendance_status text default 'registered'::text not null,
  notes text,
  created_at timestamp with time zone default now() not null,
  rating_session_override text,
  rating_override_reason text,
  rating_override_by uuid,
  rating_override_at timestamp with time zone,
  CONSTRAINT club_rating_attendance_status_check CHECK ((attendance_status = ANY (ARRAY['registered'::text, 'attended'::text, 'absent'::text, 'cancelled'::text]))),
  CONSTRAINT club_rating_session_override_check CHECK (((rating_session_override IS NULL) OR (rating_session_override = ANY (ARRAY['optional_improvement'::text, 'mandatory_renewal'::text])))),
  CONSTRAINT club_rating_session_player_unique UNIQUE (session_id, club_rating_player_id),
  CONSTRAINT club_rating_session_players_pkey PRIMARY KEY (id)
);
ALTER TABLE pbk_poulsbo_rating.club_rating_session_players ENABLE ROW LEVEL SECURITY;

CREATE TABLE pbk_poulsbo_rating.club_rating_sessions (
  id uuid default gen_random_uuid() not null,
  session_date date not null,
  session_name text,
  status text default 'scheduled'::text not null,
  notes text,
  source_record_id text,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  CONSTRAINT club_rating_session_status_check CHECK ((status = ANY (ARRAY['scheduled'::text, 'in_progress'::text, 'completed'::text, 'cancelled'::text]))),
  CONSTRAINT club_rating_sessions_pkey PRIMARY KEY (id),
  CONSTRAINT club_rating_sessions_source_record_id_key UNIQUE (source_record_id)
);
ALTER TABLE pbk_poulsbo_rating.club_rating_sessions ENABLE ROW LEVEL SECURITY;

CREATE TABLE pbk_poulsbo_rating.club_rating_transition_renewals (
  club_rating_player_id uuid not null,
  session_id uuid not null,
  historical_rating numeric not null,
  pb_vision_rating numeric not null,
  blended_rating numeric not null,
  historical_weight numeric default 0.60 not null,
  pb_vision_weight numeric default 0.40 not null,
  created_at timestamp with time zone default now() not null,
  CONSTRAINT club_rating_transition_renewals_pkey PRIMARY KEY (club_rating_player_id),
  CONSTRAINT club_rating_transition_weights_check CHECK (((historical_weight = 0.60) AND (pb_vision_weight = 0.40)))
);
ALTER TABLE pbk_poulsbo_rating.club_rating_transition_renewals ENABLE ROW LEVEL SECURITY;

ALTER TABLE pbk_poulsbo_rating.club_rating_announcement_emails ADD CONSTRAINT club_rating_announcement_emails_club_rating_player_id_fkey FOREIGN KEY (club_rating_player_id) REFERENCES pbk_poulsbo_rating.club_rating_players(id);

ALTER TABLE pbk_poulsbo_rating.club_rating_games ADD CONSTRAINT club_rating_games_club_rating_player_id_fkey FOREIGN KEY (club_rating_player_id) REFERENCES pbk_poulsbo_rating.club_rating_players(id) ON DELETE RESTRICT;

ALTER TABLE pbk_poulsbo_rating.club_rating_games ADD CONSTRAINT club_rating_games_session_id_fkey FOREIGN KEY (session_id) REFERENCES pbk_poulsbo_rating.club_rating_sessions(id);

ALTER TABLE pbk_poulsbo_rating.club_rating_history ADD CONSTRAINT club_rating_history_club_rating_player_id_fkey FOREIGN KEY (club_rating_player_id) REFERENCES pbk_poulsbo_rating.club_rating_players(id) ON DELETE RESTRICT;

ALTER TABLE pbk_poulsbo_rating.club_rating_legacy_scores ADD CONSTRAINT club_rating_legacy_scores_club_rating_player_id_fkey FOREIGN KEY (club_rating_player_id) REFERENCES pbk_poulsbo_rating.club_rating_players(id) ON DELETE RESTRICT;

ALTER TABLE pbk_poulsbo_rating.club_rating_notifications ADD CONSTRAINT club_rating_notifications_club_rating_player_id_fkey FOREIGN KEY (club_rating_player_id) REFERENCES pbk_poulsbo_rating.club_rating_players(id) ON DELETE RESTRICT;

ALTER TABLE pbk_poulsbo_rating.club_rating_notifications ADD CONSTRAINT club_rating_notifications_session_id_fkey FOREIGN KEY (session_id) REFERENCES pbk_poulsbo_rating.club_rating_sessions(id) ON DELETE RESTRICT;

ALTER TABLE pbk_poulsbo_rating.club_rating_podplay_updates ADD CONSTRAINT club_rating_podplay_updates_club_rating_player_id_fkey FOREIGN KEY (club_rating_player_id) REFERENCES pbk_poulsbo_rating.club_rating_players(id) ON DELETE RESTRICT;

ALTER TABLE pbk_poulsbo_rating.club_rating_podplay_updates ADD CONSTRAINT club_rating_podplay_updates_session_id_fkey FOREIGN KEY (session_id) REFERENCES pbk_poulsbo_rating.club_rating_sessions(id) ON DELETE RESTRICT;

ALTER TABLE pbk_poulsbo_rating.club_rating_session_history ADD CONSTRAINT club_rating_session_history_club_rating_player_id_fkey FOREIGN KEY (club_rating_player_id) REFERENCES pbk_poulsbo_rating.club_rating_players(id) ON DELETE RESTRICT;

ALTER TABLE pbk_poulsbo_rating.club_rating_session_history ADD CONSTRAINT club_rating_session_history_session_id_fkey FOREIGN KEY (session_id) REFERENCES pbk_poulsbo_rating.club_rating_sessions(id) ON DELETE RESTRICT;

ALTER TABLE pbk_poulsbo_rating.club_rating_session_players ADD CONSTRAINT club_rating_session_players_club_rating_player_id_fkey FOREIGN KEY (club_rating_player_id) REFERENCES pbk_poulsbo_rating.club_rating_players(id) ON DELETE RESTRICT;

ALTER TABLE pbk_poulsbo_rating.club_rating_session_players ADD CONSTRAINT club_rating_session_players_session_id_fkey FOREIGN KEY (session_id) REFERENCES pbk_poulsbo_rating.club_rating_sessions(id) ON DELETE RESTRICT;

ALTER TABLE pbk_poulsbo_rating.club_rating_transition_renewals ADD CONSTRAINT club_rating_transition_renewals_club_rating_player_id_fkey FOREIGN KEY (club_rating_player_id) REFERENCES pbk_poulsbo_rating.club_rating_players(id);

ALTER TABLE pbk_poulsbo_rating.club_rating_transition_renewals ADD CONSTRAINT club_rating_transition_renewals_session_id_fkey FOREIGN KEY (session_id) REFERENCES pbk_poulsbo_rating.club_rating_sessions(id);

CREATE INDEX club_rating_announcement_emails_queue_idx ON pbk_poulsbo_rating.club_rating_announcement_emails USING btree (campaign_key, delivery_status, created_at);

CREATE INDEX club_rating_games_session_id_idx ON pbk_poulsbo_rating.club_rating_games USING btree (session_id);

CREATE INDEX club_rating_games_video_id_idx ON pbk_poulsbo_rating.club_rating_games USING btree (video_id);

CREATE INDEX idx_club_rating_games_date ON pbk_poulsbo_rating.club_rating_games USING btree (session_date);

CREATE INDEX idx_club_rating_games_player ON pbk_poulsbo_rating.club_rating_games USING btree (club_rating_player_id);

CREATE UNIQUE INDEX club_rating_games_session_game_player_unique ON pbk_poulsbo_rating.club_rating_games USING btree (session_id, game_number, club_rating_player_id) WHERE ((session_id IS NOT NULL) AND (game_number IS NOT NULL));

CREATE UNIQUE INDEX club_rating_games_video_player_unique ON pbk_poulsbo_rating.club_rating_games USING btree (video_id, club_rating_player_id) WHERE (video_id IS NOT NULL);

CREATE UNIQUE INDEX club_rating_historical_baseline_player_id_idx ON pbk_poulsbo_rating.club_rating_historical_baseline USING btree (club_rating_player_id);

CREATE INDEX idx_club_rating_history_player_date ON pbk_poulsbo_rating.club_rating_history USING btree (club_rating_player_id, rating_date DESC);

CREATE INDEX club_rating_notifications_automatic_renewal_queue ON pbk_poulsbo_rating.club_rating_notifications USING btree (created_at) WHERE ((delivery_status = 'pending'::text) AND automatic_renewal_delivery);

CREATE INDEX idx_club_rating_notifications_delivery ON pbk_poulsbo_rating.club_rating_notifications USING btree (delivery_status, created_at);

CREATE UNIQUE INDEX club_rating_players_email_unique ON pbk_poulsbo_rating.club_rating_players USING btree (lower(TRIM(BOTH FROM email))) WHERE ((email IS NOT NULL) AND (TRIM(BOTH FROM email) <> ''::text));

CREATE UNIQUE INDEX club_rating_podplay_one_pending_action ON pbk_poulsbo_rating.club_rating_podplay_updates USING btree (club_rating_player_id, action_type) WHERE (status = 'pending'::text);

CREATE INDEX idx_club_rating_score_corrections_session ON pbk_poulsbo_rating.club_rating_score_corrections USING btree (session_id);

CREATE INDEX idx_club_rating_score_corrections_video ON pbk_poulsbo_rating.club_rating_score_corrections USING btree (video_id);

CREATE INDEX club_rating_session_history_player_date_idx ON pbk_poulsbo_rating.club_rating_session_history USING btree (club_rating_player_id, session_date DESC);

CREATE INDEX club_rating_session_history_session_idx ON pbk_poulsbo_rating.club_rating_session_history USING btree (session_id);

CREATE INDEX idx_club_rating_session_players_player ON pbk_poulsbo_rating.club_rating_session_players USING btree (club_rating_player_id);

CREATE INDEX idx_club_rating_sessions_date ON pbk_poulsbo_rating.club_rating_sessions USING btree (session_date DESC);

CREATE VIEW pbk_poulsbo_rating.club_rating_player_progress WITH (security_invoker = true) AS
 SELECT p.id AS player_id,
    p.full_name,
    p.club_rating,
    p.rating_status,
    p.games_needed,
    count(g.id)::integer AS games_completed,
    GREATEST(COALESCE(p.games_needed, 12), 0) AS games_remaining
   FROM pbk_poulsbo_rating.club_rating_players p
     LEFT JOIN pbk_poulsbo_rating.club_rating_games g ON g.club_rating_player_id = p.id AND g.video_id IS NOT NULL AND (g.game_data ->> 'source'::text) = 'pb_vision'::text
  GROUP BY p.id, p.full_name, p.club_rating, p.rating_status, p.games_needed;

CREATE OR REPLACE FUNCTION pbk_poulsbo_rating.advance_club_rating_renewal(p_player_id uuid, p_session_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_deadline date;
BEGIN
  UPDATE pbk_poulsbo_rating.club_rating_players p
  SET period_start = eligible.session_date,
      period_deadline = (eligible.session_date + INTERVAL '3 months')::date,
      updated_at = now()
  FROM pbk_poulsbo_rating.eligible_club_rating_renewal_dates(p_player_id) eligible
  WHERE p.id = p_player_id AND eligible.session_id = p_session_id
    AND p.rating_status = 'qualified'
    AND eligible.session_date >= p.qualification_date
    AND (p.period_start IS NULL OR eligible.session_date > p.period_start)
    AND (p.period_deadline IS NULL OR
         (eligible.session_date + INTERVAL '3 months')::date >= p.period_deadline)
  RETURNING p.period_deadline INTO v_deadline;

  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM pbk_poulsbo_rating.refresh_pending_club_rating_deadline(p_player_id, v_deadline);
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION pbk_poulsbo_rating.calculate_club_rating_counters(p_player_id uuid)
 RETURNS TABLE(total_games integer, games_this_period integer, games_needed integer, rating_status text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'pbk_poulsbo_rating'
AS $function$
WITH player_info AS (
  SELECT
    p.id,
    p.rating_status,
    p.period_start,
    p.requalification_started_at,
    COALESCE(b.historical_total_games, 0) AS baseline_total,
    COALESCE(b.historical_period_games, 0) AS baseline_period
  FROM pbk_poulsbo_rating.club_rating_players p
  LEFT JOIN pbk_poulsbo_rating.club_rating_historical_baseline b
    ON b.club_rating_player_id = p.id
  WHERE p.id = p_player_id
),
valid_games AS (
  SELECT
    g.session_id,
    s.session_date
  FROM pbk_poulsbo_rating.club_rating_games g
  JOIN pbk_poulsbo_rating.club_rating_sessions s
    ON s.id = g.session_id
  WHERE g.club_rating_player_id = p_player_id
    AND s.status = 'completed'
    AND g.video_id IS NOT NULL
    AND g.game_data->>'source' = 'pb_vision'
    AND g.rating_after IS NOT NULL

),
session_counts AS (
  SELECT
    vg.session_id,
    COUNT(*)::integer AS game_count
  FROM valid_games vg
  GROUP BY vg.session_id
),
game_totals AS (
  SELECT
    COUNT(*)::integer AS new_total,
    COUNT(*) FILTER (
      WHERE vg.session_date > p.period_start
    )::integer AS new_period,
    COUNT(*) FILTER (
      WHERE p.requalification_started_at IS NOT NULL
        AND vg.session_date >
          p.requalification_started_at::date
    )::integer AS requalification_games
  FROM player_info p
  LEFT JOIN valid_games vg ON TRUE
  GROUP BY p.period_start, p.requalification_started_at
),
requalification_sessions AS (
  SELECT
    COUNT(*)::integer AS completed_sessions
  FROM session_counts sc
  JOIN pbk_poulsbo_rating.club_rating_sessions s
    ON s.id = sc.session_id
  CROSS JOIN player_info p
  WHERE sc.game_count >= 6
    AND p.requalification_started_at IS NOT NULL
    AND s.session_date >
      p.requalification_started_at::date
)
SELECT
  (p.baseline_total + gt.new_total)::integer,

  CASE
    WHEN p.rating_status = 'requalification_required'
      THEN gt.requalification_games
    WHEN p.rating_status = 'qualified'
      THEN (p.baseline_period + gt.new_period)::integer
    ELSE (p.baseline_period + gt.new_total)::integer
  END,

  CASE
    WHEN p.rating_status = 'requalification_required'
      THEN 6 * (
        2 - LEAST(2, rs.completed_sessions)
      )
    WHEN p.rating_status = 'qualified'
      THEN GREATEST(
        0,
        6 - (p.baseline_period + gt.new_period)
      )::integer
    ELSE
      6 * (
        2 - LEAST(
          2,
          (
            SELECT COUNT(*)::integer
            FROM session_counts
            WHERE game_count >= 6
          )
        )
      )
  END,

  p.rating_status
FROM player_info p
CROSS JOIN game_totals gt
CROSS JOIN requalification_sessions rs;
$function$;

CREATE OR REPLACE FUNCTION pbk_poulsbo_rating.calculate_club_rating_rolling(p_player_id uuid)
 RETURNS TABLE(qualifying_sessions integer, latest_session_date date, rolling_rating numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with native_scores as (
    select s.id::text as session_key, s.session_date, s.created_at as session_created_at,
      g.rating_after as score, g.game_number as game_order, g.created_at as score_created_at, g.id::text as score_key
    from pbk_poulsbo_rating.club_rating_games g
    join pbk_poulsbo_rating.club_rating_sessions s on s.id = g.session_id
    where g.club_rating_player_id = p_player_id and s.status = 'completed'
      and g.video_id is not null and g.game_data->>'source' = 'pb_vision'
      and g.rating_after between 0 and 8

  ), scored_games as (
    select * from native_scores
    union all
    select l.source_session_id, l.session_date, null::timestamptz, g.score, g.ordinal::integer, null::timestamptz, l.source_record_id
    from pbk_poulsbo_rating.club_rating_legacy_scores l
    cross join lateral unnest(l.scores) with ordinality as g(score, ordinal)
    where l.club_rating_player_id = p_player_id
  ), ranked as (
    select g.*, row_number() over (
      partition by g.session_key
      order by g.score desc, g.game_order desc nulls last, g.score_created_at desc nulls last, g.score_key desc
    ) as session_score_rank
    from scored_games g
    join pbk_poulsbo_rating.club_rating_players p on p.id = p_player_id
    where p.rating_status <> 'requalification_required'
      or (p.requalification_started_at is not null and g.session_date > p.requalification_started_at::date)
  ), eligible as (
    -- The six scored slots per session policy still applies when extra games were played.
    select * from ranked where session_score_rank <= 6
  ), qualifying as (
    select session_key, session_date
    from eligible
    group by session_key, session_date
    having count(*) = 6
  ), eligibility as (
    select least(count(*), 2)::integer as qualifying_count, max(session_date) as most_recent
    from qualifying
  ), last_twelve as (
    select score
    from eligible
    order by session_date desc, session_created_at desc nulls last, session_key desc,
      game_order desc nulls last, score_created_at desc nulls last, score_key desc
    limit 12
  )
  select e.qualifying_count, e.most_recent,
    case when e.qualifying_count = 2 then (select round(avg(score), 3) from last_twelve) end
  from eligibility e;
$function$;

CREATE OR REPLACE FUNCTION pbk_poulsbo_rating.calculate_club_rating_session_average(p_session_id uuid, p_player_id uuid)
 RETURNS numeric
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  WITH top_games AS (
    SELECT g.rating_after
    FROM pbk_poulsbo_rating.club_rating_games g
    WHERE g.session_id = p_session_id
      AND g.club_rating_player_id = p_player_id
      AND g.video_id IS NOT NULL
      AND g.game_data->>'source' = 'pb_vision'
      AND g.rating_after IS NOT NULL
    ORDER BY g.rating_after DESC, g.id
    LIMIT 6
  )
  SELECT CASE
    WHEN COUNT(*) = 6
    THEN ROUND(AVG(rating_after), 3)
    ELSE NULL
  END
  FROM top_games;
$function$;

CREATE OR REPLACE FUNCTION pbk_poulsbo_rating.calculate_club_rating_transition(p_player_id uuid, p_session_id uuid)
 RETURNS TABLE(historical_rating numeric, pb_vision_rating numeric, blended_rating numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'pbk_poulsbo_rating'
AS $function$
WITH historical AS (
  SELECT
    b.historical_club_rating AS rating
  FROM pbk_poulsbo_rating.club_rating_historical_baseline b
  WHERE b.club_rating_player_id = p_player_id
    AND b.historical_rating_status = 'qualified'
    AND b.historical_club_rating IS NOT NULL
),
ranked_games AS (
  SELECT
    g.rating_after,
    ROW_NUMBER() OVER (
      ORDER BY g.rating_after DESC, g.id
    ) AS game_rank
  FROM pbk_poulsbo_rating.club_rating_games g
  JOIN pbk_poulsbo_rating.club_rating_sessions s
    ON s.id = g.session_id
  WHERE g.club_rating_player_id = p_player_id
    AND g.session_id = p_session_id
    AND g.video_id IS NOT NULL
    AND g.game_data->>'source' = 'pb_vision'
    AND g.rating_after IS NOT NULL
    AND s.status = 'completed'
),
session_rating AS (
  SELECT
    ROUND(AVG(rating_after), 3) AS rating
  FROM ranked_games
  WHERE game_rank <= 6
  HAVING COUNT(*) = 6
)
SELECT
  h.rating,
  sr.rating,
  ROUND(
    (h.rating * 0.60) +
    (sr.rating * 0.40),
    3
  )
FROM historical h
CROSS JOIN session_rating sr
WHERE NOT EXISTS (
  SELECT 1
  FROM pbk_poulsbo_rating.club_rating_transition_renewals t
  WHERE t.club_rating_player_id = p_player_id
);
$function$;

CREATE OR REPLACE FUNCTION pbk_poulsbo_rating.claim_club_rating_notification(p_notification_id uuid)
 RETURNS SETOF pbk_poulsbo_rating.club_rating_notifications
 LANGUAGE plpgsql
 SET search_path TO 'pbk_poulsbo_rating'
AS $function$
BEGIN
  RETURN QUERY
  UPDATE pbk_poulsbo_rating.club_rating_notifications
  SET
    delivery_status = 'sending',
    attempts = attempts + 1,
    last_error = NULL
  WHERE id = p_notification_id
    AND delivery_status = 'pending'
  RETURNING *;
END;
$function$;

CREATE OR REPLACE FUNCTION pbk_poulsbo_rating.classify_club_rating_session(p_player_id uuid, p_session_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pbk_poulsbo_rating'
AS $function$
DECLARE
  v_rating numeric;
  v_deadline date;
  v_session_date date;
  v_override text;
BEGIN
  SELECT club_rating, period_deadline
  INTO v_rating, v_deadline
  FROM pbk_poulsbo_rating.club_rating_players
  WHERE id = p_player_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Club Rating player not found';
  END IF;

  SELECT s.session_date, sp.rating_session_override
  INTO v_session_date, v_override
  FROM pbk_poulsbo_rating.club_rating_sessions s
  JOIN pbk_poulsbo_rating.club_rating_session_players sp
    ON sp.session_id = s.id
  WHERE s.id = p_session_id
    AND sp.club_rating_player_id = p_player_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Player is not registered in this session';
  END IF;

  -- Initial qualification cannot be overridden.
  IF v_rating IS NULL THEN
    RETURN 'initial_qualification';
  END IF;

  -- Apply staff override when present.
  IF v_override IS NOT NULL THEN
    RETURN v_override;
  END IF;

  -- Missing deadline requires staff review.
  IF v_deadline IS NULL THEN
    RAISE EXCEPTION
      'Qualified player has no renewal deadline';
  END IF;

  -- Renewal is due on or after the deadline.
  IF v_session_date >= v_deadline THEN
    RETURN 'mandatory_renewal';
  END IF;

  RETURN 'optional_improvement';
END;
$function$;

CREATE OR REPLACE FUNCTION pbk_poulsbo_rating.complete_club_rating_session(p_session_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pbk_poulsbo_rating'
AS $function$
DECLARE
  v_session pbk_poulsbo_rating.club_rating_sessions%ROWTYPE;
  v_player record;
  v_rating record;
  v_games integer;
  v_sessions integer;
  v_published integer := 0;
  v_player_emails integer := 0;
  v_staff_emails integer := 0;
  v_missing_emails integer := 0;
  v_valid_email boolean;
  v_subject text;
  v_body text;
  v_current_rating numeric;
  v_action text;
  v_rolling numeric;
  v_renewal_advanced boolean;
  v_classification text;
  v_new_rating numeric;
  v_previous_rating numeric;
  v_result jsonb;
  v_transition record;
BEGIN
  -- Lock the session to prevent concurrent completion.
  SELECT *
  INTO v_session
  FROM pbk_poulsbo_rating.club_rating_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Session not found';
  END IF;

  IF v_session.status NOT IN (
    'scheduled', 'in_progress'
  ) THEN
    RAISE EXCEPTION
      'Session cannot be completed from status %',
      v_session.status;
  END IF;

  -- Require at least one attended player.
  IF NOT EXISTS (
    SELECT 1
    FROM pbk_poulsbo_rating.club_rating_session_players
    WHERE session_id = p_session_id
      AND attendance_status = 'attended'
  ) THEN
    RAISE EXCEPTION
      'No attended players in this session';
  END IF;

  -- Require recorded scores.
  IF NOT EXISTS (
    SELECT 1
    FROM pbk_poulsbo_rating.club_rating_games
    WHERE session_id = p_session_id
  ) THEN
    RAISE EXCEPTION
      'Session has no recorded games';
  END IF;

  -- Validate every recorded score.
  IF EXISTS (
    SELECT 1
    FROM pbk_poulsbo_rating.club_rating_games g
    LEFT JOIN pbk_poulsbo_rating.club_rating_session_players sp
      ON sp.session_id = g.session_id
     AND sp.club_rating_player_id =
         g.club_rating_player_id
    WHERE g.session_id = p_session_id
      AND (
        g.video_id IS NULL
        OR g.game_data->>'source' IS DISTINCT FROM
           'pb_vision'
        OR g.rating_after IS NULL
        OR g.rating_after < 0
        OR g.rating_after > 8
        OR g.session_date <> v_session.session_date
        OR sp.attendance_status IS DISTINCT FROM
           'attended'
      )
  ) THEN
    RAISE EXCEPTION
      'Session contains invalid PB Vision scores';
  END IF;


  -- Identify games by session and game number.
  -- The same players may participate in multiple games.
  IF EXISTS (
    SELECT 1
    FROM pbk_poulsbo_rating.club_rating_games
    WHERE session_id = p_session_id
      AND (
        game_number IS NULL
        OR game_number < 1
      )
  ) THEN
    RAISE EXCEPTION
      'Every score must have a valid game number';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pbk_poulsbo_rating.club_rating_games
    WHERE session_id = p_session_id
    GROUP BY game_number
    HAVING COUNT(*) <> 4
       OR COUNT(DISTINCT club_rating_player_id) <> 4
       OR COUNT(DISTINCT video_id) <> 1
  ) THEN
    RAISE EXCEPTION
      'Every game must contain four distinct players and one recording';
  END IF;

  -- Completion and all following database writes
  -- occur in the same transaction.
  UPDATE pbk_poulsbo_rating.club_rating_sessions
  SET
    status = 'completed',
    updated_at = NOW()
  WHERE id = p_session_id;

  -- Serialize changes from different sessions that share players.
  PERFORM p.id
  FROM pbk_poulsbo_rating.club_rating_players p
  JOIN pbk_poulsbo_rating.club_rating_session_players sp ON sp.club_rating_player_id = p.id
  WHERE sp.session_id = p_session_id AND sp.attendance_status = 'attended'
  ORDER BY p.id
  FOR UPDATE OF p;

  -- Process each attended player.
  FOR v_player IN
    SELECT
      p.id,
      p.full_name,
      p.email,
      p.club_rating,
      p.rating_status,
      p.qualification_date,
      p.period_deadline,
      COUNT(g.id)::integer AS game_count
    FROM pbk_poulsbo_rating.club_rating_session_players sp
    JOIN pbk_poulsbo_rating.club_rating_players p
      ON p.id = sp.club_rating_player_id
    LEFT JOIN pbk_poulsbo_rating.club_rating_games g
      ON g.session_id = sp.session_id
     AND g.club_rating_player_id = p.id
    WHERE sp.session_id = p_session_id
      AND sp.attendance_status = 'attended'
    GROUP BY
      p.id,
      p.full_name,
      p.email,
      p.club_rating,
      p.rating_status,
      p.qualification_date,
      p.period_deadline
    ORDER BY p.id
  LOOP
    v_games := v_player.game_count;
    v_action := 'none';
    v_classification := NULL;
    v_renewal_advanced := false;

    -- Count qualifying sessions after this
    -- session has been marked completed.
    SELECT r.qualifying_sessions
    INTO v_sessions
    FROM pbk_poulsbo_rating.calculate_club_rating_rolling(
      v_player.id
    ) r;

    
v_valid_email :=
      v_player.email IS NOT NULL
      AND TRIM(v_player.email) ~*
        '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$';


    -- Missing email: alert staff, but do not
    -- prevent session completion.
    IF NOT v_valid_email THEN
      v_missing_emails := v_missing_emails + 1;

      INSERT INTO pbk_poulsbo_rating.club_rating_notifications (
        session_id,
        club_rating_player_id,
        notification_type,
        recipient_email,
        subject,
        message_body
      )
      VALUES (
        p_session_id,
        v_player.id,
        'missing_email',
        'club-rating-staff@example.invalid',
        'Club Rating: Missing Player Email',
        format(
          'Player: %s%sSession: %s%sGames recorded: %s%s%sPlease add or correct this player''s email address in the Club Rating system.',
          v_player.full_name,
          E'\\\\n',
          COALESCE(
            v_session.session_name,
            v_session.session_date::text
          ),
          E'\\\\n',
          v_games,
          E'\\\\n',
          E'\\\\n'
        )
      )
      ON CONFLICT (
        session_id,
        club_rating_player_id,
        notification_type
      ) DO NOTHING;

      v_staff_emails := v_staff_emails + 1;
    END IF;

    -- Initial qualification only.
    -- Existing official ratings remain unchanged.
    IF v_player.rating_status = 'provisional'
       AND v_games >= 6
       AND v_sessions = 2 THEN

      SELECT *
      INTO v_rating
      FROM pbk_poulsbo_rating.publish_initial_club_rating(
        v_player.id
      );

      v_published := v_published + 1;
      v_action := 'initial_qualification';

      INSERT INTO pbk_poulsbo_rating.club_rating_podplay_updates (
        club_rating_player_id,
        session_id,
        rating,
        player_email_missing,
        staff_notes
      )
      VALUES (
        v_player.id,
        p_session_id,
        v_rating.published_rating,
        NOT v_valid_email,
        'Initial Club Rating qualification'
      )
      ON CONFLICT (
        session_id,
        club_rating_player_id
      ) DO NOTHING;

      -- Notify staff to update PodPlay.
      INSERT INTO pbk_poulsbo_rating.club_rating_notifications (
        session_id,
        club_rating_player_id,
        notification_type,
        recipient_email,
        subject,
        message_body
      )
      VALUES (
        p_session_id,
        v_player.id,
        'podplay_update',
        'club-rating-staff@example.invalid',
        'PodPlay Update Required: ' ||
          v_player.full_name,
        format(
          'New PBK Club Rating qualification%s%s%sOfficial rating: %s%sQualification date: %s%sRenewal deadline: %s%s%sPlease update this player''s rating in PodPlay and mark the update complete in the Club Rating dashboard.%sPlayer email missing: %s',
          E'\\\\n',
          v_player.full_name,
          E'\\\\n',
          v_rating.published_rating,
          E'\\\\n',
          v_rating.qualification_date,
          E'\\\\n',
          v_rating.renewal_deadline,
          E'\\\\n',
          E'\\\\n',
          E'\\\\n',
          CASE
            WHEN v_valid_email THEN 'No'
            ELSE 'Yes'
          END
        )
      )
      ON CONFLICT (
        session_id,
        club_rating_player_id,
        notification_type
      ) DO NOTHING;

      v_staff_emails := v_staff_emails + 1;

      IF v_valid_email AND NOT COALESCE((SELECT email_opted_out FROM pbk_poulsbo_rating.club_rating_players WHERE id = v_player.id), true) THEN
        v_subject :=
          'Your Official PBK Club Rating Is Ready';

        v_body := format(
          'Hi %s,%s%sCongratulations! You have completed your PBK Club Rating qualification.%s%sYour official Club Rating: %s%sQualification date: %s%sNext mandatory renewal: %s%s%sEvery completed Club Rating session with at least six eligible PB Vision games starts a new three-calendar-month renewal period. Optional sessions can increase your official rating but will not lower it. Mandatory renewal results may increase or decrease your rating.%s%sYour PBK Club Rating is used for our club''s open play programs. Tournaments and other competitive events continue to use DUPR or other rating systems according to their rules.%s%sSee you on the courts!%sPickleball Kingdom Poulsbo',
          split_part(v_player.full_name, ' ', 1),
          E'\\\\n', E'\\\\n',
          E'\\\\n', E'\\\\n',
          v_rating.published_rating,
          E'\\\\n',
          v_rating.qualification_date,
          E'\\\\n',
          v_rating.renewal_deadline,
          E'\\\\n', E'\\\\n',
          E'\\\\n', E'\\\\n',
          E'\\\\n', E'\\\\n',
          E'\\\\n'
        );

        INSERT INTO pbk_poulsbo_rating.club_rating_notifications (
          session_id,
          club_rating_player_id,
          notification_type,
          recipient_email,
          subject,
          message_body
        )
        VALUES (
          p_session_id,
          v_player.id,
          'initial_qualification',
          TRIM(v_player.email),
          v_subject,
          v_body
        )
        ON CONFLICT (
          session_id,
          club_rating_player_id,
          notification_type
        ) DO NOTHING;

        v_player_emails := v_player_emails + 1;
      END IF;

    -- Provisional players: send progress.
    ELSIF v_player.rating_status = 'provisional'
      AND v_valid_email
      AND NOT COALESCE((SELECT email_opted_out FROM pbk_poulsbo_rating.club_rating_players WHERE id = v_player.id), true) THEN

      v_subject :=
        'Your PBK Club Rating Progress';

      IF v_games >= 6 AND v_sessions = 1 THEN
        v_body := format(
          'Hi %s,%s%sYou have completed your first qualifying Club Rating session!%s%sYou have completed 1 of 2 required qualifying sessions. You need one more session with at least 6 PB Vision games to establish your official rating.%s%sYour PBK Club Rating will be used for club open plays. Tournaments and other competitive events continue to use DUPR or other rating systems as required.%s%sSee you on the courts!%sPickleball Kingdom Poulsbo',
          split_part(v_player.full_name, ' ', 1),
          E'\\\\n', E'\\\\n',
          E'\\\\n', E'\\\\n',
          E'\\\\n', E'\\\\n',
          E'\\\\n', E'\\\\n',
          E'\\\\n'
        );
      ELSE
        v_body := format(
          'Hi %s,%s%sThank you for participating in your Club Rating session.%s%sGames recorded this session: %s%sQualifying sessions completed: %s of 2%s%sA qualifying session requires at least 6 PB Vision games played within that same session. Games from separate incomplete sessions cannot be combined.%s%sPlease register for another Club Rating session to continue your qualification.%s%sYour PBK Club Rating is for club open plays. Tournaments and other competitive events use DUPR or other rating systems according to their rules.%s%sPickleball Kingdom Poulsbo',
          split_part(v_player.full_name, ' ', 1),
          E'\\\\n', E'\\\\n',
          E'\\\\n', E'\\\\n',
          v_games,
          E'\\\\n',
          COALESCE(v_sessions, 0),
          E'\\\\n', E'\\\\n',
          E'\\\\n', E'\\\\n',
          E'\\\\n', E'\\\\n',
          E'\\\\n', E'\\\\n'
        );
      END IF;

      INSERT INTO pbk_poulsbo_rating.club_rating_notifications (
        session_id,
        club_rating_player_id,
        notification_type,
        recipient_email,
        subject,
        message_body
      )
      VALUES (
        p_session_id,
        v_player.id,
        'first_session',
        TRIM(v_player.email),
        v_subject,
        v_body
      )
      ON CONFLICT (
        session_id,
        club_rating_player_id,
        notification_type
      ) DO NOTHING;

      v_player_emails := v_player_emails + 1;

    -- Already-qualified players: optional improvement or renewal.
    ELSIF v_player.rating_status = 'qualified'
      AND EXISTS (
        SELECT 1 FROM pbk_poulsbo_rating.eligible_club_rating_renewal_dates(v_player.id) eligible
        WHERE eligible.session_id = p_session_id
      ) THEN

      -- Resolve staff overrides and due status against the previous deadline.
      v_classification := pbk_poulsbo_rating.classify_club_rating_session(v_player.id, p_session_id);
      v_renewal_advanced := pbk_poulsbo_rating.advance_club_rating_renewal(v_player.id, p_session_id);

      SELECT r.rolling_rating
      INTO v_rolling
      FROM pbk_poulsbo_rating.calculate_club_rating_rolling(v_player.id) r;


      -- Retain the migration blend as a fallback when verified game history cannot provide 12 scores.
      IF v_rolling IS NULL
         AND v_classification = 'mandatory_renewal'
         AND NOT EXISTS (
           SELECT 1
           FROM pbk_poulsbo_rating.club_rating_transition_renewals t
           WHERE t.club_rating_player_id = v_player.id
         )

         AND NOT EXISTS (
           SELECT 1
           FROM pbk_poulsbo_rating.club_rating_history h
           WHERE h.club_rating_player_id = v_player.id
             AND h.reason = 'requalification'
         )
      THEN
        SELECT *
        INTO v_transition
        FROM pbk_poulsbo_rating.calculate_club_rating_transition(
          v_player.id, p_session_id
        );

        IF FOUND THEN
          v_previous_rating := v_player.club_rating;
          v_new_rating := v_transition.blended_rating;
          v_action := 'historical_transition';

          INSERT INTO pbk_poulsbo_rating.club_rating_transition_renewals (
            club_rating_player_id,
            session_id,
            historical_rating,
            pb_vision_rating,
            blended_rating
          )
          VALUES (
            v_player.id,
            p_session_id,
            v_transition.historical_rating,
            v_transition.pb_vision_rating,
            v_new_rating
          );

          UPDATE pbk_poulsbo_rating.club_rating_players
          SET club_rating = v_new_rating,
              updated_at = now()
          WHERE id = v_player.id;

          INSERT INTO pbk_poulsbo_rating.club_rating_history (
            club_rating_player_id,
            source_record_id,
            rating_date,
            previous_rating,
            new_rating,
            rating_change,
            reason,
            notes,
            source_data
          )
          VALUES (
            v_player.id,
            'club-rating-session:' || p_session_id::text,
            v_session.session_date,
            v_previous_rating,
            v_new_rating,
            v_new_rating - v_previous_rating,
            'historical_transition',
            'First renewal after historical import: 60/40 blend',
            jsonb_build_object(
              'session_id', p_session_id,
              'historical_rating', v_transition.historical_rating,
              'pb_vision_rating', v_transition.pb_vision_rating,
              'historical_weight', 0.60,
              'pb_vision_weight', 0.40
            )
          );

          v_published := v_published + 1;

          IF v_new_rating IS DISTINCT FROM v_previous_rating THEN
            INSERT INTO pbk_poulsbo_rating.club_rating_podplay_updates (
              club_rating_player_id,
              session_id,
              rating,
              player_email_missing,
              staff_notes
            )
            VALUES (
              v_player.id,
              p_session_id,
              v_new_rating,
              NOT v_valid_email,
              'Historical transition: 60/40 blend'
            )
            ON CONFLICT (
              session_id, club_rating_player_id
            ) DO NOTHING;

            INSERT INTO pbk_poulsbo_rating.club_rating_notifications (
              session_id,
              club_rating_player_id,
              notification_type,
              recipient_email,
              subject,
              message_body
            )
            VALUES (
              p_session_id,
              v_player.id,
              'podplay_update',
              'club-rating-staff@example.invalid',
              'PodPlay Update Required: ' || v_player.full_name,
              format(
                'Player: %s. Action: Historical 60/40 renewal. Old rating: %s. New rating: %s. Please update PodPlay.',
                v_player.full_name,
                v_previous_rating,
                v_new_rating
              )
            )
            ON CONFLICT (
              session_id,
              club_rating_player_id,
              notification_type
            ) DO NOTHING;

            v_staff_emails := v_staff_emails + 1;
          END IF;
        END IF;
      END IF;

      -- A qualified player may have an imported official rating
      -- without two completed qualifying PB Vision sessions.
      -- Preserve their rating when rolling data is unavailable.
      IF v_rolling IS NOT NULL
         AND v_action = 'none' THEN

        v_action := v_classification;
        v_previous_rating := v_player.club_rating;

        IF v_action = 'optional_improvement' THEN
          v_new_rating := GREATEST(v_previous_rating, v_rolling);
        ELSIF v_action = 'mandatory_renewal' THEN
          v_new_rating := v_rolling;
        ELSE
          RAISE EXCEPTION 'Unexpected rating action: %', v_action;
        END IF;

        IF v_action = 'mandatory_renewal' OR v_new_rating > v_previous_rating THEN
          UPDATE pbk_poulsbo_rating.club_rating_players
          SET club_rating = v_new_rating,
              updated_at = now()
          WHERE id = v_player.id;

          v_published := v_published + 1;

          INSERT INTO pbk_poulsbo_rating.club_rating_history (
            club_rating_player_id, source_record_id, rating_date,
            previous_rating, new_rating, rating_change, reason, notes,
            source_data
          ) VALUES (
            v_player.id,
            'club-rating-session:' || p_session_id::text,
            v_session.session_date,
            v_previous_rating, v_new_rating,
            v_new_rating - v_previous_rating,
            v_action,
            'Official rating update from qualifying Club Rating session',
            jsonb_build_object('session_id', p_session_id,
                               'rolling_rating', v_rolling)
          );

          IF v_new_rating IS DISTINCT FROM v_previous_rating THEN
            INSERT INTO pbk_poulsbo_rating.club_rating_podplay_updates (
              club_rating_player_id, session_id, rating,
              player_email_missing, staff_notes
            ) VALUES (
              v_player.id, p_session_id, v_new_rating,
              NOT v_valid_email, v_action
            ) ON CONFLICT (session_id, club_rating_player_id) DO NOTHING;

            INSERT INTO pbk_poulsbo_rating.club_rating_notifications (
              session_id, club_rating_player_id, notification_type,
              recipient_email, subject, message_body
            ) VALUES (
              p_session_id, v_player.id, 'podplay_update',
              'club-rating-staff@example.invalid',
              'PodPlay Update Required: ' || v_player.full_name,
              format('Player: %s\\nAction: %s\\nOld rating: %s\\nNew rating: %s\\nPlease update PodPlay.',
                     v_player.full_name, v_action,
                     v_previous_rating, v_new_rating)
            ) ON CONFLICT (session_id, club_rating_player_id,
                           notification_type) DO NOTHING;
            v_staff_emails := v_staff_emails + 1;
          END IF;
        END IF;
      END IF; -- v_rolling IS NOT NULL
    END IF;


    -- Manual-reset requalification:
    -- Publish only after two new qualifying sessions.
    IF v_player.rating_status = 'requalification_required'
       AND v_games >= 6
       AND v_sessions = 2
    THEN
      PERFORM pbk_poulsbo_rating.publish_club_rating_requalification(
        v_player.id
      );

      v_action := 'requalification';
      v_published := v_published + 1;
    END IF;

    -- Read the updated rating before queueing the session result and saving history.
    -- This remains inside the session completion transaction.
    SELECT p.club_rating
    INTO v_current_rating
    FROM pbk_poulsbo_rating.club_rating_players p
    WHERE p.id = v_player.id;

    IF v_action = 'requalification' THEN
      PERFORM pbk_poulsbo_rating.refresh_pending_club_rating_deadline(v_player.id, (
        SELECT period_deadline FROM pbk_poulsbo_rating.club_rating_players WHERE id = v_player.id
      ));
      v_player_emails := v_player_emails + pbk_poulsbo_rating.queue_club_rating_renewal_result(
        p_session_id, v_player.id, 'renewal_extended', v_player.club_rating
      );
    ELSIF v_classification IS NOT NULL AND
       (v_renewal_advanced OR v_current_rating IS DISTINCT FROM v_player.club_rating
        OR v_action IN ('historical_transition', 'mandatory_renewal')) THEN
      v_player_emails := v_player_emails + pbk_poulsbo_rating.queue_club_rating_renewal_result(
        p_session_id, v_player.id,
        CASE WHEN v_action IN ('historical_transition', 'mandatory_renewal') THEN v_action
             WHEN v_current_rating IS DISTINCT FROM v_player.club_rating THEN 'optional_improvement'
             ELSE 'renewal_extended' END,
        v_player.club_rating
      );
    END IF;

    PERFORM pbk_poulsbo_rating.save_club_rating_session_history(
      p_session_id,
      v_player.id,
      v_player.club_rating,
      v_current_rating,
      v_action
    );

    -- Synchronize stored game counters in the same transaction.
    PERFORM pbk_poulsbo_rating.sync_club_rating_counters(v_player.id);
  END LOOP;

  v_result := jsonb_build_object(
    'success', true,
    'session_id', p_session_id,
    'status', 'completed',
    'ratings_published', v_published,
    'player_notifications_queued', v_player_emails,
    'staff_notifications_queued', v_staff_emails,
    'players_missing_email', v_missing_emails
  );

  RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION pbk_poulsbo_rating.correct_club_rating_video_completed(p_session_id uuid, p_video_id uuid, p_scores jsonb, p_reason text, p_staff_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_session pbk_poulsbo_rating.club_rating_sessions%ROWTYPE;
  v_game record;
  v_score jsonb;
  v_player record;
  v_snapshot record;
  v_transition record;

  v_new_score numeric;
  v_rolling numeric;
  v_new_official numeric;
  v_previous_official numeric;
  v_session_average numeric;

  v_changed integer := 0;
  v_players_updated integer := 0;
  v_action text;
BEGIN
  -- Staff authorization
  IF p_staff_user_id IS NULL
     OR NOT EXISTS (
       SELECT 1
       FROM public.staff_users
       WHERE user_id = p_staff_user_id
     )
  THEN
    RAISE EXCEPTION 'Staff authorization required';
  END IF;

  IF p_reason IS NULL
     OR char_length(trim(p_reason)) NOT BETWEEN 10 AND 500
  THEN
    RAISE EXCEPTION 'Correction reason must contain 10 to 500 characters';
  END IF;

  IF p_scores IS NULL
     OR jsonb_typeof(p_scores) <> 'array'
     OR jsonb_array_length(p_scores) <> 4
  THEN
    RAISE EXCEPTION 'Exactly four player ratings are required';
  END IF;

  SELECT *
  INTO v_session
  FROM pbk_poulsbo_rating.club_rating_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND OR v_session.status <> 'completed' THEN
    RAISE EXCEPTION 'Session must be completed';
  END IF;

  IF (
    SELECT COUNT(*)
    FROM pbk_poulsbo_rating.club_rating_games
    WHERE session_id = p_session_id
      AND video_id = p_video_id
  ) <> 4 THEN
    RAISE EXCEPTION 'Video must contain exactly four scores';
  END IF;

  IF (
    SELECT COUNT(DISTINCT club_rating_player_id)
    FROM pbk_poulsbo_rating.club_rating_games
    WHERE session_id = p_session_id
      AND video_id = p_video_id
  ) <> 4 THEN
    RAISE EXCEPTION 'Video contains invalid player records';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_scores) AS item
    WHERE item->>'playerId' IS NULL
       OR item->>'rating' IS NULL
       OR jsonb_typeof(item->'rating') <> 'number'
       OR (item->>'rating')::numeric NOT BETWEEN 0 AND 8
  ) THEN
    RAISE EXCEPTION 'Invalid player rating';
  END IF;

  IF (
    SELECT COUNT(DISTINCT item->>'playerId')
    FROM jsonb_array_elements(p_scores) AS item
  ) <> 4 THEN
    RAISE EXCEPTION 'Each player must appear exactly once';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_scores) AS item
    WHERE NOT EXISTS (
      SELECT 1
      FROM pbk_poulsbo_rating.club_rating_games g
      WHERE g.session_id = p_session_id
        AND g.video_id = p_video_id
        AND g.club_rating_player_id::text = item->>'playerId'
    )
  ) THEN
    RAISE EXCEPTION 'Player list must match original video';
  END IF;

  -- A completion or correction for another session can share these players.
  PERFORM p.id
  FROM pbk_poulsbo_rating.club_rating_players p
  WHERE p.id IN (
    SELECT club_rating_player_id
    FROM pbk_poulsbo_rating.club_rating_games
    WHERE session_id = p_session_id AND video_id = p_video_id
  )
  ORDER BY p.id
  FOR UPDATE OF p;

  -- Prevent overwriting ratings from newer sessions.
  IF EXISTS (
    SELECT 1
    FROM pbk_poulsbo_rating.club_rating_games g
    JOIN pbk_poulsbo_rating.club_rating_sessions s
      ON s.id = g.session_id
    WHERE g.club_rating_player_id IN (
      SELECT club_rating_player_id
      FROM pbk_poulsbo_rating.club_rating_games
      WHERE session_id = p_session_id
        AND video_id = p_video_id
    )
      AND s.status = 'completed'
      AND s.id <> p_session_id
      AND (
        s.session_date > v_session.session_date
        OR (
          s.session_date = v_session.session_date
          AND s.id > p_session_id
        )
      )
  ) THEN
    RAISE EXCEPTION
      'A newer completed session exists for an affected player';
  END IF;

  -- Correct game scores and preserve audit history.
  FOR v_game IN
    SELECT *
    FROM pbk_poulsbo_rating.club_rating_games
    WHERE session_id = p_session_id
      AND video_id = p_video_id
    FOR UPDATE
  LOOP
    SELECT item
    INTO v_score
    FROM jsonb_array_elements(p_scores) AS item
    WHERE item->>'playerId' =
      v_game.club_rating_player_id::text;

    v_new_score := (v_score->>'rating')::numeric;

    IF v_game.rating_after IS DISTINCT FROM v_new_score THEN
      INSERT INTO pbk_poulsbo_rating.club_rating_score_corrections (
        session_id,
        video_id,
        game_id,
        club_rating_player_id,
        original_rating,
        corrected_rating,
        correction_reason,
        corrected_by
      )
      VALUES (
        p_session_id,
        p_video_id,
        v_game.id,
        v_game.club_rating_player_id,
        v_game.rating_after,
        v_new_score,
        trim(p_reason),
        p_staff_user_id
      );

      UPDATE pbk_poulsbo_rating.club_rating_games
      SET
        rating_after = v_new_score,
        game_data = jsonb_set(
          COALESCE(game_data, '{}'::jsonb),
          '{game_rating}',
          to_jsonb(v_new_score),
          true
        )
      WHERE id = v_game.id;

      v_changed := v_changed + 1;
    END IF;
  END LOOP;

  -- Recalculate only affected players.
  FOR v_player IN
    SELECT DISTINCT g.club_rating_player_id AS id
    FROM pbk_poulsbo_rating.club_rating_games g
    JOIN pbk_poulsbo_rating.club_rating_score_corrections c
      ON c.game_id = g.id
    WHERE c.session_id = p_session_id
      AND c.video_id = p_video_id
      AND c.corrected_by = p_staff_user_id
      AND c.corrected_at >= transaction_timestamp()
  LOOP
    SELECT *
    INTO v_snapshot
    FROM pbk_poulsbo_rating.club_rating_session_history
    WHERE session_id = p_session_id
      AND club_rating_player_id = v_player.id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Original session history not found';
    END IF;

    IF v_snapshot.rating_action = 'historical_transition' THEN
      -- Historical transitions use this session's top six
      -- PB Vision games, not the two-session rolling rating.
      SELECT pbk_poulsbo_rating.calculate_club_rating_session_average(
        p_session_id,
        v_player.id
      )
      INTO v_rolling;
    ELSE
      SELECT rolling_rating
      INTO v_rolling
      FROM pbk_poulsbo_rating.calculate_club_rating_rolling(v_player.id);
    END IF;

    SELECT club_rating
    INTO v_previous_official
    FROM pbk_poulsbo_rating.club_rating_players
    WHERE id = v_player.id
    FOR UPDATE;

    v_action := v_snapshot.rating_action;
    v_new_official := v_snapshot.official_rating_after;

    IF v_action = 'historical_transition' THEN
      SELECT *
      INTO v_transition
      FROM pbk_poulsbo_rating.club_rating_transition_renewals
      WHERE session_id = p_session_id
        AND club_rating_player_id = v_player.id;

      IF NOT FOUND OR v_rolling IS NULL THEN
        RAISE EXCEPTION
          'Historical transition calculation unavailable';
      END IF;

      v_new_official := ROUND(
        v_transition.historical_rating *
          v_transition.historical_weight
        + v_rolling *
          v_transition.pb_vision_weight,
        3
      );

      UPDATE pbk_poulsbo_rating.club_rating_transition_renewals
      SET
        pb_vision_rating = v_rolling,
        blended_rating = v_new_official
      WHERE session_id = p_session_id
        AND club_rating_player_id = v_player.id;

    ELSIF v_action = 'optional_improvement' THEN
      IF v_rolling IS NULL THEN
        RAISE EXCEPTION 'Rolling rating unavailable';
      END IF;

      v_new_official := GREATEST(
        v_snapshot.official_rating_before,
        v_rolling
      );

    ELSIF v_action = 'mandatory_renewal' THEN
      IF v_rolling IS NULL THEN
        RAISE EXCEPTION 'Rolling rating unavailable';
      END IF;

      v_new_official := v_rolling;

    ELSIF v_action IN (
      'initial_qualification',
      'requalification'
    ) THEN
      IF v_rolling IS NULL THEN
        RAISE EXCEPTION 'Rolling rating unavailable';
      END IF;

      v_new_official := v_rolling;

    ELSIF v_action = 'none' THEN
      -- Preserve the official rating for sessions
      -- that did not publish a rating.
      v_new_official := v_snapshot.official_rating_after;

    ELSE
      RAISE EXCEPTION
        'Unsupported historical rating action: %',
        v_action;
    END IF;

    -- Update official rating.
    IF v_new_official IS DISTINCT FROM v_previous_official THEN
      UPDATE pbk_poulsbo_rating.club_rating_players
      SET
        club_rating = v_new_official,
        updated_at = now()
      WHERE id = v_player.id;

      INSERT INTO pbk_poulsbo_rating.club_rating_history (
        club_rating_player_id,
        source_record_id,
        rating_date,
        previous_rating,
        new_rating,
        rating_change,
        reason,
        notes,
        source_data
      )
      VALUES (
        v_player.id,
        'club-rating-correction:' || p_video_id::text,
        v_session.session_date,
        v_previous_official,
        v_new_official,
        v_new_official - v_previous_official,
        'score_correction',
        trim(p_reason),
        jsonb_build_object(
          'session_id', p_session_id,
          'video_id', p_video_id,
          'corrected_by', p_staff_user_id,
          'original_action', v_action,
          'rolling_rating', v_rolling
        )
      );

      -- Update an existing pending PodPlay task.
      UPDATE pbk_poulsbo_rating.club_rating_podplay_updates
      SET
        rating = v_new_official,
        staff_notes = 'PB Vision score correction: ' ||
          trim(p_reason)
      WHERE club_rating_player_id = v_player.id
        AND status = 'pending'
        AND action_type = 'rating_update';

      -- Create a task only if no pending task exists.
      IF NOT FOUND THEN
        INSERT INTO pbk_poulsbo_rating.club_rating_podplay_updates (
          club_rating_player_id,
          session_id,
          rating,
          status,
          action_type,
          staff_notes
        )
        VALUES (
          v_player.id,
          p_session_id,
          v_new_official,
          'pending',
          'rating_update',
          'PB Vision score correction: ' ||
            trim(p_reason)
        )
        ON CONFLICT (
          session_id,
          club_rating_player_id
        )
        DO NOTHING;
      END IF;

      v_players_updated := v_players_updated + 1;
    END IF;

    -- Scores are the only editable fields in completed games. Recheck eligibility
    -- after the edits so a newly valid six-game session can advance the deadline.
    IF pbk_poulsbo_rating.advance_club_rating_renewal(v_player.id, p_session_id) THEN
      PERFORM pbk_poulsbo_rating.queue_club_rating_renewal_result(
        p_session_id, v_player.id, 'renewal_extended', v_previous_official
      );
    END IF;
    PERFORM pbk_poulsbo_rating.sync_club_rating_counters(v_player.id);

    -- Refresh the existing session snapshot.
    WITH ranked AS (
      SELECT
        id,
        game_number,
        video_id,
        rating_after,
        ROW_NUMBER() OVER (
          ORDER BY rating_after DESC, id
        ) AS rn
      FROM pbk_poulsbo_rating.club_rating_games
      WHERE session_id = p_session_id
        AND club_rating_player_id = v_player.id
        AND game_data->>'source' = 'pb_vision'
    ),
    selected AS (
      SELECT ROUND(AVG(rating_after), 3) AS avg_rating
      FROM ranked
      WHERE rn <= 6
      HAVING COUNT(*) = 6
    )
    SELECT avg_rating
    INTO v_session_average
    FROM selected;

    UPDATE pbk_poulsbo_rating.club_rating_session_history
    SET
      individual_game_ratings = (
        SELECT jsonb_agg(
          jsonb_build_object(
            'game_id', id,
            'game_number', game_number,
            'video_id', video_id,
            'rating', rating_after
          )
          ORDER BY game_number, id
        )
        FROM pbk_poulsbo_rating.club_rating_games
        WHERE session_id = p_session_id
          AND club_rating_player_id = v_player.id
      ),
      selected_game_ratings = (
        SELECT jsonb_agg(
          jsonb_build_object(
            'game_id', id,
            'game_number', game_number,
            'video_id', video_id,
            'rating', rating_after
          )
          ORDER BY rating_after DESC, id
        )
        FROM (
          SELECT *
          FROM pbk_poulsbo_rating.club_rating_games
          WHERE session_id = p_session_id
            AND club_rating_player_id = v_player.id
          ORDER BY rating_after DESC, id
          LIMIT 6
        ) top_games
      ),
      session_average = v_session_average,
      official_rating_after = v_new_official
    WHERE session_id = p_session_id
      AND club_rating_player_id = v_player.id;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'videoId', p_video_id,
    'scoresChanged', v_changed,
    'officialRatingsUpdated', v_players_updated
  );
END;
$function$;

CREATE OR REPLACE FUNCTION pbk_poulsbo_rating.correct_club_rating_video_open(p_session_id uuid, p_video_id uuid, p_scores jsonb, p_reason text, p_staff_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_session pbk_poulsbo_rating.club_rating_sessions%ROWTYPE;
  v_game record;
  v_score jsonb;
  v_new_rating numeric;
  v_changed integer := 0;
BEGIN
  IF p_staff_user_id IS NULL
     OR NOT EXISTS (
       SELECT 1
       FROM public.staff_users
       WHERE user_id = p_staff_user_id
     )
  THEN
    RAISE EXCEPTION 'Staff authorization required';
  END IF;

  IF p_reason IS NULL
     OR char_length(trim(p_reason)) NOT BETWEEN 10 AND 500
  THEN
    RAISE EXCEPTION
      'Correction reason must contain 10 to 500 characters';
  END IF;

  IF p_scores IS NULL
     OR jsonb_typeof(p_scores) <> 'array'
     OR jsonb_array_length(p_scores) <> 4
  THEN
    RAISE EXCEPTION 'Exactly four player ratings are required';
  END IF;

  SELECT *
  INTO v_session
  FROM pbk_poulsbo_rating.club_rating_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rating session not found';
  END IF;

  IF v_session.status NOT IN ('scheduled', 'in_progress') THEN
    RAISE EXCEPTION 'Only open sessions can be edited';
  END IF;

  IF (
    SELECT COUNT(*)
    FROM pbk_poulsbo_rating.club_rating_games
    WHERE session_id = p_session_id
      AND video_id = p_video_id
  ) <> 4 THEN
    RAISE EXCEPTION 'Video must contain exactly four scores';
  END IF;

  IF (
    SELECT COUNT(DISTINCT club_rating_player_id)
    FROM pbk_poulsbo_rating.club_rating_games
    WHERE session_id = p_session_id
      AND video_id = p_video_id
  ) <> 4 THEN
    RAISE EXCEPTION 'Video contains invalid player records';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_scores) AS item
    WHERE item->>'playerId' IS NULL
       OR item->>'rating' IS NULL
       OR jsonb_typeof(item->'rating') <> 'number'
       OR (item->>'rating')::numeric NOT BETWEEN 0 AND 8
  ) THEN
    RAISE EXCEPTION 'Invalid player rating';
  END IF;

  IF (
    SELECT COUNT(DISTINCT item->>'playerId')
    FROM jsonb_array_elements(p_scores) AS item
  ) <> 4 THEN
    RAISE EXCEPTION 'Each player must appear exactly once';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_scores) AS item
    WHERE NOT EXISTS (
      SELECT 1
      FROM pbk_poulsbo_rating.club_rating_games g
      WHERE g.session_id = p_session_id
        AND g.video_id = p_video_id
        AND g.club_rating_player_id::text = item->>'playerId'
    )
  ) THEN
    RAISE EXCEPTION
      'Player list must match the original video';
  END IF;

  FOR v_game IN
    SELECT *
    FROM pbk_poulsbo_rating.club_rating_games
    WHERE session_id = p_session_id
      AND video_id = p_video_id
    FOR UPDATE
  LOOP
    SELECT item
    INTO v_score
    FROM jsonb_array_elements(p_scores) AS item
    WHERE item->>'playerId' = v_game.club_rating_player_id::text;

    v_new_rating := (v_score->>'rating')::numeric;

    IF v_game.rating_after IS DISTINCT FROM v_new_rating THEN
      INSERT INTO pbk_poulsbo_rating.club_rating_score_corrections (
        session_id,
        video_id,
        game_id,
        club_rating_player_id,
        original_rating,
        corrected_rating,
        correction_reason,
        corrected_by
      )
      VALUES (
        p_session_id,
        p_video_id,
        v_game.id,
        v_game.club_rating_player_id,
        v_game.rating_after,
        v_new_rating,
        trim(p_reason),
        p_staff_user_id
      );

      UPDATE pbk_poulsbo_rating.club_rating_games
      SET
        rating_after = v_new_rating,
        game_data = jsonb_set(
          game_data,
          '{game_rating}',
          to_jsonb(v_new_rating),
          true
        )
      WHERE id = v_game.id;

      v_changed := v_changed + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'videoId', p_video_id,
    'scoresChanged', v_changed
  );
END;
$function$;

CREATE OR REPLACE FUNCTION pbk_poulsbo_rating.eligible_club_rating_renewal_dates(p_player_id uuid)
 RETURNS TABLE(session_id uuid, session_date date)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT s.id, s.session_date
  FROM pbk_poulsbo_rating.club_rating_session_players sp
  JOIN pbk_poulsbo_rating.club_rating_sessions s ON s.id = sp.session_id
  JOIN pbk_poulsbo_rating.club_rating_games g
    ON g.session_id = s.id AND g.club_rating_player_id = sp.club_rating_player_id
  WHERE sp.club_rating_player_id = p_player_id
    AND sp.attendance_status = 'attended' AND s.status = 'completed'
    AND g.game_number > 0 AND g.video_id IS NOT NULL
    AND g.game_data->>'source' = 'pb_vision'
    AND g.rating_after BETWEEN 0 AND 8 AND g.session_date = s.session_date

  GROUP BY s.id, s.session_date
  HAVING count(DISTINCT g.game_number) >= 6;
$function$;

CREATE OR REPLACE FUNCTION pbk_poulsbo_rating.enforce_club_rating_email_opt_out()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pbk_poulsbo_rating'
AS $function$
DECLARE
  v_opted_out boolean;
BEGIN
  -- Staff notifications must still be allowed.
  IF NEW.notification_type IN (
    'missing_email',
    'podplay_update'
  ) THEN
    RETURN NEW;
  END IF;

  SELECT p.email_opted_out
  INTO v_opted_out
  FROM pbk_poulsbo_rating.club_rating_players p
  WHERE p.id = NEW.club_rating_player_id;

  IF COALESCE(v_opted_out, true) THEN
    NEW.delivery_status := 'cancelled';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION pbk_poulsbo_rating.get_club_rating_player_history(p_player_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with player as (
    select id, pbk_player_id, full_name, club_rating, rating_status, period_deadline
    from pbk_poulsbo_rating.club_rating_players
    where id = p_player_id
  ), modern_scores as (
    select g.session_id, jsonb_agg(
      jsonb_build_object('number', g.game_number, 'rating', g.rating_after)
      order by g.game_number nulls last, g.created_at, g.id
    ) as games
    from pbk_poulsbo_rating.club_rating_games g
    where g.club_rating_player_id = p_player_id and g.session_id is not null
      and g.video_id is not null and g.game_data->>'source' = 'pb_vision'
      and g.rating_after between 0 and 8
    group by g.session_id
  ), session_ids as (
    select sp.session_id from pbk_poulsbo_rating.club_rating_session_players sp
    where sp.club_rating_player_id = p_player_id
    union
    select session_id from modern_scores
  ), sessions as (
    select s.id::text as key, s.session_name as name, s.session_date as played_at,
      s.status, s.created_at, 'pb_vision' as source, coalesce(g.games, '[]'::jsonb) as games
    from session_ids i
    join pbk_poulsbo_rating.club_rating_sessions s on s.id = i.session_id
    left join modern_scores g on g.session_id = s.id
    union all
    select a.source_session_id, null::text, a.session_date, 'completed', null::timestamptz,
      'verified_archive', (
        select jsonb_agg(jsonb_build_object('number', score_number, 'rating', score) order by score_number)
        from unnest(a.scores) with ordinality as records(score, score_number)
      )
    from pbk_poulsbo_rating.club_rating_legacy_scores a
    where a.club_rating_player_id = p_player_id
  )
  select jsonb_build_object(
    'player', to_jsonb(p),
    'rolling_rating', r.rolling_rating,
    'sessions', coalesce((
      select jsonb_agg(
        jsonb_build_object('key', s.key, 'name', s.name, 'date', s.played_at, 'status', s.status,
          'source', s.source, 'games', s.games)
        order by s.played_at desc, s.created_at desc nulls last, s.key desc
      )
      from sessions s
    ), '[]'::jsonb)
  )
  from player p
  cross join lateral pbk_poulsbo_rating.calculate_club_rating_rolling(p.id) r;
$function$;

CREATE OR REPLACE FUNCTION pbk_poulsbo_rating.import_club_rating_roster(p_session_id uuid, p_players jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pbk_poulsbo_rating'
AS $function$
DECLARE
  v_player jsonb;
  v_player_id uuid;
  v_email text;
  v_name text;
  v_attendance text;
  v_dupr numeric;
  v_created integer := 0;
  v_existing integer := 0;
  v_added integer := 0;
  v_skipped integer := 0;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pbk_poulsbo_rating.club_rating_sessions
    WHERE id = p_session_id
      AND status IN ('scheduled', 'in_progress')
  ) THEN
    RAISE EXCEPTION
      'Rating session does not exist or cannot accept imports.';
  END IF;

  IF p_players IS NULL
     OR jsonb_typeof(p_players) <> 'array'
     OR jsonb_array_length(p_players) = 0
     OR jsonb_array_length(p_players) > 500
  THEN
    RAISE EXCEPTION
      'Provide between 1 and 500 players.';
  END IF;

  FOR v_player IN
    SELECT value
    FROM jsonb_array_elements(p_players)
  LOOP
    v_name := NULLIF(
      btrim(v_player->>'name'), ''
    );

    v_email := NULLIF(
      lower(btrim(v_player->>'email')), ''
    );

    v_attendance := COALESCE(
      NULLIF(v_player->>'attendance', ''),
      'registered'
    );

    IF v_name IS NULL OR length(v_name) > 200 THEN
      RAISE EXCEPTION
        'Every player needs a valid name.';
    END IF;

    IF v_email IS NULL OR length(v_email) > 320 THEN
      RAISE EXCEPTION
        'Every imported player needs an email address.';
    END IF;

    IF v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
      RAISE EXCEPTION
        'Invalid email address: %', v_email;
    END IF;

    IF v_attendance NOT IN (
      'registered', 'attended', 'absent', 'cancelled'
    ) THEN
      RAISE EXCEPTION
        'Invalid attendance status.';
    END IF;

    IF v_player ? 'dupr'
       AND NULLIF(v_player->>'dupr', '') IS NOT NULL
    THEN
      v_dupr := (v_player->>'dupr')::numeric;

      IF v_dupr < 0 OR v_dupr > 8 THEN
        RAISE EXCEPTION
          'DUPR rating must be between 0 and 8.';
      END IF;
    ELSE
      v_dupr := NULL;
    END IF;

    SELECT id
    INTO v_player_id
    FROM pbk_poulsbo_rating.club_rating_players
    WHERE lower(btrim(email)) = v_email;

    IF v_player_id IS NULL THEN
      v_player_id := gen_random_uuid();

      INSERT INTO pbk_poulsbo_rating.club_rating_players (
        id,
        pbk_player_id,
        full_name,
        email,
        dupr_rating,
        games_needed,
        rating_status
      )
      VALUES (
        v_player_id,
        'PBK-' || v_player_id::text,
        v_name,
        v_email,
        v_dupr,
        12,
        'provisional'
      );

      v_created := v_created + 1;
    ELSE
      v_existing := v_existing + 1;
    END IF;

    IF EXISTS (
      SELECT 1
      FROM pbk_poulsbo_rating.club_rating_session_players
      WHERE session_id = p_session_id
        AND club_rating_player_id = v_player_id
    ) THEN
      v_skipped := v_skipped + 1;
    ELSE
      INSERT INTO pbk_poulsbo_rating.club_rating_session_players (
        session_id,
        club_rating_player_id,
        attendance_status
      )
      VALUES (
        p_session_id,
        v_player_id,
        v_attendance
      );

      v_added := v_added + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'created', v_created,
    'existing', v_existing,
    'added', v_added,
    'skipped', v_skipped
  );
END;
$function$;

CREATE OR REPLACE FUNCTION pbk_poulsbo_rating.mark_club_rating_renewal_delivery()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  NEW.automatic_renewal_delivery := NEW.notification_type IN (
    'initial_qualification', 'optional_improvement',
    'mandatory_renewal', 'historical_transition', 'renewal_extended'
  );
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION pbk_poulsbo_rating.protect_completed_club_rating_games()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pbk_poulsbo_rating'
AS $function$
DECLARE
  v_status text;
  v_authorized_correction boolean := false;
BEGIN
  IF TG_OP = 'UPDATE' THEN

    -- Only allow the two fields used for score corrections
    -- to change. Every other game field must stay identical.
    IF (
      to_jsonb(NEW) - 'rating_after' - 'game_data'
    ) = (
      to_jsonb(OLD) - 'rating_after' - 'game_data'
    )
    AND NEW.game_data IS NOT DISTINCT FROM
      jsonb_set(
        COALESCE(OLD.game_data, '{}'::jsonb),
        '{game_rating}',
        to_jsonb(NEW.rating_after),
        true
      )
    THEN

      -- The completed-session correction function inserts
      -- this audit record immediately before updating the game.
      SELECT EXISTS (
        SELECT 1
        FROM pbk_poulsbo_rating.club_rating_score_corrections c
        JOIN public.staff_users staff
          ON staff.user_id = c.corrected_by
        WHERE c.game_id = OLD.id
          AND c.session_id = OLD.session_id
          AND c.video_id = OLD.video_id
          AND c.club_rating_player_id =
              OLD.club_rating_player_id
          AND c.original_rating IS NOT DISTINCT FROM
              OLD.rating_after
          AND c.corrected_rating IS NOT DISTINCT FROM
              NEW.rating_after
          AND c.corrected_at >= transaction_timestamp()
          AND char_length(trim(c.correction_reason))
              BETWEEN 10 AND 500
      )
      INTO v_authorized_correction;

    END IF;
  END IF;

  -- Protect existing games in completed sessions.
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    IF OLD.session_id IS NOT NULL THEN
      SELECT status
      INTO v_status
      FROM pbk_poulsbo_rating.club_rating_sessions
      WHERE id = OLD.session_id
      FOR UPDATE;

      IF v_status = 'completed'
         AND NOT v_authorized_correction THEN
        RAISE EXCEPTION
          'Cannot modify games in a completed Club Rating session';
      END IF;
    END IF;
  END IF;

  -- Prevent adding games to completed sessions.
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    IF NEW.session_id IS NOT NULL THEN
      SELECT status
      INTO v_status
      FROM pbk_poulsbo_rating.club_rating_sessions
      WHERE id = NEW.session_id
      FOR UPDATE;

      IF v_status = 'completed'
         AND NOT v_authorized_correction THEN
        RAISE EXCEPTION
          'Cannot add games to a completed Club Rating session';
      END IF;
    END IF;

    RETURN NEW;
  END IF;

  RETURN OLD;
END;
$function$;

CREATE OR REPLACE FUNCTION pbk_poulsbo_rating.publish_club_rating_requalification(p_player_id uuid)
 RETURNS TABLE(player_name text, published_rating numeric, renewal_deadline date)
 LANGUAGE plpgsql
 SET search_path TO 'pbk_poulsbo_rating'
AS $function$
DECLARE
  v_player pbk_poulsbo_rating.club_rating_players%ROWTYPE;
  v_sessions integer;
  v_latest_date date;
  v_rating numeric;
  v_previous_rating numeric;
  v_source_id text;
BEGIN
  SELECT *
  INTO v_player
  FROM pbk_poulsbo_rating.club_rating_players
  WHERE id = p_player_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Club Rating player not found';
  END IF;

  IF v_player.rating_status <> 'requalification_required' THEN
    RAISE EXCEPTION 'Player is not awaiting requalification';
  END IF;

  IF v_player.requalification_started_at IS NULL THEN
    RAISE EXCEPTION 'Requalification reset date is missing';
  END IF;

  SELECT
    r.qualifying_sessions,
    r.latest_session_date,
    r.rolling_rating
  INTO
    v_sessions,
    v_latest_date,
    v_rating
  FROM pbk_poulsbo_rating.calculate_club_rating_rolling(p_player_id) r;

  IF v_sessions <> 2 OR v_rating IS NULL THEN
    RAISE EXCEPTION
      'Player must complete two new qualifying sessions';
  END IF;

  v_previous_rating := v_player.club_rating;

  v_source_id :=
    'requalification:' ||
    p_player_id::text || ':' ||
    v_player.requalification_started_at::text;

  UPDATE pbk_poulsbo_rating.club_rating_players
  SET
    club_rating = v_rating,
    rating_status = 'qualified',
    period_start = v_latest_date,
    period_deadline =
      (v_latest_date + INTERVAL '3 months')::date,
    updated_at = NOW()
  WHERE id = p_player_id;

  INSERT INTO pbk_poulsbo_rating.club_rating_history (
    club_rating_player_id,
    source_record_id,
    rating_date,
    previous_rating,
    new_rating,
    rating_change,
    reason,
    notes,
    source_data
  )
  VALUES (
    p_player_id,
    v_source_id,
    v_latest_date,
    v_previous_rating,
    v_rating,
    CASE
      WHEN v_previous_rating IS NULL THEN NULL
      ELSE v_rating - v_previous_rating
    END,
    'requalification',
    'Official Club Rating restored after 12 new PB Vision games across two qualifying sessions',
    jsonb_build_object(
      'previous_rating', v_previous_rating,
      'new_rating', v_rating,
      'qualifying_sessions', v_sessions,
      'selected_games', 12,
      'requalification_started_at',
        v_player.requalification_started_at
    )
  );

  RETURN QUERY
  SELECT
    v_player.full_name::text,
    v_rating,
    (v_latest_date + INTERVAL '3 months')::date;
END;
$function$;

CREATE OR REPLACE FUNCTION pbk_poulsbo_rating.publish_initial_club_rating(p_player_id uuid)
 RETURNS TABLE(player_name text, published_rating numeric, qualification_date date, renewal_deadline date)
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_player pbk_poulsbo_rating.club_rating_players%ROWTYPE;
  v_sessions integer;
  v_latest_date date;
  v_rating numeric;
  v_total_games integer;
  v_source_id text;
BEGIN
  SELECT *
  INTO v_player
  FROM pbk_poulsbo_rating.club_rating_players
  WHERE id = p_player_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Club Rating player not found';
  END IF;

  IF v_player.rating_status = 'qualified' THEN
    RAISE EXCEPTION
      'Player already has an official Club Rating';
  END IF;

  SELECT
    r.qualifying_sessions,
    r.latest_session_date,
    r.rolling_rating
  INTO
    v_sessions,
    v_latest_date,
    v_rating
  FROM pbk_poulsbo_rating.calculate_club_rating_rolling(p_player_id) r;

  IF v_sessions <> 2 OR v_rating IS NULL THEN
    RAISE EXCEPTION
      'Player needs two qualifying sessions';
  END IF;

  SELECT COUNT(*)::integer
  INTO v_total_games
  FROM pbk_poulsbo_rating.club_rating_games g
  JOIN pbk_poulsbo_rating.club_rating_sessions s
    ON s.id = g.session_id
  WHERE g.club_rating_player_id = p_player_id
    AND g.video_id IS NOT NULL
    AND g.game_data->>'source' = 'pb_vision'
    AND g.rating_after IS NOT NULL
    AND s.status = 'completed';

  v_source_id :=
    'initial_qualification:' || p_player_id::text;

  UPDATE pbk_poulsbo_rating.club_rating_players
  SET
    club_rating = v_rating,
    rating_status = 'qualified',
    qualification_date = v_latest_date,
    period_start = v_latest_date,
    period_deadline = (v_latest_date + INTERVAL '3 months')::date,
    total_games = v_total_games,
    games_this_period = 0,
    games_needed = 0,
    updated_at = NOW()
  WHERE id = p_player_id;

  INSERT INTO pbk_poulsbo_rating.club_rating_history (
    club_rating_player_id,
    source_record_id,
    rating_date,
    previous_rating,
    new_rating,
    rating_change,
    reason,
    notes,
    source_data
  )
  VALUES (
    p_player_id,
    v_source_id,
    v_latest_date,
    NULL,
    v_rating,
    NULL,
    'initial_qualification',
    'Initial official Club Rating from two qualifying sessions',
    jsonb_build_object(
      'qualifying_sessions', v_sessions,
      'selected_games', 12,
      'calculated_rating', v_rating
    )
  );

  RETURN QUERY
  SELECT
    v_player.full_name::text,
    v_rating,
    v_latest_date,
    (v_latest_date + INTERVAL '3 months')::date;
END;
$function$;

CREATE OR REPLACE FUNCTION pbk_poulsbo_rating.queue_club_rating_renewal_result(p_session_id uuid, p_player_id uuid, p_outcome text, p_rating_before numeric)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_count integer;
BEGIN
  INSERT INTO pbk_poulsbo_rating.club_rating_notifications (
    session_id, club_rating_player_id, notification_type, recipient_email, subject, message_body
  )
  SELECT p_session_id, p.id, p_outcome, trim(p.email),
    CASE WHEN p_outcome = 'optional_improvement' THEN 'Your PBK Club Rating Improvement'
      ELSE 'Your PBK Club Rating Renewal' END,
    format(E'Hi %s,\n\nYour Club Rating session is complete.\n%sOfficial rating: %s\nNext renewal deadline: %s\n\nEvery completed Club Rating session with at least six eligible PB Vision games starts a new three-calendar-month renewal period. Optional sessions can improve your official rating and preserve it if your scores are lower. Mandatory renewals may raise or lower your rating.\n\nPickleball Kingdom Poulsbo',
      split_part(p.full_name, ' ', 1),
      CASE WHEN p_rating_before IS DISTINCT FROM p.club_rating AND p_rating_before IS NOT NULL
        THEN format(E'Previous rating: %s\n', p_rating_before) ELSE '' END,
      p.club_rating, p.period_deadline)
  FROM pbk_poulsbo_rating.club_rating_players p
  WHERE p.id = p_player_id AND p.rating_status = 'qualified'
    AND NOT coalesce(p.email_opted_out, true)
    AND trim(p.email) ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    AND NOT EXISTS (
      SELECT 1 FROM pbk_poulsbo_rating.club_rating_notifications n
      WHERE n.session_id = p_session_id AND n.club_rating_player_id = p_player_id
        AND n.notification_type IN ('initial_qualification', 'optional_improvement',
          'mandatory_renewal', 'historical_transition', 'renewal_extended')
    )
  ON CONFLICT (session_id, club_rating_player_id, notification_type) DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$function$;

CREATE OR REPLACE FUNCTION pbk_poulsbo_rating.refresh_pending_club_rating_deadline(p_player_id uuid, p_deadline date)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_count integer;
  v_pattern text := '((?:next (?:mandatory renewal|renewal deadline): |next renewal deadline is ))[0-9]{4}-[0-9]{2}-[0-9]{2}';
  v_replacement text := chr(92) || '1' || to_char(p_deadline, 'YYYY-MM-DD');
BEGIN
  UPDATE pbk_poulsbo_rating.club_rating_notifications n
  SET message_body = regexp_replace(n.message_body, v_pattern, v_replacement, 'gi')
  WHERE n.club_rating_player_id = p_player_id
    AND n.delivery_status = 'pending'
    AND n.notification_type IN ('initial_qualification', 'optional_improvement',
      'mandatory_renewal', 'historical_transition', 'renewal_extended')
    AND n.message_body <> regexp_replace(n.message_body, v_pattern, v_replacement, 'gi');
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$function$;

CREATE OR REPLACE FUNCTION pbk_poulsbo_rating.save_club_rating_session_history(p_session_id uuid, p_player_id uuid, p_official_rating_before numeric, p_official_rating_after numeric, p_rating_action text DEFAULT 'none'::text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'pbk_poulsbo_rating'
AS $function$
DECLARE
  v_session record;
  v_player record;
  v_game_count integer;
  v_all_games jsonb;
  v_selected_games jsonb;
  v_average numeric(5,3);
BEGIN
  SELECT session_date, session_name, status
  INTO STRICT v_session
  FROM pbk_poulsbo_rating.club_rating_sessions
  WHERE id = p_session_id;

  IF v_session.status <> 'completed' THEN
    RAISE EXCEPTION
      'History can only be saved for completed sessions';
  END IF;

  SELECT full_name
  INTO STRICT v_player
  FROM pbk_poulsbo_rating.club_rating_players
  WHERE id = p_player_id;

  -- Preserve every recorded game in game-number order.
  SELECT
    COUNT(*)::integer,
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'game_id', id,
          'game_number', game_number,
          'video_id', video_id,
          'rating', rating_after
        )
        ORDER BY game_number NULLS LAST, id
      ),
      '[]'::jsonb
    )
  INTO v_game_count, v_all_games
  FROM pbk_poulsbo_rating.club_rating_games
  WHERE session_id = p_session_id
    AND club_rating_player_id = p_player_id
    AND game_data->>'source' = 'pb_vision'
    AND rating_after IS NOT NULL;

  -- Select the six highest game ratings.
  WITH ranked AS (
    SELECT
      id,
      game_number,
      video_id,
      rating_after,
      ROW_NUMBER() OVER (
        ORDER BY rating_after DESC, id
      ) AS rank_number
    FROM pbk_poulsbo_rating.club_rating_games
    WHERE session_id = p_session_id
      AND club_rating_player_id = p_player_id
      AND game_data->>'source' = 'pb_vision'
      AND rating_after IS NOT NULL
  )
  SELECT
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'game_id', id,
          'game_number', game_number,
          'video_id', video_id,
          'rating', rating_after
        )
        ORDER BY rating_after DESC, id
      ),
      '[]'::jsonb
    ),
    CASE
      WHEN COUNT(*) = 6
      THEN ROUND(AVG(rating_after), 3)
      ELSE NULL
    END
  INTO v_selected_games, v_average
  FROM ranked
  WHERE rank_number <= 6;

  INSERT INTO pbk_poulsbo_rating.club_rating_session_history (
    session_id,
    club_rating_player_id,
    session_date,
    session_name,
    player_name,
    game_count,
    individual_game_ratings,
    selected_game_ratings,
    qualifying_session,
    session_average,
    official_rating_before,
    official_rating_after,
    rating_action
  )
  VALUES (
    p_session_id,
    p_player_id,
    v_session.session_date,
    v_session.session_name,
    v_player.full_name,
    v_game_count,
    v_all_games,
    CASE
      WHEN v_game_count >= 6
      THEN v_selected_games
      ELSE '[]'::jsonb
    END,
    v_game_count >= 6,
    v_average,
    p_official_rating_before,
    p_official_rating_after,
    p_rating_action
  );
END;
$function$;

CREATE OR REPLACE FUNCTION pbk_poulsbo_rating.save_club_rating_video(p_session_id uuid, p_video_id uuid, p_scores jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_session pbk_poulsbo_rating.club_rating_sessions%ROWTYPE;
  v_count integer;
  v_unique_count integer;
  v_valid_count integer;
  v_existing_count integer;
  v_game_number integer;
BEGIN
  IF p_session_id IS NULL OR p_video_id IS NULL THEN
    RAISE EXCEPTION 'Session and video IDs are required.';
  END IF;

  IF p_scores IS NULL
     OR jsonb_typeof(p_scores) <> 'array'
     OR jsonb_array_length(p_scores) <> 4 THEN
    RAISE EXCEPTION 'Exactly four player scores are required.';
  END IF;

  SELECT *
  INTO v_session
  FROM pbk_poulsbo_rating.club_rating_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rating session not found.';
  END IF;

  IF v_session.status NOT IN ('scheduled', 'in_progress') THEN
    RAISE EXCEPTION 'This rating session is not accepting scores.';
  END IF;

  SELECT
    COUNT(*),
    COUNT(DISTINCT player_id),
    COUNT(*) FILTER (
      WHERE player_id IS NOT NULL
        AND rating IS NOT NULL
        AND rating BETWEEN 0 AND 8
    )
  INTO v_count, v_unique_count, v_valid_count
  FROM (
    SELECT
      CASE
        WHEN item->>'playerId' ~*
          '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        THEN (item->>'playerId')::uuid
        ELSE NULL
      END AS player_id,
      CASE
        WHEN jsonb_typeof(item->'rating') = 'number'
        THEN (item->>'rating')::numeric
        ELSE NULL
      END AS rating
    FROM jsonb_array_elements(p_scores) AS item
  ) AS scores;

  IF v_count <> 4
     OR v_unique_count <> 4
     OR v_valid_count <> 4 THEN
    RAISE EXCEPTION
      'Four different players with valid ratings between 0 and 8 are required.';
  END IF;

  SELECT COUNT(*)
  INTO v_existing_count
  FROM pbk_poulsbo_rating.club_rating_games
  WHERE video_id = p_video_id;

  IF v_existing_count > 0 THEN
    RAISE EXCEPTION 'This video has already been saved.';
  END IF;

  SELECT COUNT(*)
  INTO v_valid_count
  FROM jsonb_array_elements(p_scores) AS item
  JOIN pbk_poulsbo_rating.club_rating_session_players AS sp
    ON sp.club_rating_player_id =
      (item->>'playerId')::uuid
  WHERE sp.session_id = p_session_id
    AND sp.attendance_status = 'attended';

  IF v_valid_count <> 4 THEN
    RAISE EXCEPTION
      'All four players must be marked attended in this session.';
  END IF;

  SELECT COALESCE(MAX(game_number), 0) + 1
  INTO v_game_number
  FROM pbk_poulsbo_rating.club_rating_games
  WHERE session_id = p_session_id;

  INSERT INTO pbk_poulsbo_rating.club_rating_games (
    club_rating_player_id,
    session_id,
    video_id,
    session_date,
    game_number,
    rating_after,
    game_data,
    notes
  )
  SELECT
    (item->>'playerId')::uuid,
    p_session_id,
    p_video_id,
    v_session.session_date,
    v_game_number,
    (item->>'rating')::numeric,
    jsonb_build_object(
      'source', 'pb_vision',
      'video_id', p_video_id,
      'game_rating', (item->>'rating')::numeric
    ),
    'PB Vision video analysis'
  FROM jsonb_array_elements(p_scores) AS item;

  RETURN jsonb_build_object(
    'success', true,
    'videoId', p_video_id,
    'gameNumber', v_game_number,
    'scoresSaved', 4
  );
END;
$function$;

CREATE OR REPLACE FUNCTION pbk_poulsbo_rating.set_club_rating_session_override(p_session_id uuid, p_player_id uuid, p_override text, p_reason text, p_staff_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'pbk_poulsbo_rating'
AS $function$
DECLARE
  v_session_status text;
  v_player_rating numeric;
  v_roster_id uuid;
BEGIN
  -- Lock session against concurrent completion.
  SELECT status
  INTO v_session_status
  FROM pbk_poulsbo_rating.club_rating_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Session not found';
  END IF;

  IF v_session_status NOT IN (
    'scheduled', 'in_progress'
  ) THEN
    RAISE EXCEPTION
      'Overrides cannot be changed for this session';
  END IF;

  IF p_staff_id IS NULL THEN
    RAISE EXCEPTION 'Staff identity is required';
  END IF;

  -- Validate override type.
  IF p_override IS NOT NULL
     AND p_override NOT IN (
       'optional_improvement',
       'mandatory_renewal'
     ) THEN
    RAISE EXCEPTION 'Invalid override type';
  END IF;

  -- Require explanation for manual overrides.
  IF p_override IS NOT NULL
     AND (
       p_reason IS NULL
       OR length(trim(p_reason)) < 10
       OR length(trim(p_reason)) > 500
     ) THEN
    RAISE EXCEPTION
      'Override reason must contain 10 to 500 characters';
  END IF;

  -- Find and lock the registered player.
  SELECT sp.id, p.club_rating
  INTO v_roster_id, v_player_rating
  FROM pbk_poulsbo_rating.club_rating_session_players sp
  JOIN pbk_poulsbo_rating.club_rating_players p
    ON p.id = sp.club_rating_player_id
  WHERE sp.session_id = p_session_id
    AND sp.club_rating_player_id = p_player_id
  FOR UPDATE OF sp, p;

  IF NOT FOUND THEN
    RAISE EXCEPTION
      'Player is not registered in session';
  END IF;

  -- Initial qualification cannot be overridden.
  IF v_player_rating IS NULL
     AND p_override IS NOT NULL THEN
    RAISE EXCEPTION
      'Initial qualification cannot be overridden';
  END IF;

  -- Save override and audit information.
  UPDATE pbk_poulsbo_rating.club_rating_session_players
  SET
    rating_session_override = p_override,

    rating_override_reason =
      CASE
        WHEN p_override IS NULL THEN NULL
        ELSE trim(p_reason)
      END,

    rating_override_by =
      CASE
        WHEN p_override IS NULL THEN NULL
        ELSE p_staff_id
      END,

    rating_override_at =
      CASE
        WHEN p_override IS NULL THEN NULL
        ELSE now()
      END
  WHERE id = v_roster_id;
END;
$function$;

CREATE OR REPLACE FUNCTION pbk_poulsbo_rating.start_club_rating_requalification(p_player_id uuid, p_staff_user_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'pbk_poulsbo_rating'
AS $function$
DECLARE
  v_player pbk_poulsbo_rating.club_rating_players%ROWTYPE;
BEGIN
  SELECT *
  INTO v_player
  FROM pbk_poulsbo_rating.club_rating_players
  WHERE id = p_player_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Club Rating player not found';
  END IF;

  IF v_player.rating_status <> 'qualified' THEN
    RAISE EXCEPTION 'Only qualified players can be reset';
  END IF;

  IF v_player.period_deadline IS NULL
     OR CURRENT_DATE <
       (v_player.period_deadline + INTERVAL '3 months')::date
  THEN
    RAISE EXCEPTION
      'Player has not reached the six-month requalification threshold';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.staff_users
    WHERE user_id = p_staff_user_id
  ) THEN
    RAISE EXCEPTION 'Staff authorization required';
  END IF;

  UPDATE pbk_poulsbo_rating.club_rating_players
  SET
    previous_qualified_rating = club_rating,
    requalification_started_at = NOW(),
    requalification_started_by = p_staff_user_id,
    rating_status = 'requalification_required',
    games_this_period = 0,
    games_needed = 12,
    updated_at = NOW()
  WHERE id = p_player_id;

  PERFORM pbk_poulsbo_rating.sync_club_rating_counters(p_player_id);
END;
$function$;

CREATE OR REPLACE FUNCTION pbk_poulsbo_rating.sync_club_rating_counters(p_player_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'pbk_poulsbo_rating'
AS $function$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pbk_poulsbo_rating.club_rating_players
    WHERE id = p_player_id
  ) THEN
    RAISE EXCEPTION 'Club Rating player not found';
  END IF;

  WITH calculated AS (
    SELECT
      p.id,
      c.total_games,
      c.games_this_period,
      c.games_needed,
      c.rating_status
    FROM pbk_poulsbo_rating.club_rating_players p
    CROSS JOIN LATERAL
      pbk_poulsbo_rating.calculate_club_rating_counters(p.id) c
    WHERE p.id = p_player_id
  )
  UPDATE pbk_poulsbo_rating.club_rating_players p
  SET
    total_games = c.total_games,
    games_this_period = c.games_this_period,
    games_needed = c.games_needed,
    rating_status = c.rating_status,
    updated_at = NOW()
  FROM calculated c
  WHERE p.id = c.id;
END;
$function$;

CREATE TRIGGER trg_protect_completed_club_rating_games BEFORE INSERT OR DELETE OR UPDATE ON pbk_poulsbo_rating.club_rating_games FOR EACH ROW EXECUTE FUNCTION pbk_poulsbo_rating.protect_completed_club_rating_games();

CREATE TRIGGER club_rating_email_opt_out_guard BEFORE INSERT OR UPDATE ON pbk_poulsbo_rating.club_rating_notifications FOR EACH ROW EXECUTE FUNCTION pbk_poulsbo_rating.enforce_club_rating_email_opt_out();

CREATE TRIGGER mark_club_rating_renewal_delivery BEFORE INSERT ON pbk_poulsbo_rating.club_rating_notifications FOR EACH ROW EXECUTE FUNCTION pbk_poulsbo_rating.mark_club_rating_renewal_delivery();

REVOKE ALL ON ALL TABLES IN SCHEMA pbk_poulsbo_rating FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA pbk_poulsbo_rating FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA pbk_poulsbo_rating TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pbk_poulsbo_rating TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
