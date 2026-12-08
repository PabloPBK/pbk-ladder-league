BEGIN;

-- Allow an in-flight session to finish before installing the new rules.
SET LOCAL lock_timeout = '5s';
LOCK TABLE public.club_rating_sessions, public.club_rating_players IN SHARE ROW EXCLUSIVE MODE;


CREATE FUNCTION public.eligible_club_rating_renewal_dates(p_player_id uuid)
RETURNS TABLE (session_id uuid, session_date date)
LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT s.id, s.session_date
  FROM public.club_rating_session_players sp
  JOIN public.club_rating_sessions s ON s.id = sp.session_id
  JOIN public.club_rating_games g
    ON g.session_id = s.id AND g.club_rating_player_id = sp.club_rating_player_id
  WHERE sp.club_rating_player_id = p_player_id
    AND sp.attendance_status = 'attended' AND s.status = 'completed'
    AND g.game_number > 0 AND g.video_id IS NOT NULL
    AND g.game_data->>'source' = 'pb_vision'
    AND g.rating_after BETWEEN 0 AND 8 AND g.session_date = s.session_date
    AND s.id NOT IN (
      '91864b18-3d11-4521-b761-9a81ae91a839',
      '364ba1c2-a4f7-439d-b461-de81b654eb53',
      '18533709-f9f2-49f0-984d-00877fe71510',
      '4972022c-f377-4b89-b158-4f6d8fd5c94a',
      '84d1802f-fe9f-4ff6-816f-df3e8e6df5c6'
    )
  GROUP BY s.id, s.session_date
  HAVING count(DISTINCT g.game_number) >= 6;
$$;

ALTER TABLE public.club_rating_notifications
  DROP CONSTRAINT club_rating_notifications_notification_type_check,
  ADD CONSTRAINT club_rating_notifications_notification_type_check CHECK (
    notification_type IN ('first_session', 'initial_qualification', 'optional_improvement',
      'mandatory_renewal', 'historical_transition', 'renewal_extended', 'podplay_update', 'missing_email')
  );

CREATE FUNCTION public.refresh_pending_club_rating_deadline(p_player_id uuid, p_deadline date)
RETURNS integer LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_count integer;
  v_pattern text := '((?:next (?:mandatory renewal|renewal deadline): |next renewal deadline is ))[0-9]{4}-[0-9]{2}-[0-9]{2}';
  v_replacement text := chr(92) || '1' || to_char(p_deadline, 'YYYY-MM-DD');
BEGIN
  UPDATE public.club_rating_notifications n
  SET message_body = regexp_replace(n.message_body, v_pattern, v_replacement, 'gi')
  WHERE n.club_rating_player_id = p_player_id
    AND n.delivery_status = 'pending'
    AND n.notification_type IN ('initial_qualification', 'optional_improvement',
      'mandatory_renewal', 'historical_transition', 'renewal_extended')
    AND n.message_body <> regexp_replace(n.message_body, v_pattern, v_replacement, 'gi');
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

CREATE FUNCTION public.advance_club_rating_renewal(p_player_id uuid, p_session_id uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_deadline date;
BEGIN
  UPDATE public.club_rating_players p
  SET period_start = eligible.session_date,
      period_deadline = (eligible.session_date + INTERVAL '3 months')::date,
      updated_at = now()
  FROM public.eligible_club_rating_renewal_dates(p_player_id) eligible
  WHERE p.id = p_player_id AND eligible.session_id = p_session_id
    AND p.rating_status = 'qualified'
    AND eligible.session_date >= p.qualification_date
    AND (p.period_start IS NULL OR eligible.session_date > p.period_start)
    AND (p.period_deadline IS NULL OR
         (eligible.session_date + INTERVAL '3 months')::date >= p.period_deadline)
  RETURNING p.period_deadline INTO v_deadline;

  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM public.refresh_pending_club_rating_deadline(p_player_id, v_deadline);
  RETURN true;
END;
$$;

CREATE FUNCTION public.queue_club_rating_renewal_result(
  p_session_id uuid, p_player_id uuid, p_outcome text, p_rating_before numeric
)
RETURNS integer LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_count integer;
BEGIN
  INSERT INTO public.club_rating_notifications (
    session_id, club_rating_player_id, notification_type, recipient_email, subject, message_body
  )
  SELECT p_session_id, p.id, p_outcome, trim(p.email),
    CASE WHEN p_outcome = 'optional_improvement' THEN 'Your PBK Club Rating Improvement'
      ELSE 'Your PBK Club Rating Renewal' END,
    format(E'Hi %s,\n\nYour Club Rating session is complete.\n%sOfficial rating: %s\nNext renewal deadline: %s\n\nEvery completed Club Rating session with at least six eligible PB Vision games starts a new three-calendar-month renewal period. Optional sessions can improve your official rating and preserve it if your scores are lower. Mandatory renewals may raise or lower your rating.\n\nPickleball Kingdom Lynnwood',
      split_part(p.full_name, ' ', 1),
      CASE WHEN p_rating_before IS DISTINCT FROM p.club_rating AND p_rating_before IS NOT NULL
        THEN format(E'Previous rating: %s\n', p_rating_before) ELSE '' END,
      p.club_rating, p.period_deadline)
  FROM public.club_rating_players p
  WHERE p.id = p_player_id AND p.rating_status = 'qualified'
    AND NOT coalesce(p.email_opted_out, true)
    AND trim(p.email) ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    AND NOT EXISTS (
      SELECT 1 FROM public.club_rating_notifications n
      WHERE n.session_id = p_session_id AND n.club_rating_player_id = p_player_id
        AND n.notification_type IN ('initial_qualification', 'optional_improvement',
          'mandatory_renewal', 'historical_transition', 'renewal_extended')
    )
  ON CONFLICT (session_id, club_rating_player_id, notification_type) DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.eligible_club_rating_renewal_dates(uuid),
  public.refresh_pending_club_rating_deadline(uuid,date),
  public.advance_club_rating_renewal(uuid,uuid),
  public.queue_club_rating_renewal_result(uuid,uuid,text,numeric)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.eligible_club_rating_renewal_dates(uuid),
  public.refresh_pending_club_rating_deadline(uuid,date),
  public.advance_club_rating_renewal(uuid,uuid),
  public.queue_club_rating_renewal_result(uuid,uuid,text,numeric) TO service_role;

CREATE OR REPLACE FUNCTION public.complete_club_rating_session(p_session_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_session public.club_rating_sessions%ROWTYPE;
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
  FROM public.club_rating_sessions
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
    FROM public.club_rating_session_players
    WHERE session_id = p_session_id
      AND attendance_status = 'attended'
  ) THEN
    RAISE EXCEPTION
      'No attended players in this session';
  END IF;

  -- Require recorded scores.
  IF NOT EXISTS (
    SELECT 1
    FROM public.club_rating_games
    WHERE session_id = p_session_id
  ) THEN
    RAISE EXCEPTION
      'Session has no recorded games';
  END IF;

  -- Validate every recorded score.
  IF EXISTS (
    SELECT 1
    FROM public.club_rating_games g
    LEFT JOIN public.club_rating_session_players sp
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
    FROM public.club_rating_games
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
    FROM public.club_rating_games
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
  UPDATE public.club_rating_sessions
  SET
    status = 'completed',
    updated_at = NOW()
  WHERE id = p_session_id;

  -- Serialize changes from different sessions that share players.
  PERFORM p.id
  FROM public.club_rating_players p
  JOIN public.club_rating_session_players sp ON sp.club_rating_player_id = p.id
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
    FROM public.club_rating_session_players sp
    JOIN public.club_rating_players p
      ON p.id = sp.club_rating_player_id
    LEFT JOIN public.club_rating_games g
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
    FROM public.calculate_club_rating_rolling(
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

      INSERT INTO public.club_rating_notifications (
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
        'info@pickleballkingdomlynnwood.com',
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
      FROM public.publish_initial_club_rating(
        v_player.id
      );

      v_published := v_published + 1;
      v_action := 'initial_qualification';

      INSERT INTO public.club_rating_podplay_updates (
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
      INSERT INTO public.club_rating_notifications (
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
        'info@pickleballkingdomlynnwood.com',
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

      IF v_valid_email AND NOT COALESCE((SELECT email_opted_out FROM public.club_rating_players WHERE id = v_player.id), true) THEN
        v_subject :=
          'Your Official PBK Club Rating Is Ready';

        v_body := format(
          'Hi %s,%s%sCongratulations! You have completed your PBK Club Rating qualification.%s%sYour official Club Rating: %s%sQualification date: %s%sNext mandatory renewal: %s%s%sEvery completed Club Rating session with at least six eligible PB Vision games starts a new three-calendar-month renewal period. Optional sessions can increase your official rating but will not lower it. Mandatory renewal results may increase or decrease your rating.%s%sYour PBK Club Rating is used for our club''s open play programs. Tournaments and other competitive events continue to use DUPR or other rating systems according to their rules.%s%sSee you on the courts!%sPickleball Kingdom Lynnwood',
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

        INSERT INTO public.club_rating_notifications (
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
      AND NOT COALESCE((SELECT email_opted_out FROM public.club_rating_players WHERE id = v_player.id), true) THEN

      v_subject :=
        'Your PBK Club Rating Progress';

      IF v_games >= 6 AND v_sessions = 1 THEN
        v_body := format(
          'Hi %s,%s%sYou have completed your first qualifying Club Rating session!%s%sYou have completed 1 of 2 required qualifying sessions. You need one more session with at least 6 PB Vision games to establish your official rating.%s%sYour PBK Club Rating will be used for club open plays. Tournaments and other competitive events continue to use DUPR or other rating systems as required.%s%sSee you on the courts!%sPickleball Kingdom Lynnwood',
          split_part(v_player.full_name, ' ', 1),
          E'\\\\n', E'\\\\n',
          E'\\\\n', E'\\\\n',
          E'\\\\n', E'\\\\n',
          E'\\\\n', E'\\\\n',
          E'\\\\n'
        );
      ELSE
        v_body := format(
          'Hi %s,%s%sThank you for participating in your Club Rating session.%s%sGames recorded this session: %s%sQualifying sessions completed: %s of 2%s%sA qualifying session requires at least 6 PB Vision games played within that same session. Games from separate incomplete sessions cannot be combined.%s%sPlease register for another Club Rating session to continue your qualification.%s%sYour PBK Club Rating is for club open plays. Tournaments and other competitive events use DUPR or other rating systems according to their rules.%s%sPickleball Kingdom Lynnwood',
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

      INSERT INTO public.club_rating_notifications (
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
        SELECT 1 FROM public.eligible_club_rating_renewal_dates(v_player.id) eligible
        WHERE eligible.session_id = p_session_id
      ) THEN

      -- Resolve staff overrides and due status against the previous deadline.
      v_classification := public.classify_club_rating_session(v_player.id, p_session_id);
      v_renewal_advanced := public.advance_club_rating_renewal(v_player.id, p_session_id);

      SELECT r.rolling_rating
      INTO v_rolling
      FROM public.calculate_club_rating_rolling(v_player.id) r;


      -- Retain the migration blend as a fallback when verified game history cannot provide 12 scores.
      IF v_rolling IS NULL
         AND v_classification = 'mandatory_renewal'
         AND NOT EXISTS (
           SELECT 1
           FROM public.club_rating_transition_renewals t
           WHERE t.club_rating_player_id = v_player.id
         )

         AND NOT EXISTS (
           SELECT 1
           FROM public.club_rating_history h
           WHERE h.club_rating_player_id = v_player.id
             AND h.reason = 'requalification'
         )
      THEN
        SELECT *
        INTO v_transition
        FROM public.calculate_club_rating_transition(
          v_player.id, p_session_id
        );

        IF FOUND THEN
          v_previous_rating := v_player.club_rating;
          v_new_rating := v_transition.blended_rating;
          v_action := 'historical_transition';

          INSERT INTO public.club_rating_transition_renewals (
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

          UPDATE public.club_rating_players
          SET club_rating = v_new_rating,
              updated_at = now()
          WHERE id = v_player.id;

          INSERT INTO public.club_rating_history (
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
            INSERT INTO public.club_rating_podplay_updates (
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

            INSERT INTO public.club_rating_notifications (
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
              'info@pickleballkingdomlynnwood.com',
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
          UPDATE public.club_rating_players
          SET club_rating = v_new_rating,
              updated_at = now()
          WHERE id = v_player.id;

          v_published := v_published + 1;

          INSERT INTO public.club_rating_history (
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
            INSERT INTO public.club_rating_podplay_updates (
              club_rating_player_id, session_id, rating,
              player_email_missing, staff_notes
            ) VALUES (
              v_player.id, p_session_id, v_new_rating,
              NOT v_valid_email, v_action
            ) ON CONFLICT (session_id, club_rating_player_id) DO NOTHING;

            INSERT INTO public.club_rating_notifications (
              session_id, club_rating_player_id, notification_type,
              recipient_email, subject, message_body
            ) VALUES (
              p_session_id, v_player.id, 'podplay_update',
              'info@pickleballkingdomlynnwood.com',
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
      PERFORM public.publish_club_rating_requalification(
        v_player.id
      );

      v_action := 'requalification';
      v_published := v_published + 1;
    END IF;

    -- Read the updated rating before queueing the session result and saving history.
    -- This remains inside the session completion transaction.
    SELECT p.club_rating
    INTO v_current_rating
    FROM public.club_rating_players p
    WHERE p.id = v_player.id;

    IF v_action = 'requalification' THEN
      PERFORM public.refresh_pending_club_rating_deadline(v_player.id, (
        SELECT period_deadline FROM public.club_rating_players WHERE id = v_player.id
      ));
      v_player_emails := v_player_emails + public.queue_club_rating_renewal_result(
        p_session_id, v_player.id, 'renewal_extended', v_player.club_rating
      );
    ELSIF v_classification IS NOT NULL AND
       (v_renewal_advanced OR v_current_rating IS DISTINCT FROM v_player.club_rating
        OR v_action IN ('historical_transition', 'mandatory_renewal')) THEN
      v_player_emails := v_player_emails + public.queue_club_rating_renewal_result(
        p_session_id, v_player.id,
        CASE WHEN v_action IN ('historical_transition', 'mandatory_renewal') THEN v_action
             WHEN v_current_rating IS DISTINCT FROM v_player.club_rating THEN 'optional_improvement'
             ELSE 'renewal_extended' END,
        v_player.club_rating
      );
    END IF;

    PERFORM public.save_club_rating_session_history(
      p_session_id,
      v_player.id,
      v_player.club_rating,
      v_current_rating,
      v_action
    );

    -- Synchronize stored game counters in the same transaction.
    PERFORM public.sync_club_rating_counters(v_player.id);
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
CREATE OR REPLACE FUNCTION public.correct_club_rating_video_completed(p_session_id uuid, p_video_id uuid, p_scores jsonb, p_reason text, p_staff_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_session public.club_rating_sessions%ROWTYPE;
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
  FROM public.club_rating_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND OR v_session.status <> 'completed' THEN
    RAISE EXCEPTION 'Session must be completed';
  END IF;

  IF (
    SELECT COUNT(*)
    FROM public.club_rating_games
    WHERE session_id = p_session_id
      AND video_id = p_video_id
  ) <> 4 THEN
    RAISE EXCEPTION 'Video must contain exactly four scores';
  END IF;

  IF (
    SELECT COUNT(DISTINCT club_rating_player_id)
    FROM public.club_rating_games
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
      FROM public.club_rating_games g
      WHERE g.session_id = p_session_id
        AND g.video_id = p_video_id
        AND g.club_rating_player_id::text = item->>'playerId'
    )
  ) THEN
    RAISE EXCEPTION 'Player list must match original video';
  END IF;

  -- A completion or correction for another session can share these players.
  PERFORM p.id
  FROM public.club_rating_players p
  WHERE p.id IN (
    SELECT club_rating_player_id
    FROM public.club_rating_games
    WHERE session_id = p_session_id AND video_id = p_video_id
  )
  ORDER BY p.id
  FOR UPDATE OF p;

  -- Prevent overwriting ratings from newer sessions.
  IF EXISTS (
    SELECT 1
    FROM public.club_rating_games g
    JOIN public.club_rating_sessions s
      ON s.id = g.session_id
    WHERE g.club_rating_player_id IN (
      SELECT club_rating_player_id
      FROM public.club_rating_games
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
    FROM public.club_rating_games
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
      INSERT INTO public.club_rating_score_corrections (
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

      UPDATE public.club_rating_games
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
    FROM public.club_rating_games g
    JOIN public.club_rating_score_corrections c
      ON c.game_id = g.id
    WHERE c.session_id = p_session_id
      AND c.video_id = p_video_id
      AND c.corrected_by = p_staff_user_id
      AND c.corrected_at >= transaction_timestamp()
  LOOP
    SELECT *
    INTO v_snapshot
    FROM public.club_rating_session_history
    WHERE session_id = p_session_id
      AND club_rating_player_id = v_player.id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Original session history not found';
    END IF;

    IF v_snapshot.rating_action = 'historical_transition' THEN
      -- Historical transitions use this session's top six
      -- PB Vision games, not the two-session rolling rating.
      SELECT public.calculate_club_rating_session_average(
        p_session_id,
        v_player.id
      )
      INTO v_rolling;
    ELSE
      SELECT rolling_rating
      INTO v_rolling
      FROM public.calculate_club_rating_rolling(v_player.id);
    END IF;

    SELECT club_rating
    INTO v_previous_official
    FROM public.club_rating_players
    WHERE id = v_player.id
    FOR UPDATE;

    v_action := v_snapshot.rating_action;
    v_new_official := v_snapshot.official_rating_after;

    IF v_action = 'historical_transition' THEN
      SELECT *
      INTO v_transition
      FROM public.club_rating_transition_renewals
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

      UPDATE public.club_rating_transition_renewals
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
      UPDATE public.club_rating_players
      SET
        club_rating = v_new_official,
        updated_at = now()
      WHERE id = v_player.id;

      INSERT INTO public.club_rating_history (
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
      UPDATE public.club_rating_podplay_updates
      SET
        rating = v_new_official,
        staff_notes = 'PB Vision score correction: ' ||
          trim(p_reason)
      WHERE club_rating_player_id = v_player.id
        AND status = 'pending'
        AND action_type = 'rating_update';

      -- Create a task only if no pending task exists.
      IF NOT FOUND THEN
        INSERT INTO public.club_rating_podplay_updates (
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
    IF public.advance_club_rating_renewal(v_player.id, p_session_id) THEN
      PERFORM public.queue_club_rating_renewal_result(
        p_session_id, v_player.id, 'renewal_extended', v_previous_official
      );
    END IF;
    PERFORM public.sync_club_rating_counters(v_player.id);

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
      FROM public.club_rating_games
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

    UPDATE public.club_rating_session_history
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
        FROM public.club_rating_games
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
          FROM public.club_rating_games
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
-- Capture recoverable records before changing production data.
CREATE TABLE pbk_staff.club_rating_renewal_backfill_20261208 (
  player_id uuid PRIMARY KEY,
  original_player jsonb NOT NULL,
  original_pending_notifications jsonb NOT NULL,
  new_period_start date NOT NULL,
  new_period_deadline date NOT NULL,
  pending_reminders_corrected integer NOT NULL DEFAULT 0,
  backed_up_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE pbk_staff.club_rating_renewal_backfill_20261208 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE pbk_staff.club_rating_renewal_backfill_20261208 FROM PUBLIC, anon, authenticated, service_role;

INSERT INTO pbk_staff.club_rating_renewal_backfill_20261208 (
  player_id, original_player, original_pending_notifications, new_period_start, new_period_deadline
)
SELECT p.id, to_jsonb(p), coalesce((
    SELECT jsonb_agg(to_jsonb(n) ORDER BY n.id)
    FROM public.club_rating_notifications n
    WHERE n.club_rating_player_id = p.id AND n.delivery_status = 'pending'
      AND n.notification_type IN ('initial_qualification', 'optional_improvement',
        'mandatory_renewal', 'historical_transition', 'renewal_extended')
  ), '[]'::jsonb), latest.session_date, (latest.session_date + INTERVAL '3 months')::date
FROM public.club_rating_players p
CROSS JOIN LATERAL (
  SELECT max(eligible.session_date) AS session_date
  FROM public.eligible_club_rating_renewal_dates(p.id) eligible
  WHERE eligible.session_date >= p.qualification_date AND eligible.session_date > p.period_start
) latest
WHERE p.rating_status = 'qualified'
  AND (latest.session_date + INTERVAL '3 months')::date > p.period_deadline;

DO $$
DECLARE
  v_player record;
  v_reminders integer;
BEGIN
  FOR v_player IN SELECT * FROM pbk_staff.club_rating_renewal_backfill_20261208 ORDER BY player_id LOOP
    UPDATE public.club_rating_players
    SET period_start = v_player.new_period_start, period_deadline = v_player.new_period_deadline, updated_at = now()
    WHERE id = v_player.player_id;

    v_reminders := public.refresh_pending_club_rating_deadline(v_player.player_id, v_player.new_period_deadline);
    UPDATE pbk_staff.club_rating_renewal_backfill_20261208
    SET pending_reminders_corrected = v_reminders WHERE player_id = v_player.player_id;

    PERFORM public.sync_club_rating_counters(v_player.player_id);
  END LOOP;
END;
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
