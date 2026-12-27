BEGIN;
-- Management-confirmed face values are separate from the immutable source register.
ALTER TABLE public.facility_gift_certificate_inventory
  ADD COLUMN verified_value_cents integer CHECK (verified_value_cents BETWEEN 1 AND 999999999);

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
  r.transaction_reference,r.notes AS redemption_notes
FROM records LEFT JOIN public.facility_gift_redemptions r
ON r.facility_code=records.facility_code AND r.kind=records.kind AND r.certificate_number=records.certificate_number
  AND r.state IN ('reserved','completed');

CREATE OR REPLACE FUNCTION public.gift_certificate_full_operation(
  p_facility text,p_kind text,p_number integer,p_actor uuid,p_actor_name text,p_operation text,
  p_token uuid,p_account text,p_identity boolean,p_confirm boolean,p_reference text,p_notes text,p_version integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE
  cert record; attempt public.facility_gift_redemptions%ROWTYPE; token uuid; new_status text;
BEGIN
  IF p_kind NOT IN ('historical','issued') OR p_actor IS NULL THEN RETURN jsonb_build_object('status','invalid'); END IF;
  -- Serialize all changes for the same physical certificate, even when multiple requests arrive at once.
  IF p_kind='issued' THEN
    PERFORM 1 FROM public.facility_gift_certificates WHERE facility_code=p_facility AND certificate_number=p_number FOR UPDATE;
  ELSE
    PERFORM 1 FROM public.facility_gift_certificate_inventory WHERE facility_code=p_facility AND certificate_number=p_number FOR UPDATE;
  END IF;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','not_found'); END IF;
  SELECT * INTO cert FROM public.facility_gift_lookup WHERE facility_code=p_facility AND kind=p_kind AND certificate_number=p_number;
  SELECT * INTO attempt FROM public.facility_gift_redemptions WHERE facility_code=p_facility AND kind=p_kind
    AND certificate_number=p_number AND state IN ('reserved','completed') FOR UPDATE;
  IF p_operation='reserve' THEN
    IF cert.verification_status<>'open' OR cert.needs_review OR attempt.id IS NOT NULL OR cert.amount_cents<=0
      OR nullif(btrim(p_account),'') IS NULL OR length(p_account)>200
      OR (cert.recipient IS NOT NULL AND NOT coalesce(p_identity,false)) OR NOT coalesce(p_confirm,false)
    THEN RETURN jsonb_build_object('status','unavailable'); END IF;
    INSERT INTO public.facility_gift_redemptions(facility_code,kind,certificate_number,employee_id,employee_name,amount_cents,podplay_account)
      VALUES(p_facility,p_kind,p_number,p_actor,p_actor_name,cert.amount_cents,btrim(p_account)) RETURNING id INTO token;
    RETURN jsonb_build_object('status','reserved','token',token,'amount_cents',cert.amount_cents);
  ELSIF p_operation IN ('complete','recover_complete') THEN
    IF attempt.id IS NULL OR (p_operation='complete' AND (attempt.id IS DISTINCT FROM p_token OR attempt.employee_id<>p_actor))
      OR NOT coalesce(p_confirm,false) THEN RETURN jsonb_build_object('status','unavailable'); END IF;
    IF attempt.state='completed' AND cert.verification_status='redeemed' THEN RETURN jsonb_build_object('status','completed'); END IF;
    IF attempt.state<>'reserved' OR cert.verification_status<>'open' OR cert.needs_review OR cert.amount_cents<>attempt.amount_cents
      THEN RETURN jsonb_build_object('status','unavailable'); END IF;
    UPDATE public.facility_gift_redemptions SET state='completed',completed_at=now(),completed_by=p_actor,
      transaction_reference=nullif(btrim(p_reference),''),notes=nullif(btrim(p_notes),'') WHERE id=attempt.id;
    new_status := 'redeemed';
  ELSIF p_operation='release' THEN
    IF attempt.state IS DISTINCT FROM 'reserved' OR NOT coalesce(p_confirm,false) OR nullif(btrim(p_notes),'') IS NULL
      THEN RETURN jsonb_build_object('status','unavailable'); END IF;
    UPDATE public.facility_gift_redemptions SET state='released',release_reason=p_notes,released_by=p_actor,released_at=now() WHERE id=attempt.id;
    RETURN jsonb_build_object('status','released');
  ELSIF p_operation IN ('verify','verify_redeemed','void') THEN
    IF attempt.id IS NOT NULL OR cert.verification_status IN ('redeemed','void') OR cert.verification_version<>p_version
      OR NOT coalesce(p_confirm,false) OR nullif(btrim(p_notes),'') IS NULL OR cert.needs_review
      THEN RETURN jsonb_build_object('status','unavailable'); END IF;
    IF p_operation<>'void' AND cert.verification_status<>'pending' THEN RETURN jsonb_build_object('status','unavailable'); END IF;
    IF p_operation='verify' AND cert.amount_cents<=0 THEN RETURN jsonb_build_object('status','unavailable'); END IF;
    new_status := CASE p_operation WHEN 'verify' THEN 'open' WHEN 'verify_redeemed' THEN 'redeemed' ELSE 'void' END;
    INSERT INTO public.facility_gift_certificate_sales_audit(facility_code,certificate_number,action,actor_user_id,previous,updated)
      VALUES(p_facility,p_number,'verification_'||p_operation,p_actor,to_jsonb(cert),jsonb_build_object('status',new_status,'evidence',p_notes,'kind',p_kind));
  ELSE RETURN jsonb_build_object('status','invalid'); END IF;
  PERFORM set_config('pbk.gift_operation','authorized',true);
  IF p_kind='issued' THEN
    UPDATE public.facility_gift_certificates SET verification_status=new_status,verification_version=verification_version+1,
      remaining_gift_cents=CASE WHEN new_status='open' THEN amount_cents ELSE 0 END,verified_at=now(),verified_by=p_actor
    WHERE facility_code=p_facility AND certificate_number=p_number;
  ELSE
    UPDATE public.facility_gift_certificate_inventory SET verification_status=new_status,verification_version=verification_version+1,
      remaining_gift_cents=CASE WHEN new_status='open' THEN coalesce(verified_value_cents,recorded_gift_cents) ELSE 0 END,remaining_club_credit_cents=0,
      verified_at=now(),verified_by=p_actor
    WHERE facility_code=p_facility AND certificate_number=p_number;
  END IF;
  PERFORM set_config('pbk.gift_operation','',true);
  RETURN jsonb_build_object('status',CASE WHEN p_operation IN ('complete','recover_complete') THEN 'completed' ELSE 'saved' END);
END; $$;

CREATE OR REPLACE FUNCTION public.guard_gift_redemption_state() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE existing_state text; record_kind text; face integer; legacy_credit integer;
BEGIN
  IF TG_TABLE_NAME='facility_gift_certificates' THEN
    record_kind:='issued'; face:=NEW.amount_cents; legacy_credit:=0;
  ELSE
    record_kind:='historical'; face:=coalesce(NEW.verified_value_cents,NEW.recorded_gift_cents); legacy_credit:=NEW.remaining_club_credit_cents;
  END IF;
  IF NEW.verification_status IS NOT DISTINCT FROM OLD.verification_status
    AND NEW.remaining_gift_cents IS NOT DISTINCT FROM OLD.remaining_gift_cents
    AND (to_jsonb(NEW)->'remaining_club_credit_cents') IS NOT DISTINCT FROM (to_jsonb(OLD)->'remaining_club_credit_cents')
    THEN RETURN NEW; END IF;
  IF current_setting('pbk.gift_operation',true) IS DISTINCT FROM 'authorized' THEN
    RAISE EXCEPTION 'Use the authorized full certificate operation';
  END IF;
  SELECT state INTO existing_state FROM public.facility_gift_redemptions
    WHERE facility_code=NEW.facility_code AND kind=record_kind AND certificate_number=NEW.certificate_number
      AND state IN ('reserved','completed');
  IF existing_state='reserved' OR (existing_state='completed' AND NEW.verification_status<>'redeemed')
    OR (OLD.verification_status='redeemed' AND NEW.verification_status<>'redeemed')
    OR (OLD.verification_status='void' AND NEW.verification_status<>'void') THEN
    RAISE EXCEPTION 'Certificate redemption or terminal status cannot be changed';
  END IF;
  IF NEW.verification_status='open' AND (NEW.remaining_gift_cents IS DISTINCT FROM face OR coalesce(legacy_credit,0)<>0 OR face<=0)
    THEN RAISE EXCEPTION 'Only full certificate value is allowed'; END IF;
  RETURN NEW;
END; $$;

-- Pablo confirmed the two previously verified Lynnwood values on 2026-12-27.
-- Use the existing verified balances, not new financial transactions. Preserve the register and audit history.
DO $$
DECLARE target record; before_row public.facility_gift_certificate_inventory%ROWTYPE;
  after_row public.facility_gift_certificate_inventory%ROWTYPE;
BEGIN
  FOR target IN SELECT * FROM (VALUES (1130,6000,10000),(1131,400,40000))
    AS values_to_confirm(number,original_cents,confirmed_cents)
  LOOP
    SELECT * INTO before_row FROM public.facility_gift_certificate_inventory
      WHERE facility_code='lynnwood' AND certificate_number=target.number FOR UPDATE;
    -- A clean database may not contain the facility's historic register yet.
    IF NOT FOUND THEN CONTINUE; END IF;
    IF before_row.recorded_gift_cents IS DISTINCT FROM target.original_cents
      OR before_row.remaining_gift_cents IS DISTINCT FROM target.confirmed_cents
      OR before_row.verification_status<>'open' OR before_row.verified_at IS NULL
      OR before_row.remaining_club_credit_cents IS DISTINCT FROM 0
      OR before_row.verified_value_cents IS NOT NULL
      OR EXISTS (SELECT 1 FROM public.facility_gift_redemptions
        WHERE facility_code='lynnwood' AND kind='historical' AND certificate_number=target.number
          AND state IN ('reserved','completed'))
    THEN RAISE EXCEPTION 'Historical certificate % changed; management must review before confirming',target.number;
    END IF;
    UPDATE public.facility_gift_certificate_inventory
      SET verified_value_cents=target.confirmed_cents,verification_version=verification_version+1
      WHERE facility_code='lynnwood' AND certificate_number=target.number RETURNING * INTO after_row;
    INSERT INTO public.facility_gift_certificate_sales_audit
      (facility_code,certificate_number,action,previous,updated)
      VALUES ('lynnwood',target.number,'confirmed_historical_face_value',to_jsonb(before_row),
        to_jsonb(after_row)||jsonb_build_object('evidence','Management confirmed the previously verified full certificate value on 2026-12-27. Original register value preserved.'));
  END LOOP;
END; $$;
NOTIFY pgrst,'reload schema';
COMMIT;
