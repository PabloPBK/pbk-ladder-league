BEGIN;

CREATE TABLE public.tournament_financial_reports (
  id uuid PRIMARY KEY,
  revision uuid NOT NULL,
  facility_code text NOT NULL CHECK (facility_code IN ('lynnwood', 'poulsbo', 'other')),
  event_date date NOT NULL,
  report jsonb NOT NULL CHECK (
    jsonb_typeof(report) = 'object'
    AND octet_length(report::text) <= 32768
    AND report ? 'facility'
    AND report->>'facility' IS NOT DISTINCT FROM facility_code
    AND report ? 'eventDate'
    AND report->>'eventDate' IS NOT DISTINCT FROM event_date::text
    AND report ? 'status'
    AND coalesce(report->>'status', '') IN ('draft', 'final')
  ),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX tournament_financial_reports_facility_date
  ON public.tournament_financial_reports (facility_code, event_date DESC, updated_at DESC);
CREATE INDEX tournament_financial_reports_created_by ON public.tournament_financial_reports (created_by);
CREATE INDEX tournament_financial_reports_updated_by ON public.tournament_financial_reports (updated_by);

ALTER TABLE public.tournament_financial_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tournament_financial_reports FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON public.tournament_financial_reports TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
