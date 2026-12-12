BEGIN;

ALTER TABLE public.staff_users ADD COLUMN shared_workstation boolean NOT NULL DEFAULT false;

CREATE SCHEMA IF NOT EXISTS staff_communications_private;
REVOKE ALL ON SCHEMA staff_communications_private FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION staff_communications_private.workstation_name(value text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
  SELECT coalesce(lower(btrim(value)) ~ '(^|[[:space:]])(computer|workstation|kiosk|shared account)$', false);
$$;

-- Persist the designation so later updates to display names cannot include a known shared login.
UPDATE public.staff_users
SET shared_workstation = true
WHERE staff_communications_private.workstation_name(concat_ws(' ', first_name, last_name));

CREATE VIEW staff_communications_private.staff_accounts AS
SELECT s.user_id,
       nullif(btrim(concat_ws(' ', nullif(btrim(s.first_name), ''), nullif(btrim(s.last_name), ''))), '') AS name,
       length(coalesce(btrim(s.first_name), '')) > 0 AND length(coalesce(btrim(s.last_name), '')) > 0 AS has_full_name,
       lower(nullif(btrim(u.email), '')) AS email,
       coalesce(btrim(s.job_position), '') AS position,
       ARRAY(SELECT a.facility_code FROM public.staff_facility_assignments a WHERE a.user_id = s.user_id ORDER BY 1) AS facilities,
       EXISTS (SELECT 1 FROM public.staff_lifecycle_owner o WHERE o.owner_id = s.user_id) AS is_owner,
       EXISTS (SELECT 1 FROM public.communication_employees e WHERE e.staff_user_id = s.user_id) AS linked,
       CASE
         WHEN s.shared_workstation OR u.raw_app_meta_data->>'staff_account_type' = 'shared_workstation'
              OR staff_communications_private.workstation_name(concat_ws(' ', s.first_name, s.last_name)) THEN 'shared'
         WHEN u.banned_until > now() OR EXISTS (
                SELECT 1 FROM public.staff_account_suspensions x WHERE x.user_id = s.user_id
              ) THEN 'suspended'
         WHEN u.email_confirmed_at IS NOT NULL THEN 'confirmed'
         WHEN u.invited_at IS NOT NULL THEN 'invited'
         ELSE 'unconfirmed'
       END AS status
FROM public.staff_users s JOIN auth.users u ON u.id = s.user_id;

CREATE FUNCTION staff_communications_private.sync_employee(target uuid)
RETURNS void LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  account record;
BEGIN
  SELECT * INTO account FROM staff_communications_private.staff_accounts a WHERE a.user_id = target;
  IF NOT FOUND OR account.status <> 'confirmed' OR account.linked
     OR NOT account.has_full_name OR length(account.name) > 150
     OR account.email IS NULL OR length(account.email) > 254 THEN
    RETURN;
  END IF;

  -- An exact match on both identifiers can link an existing record without changing its preferences.
  UPDATE public.communication_employees e
  SET staff_user_id = target
  WHERE e.staff_user_id IS NULL AND e.preferred_email = account.email
    AND lower(btrim(e.display_name)) = lower(account.name);
  IF FOUND OR cardinality(account.facilities) = 0 OR EXISTS (
    SELECT 1 FROM public.communication_employees e
    WHERE e.preferred_email = account.email
       OR (e.staff_user_id IS NULL AND lower(btrim(e.display_name)) = lower(account.name))
  ) THEN
    RETURN;
  END IF;

  INSERT INTO public.communication_employees
    (staff_user_id, display_name, preferred_email, position, facilities, active, email_notifications)
  VALUES (target, account.name, account.email, account.position, account.facilities, true, false)
  ON CONFLICT DO NOTHING;
END;
$$;

CREATE FUNCTION staff_communications_private.sync_from_staff_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF TG_TABLE_SCHEMA = 'auth' THEN
    PERFORM staff_communications_private.sync_employee(NEW.id);
  ELSE
    PERFORM staff_communications_private.sync_employee(NEW.user_id);
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Communications errors must not prevent a staff invitation from being accepted.
  RAISE LOG 'Staff communications synchronization failed (%)', SQLSTATE;
  RETURN NEW;
END;
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA staff_communications_private FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER sync_communications_after_confirmation
AFTER UPDATE OF email_confirmed_at ON auth.users
FOR EACH ROW WHEN (OLD.email_confirmed_at IS NULL AND NEW.email_confirmed_at IS NOT NULL)
EXECUTE FUNCTION staff_communications_private.sync_from_staff_change();

CREATE TRIGGER sync_communications_after_staff_profile
AFTER INSERT OR UPDATE OF first_name, last_name, job_position, shared_workstation ON public.staff_users
FOR EACH ROW EXECUTE FUNCTION staff_communications_private.sync_from_staff_change();

CREATE TRIGGER sync_communications_after_facility_assignment
AFTER INSERT ON public.staff_facility_assignments
FOR EACH ROW EXECUTE FUNCTION staff_communications_private.sync_from_staff_change();

CREATE FUNCTION public.staff_communications_account_status(actor uuid, target uuid DEFAULT NULL)
RETURNS TABLE(id uuid, name text, email text, status text, review text[])
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.staff_lifecycle_owner o
    JOIN staff_communications_private.staff_accounts a ON a.user_id = o.owner_id
    JOIN auth.users u ON u.id = o.owner_id
    WHERE o.owner_id = actor AND a.status = 'confirmed'
      AND u.raw_app_meta_data->>'operations_role' IS DISTINCT FROM 'front_desk'
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Staff lifecycle owner required';
  END IF;

  RETURN QUERY
  SELECT a.user_id, a.name, a.email, a.status,
    CASE WHEN a.status <> 'confirmed' THEN ARRAY[]::text[] ELSE array_remove(ARRAY[
      CASE WHEN NOT a.has_full_name OR length(a.name) > 150 THEN 'Staff name needed' END,
      CASE WHEN a.position = '' THEN 'Job position needed' END,
      CASE WHEN cardinality(a.facilities) = 0 AND (NOT a.is_owner OR NOT a.linked) THEN 'Facility assignment needed' END,
      CASE WHEN a.email IS NULL OR length(a.email) > 254 THEN 'Valid login email needed' END,
      CASE WHEN NOT a.linked THEN 'Employee Directory connection needed' END
    ], NULL) END
  FROM staff_communications_private.staff_accounts a
  WHERE a.status IN ('confirmed', 'invited') AND (target IS NULL OR a.user_id = target)
  ORDER BY coalesce(a.name, a.email), a.user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.staff_communications_account_status(uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_communications_account_status(uuid,uuid) TO service_role;

-- Existing links and communication preferences are preserved by sync_employee.
SELECT staff_communications_private.sync_employee(user_id)
FROM staff_communications_private.staff_accounts
WHERE status = 'confirmed' AND NOT linked;

NOTIFY pgrst, 'reload schema';
COMMIT;
