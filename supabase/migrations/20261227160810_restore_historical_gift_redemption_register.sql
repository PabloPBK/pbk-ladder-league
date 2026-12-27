BEGIN;
-- Historical redemptions in the original management register were not all imported.
-- Archive identifiers are text: preserve references such as 1031.1 without assigning a new certificate number.
CREATE TABLE public.facility_gift_redeemed_register (
  facility_code text NOT NULL CHECK (facility_code IN ('lynnwood','poulsbo')),
  certificate_reference text NOT NULL CHECK (certificate_reference ~ '^[1-9][0-9]{0,9}(\.[0-9]{1,3})?$'),
  purchaser text,
  recorded_base_cents integer CHECK (recorded_base_cents>=0),
  recorded_credit_cents integer CHECK (recorded_credit_cents>=0),
  recorded_redeemed_cents integer CHECK (recorded_redeemed_cents>0),
  source_name text NOT NULL,
  source_entry text,
  source_date text,
  source_notes text,
  redeemed_value_cents integer CHECK (redeemed_value_cents>0),
  redemption_date date,
  customer_name text CHECK (length(customer_name)<=120),
  employee_name text CHECK (length(employee_name)<=120),
  podplay_account text CHECK (length(podplay_account)<=200),
  transaction_reference text CHECK (length(transaction_reference)<=200),
  notes text CHECK (length(notes)<=2000),
  version integer NOT NULL DEFAULT 0 CHECK (version>=0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  PRIMARY KEY(facility_code,certificate_reference)
);
CREATE TABLE public.facility_gift_register_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  facility_code text NOT NULL,
  certificate_reference text NOT NULL,
  action text NOT NULL,
  actor_user_id uuid,
  previous jsonb,
  updated jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(facility_code,certificate_reference) REFERENCES public.facility_gift_redeemed_register(facility_code,certificate_reference)
);
ALTER TABLE public.facility_gift_redeemed_register ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.facility_gift_register_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.facility_gift_redeemed_register,public.facility_gift_register_audit FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.facility_gift_redeemed_register,public.facility_gift_register_audit TO service_role;
GRANT UPDATE (redeemed_value_cents,redemption_date,customer_name,employee_name,podplay_account,transaction_reference,notes,version,updated_at,updated_by) ON public.facility_gift_redeemed_register TO service_role;
GRANT INSERT ON public.facility_gift_register_audit TO service_role;

-- Even if an old imported inventory record is still Active, the original register is evidence
-- of a prior redemption. Block another reservation; an already completed real ledger is never overwritten.
CREATE FUNCTION public.guard_register_redemption() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
  IF NEW.state='reserved' AND EXISTS(
    SELECT 1 FROM public.facility_gift_redeemed_register
    WHERE facility_code=NEW.facility_code AND certificate_reference=NEW.certificate_number::text
  ) THEN RAISE EXCEPTION 'Prior redemption is recorded in the historical register'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER guard_register_redemption BEFORE INSERT OR UPDATE OF state ON public.facility_gift_redemptions
FOR EACH ROW EXECUTE FUNCTION public.guard_register_redemption();

CREATE FUNCTION public.save_gift_register_details(
  p_facility text,p_reference text,p_actor uuid,p_version integer,p_value integer,p_date date,
  p_customer text,p_employee text,p_account text,p_transaction text,p_notes text,p_confirm_prior boolean
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE before_row public.facility_gift_redeemed_register%ROWTYPE;
  after_row public.facility_gift_redeemed_register%ROWTYPE;
  cert public.facility_gift_certificate_inventory%ROWTYPE;
  has_cert boolean:=false;
BEGIN
  IF p_actor IS NULL OR p_version IS NULL OR p_version<0 OR p_reference IS NULL OR
     p_reference !~ '^[1-9][0-9]{0,9}(\.[0-9]{1,3})?$' OR
     p_value<=0 OR p_date>(now() AT TIME ZONE 'America/Los_Angeles')::date OR
     length(p_customer)>120 OR length(p_employee)>120 OR length(p_account)>200 OR length(p_transaction)>200 OR length(p_notes)>2000
    THEN RETURN 'invalid'; END IF;
  -- Lock any matching standard inventory row first, consistent with other redemption operations.
  IF p_reference ~ '^[1-9][0-9]{0,9}$' AND p_reference::numeric<=2147483647 THEN
    SELECT * INTO cert FROM public.facility_gift_certificate_inventory
      WHERE facility_code=p_facility AND certificate_number=p_reference::integer FOR UPDATE;
    has_cert:=FOUND;
    IF EXISTS(SELECT 1 FROM public.facility_gift_redemptions WHERE facility_code=p_facility
      AND certificate_number=p_reference::integer AND state IN ('reserved','completed')) THEN RETURN 'unavailable'; END IF;
    IF EXISTS(SELECT 1 FROM public.facility_gift_certificates WHERE facility_code=p_facility
      AND certificate_number=p_reference::integer) THEN RETURN 'unavailable'; END IF;
  END IF;
  SELECT * INTO before_row FROM public.facility_gift_redeemed_register
    WHERE facility_code=p_facility AND certificate_reference=p_reference FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF before_row.version<>p_version THEN RETURN 'conflict'; END IF;
  IF has_cert AND cert.verification_status<>'redeemed' THEN
    IF cert.verification_status NOT IN ('open','pending') OR NOT coalesce(p_confirm_prior,false)
      OR before_row.recorded_base_cents IS DISTINCT FROM coalesce(cert.verified_value_cents,cert.recorded_gift_cents)
      THEN RETURN 'unavailable'; END IF;
    PERFORM set_config('pbk.gift_operation','authorized',true);
    UPDATE public.facility_gift_certificate_inventory SET verification_status='redeemed',
      remaining_gift_cents=0,remaining_club_credit_cents=0,verified_at=now(),verified_by=p_actor,
      verification_version=verification_version+1
      WHERE facility_code=p_facility AND certificate_number=cert.certificate_number;
    PERFORM set_config('pbk.gift_operation','',true);
    INSERT INTO public.facility_gift_certificate_sales_audit(facility_code,certificate_number,action,actor_user_id,previous,updated)
      VALUES(p_facility,cert.certificate_number,'restore_register_redemption',p_actor,to_jsonb(cert),
        jsonb_build_object('verification_status','redeemed','source',before_row.source_name,'certificate_reference',p_reference));
  END IF;
  UPDATE public.facility_gift_redeemed_register SET redeemed_value_cents=p_value,redemption_date=p_date,
    customer_name=nullif(btrim(p_customer),''),employee_name=nullif(btrim(p_employee),''),
    podplay_account=nullif(btrim(p_account),''),transaction_reference=nullif(btrim(p_transaction),''),
    notes=nullif(btrim(p_notes),''),version=version+1,updated_at=now(),updated_by=p_actor
    WHERE facility_code=p_facility AND certificate_reference=p_reference RETURNING * INTO after_row;
  INSERT INTO public.facility_gift_register_audit(facility_code,certificate_reference,action,actor_user_id,previous,updated)
    VALUES(p_facility,p_reference,'historical_redemption_details',p_actor,to_jsonb(before_row),to_jsonb(after_row));
  RETURN 'saved';
END; $$;
REVOKE ALL ON FUNCTION public.save_gift_register_details(text,text,uuid,integer,integer,date,text,text,text,text,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.save_gift_register_details(text,text,uuid,integer,integer,date,text,text,text,text,text,boolean) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
