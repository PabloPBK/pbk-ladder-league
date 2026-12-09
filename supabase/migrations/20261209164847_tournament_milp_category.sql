ALTER TABLE public.tournaments
  ADD COLUMN is_milp boolean NOT NULL DEFAULT false;

UPDATE public.tournaments
SET is_milp = true
WHERE name ~* '[[:<:]]milp[[:>:]]|[[:<:]]minor league pickleball[[:>:]]';

NOTIFY pgrst, 'reload schema';
