BEGIN;

CREATE TABLE public.club_rating_email_cutover (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  enabled_after timestamptz
);
INSERT INTO public.club_rating_email_cutover DEFAULT VALUES;

CREATE TABLE public.club_rating_email_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club text NOT NULL CHECK (club IN ('lynnwood','poulsbo')),
  source text NOT NULL CHECK (source IN ('notification','announcement','podplay','test')),
  source_id uuid NOT NULL,
  player_id uuid,
  retry_of uuid UNIQUE REFERENCES public.club_rating_email_deliveries(id),
  requested_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  recipient_email text NOT NULL,
  subject text NOT NULL,
  message_body text NOT NULL,
  notification_type text NOT NULL,
  staff_notice boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN
    ('pending','sending','sent','delivered','delayed','bounced','failed','suppressed','complained','cancelled','unconfirmed')),
  provider_id uuid UNIQUE,
  provider_event text,
  failure_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  claimed_at timestamptz,
  sent_at timestamptz,
  checked_at timestamptz,
  CHECK (source <> 'test' OR (recipient_email = 'delivered@resend.dev' AND player_id IS NULL))
);
CREATE UNIQUE INDEX club_rating_email_original ON public.club_rating_email_deliveries(club,source,source_id) WHERE retry_of IS NULL;
CREATE INDEX club_rating_email_player_history ON public.club_rating_email_deliveries(club,player_id,created_at DESC);
CREATE INDEX club_rating_email_pending ON public.club_rating_email_deliveries(created_at,id) WHERE status = 'pending';
CREATE INDEX club_rating_email_status_check ON public.club_rating_email_deliveries(checked_at,sent_at)
  WHERE provider_id IS NOT NULL AND status IN ('sent','delayed','delivered');
CREATE INDEX club_rating_email_blocked_address ON public.club_rating_email_deliveries(lower(recipient_email))
  WHERE status IN ('bounced','suppressed','complained');

ALTER TABLE public.club_rating_email_cutover ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_rating_email_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.club_rating_email_cutover, public.club_rating_email_deliveries FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.club_rating_email_cutover TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.club_rating_email_deliveries TO service_role;

CREATE FUNCTION public.stage_club_rating_resend(p_club text, p_source text, p_id uuid, p_renewals_only boolean)
RETURNS boolean LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  venue text := CASE p_club WHEN 'lynnwood' THEN 'public' WHEN 'poulsbo' THEN 'pbk_poulsbo_rating' END;
  queue_name text := CASE p_source WHEN 'notification' THEN 'club_rating_notifications'
    WHEN 'announcement' THEN 'club_rating_announcement_emails' END;
  cutoff timestamptz;
  item jsonb;
  kind text;
BEGIN
  IF venue IS NULL OR queue_name IS NULL THEN RAISE EXCEPTION 'Invalid Club Rating queue'; END IF;
  SELECT enabled_after INTO cutoff FROM public.club_rating_email_cutover;
  IF cutoff IS NULL THEN RETURN false; END IF;
  EXECUTE format('UPDATE %I.%I AS q SET delivery_status = ''sending''
    WHERE id = $1 AND delivery_status = ''pending'' AND created_at >= $2
      AND (NOT $3 OR coalesce((to_jsonb(q)->>''automatic_renewal_delivery'')::boolean,false))
    RETURNING to_jsonb(q)', venue, queue_name)
    INTO item USING p_id, cutoff, p_renewals_only;
  IF item IS NULL THEN RETURN false; END IF;
  kind := coalesce(item->>'notification_type','rating_announcement');
  INSERT INTO public.club_rating_email_deliveries
    (club, source, source_id, player_id, recipient_email, subject, message_body, notification_type, staff_notice)
  VALUES (p_club,p_source,p_id,(item->>'club_rating_player_id')::uuid,item->>'recipient_email',item->>'subject',
    item->>'message_body',kind,kind IN ('missing_email','podplay_update'));
  RETURN true;
END;
$$;

CREATE FUNCTION public.finish_club_rating_resend(p_id uuid, p_status text, p_provider_id uuid, p_reason text)
RETURNS boolean LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  item public.club_rating_email_deliveries%ROWTYPE;
  venue text;
  queue_name text;
BEGIN
  IF p_status NOT IN ('sent','failed','cancelled','suppressed','unconfirmed') OR
    (p_status = 'sent' AND p_provider_id IS NULL) THEN RAISE EXCEPTION 'Invalid send outcome'; END IF;
  UPDATE public.club_rating_email_deliveries SET status=p_status, provider_id=p_provider_id,
    failure_reason=p_reason, sent_at=CASE WHEN p_status='sent' THEN now() END
    WHERE id=p_id AND status='sending' RETURNING * INTO item;
  IF NOT FOUND THEN RETURN false; END IF;
  IF item.retry_of IS NULL AND item.source IN ('notification','announcement') THEN
    venue := CASE item.club WHEN 'lynnwood' THEN 'public' ELSE 'pbk_poulsbo_rating' END;
    queue_name := CASE item.source WHEN 'notification' THEN 'club_rating_notifications' ELSE 'club_rating_announcement_emails' END;
    EXECUTE format('UPDATE %I.%I SET delivery_status=$1, last_error=$2, sent_at=$3 WHERE id=$4 AND delivery_status=''sending''',
      venue,queue_name) USING
      CASE WHEN p_status IN ('sent','cancelled') THEN p_status ELSE 'failed' END,p_reason,item.sent_at,item.source_id;
  END IF;
  RETURN true;
END;
$$;

CREATE FUNCTION public.retry_club_rating_resend(p_club text, p_player uuid, p_previous uuid, p_actor uuid, p_email text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  item public.club_rating_email_deliveries%ROWTYPE;
  venue text := CASE p_club WHEN 'lynnwood' THEN 'public' WHEN 'poulsbo' THEN 'pbk_poulsbo_rating' END;
  player_opted_out boolean;
  current_email text;
  target_email text;
  queued_id uuid;
BEGIN
  SELECT * INTO item FROM public.club_rating_email_deliveries d
    WHERE d.id=p_previous AND d.club=p_club AND d.player_id=p_player AND NOT d.staff_notice FOR UPDATE;
  IF NOT FOUND OR venue IS NULL OR NOT EXISTS (SELECT 1 FROM public.club_rating_email_cutover WHERE enabled_after IS NOT NULL) THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Email retry is unavailable.';
  END IF;
  IF item.status NOT IN ('failed','bounced') OR EXISTS (SELECT 1 FROM public.club_rating_email_deliveries
      WHERE retry_of=p_previous OR (club=p_club AND player_id=p_player AND status IN ('complained','suppressed'))) THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='This email cannot be retried.';
  END IF;
  EXECUTE format('SELECT email_opted_out,email FROM %I.club_rating_players WHERE id=$1 FOR UPDATE',venue)
    INTO player_opted_out,current_email USING p_player;
  IF coalesce(player_opted_out,true) THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='The player has opted out or is unavailable.';
  END IF;
  target_email := lower(btrim(coalesce(p_email,current_email,'')));
  IF length(target_email) > 254 OR target_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Enter a valid player email.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.club_rating_email_deliveries
    WHERE lower(recipient_email)=target_email AND status IN ('bounced','suppressed','complained')) THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='This address is blocked from retry.';
  END IF;
  IF target_email IS DISTINCT FROM current_email THEN
    EXECUTE format('UPDATE %I.club_rating_players SET email=$1 WHERE id=$2',venue) USING target_email,p_player;
  END IF;
  INSERT INTO public.club_rating_email_deliveries(club,source,source_id,player_id,retry_of,requested_by,
    recipient_email,subject,message_body,notification_type)
  VALUES (item.club,item.source,item.source_id,item.player_id,item.id,p_actor,target_email,item.subject,item.message_body,item.notification_type)
  RETURNING id INTO queued_id;
  RETURN queued_id;
END;
$$;

REVOKE ALL ON FUNCTION public.stage_club_rating_resend(text,text,uuid,boolean),
  public.finish_club_rating_resend(uuid,text,uuid,text),
  public.retry_club_rating_resend(text,uuid,uuid,uuid,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.stage_club_rating_resend(text,text,uuid,boolean),
  public.finish_club_rating_resend(uuid,text,uuid,text),
  public.retry_club_rating_resend(text,uuid,uuid,uuid,text) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
