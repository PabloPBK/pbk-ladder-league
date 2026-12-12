BEGIN;

UPDATE public.staff_module_role_templates
SET defaults = jsonb_set(defaults, '{communications}', '"none"')
WHERE NOT (defaults ? 'communications');

CREATE FUNCTION public.staff_communication_sender_access(actor uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT CASE WHEN o.owner_id IS NOT NULL THEN 'owner' ELSE 'sender' END
  FROM auth.users u
  LEFT JOIN public.staff_lifecycle_owner o ON o.owner_id=u.id
  LEFT JOIN public.staff_module_profiles p ON p.user_id=u.id
  WHERE u.id=actor AND staff_communications_private.is_message_staff(actor)
    AND u.raw_app_meta_data->>'operations_role' IS DISTINCT FROM 'front_desk'
    AND (o.owner_id IS NOT NULL OR p.overrides->>'communications' = 'manage');
$$;

REVOKE ALL ON FUNCTION public.staff_communication_sender_access(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_communication_sender_access(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.staff_communication_audience(actor uuid, target uuid DEFAULT NULL)
RETURNS TABLE(id uuid, name text, "position" text, facilities text[], has_login boolean, email_opted_in boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  access text := public.staff_communication_sender_access(actor);
BEGIN
  IF access IS NULL THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Staff communications sending permission required';
  END IF;
  IF target IS NULL THEN
    RETURN QUERY SELECT e.id,e.display_name,e.position,e.facilities,e.staff_user_id IS NOT NULL,e.email_notifications
      FROM staff_communications_private.eligible_employees e ORDER BY e.display_name,e.id;
  ELSE
    RETURN QUERY SELECT e.id,e.display_name,e.position,e.facilities,e.staff_user_id IS NOT NULL,e.email_notifications
      FROM public.communication_messages m CROSS JOIN LATERAL staff_communications_private.audience(m) e
      WHERE m.id=target AND m.status='draft' AND (access='owner' OR m.author_id=actor) ORDER BY e.display_name,e.id;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.send_staff_communication(actor uuid, target uuid, expected_revision uuid, preview_ids uuid[], email_available boolean)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  draft public.communication_messages%ROWTYPE;
  recipient_ids uuid[];
  recipients integer;
  access text := public.staff_communication_sender_access(actor);
BEGIN
  IF access IS NULL THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Staff communications sending permission required';
  END IF;
  SELECT * INTO draft FROM public.communication_messages WHERE id=target AND (access='owner' OR author_id=actor) FOR UPDATE;
  IF NOT FOUND OR draft.status <> 'draft' OR draft.revision IS DISTINCT FROM expected_revision THEN
    RAISE EXCEPTION USING ERRCODE='40001', MESSAGE='Draft changed. Preview it again.';
  END IF;
  IF draft.notify_by_email AND email_available IS DISTINCT FROM true THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Email is unavailable.';
  END IF;

  WITH added AS (
    INSERT INTO public.communication_message_recipients(message_id,employee_id,staff_user_id,employee_name)
    SELECT target,e.id,e.staff_user_id,e.display_name FROM staff_communications_private.audience(draft) e
    RETURNING employee_id
  )
  SELECT array_agg(employee_id ORDER BY employee_id), count(*) INTO recipient_ids,recipients FROM added;
  IF recipients = 0 OR recipient_ids IS DISTINCT FROM ARRAY(SELECT DISTINCT id FROM unnest(preview_ids) t(id) ORDER BY id) THEN
    RAISE EXCEPTION USING ERRCODE='40001', MESSAGE='Recipients changed. Preview this draft again.';
  END IF;

  IF draft.notify_by_email THEN
    INSERT INTO public.communication_email_deliveries(message_id,employee_id,recipient_email,kind,send_day)
    SELECT target,r.employee_id,e.preferred_email,'message',(now() AT TIME ZONE 'America/Los_Angeles')::date
    FROM public.communication_message_recipients r
    JOIN staff_communications_private.eligible_employees e ON e.id=r.employee_id
    WHERE r.message_id=target AND e.email_notifications;
  END IF;

  UPDATE public.communication_messages SET status='sent',sent_at=now(),updated_at=now(),author_id=actor,
    sender_name=coalesce((SELECT a.name FROM staff_communications_private.staff_accounts a WHERE a.user_id=actor),
      'Pickleball Kingdom Northwest') WHERE id=target;
  RETURN recipients;
END;
$$;

NOTIFY pgrst,'reload schema';
COMMIT;
