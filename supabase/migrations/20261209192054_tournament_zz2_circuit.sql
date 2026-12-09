ALTER TABLE public.tournaments
  ADD COLUMN is_zz2_circuit boolean NOT NULL DEFAULT false;

NOTIFY pgrst, 'reload schema';
