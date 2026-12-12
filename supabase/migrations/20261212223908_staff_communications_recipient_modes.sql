BEGIN;

ALTER TABLE public.communication_messages
  ADD COLUMN audience_mode text CHECK (audience_mode IN ('individual','all','facility','position','custom'));

NOTIFY pgrst,'reload schema';
COMMIT;
