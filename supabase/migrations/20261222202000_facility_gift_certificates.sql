BEGIN;

CREATE TABLE public.facility_gift_certificates (
  id uuid PRIMARY KEY,
  certificate_number integer GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  facility_code text NOT NULL CHECK (facility_code IN ('lynnwood', 'poulsbo')),
  podplay_receipt text NOT NULL CHECK (char_length(podplay_receipt) BETWEEN 1 AND 80 AND podplay_receipt = btrim(podplay_receipt)),
  receipt_key text GENERATED ALWAYS AS (lower(podplay_receipt)) STORED,
  amount_cents integer NOT NULL CHECK (amount_cents BETWEEN 1 AND 999999999),
  purchaser text CHECK (char_length(purchaser) BETWEEN 1 AND 80),
  purchaser_key text GENERATED ALWAYS AS (lower(purchaser)) STORED,
  recipient text CHECK (char_length(recipient) BETWEEN 1 AND 80),
  issued_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  issued_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX facility_gift_certificates_receipt
  ON public.facility_gift_certificates (facility_code, receipt_key);
CREATE INDEX facility_gift_certificates_purchaser
  ON public.facility_gift_certificates (facility_code, purchaser_key);
CREATE INDEX facility_gift_certificates_recent
  ON public.facility_gift_certificates (facility_code, issued_at DESC, certificate_number DESC);

ALTER TABLE public.facility_gift_certificates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.facility_gift_certificates FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON public.facility_gift_certificates TO service_role;

CREATE FUNCTION public.issue_facility_gift_certificate(
  p_id uuid, p_facility text, p_receipt text, p_amount_cents integer,
  p_purchaser text, p_recipient text, p_actor uuid, p_allow_repeat boolean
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
      OR certificate.purchaser IS DISTINCT FROM p_purchaser OR certificate.recipient IS DISTINCT FROM p_recipient THEN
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
      (id, facility_code, podplay_receipt, amount_cents, purchaser, recipient, issued_by)
    VALUES (p_id, p_facility, p_receipt, p_amount_cents, p_purchaser, p_recipient, p_actor)
    RETURNING * INTO certificate;
  END IF;

  RETURN jsonb_build_object('status', 'issued', 'certificate', to_jsonb(certificate) - 'issued_by' - 'facility_code' - 'purchaser_key' - 'receipt_key');
END;
$$;

REVOKE ALL ON FUNCTION public.issue_facility_gift_certificate(uuid,text,text,integer,text,text,uuid,boolean)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.issue_facility_gift_certificate(uuid,text,text,integer,text,text,uuid,boolean) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
