BEGIN;

UPDATE public.staff_module_role_templates
SET defaults = jsonb_set(defaults, '{communications}', '"manage"');

CREATE OR REPLACE FUNCTION public.staff_communication_sender_access(actor uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT CASE WHEN o.owner_id IS NOT NULL THEN 'owner' ELSE 'sender' END
  FROM auth.users u
  LEFT JOIN public.staff_lifecycle_owner o
    ON o.owner_id = u.id AND u.raw_app_meta_data->>'operations_role' IS DISTINCT FROM 'front_desk'
  LEFT JOIN public.staff_module_profiles p ON p.user_id = u.id
  LEFT JOIN public.staff_module_role_templates t ON t.role = p.role
  WHERE u.id = actor AND staff_communications_private.is_message_staff(actor)
    AND (o.owner_id IS NOT NULL OR coalesce(p.overrides->>'communications', t.defaults->>'communications', 'manage') = 'manage');
$$;

COMMIT;
