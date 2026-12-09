import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { tournamentGroups } from "../lib/data/tournaments";

const ids = {
  facility: "10000000-0000-4000-8000-000000000001",
  other: "10000000-0000-4000-8000-000000000002",
  staff: "10000000-0000-4000-8000-000000000003",
  draft: "10000000-0000-4000-8000-000000000004",
  historical: "10000000-0000-4000-8000-000000000005",
  linked: "10000000-0000-4000-8000-000000000006",
  external: "10000000-0000-4000-8000-000000000007",
  published: "10000000-0000-4000-8000-000000000008",
  cancelled: "10000000-0000-4000-8000-000000000009",
};

test("archived events only count in the archive and remain scoped to their facility", () => {
  const archived = { status: "draft", archived_at: "2026-12-09T12:00:00Z", end_date: "2027-01-09", facility_id: "lynnwood", tournament_facilities: null };
  const cancelled = { status: "cancelled", end_date: "2027-01-09", facility_id: "poulsbo", tournament_facilities: null };
  const now = new Date("2026-12-09T12:00:00Z");
  assert.deepEqual(tournamentGroups([archived, cancelled], "", now), {
    archived: [archived], past: [cancelled], drafts: [], upcoming: [], published: [],
  });
  assert.deepEqual(tournamentGroups([archived, cancelled], "poulsbo", now).archived, []);
});

test("tournament lifecycle guards dependencies, staff access, historical records and audit trails", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth; CREATE SCHEMA pbk_staff;
    GRANT USAGE ON SCHEMA auth TO authenticated;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    CREATE TABLE public.staff_users(user_id uuid PRIMARY KEY);
    INSERT INTO public.staff_users VALUES ('${ids.staff}');
    CREATE FUNCTION public.staff_publishing_database_access(boolean) RETURNS boolean LANGUAGE sql STABLE AS
      $$ SELECT NOT $1 OR current_setting('test.publishing_permission', true) = 'manage' $$;
    CREATE FUNCTION public.current_staff_account_suspended() RETURNS boolean LANGUAGE sql STABLE AS
      $$ SELECT false $$;
    CREATE FUNCTION public.can_access_staff_tournament_facility(uuid) RETURNS boolean LANGUAGE sql STABLE AS
      $$ SELECT $1 = '${ids.facility}' $$;
    CREATE TABLE public.tournament_facilities(id uuid PRIMARY KEY, time_zone text NOT NULL);
    CREATE TABLE public.tournaments (
      id uuid PRIMARY KEY, name text NOT NULL, facility_id uuid REFERENCES public.tournament_facilities,
      status text NOT NULL DEFAULT 'draft', end_date date NOT NULL, registration_url text,
      registration_status text NOT NULL DEFAULT 'coming_soon', publish_zz2 boolean NOT NULL DEFAULT false,
      publish_pbk_northwest boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now()
    );
    ALTER TABLE public.tournaments ENABLE ROW LEVEL SECURITY;
    GRANT ALL ON public.tournaments TO authenticated;
    GRANT SELECT ON public.tournament_facilities TO authenticated;
    CREATE POLICY venue_scope ON public.tournaments FOR ALL TO authenticated
      USING (public.can_access_staff_tournament_facility(facility_id))
      WITH CHECK (public.can_access_staff_tournament_facility(facility_id));
    CREATE POLICY fixture_read ON public.tournaments FOR SELECT TO authenticated USING (true);
    CREATE POLICY fixture_scope ON public.tournaments AS RESTRICTIVE FOR ALL TO authenticated
      USING (public.can_access_staff_tournament_facility(facility_id))
      WITH CHECK (public.can_access_staff_tournament_facility(facility_id));
    INSERT INTO public.tournament_facilities VALUES ('${ids.facility}', 'America/Los_Angeles'), ('${ids.other}', 'America/Los_Angeles');
    INSERT INTO public.tournaments (id, name, facility_id, status, end_date, registration_url, registration_status, publish_zz2) VALUES
      ('${ids.draft}', 'Draft fixture', '${ids.facility}', 'draft', '2099-01-02', NULL, 'coming_soon', false),
      ('${ids.historical}', 'Completed fixture', '${ids.facility}', 'published', '2001-01-02', NULL, 'coming_soon', true),
      ('${ids.linked}', 'Linked fixture', '${ids.facility}', 'draft', '2099-01-02', NULL, 'coming_soon', false),
      ('${ids.external}', 'External fixture', '${ids.facility}', 'published', '2099-01-02', 'https://pickleballtournaments.com/tournaments', 'open', true),
      ('${ids.published}', 'Published fixture', '${ids.facility}', 'published', '2099-01-02', NULL, 'coming_soon', true),
      ('${ids.cancelled}', 'Cancelled fixture', '${ids.facility}', 'draft', '2099-01-02', NULL, 'coming_soon', false),
      ('${ids.other}', 'Other facility fixture', '${ids.other}', 'draft', '2099-01-02', NULL, 'coming_soon', false);
  `);
  const sql = await readFile(new URL("../supabase/migrations/20261209165423_tournament_archive_and_delete_audit.sql", import.meta.url), "utf8");
  await db.exec(sql);
  const draftMigration = await readFile(new URL("../supabase/migrations/20261209190140_allow_draft_tournament_archives.sql", import.meta.url), "utf8");
  await db.exec(draftMigration);
  await db.exec(`
    CREATE TABLE public.fixture_payments (
      id integer PRIMARY KEY, tournament_id uuid REFERENCES public.tournaments(id) ON DELETE CASCADE, amount integer
    );
    INSERT INTO public.fixture_payments VALUES (1, '${ids.linked}', 1000);
    SET ROLE authenticated;
    SELECT set_config('request.jwt.claim.sub','${ids.staff}',false), set_config('test.publishing_permission','view',false);
  `);
  const lifecycle = (id: string, action: string) =>
    db.query("SELECT (public.change_tournament_lifecycle($1,$2)).status AS status", [id, action]);
  const remove = (id: string) => db.query("DELETE FROM public.tournaments WHERE id = $1 RETURNING id", [id]);
  await assert.rejects(remove(ids.draft), /Tournament management access is required/);
  await assert.rejects(lifecycle(ids.historical, "archive"), /Tournament management access is required/);
  await db.exec("SELECT set_config('test.publishing_permission','manage',false)");
  assert.deepEqual((await remove(ids.other)).rows, []);
  assert.deepEqual((await lifecycle(ids.other, "archive")).rows, [{ status: null }]);
  await assert.rejects(lifecycle(ids.published, "archive"), /Only draft, completed, or cancelled/);
  await assert.rejects(lifecycle(ids.published, "complete"), /has ended/);
  await assert.rejects(remove(ids.linked), /linked records/);
  await assert.rejects(remove(ids.external), /external registration or payment/);
  await db.query("UPDATE public.tournaments SET status='draft', publish_zz2=false, registration_status='closed', registration_url=NULL WHERE id=$1", [ids.external]);
  await assert.rejects(remove(ids.external), /external registration or payment/);
  assert.deepEqual((await lifecycle(ids.external, "archive")).rows, [{ status: "draft" }]);
  assert.ok((await db.query<{ archived_at: Date | null }>("SELECT archived_at FROM public.tournaments WHERE id=$1", [ids.external])).rows[0].archived_at);
  assert.deepEqual((await lifecycle(ids.external, "restore")).rows, [{ status: "draft" }]);
  assert.deepEqual((await db.query("SELECT archived_at, public_registration_seen FROM public.tournaments WHERE id=$1", [ids.external])).rows, [
    { archived_at: null, public_registration_seen: true },
  ]);
  await assert.rejects(remove(ids.external), /external registration or payment/);

  assert.deepEqual((await remove(ids.draft)).rows, [{ id: ids.draft }]);
  assert.deepEqual((await remove(ids.published)).rows, [{ id: ids.published }]);
  assert.deepEqual((await lifecycle(ids.historical, "complete")).rows, [{ status: "completed" }]);
  await lifecycle(ids.historical, "archive");
  await lifecycle(ids.historical, "archive");
  await assert.rejects(db.query("UPDATE public.tournaments SET name='Changed' WHERE id=$1", [ids.historical]), /Restore this tournament/);
  await assert.rejects(remove(ids.historical), /historical record/);
  await lifecycle(ids.historical, "restore");
  await lifecycle(ids.cancelled, "cancel");
  await lifecycle(ids.cancelled, "archive");
  await assert.rejects(db.query("SELECT * FROM public.tournament_action_audit"), /permission denied/);

  await db.exec("RESET ROLE");
  assert.deepEqual((await db.query("SELECT id, amount FROM public.fixture_payments")).rows, [{ id: 1, amount: 1000 }]);
  assert.deepEqual((await db.query("SELECT status, archived_at, publish_zz2 FROM public.tournaments WHERE id=$1", [ids.historical])).rows, [
    { status: "completed", archived_at: null, publish_zz2: true },
  ]);
  assert.deepEqual((await db.query("SELECT action,tournament_id,actor_id,tournament_name FROM public.tournament_action_audit ORDER BY id")).rows, [
    { action: "archived", tournament_id: ids.external, actor_id: ids.staff, tournament_name: "External fixture" },
    { action: "restored", tournament_id: ids.external, actor_id: ids.staff, tournament_name: "External fixture" },
    { action: "deleted", tournament_id: ids.draft, actor_id: ids.staff, tournament_name: "Draft fixture" },
    { action: "deleted", tournament_id: ids.published, actor_id: ids.staff, tournament_name: "Published fixture" },
    { action: "completed", tournament_id: ids.historical, actor_id: ids.staff, tournament_name: "Completed fixture" },
    { action: "archived", tournament_id: ids.historical, actor_id: ids.staff, tournament_name: "Completed fixture" },
    { action: "restored", tournament_id: ids.historical, actor_id: ids.staff, tournament_name: "Completed fixture" },
    { action: "cancelled", tournament_id: ids.cancelled, actor_id: ids.staff, tournament_name: "Cancelled fixture" },
    { action: "archived", tournament_id: ids.cancelled, actor_id: ids.staff, tournament_name: "Cancelled fixture" },
  ]);
});
