ALTER TABLE public.tournament_facilities
  ADD COLUMN time_zone text NOT NULL DEFAULT 'America/Los_Angeles';

ALTER TABLE public.tournaments
  ADD COLUMN registration_status text;

UPDATE public.tournaments AS tournament
SET registration_status = CASE
  WHEN tournament.status IN ('completed', 'cancelled')
    OR tournament.end_date < (CURRENT_TIMESTAMP AT TIME ZONE coalesce(
      (SELECT facility.time_zone FROM public.tournament_facilities AS facility WHERE facility.id = tournament.facility_id),
      'America/Los_Angeles'
    ))::date THEN 'closed'
  WHEN tournament.status = 'published'
    AND length(btrim(tournament.registration_url)) <= 2048
    AND btrim(tournament.registration_url) ~* '^https?://[a-z0-9-]+(\.[a-z0-9-]+)+(:[0-9]+)?([/?#][^[:space:]]*)?$'
    AND btrim(tournament.registration_url) !~* '^https?://([a-z0-9-]+\.)*(example\.(com|org|net)|localhost|[a-z0-9-]+\.(example|invalid|localhost|test))(:[0-9]+)?([/?#]|$)' THEN 'open'
  ELSE 'coming_soon'
END
WHERE tournament.registration_status IS NULL;

ALTER TABLE public.tournaments
  ALTER COLUMN registration_status SET DEFAULT 'coming_soon',
  ALTER COLUMN registration_status SET NOT NULL,
  ADD CONSTRAINT tournament_registration_status_valid
    CHECK (registration_status IN ('coming_soon', 'open', 'closed', 'sold_out')),
  ADD CONSTRAINT tournament_open_registration_requires_url
    CHECK (registration_status <> 'open' OR (
      registration_url IS NOT NULL
      AND length(btrim(registration_url)) <= 2048
      AND btrim(registration_url) ~* '^https?://[a-z0-9-]+(\.[a-z0-9-]+)+(:[0-9]+)?([/?#][^[:space:]]*)?$'
      AND btrim(registration_url) !~* '^https?://([a-z0-9-]+\.)*(example\.(com|org|net)|localhost|[a-z0-9-]+\.(example|invalid|localhost|test))(:[0-9]+)?([/?#]|$)'
    ));

UPDATE public.tournament_websites
SET is_connected = true, website_url = 'https://zz2pickleball.com/tournaments'
WHERE id = 'zz2';

NOTIFY pgrst, 'reload schema';
