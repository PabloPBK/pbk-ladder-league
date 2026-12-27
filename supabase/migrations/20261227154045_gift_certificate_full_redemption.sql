BEGIN;
-- Keep legacy amounts and all source records. Never promote imported inventory automatically.
ALTER TABLE public.facility_gift_certificate_inventory
  ADD COLUMN recipient text, ADD COLUMN organization text, ADD COLUMN podplay_receipt text,
  ADD COLUMN sale_date date, ADD COLUMN sold_by_name text, ADD COLUMN entered_by_name text;
ALTER TABLE public.facility_gift_certificates ADD COLUMN organization text;
GRANT UPDATE (recipient,organization,podplay_receipt,sale_date,sold_by_name,entered_by_name)
  ON public.facility_gift_certificate_inventory TO service_role;
GRANT UPDATE (organization) ON public.facility_gift_certificates TO service_role;
GRANT SELECT ON public.facility_gift_certificate_sales_audit TO service_role;

CREATE TABLE public.facility_gift_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  facility_code text NOT NULL CHECK (facility_code IN ('lynnwood','poulsbo')),
  kind text NOT NULL CHECK (kind IN ('issued','historical')),
  certificate_number integer NOT NULL,
  employee_id uuid NOT NULL,
  employee_name text NOT NULL,
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  podplay_account text NOT NULL CHECK (length(btrim(podplay_account)) BETWEEN 1 AND 200),
  state text NOT NULL DEFAULT 'reserved' CHECK (state IN ('reserved','completed','released')),
  reserved_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  completed_by uuid,
  transaction_reference text,
  notes text,
  release_reason text,
  released_by uuid,
  released_at timestamptz
);
CREATE UNIQUE INDEX gift_one_redemption ON public.facility_gift_redemptions(facility_code,kind,certificate_number)
  WHERE state IN ('reserved','completed');
ALTER TABLE public.facility_gift_redemptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.facility_gift_redemptions FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT, INSERT, UPDATE ON public.facility_gift_redemptions TO service_role;

-- The existing sale and correction RPCs both update the issued sales row.
CREATE FUNCTION public.activate_complete_gift_sale() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
  IF NEW.verification_status='pending' AND nullif(btrim(NEW.podplay_receipt),'') IS NOT NULL
     AND nullif(btrim(NEW.sold_by_name),'') IS NOT NULL AND NEW.sale_date IS NOT NULL
     AND (NEW.issued_by IS NOT NULL OR nullif(btrim(NEW.entered_by_name),'') IS NOT NULL) THEN
    NEW.verification_status := 'open';
    NEW.remaining_gift_cents := NEW.amount_cents;
    NEW.verified_at := now();
    NEW.verified_by := NEW.issued_by;
    NEW.verification_version := NEW.verification_version+1;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER activate_complete_gift_sale BEFORE INSERT OR UPDATE OF podplay_receipt,sold_by_name,sale_date,entered_by_name
  ON public.facility_gift_certificates FOR EACH ROW EXECUTE FUNCTION public.activate_complete_gift_sale();
UPDATE public.facility_gift_certificates SET sale_date=sale_date
  WHERE verification_status='pending' AND podplay_receipt IS NOT NULL AND sold_by_name IS NOT NULL AND sale_date IS NOT NULL;

-- No raw balance fields are returned to employees. Inconsistent legacy records are not redeemable.
CREATE VIEW public.facility_gift_lookup WITH (security_invoker=true) AS
WITH records AS (
  SELECT 'issued'::text AS kind, facility_code, id::text AS id,certificate_number,podplay_receipt,amount_cents,purchaser,recipient,
    organization,gift_message,issued_at,sold_by_employee_id,sold_by_name,entered_by_name,sale_date,sales_version,
    verification_status,verification_version,NULL::text AS notes,
    (verification_status='open' AND remaining_gift_cents IS DISTINCT FROM amount_cents) AS needs_review
  FROM public.facility_gift_certificates
  UNION ALL
  SELECT 'historical',facility_code,'historical-'||certificate_number,certificate_number,podplay_receipt,recorded_gift_cents,purchaser,
    recipient,organization,NULL,imported_at,NULL,sold_by_name,entered_by_name,sale_date,0,verification_status,verification_version,notes,
    (verification_status='open' AND (recorded_gift_cents<=0 OR remaining_gift_cents IS DISTINCT FROM recorded_gift_cents
     OR coalesce(remaining_club_credit_cents,0)>0 OR recorded_club_credit_cents>0))
  FROM public.facility_gift_certificate_inventory
)
SELECT records.*, r.state AS redemption_state,r.employee_name AS redemption_employee,
  r.completed_at AS redemption_date,r.amount_cents AS redemption_value,r.podplay_account,
  r.transaction_reference,r.notes AS redemption_notes
FROM records LEFT JOIN public.facility_gift_redemptions r
ON r.facility_code=records.facility_code AND r.kind=records.kind AND r.certificate_number=records.certificate_number
  AND r.state IN ('reserved','completed');
REVOKE ALL ON public.facility_gift_lookup FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.facility_gift_lookup TO service_role;

CREATE FUNCTION public.gift_certificate_full_operation(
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
    IF p_operation='verify' AND (cert.amount_cents<=0 OR (p_kind='historical' AND EXISTS (
      SELECT 1 FROM public.facility_gift_certificate_inventory WHERE facility_code=p_facility AND certificate_number=p_number
        AND recorded_club_credit_cents>0))) THEN RETURN jsonb_build_object('status','unavailable'); END IF;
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
      remaining_gift_cents=CASE WHEN new_status='open' THEN recorded_gift_cents ELSE 0 END,remaining_club_credit_cents=0,
      verified_at=now(),verified_by=p_actor
    WHERE facility_code=p_facility AND certificate_number=p_number;
  END IF;
  PERFORM set_config('pbk.gift_operation','',true);
  RETURN jsonb_build_object('status',CASE WHEN p_operation IN ('complete','recover_complete') THEN 'completed' ELSE 'saved' END);
END; $$;
REVOKE ALL ON FUNCTION public.gift_certificate_full_operation(text,text,integer,uuid,text,text,uuid,text,boolean,boolean,text,text,integer)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.gift_certificate_full_operation(text,text,integer,uuid,text,text,uuid,text,boolean,boolean,text,text,integer) TO service_role;
-- Guard legacy direct status writes during a reservation and prevent reopening completed credits.
CREATE FUNCTION public.guard_gift_redemption_state() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE existing_state text; record_kind text; face integer; legacy_credit integer;
BEGIN
  IF TG_TABLE_NAME='facility_gift_certificates' THEN
    record_kind:='issued'; face:=NEW.amount_cents; legacy_credit:=0;
  ELSE
    record_kind:='historical'; face:=NEW.recorded_gift_cents; legacy_credit:=NEW.remaining_club_credit_cents;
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
CREATE TRIGGER guard_gift_issued BEFORE UPDATE OF verification_status,remaining_gift_cents ON public.facility_gift_certificates
  FOR EACH ROW EXECUTE FUNCTION public.guard_gift_redemption_state();
CREATE TRIGGER guard_gift_historical BEFORE UPDATE OF verification_status,remaining_gift_cents,remaining_club_credit_cents ON public.facility_gift_certificate_inventory
  FOR EACH ROW EXECUTE FUNCTION public.guard_gift_redemption_state();

CREATE FUNCTION public.correct_historical_gift_details(
  p_facility text,p_number integer,p_version integer,p_actor uuid,p_receipt text,p_date date,
  p_purchaser text,p_recipient text,p_organization text,p_seller text,p_entrant text,p_evidence text
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE before_row public.facility_gift_certificate_inventory%ROWTYPE; after_row public.facility_gift_certificate_inventory%ROWTYPE;
BEGIN
  IF p_actor IS NULL OR nullif(btrim(p_evidence),'') IS NULL OR upper(btrim(p_receipt))='TRAINING-0000' THEN RETURN 'invalid'; END IF;
  SELECT * INTO before_row FROM public.facility_gift_certificate_inventory WHERE facility_code=p_facility AND certificate_number=p_number FOR UPDATE;
  IF NOT FOUND OR before_row.verification_version<>p_version OR EXISTS(SELECT 1 FROM public.facility_gift_redemptions
    WHERE facility_code=p_facility AND kind='historical' AND certificate_number=p_number AND state='reserved') THEN RETURN 'conflict'; END IF;
  UPDATE public.facility_gift_certificate_inventory SET podplay_receipt=coalesce(p_receipt,podplay_receipt),
    sale_date=coalesce(p_date,sale_date),purchaser=coalesce(p_purchaser,purchaser),recipient=coalesce(p_recipient,recipient),
    organization=coalesce(p_organization,organization),sold_by_name=coalesce(p_seller,sold_by_name),
    entered_by_name=coalesce(p_entrant,entered_by_name),verification_version=verification_version+1
    WHERE facility_code=p_facility AND certificate_number=p_number RETURNING * INTO after_row;
  INSERT INTO public.facility_gift_certificate_sales_audit(facility_code,certificate_number,action,actor_user_id,previous,updated)
    VALUES(p_facility,p_number,'historical_details_correction',p_actor,to_jsonb(before_row),to_jsonb(after_row)||jsonb_build_object('evidence',p_evidence));
  RETURN 'saved';
END; $$;
GRANT UPDATE (purchaser) ON public.facility_gift_certificate_inventory TO service_role;
REVOKE ALL ON FUNCTION public.correct_historical_gift_details(text,integer,integer,uuid,text,date,text,text,text,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.correct_historical_gift_details(text,integer,integer,uuid,text,date,text,text,text,text,text,text) TO service_role;
CREATE FUNCTION public.issue_facility_gift_sale_with_organization(
 p_id uuid,p_facility text,p_receipt text,p_amount_cents integer,p_purchaser text,p_recipient text,p_actor uuid,
 p_allow_repeat boolean,p_message text,p_seller uuid,p_entered_name text,p_organization text
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE prior public.facility_gift_certificates%ROWTYPE; result jsonb; issued public.facility_gift_certificates%ROWTYPE;
BEGIN
  IF length(p_organization)>80 THEN RETURN jsonb_build_object('status','invalid'); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_id::text,0));
  SELECT * INTO prior FROM public.facility_gift_certificates WHERE id=p_id;
  IF FOUND AND prior.organization IS DISTINCT FROM p_organization THEN RETURN jsonb_build_object('status','conflict'); END IF;
  result:=public.issue_facility_gift_sale(p_id,p_facility,p_receipt,p_amount_cents,p_purchaser,p_recipient,p_actor,p_allow_repeat,p_message,p_seller,p_entered_name);
  IF result->>'status'='issued' AND prior.id IS NULL AND p_organization IS NOT NULL THEN
    UPDATE public.facility_gift_certificates SET organization=p_organization WHERE id=p_id RETURNING * INTO issued;
    RETURN jsonb_set(result,'{certificate}',to_jsonb(issued)-'issued_by'-'verified_by'-'facility_code'-'purchaser_key'-'receipt_key');
  END IF;
  RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.issue_facility_gift_sale_with_organization(uuid,text,text,integer,text,text,uuid,boolean,text,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.issue_facility_gift_sale_with_organization(uuid,text,text,integer,text,text,uuid,boolean,text,uuid,text,text) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
