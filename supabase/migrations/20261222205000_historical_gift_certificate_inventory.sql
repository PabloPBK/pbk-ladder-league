BEGIN;

CREATE TABLE public.facility_gift_certificate_inventory (
  facility_code text NOT NULL CHECK (facility_code IN ('lynnwood', 'poulsbo')),
  certificate_number integer NOT NULL CHECK (certificate_number > 0),
  purchaser text,
  recorded_gift_cents integer NOT NULL CHECK (recorded_gift_cents >= 0),
  recorded_club_credit_cents integer NOT NULL CHECK (recorded_club_credit_cents >= 0),
  verification_status text NOT NULL DEFAULT 'pending'
    CHECK (verification_status IN ('pending', 'open', 'redeemed', 'void')),
  source_page smallint NOT NULL CHECK (source_page > 0),
  source_exception boolean NOT NULL DEFAULT false,
  notes text,
  imported_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (facility_code, certificate_number)
);

ALTER TABLE public.facility_gift_certificate_inventory ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.facility_gift_certificate_inventory FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.facility_gift_certificate_inventory TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
