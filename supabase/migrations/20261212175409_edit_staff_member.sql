BEGIN;

ALTER TABLE public.staff_users
  ADD COLUMN first_name text,
  ADD COLUMN last_name text,
  ADD COLUMN job_position text;

CREATE FUNCTION public.edit_staff_member(
  actor uuid, target uuid, new_first_name text, new_last_name text, new_position text,
  new_role text, expected_revision uuid, new_facilities text[], expected_facilities text[]
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  current_overrides jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.staff_lifecycle_owner WHERE owner_id = actor)
     OR EXISTS (SELECT 1 FROM public.staff_account_suspensions WHERE user_id = actor)
     OR EXISTS (SELECT 1 FROM auth.users WHERE id = actor AND raw_app_meta_data->>'operations_role' = 'front_desk')
     OR NOT EXISTS (SELECT 1 FROM public.staff_users WHERE user_id = actor) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Staff lifecycle owner required';
  END IF;
  IF (new_role IS NOT NULL OR new_facilities IS NOT NULL)
     AND EXISTS (SELECT 1 FROM public.staff_lifecycle_owner WHERE owner_id = target) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Owner access is protected';
  END IF;

  new_first_name := btrim(new_first_name);
  new_last_name := btrim(new_last_name);
  new_position := btrim(new_position);
  IF new_first_name IS NULL OR new_first_name = '' OR new_last_name IS NULL
     OR char_length(concat_ws(' ', new_first_name, nullif(new_last_name, ''))) > 150
     OR new_position IS NULL OR char_length(new_position) > 150 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid staff profile details';
  END IF;

  -- Follow the existing role-then-facility lock order and commit all changes together.
  PERFORM 1 FROM auth.users WHERE id = target AND email IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'The target must have a staff account';
  END IF;
  PERFORM 1 FROM public.staff_users WHERE user_id = target FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'The target must have staff access';
  END IF;

  IF new_role IS NOT NULL THEN
    SELECT overrides INTO current_overrides FROM public.staff_module_profiles WHERE user_id = target;
    PERFORM public.save_staff_module_profile(actor, target, new_role, coalesce(current_overrides, '{}'::jsonb), expected_revision);
  END IF;
  IF new_facilities IS NOT NULL THEN
    PERFORM public.save_staff_facilities(actor, target, new_facilities, expected_facilities);
    IF new_facilities IS DISTINCT FROM ARRAY(
      SELECT facility_code FROM public.staff_facility_assignments WHERE user_id = target ORDER BY facility_code
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '40001', MESSAGE = 'Saved facility access could not be verified';
    END IF;
  END IF;

  UPDATE public.staff_users
  SET first_name = new_first_name, last_name = new_last_name, job_position = new_position
  WHERE user_id = target;

  UPDATE public.communication_employees
  SET display_name = concat_ws(' ', new_first_name, nullif(new_last_name, '')), position = new_position
  WHERE staff_user_id = target;
END;
$$;

REVOKE ALL ON FUNCTION public.edit_staff_member(uuid,uuid,text,text,text,text,uuid,text[],text[])
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.edit_staff_member(uuid,uuid,text,text,text,text,uuid,text[],text[])
  TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
