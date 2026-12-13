BEGIN;

UPDATE public.staff_users
SET job_position = 'Front Desk'
WHERE job_position <> 'Front Desk'
  AND job_position ~* '^[[:space:]]*front[[:space:]]+desk([[:space:]]+(staff|only))?[[:space:]]*$';

UPDATE public.communication_employees
SET position = 'Front Desk'
WHERE position <> 'Front Desk'
  AND position ~* '^[[:space:]]*front[[:space:]]+desk([[:space:]]+(staff|only))?[[:space:]]*$';

UPDATE public.communication_messages m
SET audience_positions = ARRAY(
      SELECT DISTINCT CASE WHEN position ~* '^[[:space:]]*front[[:space:]]+desk([[:space:]]+(staff|only))?[[:space:]]*$'
        THEN 'Front Desk' ELSE position END
      FROM unnest(m.audience_positions) AS position
      ORDER BY 1
    ),
    revision = gen_random_uuid(),
    updated_at = now()
WHERE m.status = 'draft' AND EXISTS (
  SELECT 1 FROM unnest(m.audience_positions) AS position
  WHERE position <> 'Front Desk'
    AND position ~* '^[[:space:]]*front[[:space:]]+desk([[:space:]]+(staff|only))?[[:space:]]*$'
);

COMMIT;
