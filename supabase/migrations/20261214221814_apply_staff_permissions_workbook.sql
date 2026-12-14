BEGIN;

ALTER TABLE public.staff_module_role_templates
  ADD COLUMN program_overrides jsonb NOT NULL DEFAULT '{}'::jsonb;

UPDATE public.staff_module_role_templates
SET defaults = jsonb_set(defaults, '{players}', '"operate"'),
    program_overrides = '{"create_league":"none","partnered_leagues":"none","wristband_colors":"manage","no_show_tools":"none"}'
WHERE role = 'shift_manager';

UPDATE public.staff_module_role_templates
SET defaults = jsonb_set(defaults, '{facility}', '"operate"'),
    program_overrides = '{"create_league":"none","partnered_leagues":"none","wristband_colors":"none"}'
WHERE role = 'front_desk';

UPDATE public.staff_module_role_templates
SET program_overrides = '{"create_league":"none","partnered_leagues":"none","wristband_colors":"none","no_show_tools":"none","tv_tools":"none"}'
WHERE role = 'coach';

UPDATE public.staff_module_role_templates
SET program_overrides = '{"create_league":"none","partnered_leagues":"none","wristband_colors":"none"}'
WHERE role = 'read_only';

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
    'programPermissions', COALESCE((SELECT t.program_overrides
      FROM public.staff_module_profiles p JOIN public.staff_module_role_templates t ON t.role=p.role
      WHERE p.user_id=auth.uid()), '{}'::jsonb),
    'facilities', COALESCE((SELECT jsonb_agg(facility_code ORDER BY facility_code)
      FROM public.staff_facility_assignments WHERE user_id=auth.uid()), '[]'::jsonb)
  )
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
