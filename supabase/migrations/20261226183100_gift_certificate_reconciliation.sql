BEGIN;

ALTER TABLE public.facility_gift_certificate_inventory
  ADD COLUMN remaining_gift_cents integer CHECK (remaining_gift_cents >= 0),
  ADD COLUMN remaining_club_credit_cents integer CHECK (remaining_club_credit_cents >= 0),
  ADD COLUMN verified_at timestamptz,
  ADD COLUMN verified_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN verification_version integer NOT NULL DEFAULT 0 CHECK (verification_version >= 0),
  ADD CONSTRAINT historical_gift_verification_consistent CHECK (
    (verification_status = 'pending' AND remaining_gift_cents IS NULL
      AND remaining_club_credit_cents IS NULL AND verified_at IS NULL)
    OR (verification_status IN ('open', 'redeemed', 'void') AND verified_at IS NOT NULL
      AND remaining_gift_cents IS NOT NULL AND remaining_club_credit_cents IS NOT NULL
      AND ((verification_status = 'open' AND (remaining_gift_cents > 0 OR remaining_club_credit_cents > 0))
        OR (verification_status IN ('redeemed', 'void') AND remaining_gift_cents = 0 AND remaining_club_credit_cents = 0)))
  );

ALTER TABLE public.facility_gift_certificates
  ADD COLUMN verification_status text NOT NULL DEFAULT 'pending'
    CHECK (verification_status IN ('pending', 'open', 'redeemed', 'void')),
  ADD COLUMN remaining_gift_cents integer CHECK (remaining_gift_cents >= 0),
  ADD COLUMN verified_at timestamptz,
  ADD COLUMN verified_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN verification_version integer NOT NULL DEFAULT 0 CHECK (verification_version >= 0),
  ADD CONSTRAINT issued_gift_verification_consistent CHECK (
    (verification_status = 'pending' AND remaining_gift_cents IS NULL AND verified_at IS NULL)
    OR (verification_status IN ('open', 'redeemed', 'void') AND verified_at IS NOT NULL
      AND remaining_gift_cents IS NOT NULL
      AND ((verification_status = 'open' AND remaining_gift_cents > 0)
        OR (verification_status IN ('redeemed', 'void') AND remaining_gift_cents = 0)))
  );

GRANT UPDATE (verification_status, remaining_gift_cents, remaining_club_credit_cents, verified_at, verified_by, verification_version)
  ON public.facility_gift_certificate_inventory TO service_role;
GRANT UPDATE (verification_status, remaining_gift_cents, verified_at, verified_by, verification_version)
  ON public.facility_gift_certificates TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
