BEGIN;

LOCK TABLE public.facility_gift_certificates IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
  IF (SELECT last_value FROM public.facility_gift_certificates_certificate_number_seq) < 1150 THEN
    ALTER SEQUENCE public.facility_gift_certificates_certificate_number_seq RESTART WITH 1150;
  END IF;
END;
$$;

COMMIT;
