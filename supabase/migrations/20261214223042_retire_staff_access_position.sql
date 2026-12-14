BEGIN;

UPDATE public.staff_users
SET job_position = ''
WHERE lower(btrim(job_position)) = 'staff access';

UPDATE public.communication_employees
SET position = ''
WHERE lower(btrim(position)) = 'staff access';

COMMIT;
