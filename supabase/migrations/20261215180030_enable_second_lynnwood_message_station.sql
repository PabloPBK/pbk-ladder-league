BEGIN;

CREATE OR REPLACE FUNCTION staff_communications_private.is_lynnwood_station(actor uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM staff_communications_private.staff_accounts a JOIN auth.users u ON u.id = a.user_id
    WHERE a.user_id = actor AND a.email IN ('info@pickleballkingdomlynnwood.com', 'fd2@pickleballkingdomlynnwood.com')
      AND a.status = 'shared'
      AND 'lynnwood' = ANY(a.facilities) AND (u.banned_until IS NULL OR u.banned_until <= now())
      AND NOT EXISTS (SELECT 1 FROM public.staff_account_suspensions s WHERE s.user_id = actor)
  );
$$;

COMMIT;
