BEGIN;

ALTER TABLE public.facility_gift_certificates
  ALTER COLUMN podplay_receipt DROP NOT NULL,
  ADD CONSTRAINT gift_certificate_receipt_not_training CHECK (upper(btrim(podplay_receipt)) <> 'TRAINING-0000'),
  ADD COLUMN sold_by_employee_id uuid REFERENCES public.communication_employees(id) ON DELETE SET NULL,
  ADD COLUMN sold_by_name text,
  ADD COLUMN entered_by_name text,
  ADD COLUMN sale_date date,
  ADD COLUMN sales_version integer NOT NULL DEFAULT 0;

CREATE TABLE public.facility_gift_certificate_sales_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  facility_code text NOT NULL,
  certificate_number integer NOT NULL,
  action text NOT NULL,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_database_role text NOT NULL DEFAULT current_user,
  previous jsonb,
  updated jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX gift_certificate_sales_correction_once
  ON public.facility_gift_certificate_sales_audit (facility_code, certificate_number)
  WHERE action = 'historical_sales_correction';
ALTER TABLE public.facility_gift_certificate_sales_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.facility_gift_certificate_sales_audit FROM PUBLIC, anon, authenticated, service_role;
GRANT INSERT ON public.facility_gift_certificate_sales_audit TO service_role;
GRANT UPDATE (sold_by_employee_id, sold_by_name, entered_by_name, sale_date, podplay_receipt, sales_version)
  ON public.facility_gift_certificates TO service_role;

CREATE OR REPLACE FUNCTION public.issue_facility_gift_certificate(
  p_id uuid, p_facility text, p_receipt text, p_amount_cents integer,
  p_purchaser text, p_recipient text, p_actor uuid, p_allow_repeat boolean, p_message text
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  certificate public.facility_gift_certificates%ROWTYPE;
BEGIN
  IF nullif(btrim(p_receipt), '') IS NULL OR upper(btrim(p_receipt)) = 'TRAINING-0000' THEN
    RETURN jsonb_build_object('status', 'invalid_receipt');
  END IF;
  -- A retry and a separate purchase using the same receipt have different meanings.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended(p_facility || ':' || lower(p_receipt), 1));

  SELECT * INTO certificate FROM public.facility_gift_certificates WHERE id = p_id;
  IF FOUND THEN
    IF certificate.issued_by IS DISTINCT FROM p_actor OR certificate.facility_code <> p_facility
      OR certificate.podplay_receipt IS DISTINCT FROM p_receipt OR certificate.amount_cents <> p_amount_cents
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

  RETURN jsonb_build_object('status', 'issued', 'certificate', to_jsonb(certificate) - 'issued_by' - 'verified_by' - 'facility_code' - 'purchaser_key' - 'receipt_key');
END;
$$;

CREATE FUNCTION public.issue_facility_gift_sale(
  p_id uuid, p_facility text, p_receipt text, p_amount_cents integer, p_purchaser text,
  p_recipient text, p_actor uuid, p_allow_repeat boolean, p_message text, p_seller uuid, p_entered_name text
)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  existing public.facility_gift_certificates%ROWTYPE;
  seller text;
  result jsonb;
BEGIN
  IF p_actor IS NULL OR nullif(btrim(p_receipt), '') IS NULL OR upper(btrim(p_receipt)) = 'TRAINING-0000' THEN
    RETURN jsonb_build_object('status', 'invalid_receipt');
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  SELECT * INTO existing FROM public.facility_gift_certificates WHERE id=p_id;
  IF FOUND AND existing.sold_by_employee_id IS DISTINCT FROM p_seller THEN
    RETURN jsonb_build_object('status', 'conflict');
  END IF;
  IF existing.id IS NULL THEN
    SELECT display_name INTO seller FROM public.communication_employees
      WHERE id=p_seller AND active AND facilities @> ARRAY[p_facility];
    IF seller IS NULL THEN RETURN jsonb_build_object('status', 'invalid_seller'); END IF;
  END IF;
  result := public.issue_facility_gift_certificate(p_id,p_facility,p_receipt,p_amount_cents,p_purchaser,
    p_recipient,p_actor,p_allow_repeat,p_message);
  IF result->>'status'='issued' AND existing.id IS NULL THEN
    UPDATE public.facility_gift_certificates SET sold_by_employee_id=p_seller, sold_by_name=seller,
      entered_by_name=p_entered_name, sale_date=(now() AT TIME ZONE 'America/Los_Angeles')::date
    WHERE id=p_id RETURNING * INTO existing;
    RETURN jsonb_set(result,'{certificate}', to_jsonb(existing) - 'issued_by' - 'verified_by'
      - 'facility_code' - 'purchaser_key' - 'receipt_key');
  END IF;
  RETURN result;
END;
$$;

CREATE FUNCTION public.correct_facility_gift_sale(
  p_facility text, p_number integer, p_version integer, p_actor uuid, p_seller uuid, p_receipt text, p_sale_date date
)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  old_row public.facility_gift_certificates%ROWTYPE;
  new_row public.facility_gift_certificates%ROWTYPE;
  seller text;
BEGIN
  IF p_actor IS NULL OR upper(btrim(p_receipt))='TRAINING-0000' THEN RETURN 'invalid_receipt'; END IF;
  IF p_receipt IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(p_facility || ':' || lower(p_receipt), 1));
  END IF;
  SELECT * INTO old_row FROM public.facility_gift_certificates
    WHERE facility_code=p_facility AND certificate_number=p_number FOR UPDATE;
  IF NOT FOUND OR old_row.sales_version <> p_version THEN RETURN 'conflict'; END IF;
  IF p_seller IS NOT NULL THEN
    SELECT display_name INTO seller FROM public.communication_employees
      WHERE id=p_seller AND active AND facilities @> ARRAY[p_facility];
    IF seller IS NULL THEN RETURN 'invalid_seller'; END IF;
  END IF;
  IF p_receipt IS NOT NULL AND old_row.receipt_key IS DISTINCT FROM lower(p_receipt)
    AND EXISTS (SELECT 1 FROM public.facility_gift_certificates
      WHERE facility_code=p_facility AND receipt_key=lower(p_receipt) AND id<>old_row.id)
    THEN RETURN 'duplicate'; END IF;

  UPDATE public.facility_gift_certificates
    SET sold_by_employee_id=coalesce(p_seller,sold_by_employee_id), sold_by_name=coalesce(seller,sold_by_name),
        podplay_receipt=coalesce(p_receipt,podplay_receipt), sale_date=coalesce(p_sale_date,sale_date), sales_version=sales_version+1
    WHERE id=old_row.id RETURNING * INTO new_row;
  INSERT INTO public.facility_gift_certificate_sales_audit
    (facility_code,certificate_number,action,actor_user_id,previous,updated)
    VALUES (p_facility,p_number,'management_correction',p_actor,to_jsonb(old_row),to_jsonb(new_row));
  RETURN 'saved';
END;
$$;

REVOKE ALL ON FUNCTION public.issue_facility_gift_sale(uuid,text,text,integer,text,text,uuid,boolean,text,uuid,text),
  public.correct_facility_gift_sale(text,integer,integer,uuid,uuid,text,date) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.issue_facility_gift_sale(uuid,text,text,integer,text,text,uuid,boolean,text,uuid,text),
  public.correct_facility_gift_sale(text,integer,integer,uuid,uuid,text,date) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
