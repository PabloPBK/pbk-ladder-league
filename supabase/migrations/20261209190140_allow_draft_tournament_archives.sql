-- Keep unpublished drafts recoverable, including events with external registration history.
CREATE OR REPLACE FUNCTION pbk_staff.guard_tournament_lifecycle()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor uuid := auth.uid();
  operation text;
  dependency record;
  has_dependent_rows boolean;
  already_public boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.archived_at IS NOT NULL THEN
      RAISE SQLSTATE 'PT409' USING MESSAGE = 'Archive an existing tournament.';
    END IF;
    NEW.public_registration_seen :=
      (NEW.status IN ('published','completed','cancelled') OR NEW.publish_zz2 OR NEW.publish_pbk_northwest)
      AND (nullif(btrim(NEW.registration_url), '') IS NOT NULL OR NEW.registration_status IN ('open','sold_out'));
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    operation := 'deleted';
  ELSE
    already_public := (OLD.status = 'published' AND (nullif(btrim(OLD.registration_url), '') IS NOT NULL
        OR OLD.registration_status IN ('open','sold_out')));
    NEW.public_registration_seen := OLD.public_registration_seen OR already_public OR (
      (NEW.status IN ('published','completed','cancelled') OR NEW.publish_zz2 OR NEW.publish_pbk_northwest)
      AND (nullif(btrim(NEW.registration_url), '') IS NOT NULL OR NEW.registration_status IN ('open','sold_out'))
    );

    IF OLD.archived_at IS NOT NULL AND (NEW.archived_at IS NOT NULL
        OR (to_jsonb(NEW) - ARRAY['archived_at','updated_at']) <> (to_jsonb(OLD) - ARRAY['archived_at','updated_at'])) THEN
      RAISE SQLSTATE 'PT409' USING MESSAGE = 'Restore this tournament before editing it.';
    END IF;

    IF NEW.archived_at IS DISTINCT FROM OLD.archived_at THEN
      IF NEW.archived_at IS NULL THEN
        operation := 'restored';
      ELSE
        IF OLD.status NOT IN ('draft','completed','cancelled')
            OR (to_jsonb(NEW) - ARRAY['archived_at','updated_at']) <> (to_jsonb(OLD) - ARRAY['archived_at','updated_at']) THEN
          RAISE SQLSTATE 'PT409' USING MESSAGE = 'Only draft, completed, or cancelled tournaments can be archived.';
        END IF;
        NEW.archived_at := clock_timestamp();
        operation := 'archived';
      END IF;
    ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
      IF OLD.status IN ('completed','cancelled') THEN
        RAISE SQLSTATE 'PT409' USING MESSAGE = 'Completed or cancelled tournaments cannot be republished.';
      END IF;
      IF NEW.status IN ('completed','cancelled') THEN
        operation := NEW.status;
      END IF;
    END IF;
  END IF;

  IF operation IS NOT NULL AND (
    actor IS NULL
    OR NOT EXISTS (SELECT 1 FROM public.staff_users WHERE user_id = actor)
    OR public.staff_publishing_database_access(true) IS NOT TRUE
    OR public.current_staff_account_suspended() IS NOT FALSE
    OR public.can_access_staff_tournament_facility(OLD.facility_id) IS NOT TRUE
  ) THEN
    RAISE insufficient_privilege USING MESSAGE = 'Tournament management access is required.';
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD.archived_at IS NOT NULL OR OLD.status NOT IN ('draft','published') THEN
      RAISE SQLSTATE 'PT409' USING MESSAGE = 'Keep the historical record and archive this tournament.';
    END IF;
    IF OLD.public_registration_seen THEN
      RAISE SQLSTATE 'PT409' USING MESSAGE = 'This tournament may have external registration or payment records. Archive it to preserve its history.';
    END IF;
    -- Check rows linked by any FK, including future registration, financial or results
    -- tables and FKs configured to cascade, set null, or set a default on deletion.
    FOR dependency IN
      SELECT constraint_info.conrelid::regclass AS relation,
        string_agg(format('linked.%I = ($1).%I', child_column.attname, parent_column.attname), ' AND ') AS predicate
      FROM pg_catalog.pg_constraint AS constraint_info
      CROSS JOIN LATERAL generate_subscripts(constraint_info.conkey, 1) AS key_position(index)
      JOIN pg_catalog.pg_attribute AS child_column
        ON child_column.attrelid = constraint_info.conrelid AND child_column.attnum = constraint_info.conkey[key_position.index]
      JOIN pg_catalog.pg_attribute AS parent_column
        ON parent_column.attrelid = constraint_info.confrelid AND parent_column.attnum = constraint_info.confkey[key_position.index]
      WHERE constraint_info.contype = 'f' AND constraint_info.confrelid = 'public.tournaments'::regclass
        AND constraint_info.conparentid = 0
      GROUP BY constraint_info.oid, constraint_info.conrelid
    LOOP
      EXECUTE format('SELECT EXISTS (SELECT 1 FROM %s AS linked WHERE %s)',
        dependency.relation, dependency.predicate) INTO has_dependent_rows USING OLD;
      IF has_dependent_rows THEN
        RAISE SQLSTATE 'PT409' USING MESSAGE = 'This tournament has linked records. Archive it to preserve them.';
      END IF;
    END LOOP;
  END IF;

  IF operation IS NOT NULL THEN
    INSERT INTO public.tournament_action_audit(tournament_id, actor_id, facility_id, tournament_name, action)
    VALUES (OLD.id, actor, OLD.facility_id, OLD.name, operation);
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE FUNCTION public.change_tournament_lifecycle(tournament_id uuid, requested_action text)
RETURNS public.tournaments
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  tournament public.tournaments;
  facility_time_zone text;
BEGIN
  IF auth.uid() IS NULL OR public.staff_publishing_database_access(true) IS NOT TRUE THEN
    RAISE insufficient_privilege USING MESSAGE = 'Tournament management access is required.';
  END IF;

  SELECT * INTO tournament FROM public.tournaments WHERE id = tournament_id FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;

  CASE requested_action
    WHEN 'archive' THEN
      IF tournament.archived_at IS NOT NULL THEN RETURN tournament; END IF;
      IF tournament.status NOT IN ('draft','completed','cancelled') THEN
        RAISE SQLSTATE 'PT409' USING MESSAGE = 'Only draft, completed, or cancelled tournaments can be archived.';
      END IF;
      UPDATE public.tournaments SET archived_at = now(), updated_at = now()
      WHERE id = tournament_id RETURNING * INTO tournament;
    WHEN 'restore' THEN
      IF tournament.archived_at IS NULL THEN RETURN tournament; END IF;
      UPDATE public.tournaments SET archived_at = NULL, updated_at = now()
      WHERE id = tournament_id RETURNING * INTO tournament;
    WHEN 'complete' THEN
      SELECT time_zone INTO facility_time_zone FROM public.tournament_facilities WHERE id = tournament.facility_id;
      IF tournament.archived_at IS NOT NULL OR tournament.status <> 'published'
          OR tournament.end_date >= (now() AT TIME ZONE coalesce(facility_time_zone, 'America/Los_Angeles'))::date THEN
        RAISE SQLSTATE 'PT409' USING MESSAGE = 'Only a published tournament that has ended can be marked completed.';
      END IF;
      UPDATE public.tournaments SET status = 'completed', updated_at = now()
      WHERE id = tournament_id RETURNING * INTO tournament;
    WHEN 'cancel' THEN
      IF tournament.archived_at IS NOT NULL OR tournament.status NOT IN ('draft','published') THEN
        RAISE SQLSTATE 'PT409' USING MESSAGE = 'Only a draft or published tournament can be cancelled.';
      END IF;
      UPDATE public.tournaments SET status = 'cancelled', updated_at = now()
      WHERE id = tournament_id RETURNING * INTO tournament;
    ELSE
      RAISE invalid_parameter_value USING MESSAGE = 'Invalid tournament action.';
  END CASE;
  RETURN tournament;
END;
$$;
NOTIFY pgrst, 'reload schema';
