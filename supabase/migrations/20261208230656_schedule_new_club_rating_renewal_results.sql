BEGIN;

ALTER TABLE public.club_rating_notifications
  ADD COLUMN automatic_renewal_delivery boolean NOT NULL DEFAULT false;

-- Include results produced under the new policy before the email worker went live.
-- Existing templates do not contain this policy text.
UPDATE public.club_rating_notifications
SET automatic_renewal_delivery = true
WHERE delivery_status = 'pending'
  AND notification_type IN ('initial_qualification', 'optional_improvement',
    'mandatory_renewal', 'historical_transition', 'renewal_extended')
  AND strpos(message_body, 'Every completed Club Rating session with at least six eligible PB Vision games starts a new three-calendar-month renewal period.') > 0;

CREATE FUNCTION pbk_staff.mark_club_rating_renewal_delivery()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  NEW.automatic_renewal_delivery := NEW.notification_type IN (
    'initial_qualification', 'optional_improvement',
    'mandatory_renewal', 'historical_transition', 'renewal_extended'
  );
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION pbk_staff.mark_club_rating_renewal_delivery() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER mark_club_rating_renewal_delivery
BEFORE INSERT ON public.club_rating_notifications
FOR EACH ROW EXECUTE FUNCTION pbk_staff.mark_club_rating_renewal_delivery();

CREATE INDEX club_rating_notifications_automatic_renewal_queue
ON public.club_rating_notifications (created_at)
WHERE delivery_status = 'pending' AND automatic_renewal_delivery;

NOTIFY pgrst, 'reload schema';
COMMIT;
