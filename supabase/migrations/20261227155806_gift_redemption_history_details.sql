BEGIN;
-- Optional metadata for past redemptions; never fabricate a ledger entry, employee ID or timestamp.
CREATE TABLE public.facility_gift_redemption_history (
  facility_code text NOT NULL CHECK (facility_code IN ('lynnwood','poulsbo')),
  kind text NOT NULL CHECK (kind IN ('historical','issued')),
  certificate_number integer NOT NULL CHECK (certificate_number>0),
  redemption_date date,
  customer_name text CHECK (length(customer_name)<=120),
  employee_name text CHECK (length(employee_name)<=120),
  podplay_account text CHECK (length(podplay_account)<=200),
  transaction_reference text CHECK (length(transaction_reference)<=200),
  notes text CHECK (length(notes)<=2000),
  version integer NOT NULL DEFAULT 1 CHECK(version>0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid NOT NULL,
  PRIMARY KEY(facility_code,kind,certificate_number)
);
ALTER TABLE public.facility_gift_redemption_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.facility_gift_redemption_history FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE ON public.facility_gift_redemption_history TO service_role;

CREATE OR REPLACE VIEW public.facility_gift_lookup WITH (security_invoker=true) AS
WITH records AS (
  SELECT 'issued'::text AS kind, facility_code, id::text AS id,certificate_number,podplay_receipt,amount_cents,purchaser,recipient,
    organization,gift_message,issued_at,sold_by_employee_id,sold_by_name,entered_by_name,sale_date,sales_version,
    verification_status,verification_version,NULL::text AS notes,
    (verification_status='open' AND remaining_gift_cents IS DISTINCT FROM amount_cents) AS needs_review
  FROM public.facility_gift_certificates
  UNION ALL
  SELECT 'historical',facility_code,'historical-'||certificate_number,certificate_number,podplay_receipt,coalesce(verified_value_cents,recorded_gift_cents),purchaser,
    recipient,organization,NULL,imported_at,NULL,sold_by_name,entered_by_name,sale_date,0,verification_status,verification_version,notes,
    (verification_status='open' AND (coalesce(verified_value_cents,recorded_gift_cents)<=0 OR remaining_gift_cents IS DISTINCT FROM coalesce(verified_value_cents,recorded_gift_cents)
     OR coalesce(remaining_club_credit_cents,0)>0))
  FROM public.facility_gift_certificate_inventory
)
SELECT records.*, r.state AS redemption_state,r.employee_name AS redemption_employee,
  r.completed_at AS redemption_date,r.amount_cents AS redemption_value,r.podplay_account,
  r.transaction_reference,r.notes AS redemption_notes,
  h.redemption_date AS historical_redemption_date,h.customer_name AS historical_redemption_customer,
  h.employee_name AS historical_redemption_employee,h.podplay_account AS historical_redemption_account,
  h.transaction_reference AS historical_redemption_reference,h.notes AS historical_redemption_notes,
  coalesce(h.version,0) AS historical_redemption_version
FROM records LEFT JOIN public.facility_gift_redemptions r
ON r.facility_code=records.facility_code AND r.kind=records.kind AND r.certificate_number=records.certificate_number
  AND r.state IN ('reserved','completed')
LEFT JOIN public.facility_gift_redemption_history h
ON h.facility_code=records.facility_code AND h.kind=records.kind AND h.certificate_number=records.certificate_number;


CREATE FUNCTION public.save_gift_redemption_history(
  p_facility text,p_kind text,p_number integer,p_actor uuid,p_verification_version integer,p_history_version integer,
  p_confirm_prior boolean,p_date date,p_customer text,p_employee text,p_account text,p_reference text,p_notes text
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE cert record; history_before public.facility_gift_redemption_history%ROWTYPE; history_after public.facility_gift_redemption_history%ROWTYPE;
  prior_redemption boolean;
BEGIN
  IF p_actor IS NULL OR p_kind NOT IN ('historical','issued') OR p_facility NOT IN ('lynnwood','poulsbo') OR p_number<=0
    OR p_verification_version<0 OR p_history_version<0 OR p_date>(now() AT TIME ZONE 'America/Los_Angeles')::date
    OR length(p_customer)>120 OR length(p_employee)>120 OR length(p_account)>200 OR length(p_reference)>200 OR length(p_notes)>2000
    THEN RETURN 'invalid'; END IF;
  IF p_kind='historical' THEN
    PERFORM 1 FROM public.facility_gift_certificate_inventory WHERE facility_code=p_facility AND certificate_number=p_number FOR UPDATE;
  ELSE
    PERFORM 1 FROM public.facility_gift_certificates WHERE facility_code=p_facility AND certificate_number=p_number FOR UPDATE;
  END IF;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  SELECT * INTO cert FROM public.facility_gift_lookup WHERE facility_code=p_facility AND kind=p_kind AND certificate_number=p_number;
  IF cert.verification_version<>p_verification_version OR cert.redemption_state IS NOT NULL
    OR cert.verification_status='void' OR cert.needs_review OR cert.amount_cents<=0 THEN RETURN 'unavailable'; END IF;
  prior_redemption := cert.verification_status<>'redeemed';
  IF prior_redemption AND (p_kind<>'historical' OR cert.verification_status NOT IN ('pending','open')
    OR NOT coalesce(p_confirm_prior,false)) THEN RETURN 'unavailable'; END IF;
  SELECT * INTO history_before FROM public.facility_gift_redemption_history
    WHERE facility_code=p_facility AND kind=p_kind AND certificate_number=p_number FOR UPDATE;
  IF coalesce(history_before.version,0)<>p_history_version THEN RETURN 'conflict'; END IF;

  -- Explicit management confirmation records a prior transfer only; it never sends money or opens a new redemption.
  IF prior_redemption THEN
    PERFORM set_config('pbk.gift_operation','authorized',true);
    UPDATE public.facility_gift_certificate_inventory SET verification_status='redeemed',
      remaining_gift_cents=0,remaining_club_credit_cents=0,verified_at=now(),verified_by=p_actor,
      verification_version=verification_version+1 WHERE facility_code=p_facility AND certificate_number=p_number;
    PERFORM set_config('pbk.gift_operation','',true);
  END IF;
  INSERT INTO public.facility_gift_redemption_history(facility_code,kind,certificate_number,redemption_date,customer_name,employee_name,
    podplay_account,transaction_reference,notes,updated_by)
    VALUES(p_facility,p_kind,p_number,p_date,nullif(btrim(p_customer),''),nullif(btrim(p_employee),''),
      nullif(btrim(p_account),''),nullif(btrim(p_reference),''),nullif(btrim(p_notes),''),p_actor)
    ON CONFLICT(facility_code,kind,certificate_number) DO UPDATE SET redemption_date=excluded.redemption_date,
      customer_name=excluded.customer_name,employee_name=excluded.employee_name,podplay_account=excluded.podplay_account,
      transaction_reference=excluded.transaction_reference,notes=excluded.notes,updated_by=excluded.updated_by,updated_at=now(),
      version=public.facility_gift_redemption_history.version+1
    RETURNING * INTO history_after;
  INSERT INTO public.facility_gift_certificate_sales_audit(facility_code,certificate_number,action,actor_user_id,previous,updated)
    VALUES(p_facility,p_number,CASE WHEN prior_redemption THEN 'record_prior_full_redemption' ELSE 'historical_redemption_details' END,
      p_actor,jsonb_build_object('certificate',to_jsonb(cert),'history',to_jsonb(history_before)),
      jsonb_build_object('status','redeemed','kind',p_kind,'value_cents',cert.amount_cents,'history',to_jsonb(history_after)));
  RETURN 'saved';
END; $$;
REVOKE ALL ON FUNCTION public.save_gift_redemption_history(text,text,integer,uuid,integer,integer,boolean,date,text,text,text,text,text)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.save_gift_redemption_history(text,text,integer,uuid,integer,integer,boolean,date,text,text,text,text,text) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
