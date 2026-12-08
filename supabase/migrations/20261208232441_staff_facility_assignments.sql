BEGIN;

CREATE TABLE public.staff_facilities (
  code text PRIMARY KEY CHECK (code IN ('lynnwood','poulsbo')),
  tournament_facility_id uuid NOT NULL UNIQUE REFERENCES public.tournament_facilities(id) ON DELETE RESTRICT
);
INSERT INTO public.staff_facilities(code,tournament_facility_id)
SELECT lower(city),id FROM public.tournament_facilities
WHERE (name = 'Pickleball Kingdom Lynnwood' AND city = 'Lynnwood')
   OR (name = 'Pickleball Kingdom Poulsbo' AND city = 'Poulsbo');
DO $$
BEGIN
  IF (SELECT count(*) FROM public.staff_facilities) <> 2 THEN
    RAISE EXCEPTION 'Both PBK tournament facilities must be registered before applying staff facility access';
  END IF;
END;
$$;

CREATE TABLE public.staff_facility_assignments (
  user_id uuid NOT NULL REFERENCES public.staff_users(user_id) ON DELETE CASCADE,
  facility_code text NOT NULL REFERENCES public.staff_facilities(code) ON DELETE RESTRICT,
  PRIMARY KEY (user_id, facility_code)
);
ALTER TABLE public.staff_facilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_facility_assignments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_facilities, public.staff_facility_assignments FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.staff_facilities, public.staff_facility_assignments TO service_role;

-- Existing staff retain access to their Lynnwood workspace. New staff start unassigned.
INSERT INTO public.staff_facility_assignments(user_id,facility_code)
SELECT user_id,'lynnwood' FROM public.staff_users
WHERE NOT EXISTS (SELECT 1 FROM public.staff_lifecycle_owner WHERE owner_id=user_id);

ALTER TABLE public.staff_account_audit DROP CONSTRAINT staff_account_audit_action_check;
ALTER TABLE public.staff_account_audit ADD CONSTRAINT staff_account_audit_action_check
  CHECK (action IN ('grant','suspend','reactivate','invite_requested','invite_sent','invite_failed',
                    'reset_requested','reset_sent','reset_failed','module_permissions','facility_assignments'));

CREATE FUNCTION public.save_staff_facilities(actor uuid, target uuid, new_facilities text[], expected_facilities text[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  previous_facilities text[];
  requested_facilities text[];
  target_email text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.staff_lifecycle_owner WHERE owner_id=actor)
     OR EXISTS (SELECT 1 FROM public.staff_account_suspensions WHERE user_id=actor) THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Staff lifecycle owner required';
  END IF;
  IF EXISTS (SELECT 1 FROM public.staff_lifecycle_owner WHERE owner_id=target) THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Owner facility access is protected';
  END IF;
  SELECT u.email INTO target_email
  FROM public.staff_users s JOIN auth.users u ON u.id=s.user_id
  WHERE s.user_id=target AND u.email IS NOT NULL FOR UPDATE OF s;
  IF NOT FOUND THEN RAISE EXCEPTION 'The target must have staff access'; END IF;

  IF new_facilities IS NULL OR EXISTS (
    SELECT 1 FROM unnest(new_facilities) AS requested(code)
    WHERE NOT EXISTS (SELECT 1 FROM public.staff_facilities f WHERE f.code=requested.code)
  ) THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Invalid facility assignment';
  END IF;

  SELECT COALESCE(array_agg(facility_code ORDER BY facility_code),ARRAY[]::text[])
  INTO previous_facilities FROM public.staff_facility_assignments WHERE user_id=target;
  SELECT ARRAY(SELECT DISTINCT code FROM unnest(new_facilities) AS requested(code) ORDER BY code)
  INTO requested_facilities;

  IF previous_facilities IS DISTINCT FROM expected_facilities THEN
    RAISE EXCEPTION USING ERRCODE='40001', MESSAGE='Facility access changed. Reload before saving.';
  END IF;
  IF previous_facilities=requested_facilities THEN RETURN; END IF;

  DELETE FROM public.staff_facility_assignments WHERE user_id=target
    AND facility_code <> ALL(requested_facilities);
  INSERT INTO public.staff_facility_assignments(user_id,facility_code)
    SELECT target,code FROM unnest(requested_facilities) AS requested(code) ON CONFLICT DO NOTHING;
  INSERT INTO public.staff_account_audit(actor_id,target_id,target_email,action,previous_values,new_values)
    VALUES(actor,target,target_email,'facility_assignments',jsonb_build_object('facilities',previous_facilities),
      jsonb_build_object('facilities',requested_facilities));
END;
$$;
REVOKE ALL ON FUNCTION public.save_staff_facilities(uuid,uuid,text[],text[]) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_staff_facilities(uuid,uuid,text[],text[]) TO service_role;

CREATE OR REPLACE FUNCTION public.current_staff_access_context()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'staff', EXISTS (SELECT 1 FROM public.staff_users WHERE user_id=auth.uid()),
    'suspended', EXISTS (SELECT 1 FROM public.staff_account_suspensions WHERE user_id=auth.uid()),
    'managed', EXISTS (SELECT 1 FROM public.staff_module_profiles WHERE user_id=auth.uid())
      OR EXISTS (SELECT 1 FROM public.staff_lifecycle_owner WHERE owner_id=auth.uid()),
    'owner', EXISTS (SELECT 1 FROM public.staff_lifecycle_owner WHERE owner_id=auth.uid()),
    'permissions', public.current_staff_module_permissions(),
    'facilities', COALESCE((SELECT jsonb_agg(facility_code ORDER BY facility_code)
      FROM public.staff_facility_assignments WHERE user_id=auth.uid()), '[]'::jsonb)
  )
$$;

CREATE FUNCTION public.can_access_staff_tournament_facility(venue uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT auth.uid() IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.staff_account_suspensions WHERE user_id=auth.uid())
    AND (EXISTS (SELECT 1 FROM public.staff_lifecycle_owner WHERE owner_id=auth.uid())
      OR EXISTS (SELECT 1 FROM public.staff_facility_assignments a
        JOIN public.staff_facilities f ON f.code=a.facility_code
        WHERE a.user_id=auth.uid() AND f.tournament_facility_id=venue))
$$;
REVOKE ALL ON FUNCTION public.can_access_staff_tournament_facility(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_access_staff_tournament_facility(uuid) TO authenticated;

CREATE POLICY staff_tournament_facility_scope ON public.tournaments AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.can_access_staff_tournament_facility(facility_id))
  WITH CHECK (public.can_access_staff_tournament_facility(facility_id));
CREATE POLICY staff_tournament_venue_scope ON public.tournament_facilities AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.can_access_staff_tournament_facility(id))
  WITH CHECK (public.can_access_staff_tournament_facility(id));

NOTIFY pgrst, 'reload schema';
COMMIT;
