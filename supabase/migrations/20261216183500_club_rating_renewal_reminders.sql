BEGIN;

ALTER TABLE public.club_rating_email_deliveries
  DROP CONSTRAINT club_rating_email_deliveries_source_check,
  ADD CONSTRAINT club_rating_email_deliveries_source_check
    CHECK (source IN ('notification','announcement','podplay','test','renewal_reminder'));

CREATE FUNCTION public.queue_club_rating_renewal_reminders()
RETURNS integer
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  WITH local_day AS (
    SELECT (now() AT TIME ZONE 'America/Los_Angeles')::date AS today
  ), eligible AS (
    SELECT 'lynnwood'::text AS club, 'Lynnwood'::text AS facility, id, email, period_deadline
    FROM public.club_rating_players, local_day
    WHERE rating_status = 'qualified' AND NOT email_opted_out
      AND period_deadline BETWEEN today AND today + 7
    UNION ALL
    SELECT 'poulsbo', 'Poulsbo', id, email, period_deadline
    FROM pbk_poulsbo_rating.club_rating_players, local_day
    WHERE rating_status = 'qualified' AND NOT email_opted_out
      AND period_deadline BETWEEN today AND today + 7
  ), queued AS (
    INSERT INTO public.club_rating_email_deliveries
      (club, source, source_id, player_id, recipient_email, subject, message_body, notification_type)
    SELECT club, 'renewal_reminder', md5(id::text || '/' || to_char(period_deadline, 'YYYY-MM-DD'))::uuid,
      id, lower(btrim(email)), 'Your PBK Club Rating Renewal Reminder',
      format(E'Your Pickleball Kingdom %s Club Rating is due for renewal on %s.\n\nPlease book a Club Rating session and complete at least six eligible PB Vision games in that session by your renewal deadline. If you have already booked your session, you can keep that booking.\n\nSee you on the courts!\nPickleball Kingdom %s',
        facility, to_char(period_deadline, 'FMMonth FMDD, YYYY'), facility),
      'renewal_reminder'
    FROM eligible e
    WHERE EXISTS (SELECT 1 FROM public.club_rating_email_cutover WHERE enabled_after IS NOT NULL)
      AND length(btrim(email)) <= 254
      AND btrim(email) ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
      AND NOT EXISTS (
        SELECT 1 FROM public.club_rating_email_deliveries d
        WHERE d.status IN ('suppressed','complained')
          AND (lower(d.recipient_email) = lower(btrim(e.email))
            OR (d.club = e.club AND d.player_id = e.id))
      )
    ORDER BY period_deadline, club, id
    ON CONFLICT (club, source, source_id) WHERE retry_of IS NULL DO NOTHING
    RETURNING 1
  )
  SELECT count(*)::integer FROM queued;
$$;

REVOKE ALL ON FUNCTION public.queue_club_rating_renewal_reminders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.queue_club_rating_renewal_reminders() TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
