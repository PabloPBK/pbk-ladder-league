BEGIN;

CREATE FUNCTION public.facility_gift_certificate_summary(p_facility text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  WITH balances AS (
    SELECT verification_status, remaining_gift_cents, remaining_club_credit_cents
    FROM public.facility_gift_certificate_inventory
    WHERE facility_code = p_facility
    UNION ALL
    SELECT verification_status, remaining_gift_cents, 0
    FROM public.facility_gift_certificates
    WHERE facility_code = p_facility
  )
  SELECT jsonb_build_object(
    'pending_count', count(*) FILTER (WHERE verification_status = 'pending'),
    'outstanding_gift_cents', coalesce(sum(remaining_gift_cents) FILTER (WHERE verification_status = 'open'), 0),
    'outstanding_club_credit_cents', coalesce(sum(remaining_club_credit_cents) FILTER (WHERE verification_status = 'open'), 0)
  )
  FROM balances;
$$;

REVOKE ALL ON FUNCTION public.facility_gift_certificate_summary(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.facility_gift_certificate_summary(text) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
