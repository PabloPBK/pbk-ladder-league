BEGIN;

LOCK TABLE public.staff_users, public.staff_module_profiles IN SHARE ROW EXCLUSIVE MODE;

-- Move existing module managers to Manager while keeping their permissions identical.
UPDATE public.staff_module_profiles p
SET role = 'shift_manager',
    overrides = coalesce((
      SELECT jsonb_object_agg(previous.key, previous.value)
      FROM jsonb_each(old_role.defaults) previous
      WHERE previous.value IS DISTINCT FROM manager.defaults->previous.key
    ), '{}'::jsonb) || p.overrides,
    revision = gen_random_uuid(),
    updated_at = now()
FROM public.staff_module_role_templates old_role, public.staff_module_role_templates manager
WHERE p.role = 'module_manager' AND old_role.role = p.role AND manager.role = 'shift_manager';

-- A new account still starts without operational module access until the owner assigns it.
ALTER TABLE public.staff_module_profiles ALTER COLUMN role DROP NOT NULL;

CREATE OR REPLACE FUNCTION public.initialize_staff_module_profile()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.staff_module_profiles(user_id, role) VALUES (NEW.user_id, NULL)
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

DELETE FROM public.staff_module_role_templates WHERE role = 'module_manager';

NOTIFY pgrst, 'reload schema';
COMMIT;
