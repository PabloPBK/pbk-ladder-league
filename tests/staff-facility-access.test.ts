import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { NextRequest } from "next/server";
import { proxy } from "../proxy";
import { PGlite } from "@electric-sql/pglite";
import { canUseFacilityWorkspace } from "../lib/data/staff-facilities";

const owner = "00000000-0000-4000-8000-000000000001";
const employee = "00000000-0000-4000-8000-000000000002";
const newEmployee = "00000000-0000-4000-8000-000000000003";
const lynnwood = "00000000-0000-4000-8000-000000000010";
const poulsbo = "00000000-0000-4000-8000-000000000020";
const external = "00000000-0000-4000-8000-000000000030";

test("Poulsbo staff can reach the scoped workspace and cannot reach Lynnwood data paths", () => {
  const scope = { facilities: ["poulsbo" as const] };
  for (const path of [
    "/admin/events", "/admin/events/tournaments", "/admin/events/tournaments/123/preview",
    "/api/tournaments", "/api/tournaments/123/logo", "/api/tournament-facilities",
  ]) assert.equal(canUseFacilityWorkspace(scope, path), true, path);

  for (const path of [
    "/admin", "/admin/events/social", "/admin/events/leagues", "/api/league-listings",
    "/api/club-rating/players", "/api/events/123/revenue", "/api/facility-wristband-colors",
    "/api/players", "/api/tv-screens", "/admin/open-play-no-shows", "/api/tournaments-extra",
  ]) assert.equal(canUseFacilityWorkspace(scope, path), false, path);

  assert.equal(canUseFacilityWorkspace({ facilities: [] }, "/api/tournaments"), false);
  assert.equal(canUseFacilityWorkspace({ facilities: ["lynnwood", "poulsbo"] }, "/api/players"), true);
  assert.equal(canUseFacilityWorkspace({ owner: true }, "/api/tournaments"), true);
});

test("facility assignments restrict both tournament reads and writes in the database", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_app_meta_data jsonb not null default '{}');
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create table public.staff_users (user_id uuid primary key);
    create table public.tournament_facilities (id uuid primary key, name text, city text);
    create table public.tournaments (id integer primary key, facility_id uuid references public.tournament_facilities(id));
    alter table public.tournaments enable row level security;
    alter table public.tournament_facilities enable row level security;
    grant select, insert, update, delete on public.tournaments, public.tournament_facilities to authenticated;
    create policy baseline on public.tournaments for all to authenticated using (true) with check (true);
    create policy baseline on public.tournament_facilities for all to authenticated using (true) with check (true);
    insert into auth.users(id,email) values ('${owner}','owner@example.invalid'), ('${employee}','employee@example.invalid'),
      ('${newEmployee}','new@example.invalid');
    insert into public.staff_users values ('${owner}'), ('${employee}');
    insert into public.tournament_facilities values ('${lynnwood}','Pickleball Kingdom Lynnwood','Lynnwood'),
      ('${poulsbo}','Pickleball Kingdom Poulsbo','Poulsbo'), ('${external}','External','Other');
    insert into public.tournaments values (1,'${lynnwood}'),(2,'${poulsbo}'),(3,'${external}');
  `);
  for (const name of [
    "20261208185510_staff_account_lifecycle.sql", "20261208194057_staff_module_permissions.sql",
    "20261208220500_enforce_staff_module_access.sql", "20261208232441_staff_facility_assignments.sql",
  ]) {
    if (name === "20261208232441_staff_facility_assignments.sql") {
      await db.query("insert into public.staff_lifecycle_owner(owner_id) values ($1)", [owner]);
      await db.query("select public.save_staff_module_profile($1,$2,'full_admin','{}',null)", [owner, employee]);
    }
    await db.exec(await readFile(new URL("../supabase/migrations/" + name, import.meta.url), "utf8"));
  }

  const asUser = async (id: string) => {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
    await db.exec("set role authenticated");
  };
  const visible = async () => (await db.query<{ id: number }>("select id from public.tournaments order by id")).rows.map(({ id }) => id);
  const assign = (target: string, next: string[], current: string[]) => db.query(
    "select public.save_staff_facilities($1,$2,$3,$4)", [owner, target, next, current],
  );
  const savedFacilities = async () => (await db.query<{ facility_code: string; tournament_facility_id: string }>(`
    select a.facility_code, f.tournament_facility_id
    from public.staff_facility_assignments a join public.staff_facilities f on f.code=a.facility_code
    where a.user_id=$1 order by a.facility_code
  `, [employee])).rows;
  const context = async () => (await db.query<{ access: { staff: boolean; facilities: string[] } }>(
    "select public.current_staff_access_context() as access",
  )).rows[0].access;

  await asUser(employee);
  assert.deepEqual((await context()).facilities, ["lynnwood"]);
  assert.deepEqual(await visible(), [1]);
  await assert.rejects(assign(employee, ["poulsbo"], ["lynnwood"]), /permission denied/);
  await db.exec("reset role");
  await assert.rejects(assign(owner, ["poulsbo"], []), /Owner facility access is protected/);
  await assert.rejects(assign(employee, ["poulsbo"], []), /Facility access changed/);
  await assign(employee, ["poulsbo"], ["lynnwood"]);
  assert.deepEqual(await savedFacilities(), [{ facility_code: "poulsbo", tournament_facility_id: poulsbo }]);
  await asUser(employee);
  assert.deepEqual((await context()).facilities, ["poulsbo"]);
  assert.deepEqual(await visible(), [2]);
  assert.deepEqual((await db.query("select city from public.tournament_facilities")).rows, [{ city: "Poulsbo" }]);
  assert.equal((await db.query("update public.tournaments set facility_id=facility_id where id=1 returning id")).rows.length, 0);
  await assert.rejects(db.query("update public.tournaments set facility_id=$1 where id=2", [lynnwood]), /row-level security/);
  await assert.rejects(db.query("insert into public.tournaments values (4,$1)", [lynnwood]), /row-level security/);
  await db.query("insert into public.tournaments values (4,$1)", [poulsbo]);
  assert.deepEqual(await visible(), [2, 4]);

  await db.exec("reset role");
  await assign(employee, ["poulsbo", "lynnwood"], ["poulsbo"]);
  const both = [
    { facility_code: "lynnwood", tournament_facility_id: lynnwood },
    { facility_code: "poulsbo", tournament_facility_id: poulsbo },
  ];
  assert.deepEqual(await savedFacilities(), both);
  const audit = await db.query("select previous_values,new_values from public.staff_account_audit where action='facility_assignments' order by id");
  assert.deepEqual(audit.rows, [
    { previous_values: { facilities: ["lynnwood"] }, new_values: { facilities: ["poulsbo"] } },
    { previous_values: { facilities: ["poulsbo"] }, new_values: { facilities: ["lynnwood","poulsbo"] } },
  ]);
  await asUser(employee);
  assert.deepEqual((await context()).facilities, ["lynnwood", "poulsbo"]);
  assert.deepEqual(await visible(), [1, 2, 4]);
  await db.exec("reset role");
  const revision = (await db.query<{ revision: string }>(
    "select revision from public.staff_module_profiles where user_id=$1", [employee],
  )).rows[0].revision;
  await db.query("select public.save_staff_module_profile($1,$2,'shift_manager',$3,$4)", [
    owner, employee, JSON.stringify({ club_rating: "operate" }), revision,
  ]);
  assert.deepEqual(await savedFacilities(), both);
  assert.deepEqual((await db.query(
    "select role, overrides from public.staff_module_profiles where user_id=$1", [employee],
  )).rows, [{ role: "shift_manager", overrides: { club_rating: "operate" } }]);

  await db.exec("reset role");
  await db.exec("select set_config('request.jwt.claim.sub', '', false); set role authenticated");
  assert.equal((await context()).staff, false);
  await asUser(employee);
  assert.deepEqual((await context()).facilities, ["lynnwood", "poulsbo"]);

  await db.exec("reset role");
  await assign(employee, ["lynnwood"], ["lynnwood", "poulsbo"]);
  assert.deepEqual(await savedFacilities(), [{ facility_code: "lynnwood", tournament_facility_id: lynnwood }]);
  await asUser(employee);
  assert.deepEqual((await context()).facilities, ["lynnwood"]);
  assert.deepEqual(await visible(), [1]);

  await db.exec("reset role");
  await assign(employee, [], ["lynnwood"]);
  assert.deepEqual(await savedFacilities(), []);
  await asUser(employee);
  assert.deepEqual((await context()).facilities, []);
  assert.deepEqual(await visible(), []);
  await asUser(owner);
  assert.deepEqual(await visible(), [1, 2, 3, 4]);
  await db.exec("reset role");
  await db.query("insert into public.staff_users values ($1)", [newEmployee]);
  await asUser(newEmployee);
  assert.deepEqual(await visible(), []);
  await db.exec("reset role");
  await t.test("editing a staff member updates the linked profile and access atomically", async () => {
    await db.exec(`
      create table public.communication_employees (
        staff_user_id uuid unique references auth.users(id), display_name text not null,
        position text not null, preferred_email text not null, facilities text[] not null
      );
      insert into public.communication_employees values
        ('${employee}','Previous Name','Coach','communications@example.invalid',ARRAY['lynnwood']);
    `);
    await db.exec(await readFile(new URL("../supabase/migrations/20261212175409_edit_staff_member.sql", import.meta.url), "utf8"));
    const edit = (actor: string, target: string, expectedRevision: string | null, previous: string[]) => db.query(
      "select public.edit_staff_member($1,$2,'Ana María','Rivera','Club Lead','coach',$3,ARRAY['lynnwood','poulsbo'],$4)",
      [actor, target, expectedRevision, previous],
    );
    const current = (await db.query<{ revision: string }>(
      "select revision from public.staff_module_profiles where user_id=$1", [employee],
    )).rows[0].revision;
    await asUser(owner);
    await assert.rejects(edit(owner, employee, current, []), /permission denied/);
    await db.exec("reset role; set role service_role");
    await assert.rejects(edit(employee, employee, current, []), /Staff lifecycle owner required/);
    await assert.rejects(edit(owner, owner, null, []), /Owner access is protected/);
    await assert.rejects(edit(owner, employee, current, ["lynnwood"]), /Facility access changed/);
    await db.exec("reset role");
    assert.deepEqual((await db.query("select first_name from public.staff_users where user_id=$1", [employee])).rows, [{ first_name: null }]);
    assert.deepEqual((await db.query("select display_name from public.communication_employees")).rows, [{ display_name: "Previous Name" }]);
    assert.deepEqual((await db.query("select revision from public.staff_module_profiles where user_id=$1", [employee])).rows, [{ revision: current }]);

    await db.exec("set role service_role");
    await edit(owner, employee, current, []);
    await db.exec("reset role");
    assert.deepEqual((await db.query("select first_name,last_name,job_position from public.staff_users where user_id=$1", [employee])).rows,
      [{ first_name: "Ana María", last_name: "Rivera", job_position: "Club Lead" }]);
    assert.deepEqual((await db.query("select display_name,position,preferred_email,facilities from public.communication_employees")).rows,
      [{ display_name: "Ana María Rivera", position: "Club Lead", preferred_email: "communications@example.invalid", facilities: ["lynnwood"] }]);
    assert.deepEqual((await db.query("select email from auth.users where id=$1", [employee])).rows, [{ email: "employee@example.invalid" }]);
    assert.deepEqual((await db.query("select role,overrides from public.staff_module_profiles where user_id=$1", [employee])).rows,
      [{ role: "coach", overrides: { club_rating: "operate" } }]);
    assert.deepEqual(await savedFacilities(), both);
    await asUser(employee);
    assert.deepEqual((await context()).facilities, ["lynnwood", "poulsbo"]);
    await db.exec("reset role");
  });
  await db.query("insert into public.staff_account_suspensions(user_id,suspended_by) values ($1,$2)", [employee,owner]);
  await asUser(employee);
  assert.deepEqual(await visible(), []);
});

test("direct staff requests enforce facility access even with broad module permissions", async (t) => {
  const project = "qllhlomelmzucvdevmzp";
  const env = {
    VERCEL_ENV: "production",
    PBK_STAFF_ACCESS_PRODUCTION_ENABLED: "true",
    PBK_STAFF_FACILITY_ACCESS_ENABLED: "true",
    PBK_POULSBO_RATING_ENABLED: "false",
    NEXT_PUBLIC_SUPABASE_URL: `https://${project}.supabase.co`,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "fixture-publishable-key",
  };
  const originalValues = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
  const originalFetch = globalThis.fetch;
  Object.assign(process.env, env);
  t.after(() => {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(originalValues)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  let facilities = ["poulsbo"];
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    if (request.url.endsWith("/auth/v1/user")) {
      return Response.json({ id: employee, aud: "authenticated", app_metadata: {}, user_metadata: {} });
    }
    assert.ok(request.url.endsWith("/rest/v1/rpc/current_staff_access_context"));
    return Response.json({ staff: true, suspended: false, managed: true, owner: false, facilities,
      permissions: { publishing: "manage", leagues: "manage", club_rating: "manage", facility: "manage" } });
  };

  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const expiry = Math.floor(Date.now() / 1000) + 3600;
  const access = [part({ alg: "HS256", typ: "JWT" }), part({ sub: employee, aud: "authenticated", exp: expiry }), "ZXhhbXBsZQ"].join(".");
  const session = part({ access_token: access, refresh_token: "fixture-refresh", expires_at: expiry, token_type: "bearer" });
  const hit = (path: string, method = "GET") => proxy(new NextRequest("https://leagues.zz2pickleball.com" + path, {
    method, headers: { cookie: `sb-${project}-auth-token=base64-${session}` },
  }));

  assert.equal((await hit("/admin/events/tournaments")).headers.get("x-middleware-next"), "1");
  assert.equal((await hit("/api/tournaments", "POST")).headers.get("x-middleware-next"), "1");
  assert.equal((await hit("/admin/club-rating")).status, 307);
  assert.equal((await hit("/api/club-rating/players")).status, 403);
  assert.equal((await hit("/api/league-events", "POST")).status, 403);
  assert.equal((await hit("/api/facility-schedule", "PUT")).status, 403);

  process.env.PBK_POULSBO_RATING_ENABLED = "true";
  for (const path of ["/admin/poulsbo-operations", "/admin/poulsbo-operations/schedule", "/admin/poulsbo-operations/announcements"]) {
    assert.equal((await hit(path)).headers.get("x-middleware-next"), "1", path);
  }
  const schedule = "/api/facility-schedule?facility=poulsbo";
  assert.equal((await hit(schedule, "PUT")).headers.get("x-middleware-next"), "1");
  assert.equal((await hit("/api/facility-schedule?facility=lynnwood", "PUT")).status, 403);
  facilities = ["lynnwood"];
  assert.equal((await hit(schedule, "PUT")).status, 403);
  assert.equal((await hit("/admin/poulsbo-operations")).headers.get("x-middleware-next"), null);
  facilities = ["lynnwood", "poulsbo"];
  assert.equal((await hit("/api/league-events", "POST")).headers.get("x-middleware-next"), "1");
  facilities = [];
  assert.equal((await hit("/api/tournaments")).status, 403);
});
