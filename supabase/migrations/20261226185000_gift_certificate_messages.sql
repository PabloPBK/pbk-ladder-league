BEGIN;

ALTER TABLE public.facility_gift_certificates
  ADD COLUMN gift_message text
  CHECK (char_length(gift_message) BETWEEN 1 AND 120 AND gift_message !~ '[[:cntrl:]]');

CREATE FUNCTION public.issue_facility_gift_certificate(
  p_id uuid, p_facility text, p_receipt text, p_amount_cents integer,
  p_purchaser text, p_recipient text, p_actor uuid, p_allow_repeat boolean, p_message text
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  certificate public.facility_gift_certificates%ROWTYPE;
BEGIN
  -- A retry and a separate purchase using the same receipt have different meanings.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended(p_facility || ':' || lower(p_receipt), 1));

  SELECT * INTO certificate FROM public.facility_gift_certificates WHERE id = p_id;
  IF FOUND THEN
    IF certificate.issued_by IS DISTINCT FROM p_actor OR certificate.facility_code <> p_facility
      OR certificate.podplay_receipt <> p_receipt OR certificate.amount_cents <> p_amount_cents
      OR certificate.purchaser IS DISTINCT FROM p_purchaser OR certificate.recipient IS DISTINCT FROM p_recipient
      OR certificate.gift_message IS DISTINCT FROM p_message THEN
      RETURN jsonb_build_object('status', 'conflict');
    END IF;
  ELSE
    IF NOT coalesce(p_allow_repeat, false) AND EXISTS (
      SELECT 1 FROM public.facility_gift_certificates
      WHERE facility_code = p_facility AND receipt_key = lower(p_receipt)
    ) THEN
      RETURN jsonb_build_object('status', 'duplicate');
    END IF;

    INSERT INTO public.facility_gift_certificates
      (id, facility_code, podplay_receipt, amount_cents, purchaser, recipient, issued_by, gift_message)
    VALUES (p_id, p_facility, p_receipt, p_amount_cents, p_purchaser, p_recipient, p_actor, p_message)
    RETURNING * INTO certificate;
  END IF;

  RETURN jsonb_build_object('status', 'issued', 'certificate', to_jsonb(certificate) - 'issued_by' - 'facility_code' - 'purchaser_key' - 'receipt_key');
END;
$$;

-- Keep the original RPC signature available during deployment and rollback.
CREATE OR REPLACE FUNCTION public.issue_facility_gift_certificate(
  p_id uuid, p_facility text, p_receipt text, p_amount_cents integer,
  p_purchaser text, p_recipient text, p_actor uuid, p_allow_repeat boolean
)
RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $$
  SELECT public.issue_facility_gift_certificate(
    p_id, p_facility, p_receipt, p_amount_cents, p_purchaser, p_recipient, p_actor, p_allow_repeat, NULL::text
  );
$$;

REVOKE ALL ON FUNCTION public.issue_facility_gift_certificate(uuid,text,text,integer,text,text,uuid,boolean,text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.issue_facility_gift_certificate(uuid,text,text,integer,text,text,uuid,boolean,text)
  TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
