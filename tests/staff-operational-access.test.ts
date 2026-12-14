import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { NextRequest } from "next/server";
import { assignedStaffRoles, type StaffPermissionMap } from "../lib/data/staff-module-access";
import { canShowOperationsShortcut } from "../lib/data/operations-navigation";
import type { StaffAccessContext } from "../lib/data/staff-access-context";
import { proxy } from "../proxy";

const owner = "00000000-0000-4000-8000-000000000001";
const employee = "00000000-0000-4000-8000-000000000002";
const legacy = "00000000-0000-4000-8000-000000000003";
const databaseRef = "qllhlomelmzucvdevmzp";
const roles = {
  full_admin: "mmmmmmmmm",
  shift_manager: "oonooovvn",
  coach: "vvnnnvonn",
  front_desk: "oonnnnnnn",
  read_only: "vvnvvvvvn",
} as const;

const expectedRoutes = [
  { page: "/admin/scores", read: "/api/league-directory", write: ["/api/rounds/first", "POST"], manage: ["/api/leagues/create", "POST"] },
  { page: "/admin/facility-schedule", read: "/api/facility-schedule/wristband-palette", write: ["/api/facility-schedule", "PUT"], manage: ["/api/facility-wristband-colors", "POST"] },
  { page: "/admin/open-play-no-shows", read: "/api/open-play-no-shows/report", write: ["/api/open-play-no-shows/import", "POST"] },
  { page: "/admin/tv-manager", read: "/api/tv-screens", write: ["/api/tv-refresh", "POST"], manage: ["/api/tv-screens", "PATCH"] },
  { page: "/admin/pb101/attendance", read: "/admin/pb101/reports/activity-csv", write: ["/admin/pb101/attendance", "POST"], manage: ["/api/pb101/email/test", "POST"] },
  { page: "/admin/player-directory", read: "/api/players/8844", write: ["/api/players/8844", "PATCH"] },
  { page: "/admin/club-rating/sessions", read: "/api/club-rating/sessions", write: ["/api/club-rating/sessions", "POST"], manage: ["/api/club-rating/send-announcements", "POST"] },
  { page: "/admin/events/tournaments", read: "/api/tournaments", manage: ["/api/tournaments/8844/publish", "POST"] },
  { page: "/admin/revenue", read: "/api/league-revenue/history", write: ["/api/events/8844/revenue", "PATCH"] },
] as const;

function signedRequest(path: string, method: string, userId?: string) {
  const headers = new Headers();
  if (userId) {
    const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const expiry = Math.floor(Date.now() / 1000) + 3600;
    const token = [
      part({ alg: "HS256", typ: "JWT" }),
      part({ sub: userId, aud: "authenticated", exp: expiry }),
      "ZXhhbXBsZQ",
    ].join(".");
    const session = part({
      access_token: token,
      refresh_token: "fixture-refresh-token",
      expires_at: expiry,
      token_type: "bearer",
    });
    headers.set("cookie", `sb-${databaseRef}-auth-token=base64-${session}`);
  }
  return new NextRequest("https://pbknw-test.example" + path, { method, headers });
}

test("the actual request guard enforces each database role on staff pages and API methods", async (t) => {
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
    insert into public.tournament_facilities values
      ('00000000-0000-4000-8000-000000000011','Pickleball Kingdom Lynnwood','Lynnwood'),
      ('00000000-0000-4000-8000-000000000012','Pickleball Kingdom Poulsbo','Poulsbo');
    create table public.tournaments (id integer primary key, facility_id uuid);
    alter table public.tournament_facilities enable row level security;
    alter table public.tournaments enable row level security;
    grant select, insert, update, delete on public.tournaments to authenticated;
    create policy staff_insert on public.tournaments for all to authenticated using (true) with check (true);
    insert into public.tournaments values (1, '00000000-0000-4000-8000-000000000011');
    insert into auth.users(id,email) values ('${owner}','owner@example.invalid'), ('${employee}','employee@example.invalid'), ('${legacy}','legacy@example.invalid');
    insert into public.staff_users values ('${owner}'), ('${employee}'), ('${legacy}');
  `);
  for (const migration of [
    "20261208185510_staff_account_lifecycle.sql",
    "20261208194057_staff_module_permissions.sql",
    "20261208220500_enforce_staff_module_access.sql",
    "20261208232441_staff_facility_assignments.sql",
  ]) {
    await db.exec(await readFile(new URL("../supabase/migrations/" + migration, import.meta.url), "utf8"));
  }
  await db.query("insert into public.staff_lifecycle_owner(owner_id) values ($1)", [owner]);
  await db.query("select public.save_staff_module_profile($1,$2,'module_manager',$3,null)", [
    owner, employee, { tv: "manage", revenue: "view" },
  ]);
  const effectivePermissions = async (id: string) => {
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
    return (await db.query<{ permissions: StaffPermissionMap }>(
      "select public.current_staff_module_permissions() as permissions",
    )).rows[0].permissions;
  };
  const previous = await effectivePermissions(employee);
  await db.exec(await readFile(new URL("../supabase/migrations/20261214214328_consolidate_staff_system_roles.sql", import.meta.url), "utf8"));
  assert.deepEqual(assignedStaffRoles.map(role => role.label), ["Admin", "Manager", "Coach", "Front Desk", "Read Only"]);
  const storedRoles = (await db.query<{ role: string }>("select role from public.staff_module_role_templates")).rows;
  assert.deepEqual(storedRoles.map(entry => entry.role).sort(), assignedStaffRoles.map(role => role.id).sort());
  assert.deepEqual(await effectivePermissions(employee), previous);
  const migrated = (await db.query<{ role: string; overrides: StaffPermissionMap }>(
    "select role,overrides from public.staff_module_profiles where user_id=$1", [employee],
  )).rows[0];
  assert.equal(migrated.role, "shift_manager");
  assert.equal(migrated.overrides.tv, "manage");
  assert.equal(migrated.overrides.revenue, "view");

  await db.exec(await readFile(new URL("../supabase/migrations/20261214221204_apply_staff_permissions_workbook.sql", import.meta.url), "utf8"));
  assert.deepEqual(await effectivePermissions(employee), previous);

  // Exercise the actual Next proxy and Supabase SSR cookie path with a fixture
  // Auth service. Role resolution is out of the same SQL migration as deployment.
  const fetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = fetch; });
  const env = {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    VERCEL_ENV: process.env.VERCEL_ENV,
    PBK_STAFF_ACCESS_PRODUCTION_ENABLED: process.env.PBK_STAFF_ACCESS_PRODUCTION_ENABLED,
    PBK_STAFF_FACILITY_ACCESS_ENABLED: process.env.PBK_STAFF_FACILITY_ACCESS_ENABLED,
  };
  t.after(() => {
    for (const [key, value] of Object.entries(env)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  process.env.VERCEL_ENV = "production";
  process.env.PBK_STAFF_ACCESS_PRODUCTION_ENABLED = "true";
  process.env.PBK_STAFF_FACILITY_ACCESS_ENABLED = "true";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://qllhlomelmzucvdevmzp.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "test-publishable-key";
  const accessContext = async (id: string | null) => {
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
    return (await db.query<{ access: StaffAccessContext }>(
      "select public.current_staff_access_context() as access",
    )).rows[0].access;
  };
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const token = request.headers.get("authorization")?.split(" ")[1]?.split(".")[1];
    const userId = token ? JSON.parse(Buffer.from(token, "base64url").toString()).sub : null;
    if (request.url.endsWith("/auth/v1/user")) {
      return Response.json({ id: userId, aud: "authenticated", app_metadata: {}, user_metadata: {} });
    }
    assert.ok(request.url.endsWith("/rest/v1/rpc/current_staff_access_context"), request.url);
    return Response.json(await accessContext(userId));
  };

  const check = async (path: string, method: string, allowed: boolean, id = employee) => {
    const response = await proxy(signedRequest(path, method, id));
    assert.equal(response.status, allowed ? 200 : path.startsWith("/api/") ? 403 : 307,
      `${id} ${method} ${path}`);
    if (allowed) assert.equal(response.headers.get("x-middleware-next"), "1");
    else if (!path.startsWith("/api/")) assert.match(response.headers.get("location") ?? "", /staff-access-unavailable$/);
  };

  for (const [role, values] of Object.entries(roles)) {
    await db.query(`
      insert into public.staff_module_profiles(user_id, role) values ($1, $2)
      on conflict(user_id) do update set role=excluded.role, overrides='{}'
    `, [employee, role]);
    for (const [index, route] of expectedRoutes.entries()) {
      const level = values[index];
      await check(route.page, "GET", level !== "n");
      await check(route.read, "GET", level !== "n");
      if ("write" in route) await check(route.write[0], route.write[1], "om".includes(level));
      if ("manage" in route) {
        const managesColors = index === 1 && role === "shift_manager";
        await check(route.manage[0], route.manage[1], level === "m" || managesColors);
      }
    }
    const admin = role === "full_admin";
    const colors = admin || role === "shift_manager";
    const session = { activeStaffSession: true, context: await accessContext(employee), facilityAccessEnabled: true };
    for (const [page, allowed] of [
      ["/admin/leagues/new", admin],
      ["/admin/tv-manager/rosters", admin],
      ["/admin/facility-schedule/colors", colors],
      ["/admin/open-play-no-shows", admin],
      ["/admin/tv-manager/screens", admin || role === "shift_manager" || role === "read_only"],
      ["/admin/tv-manager/presentations", admin || role === "shift_manager" || role === "read_only"],
    ] as const) {
      await check(page, "GET", allowed);
      assert.equal(canShowOperationsShortcut(session, page), allowed, role + " " + page);
    }
    await check("/api/facility-wristband-colors", "GET", colors);
    await check("/api/facility-wristband-colors", "PATCH", colors);
    await check("/admin/facility-schedule/announcements", "POST", admin);
    await check("/api/roster-events", "GET", admin);
    await check("/api/roster-import", "POST", admin);
    await check("/api/open-play-no-shows/audit-id", "PATCH", admin);
    await check("/api/open-play-no-shows/daily-review", "POST", admin);
  }

  await db.query("update public.staff_module_profiles set role='coach', overrides=$2 where user_id=$1",
    [employee, { tv: "manage", open_play: "manage" }]);
  await check("/api/tv-presentations", "POST", false);
  await check("/api/tv-screens/a/launch", "POST", false);
  await check("/api/open-play-no-shows/report", "GET", false);

  await db.query("update public.staff_module_profiles set role='shift_manager', overrides=$2 where user_id=$1",
    [employee, { facility: "none", open_play: "manage", leagues: "manage" }]);
  await check("/admin/programs/facility", "GET", true);
  await check("/api/facility-schedule", "PUT", false);
  await check("/api/facility-wristband-colors", "POST", true);
  await check("/api/leagues/create", "POST", false);
  await check("/api/open-play-no-shows/daily-review", "POST", false);
  await db.query("update public.staff_facility_assignments set facility_code='poulsbo' where user_id=$1", [employee]);
  await check("/api/facility-wristband-colors", "POST", false);
  await db.query("update public.staff_facility_assignments set facility_code='lynnwood' where user_id=$1", [employee]);

  await db.query(`
    update public.staff_module_profiles set role='shift_manager', overrides=$2
    where user_id=$1
  `, [employee, migrated.overrides]);
  await check("/admin/tv-manager", "GET", true);
  await check("/api/tv-screens", "PATCH", true);
  await check("/api/events/8844/revenue", "GET", true);
  await check("/api/events/8844/revenue", "PATCH", false);
  await check("/admin/club-rating", "GET", false);
  await check("/admin/events/tournaments", "GET", true, legacy);
  for (const route of expectedRoutes) {
    await check(route.page, "GET", true, owner);
    if ("manage" in route) await check(route.manage[0], route.manage[1], true, owner);
  }
  await db.query("insert into public.staff_account_suspensions(user_id,suspended_by) values ($1,$2)", [employee, owner]);
  await check("/api/tv-screens", "GET", false);
  assert.equal((await proxy(signedRequest("/api/tv-screens", "GET"))).status, 401);
  assert.equal((await proxy(signedRequest("/admin/tv-manager", "GET"))).status, 307);
  assert.equal((await proxy(signedRequest("/api/standings", "GET"))).status, 200);
  assert.equal((await proxy(signedRequest("/api/pb101/email/process", "GET"))).status, 200);

  const newStaff = "00000000-0000-4000-8000-000000000004";
  await db.query("insert into auth.users(id,email) values ($1,'new-staff@example.invalid')", [newStaff]);
  await db.query("insert into staff_users values ($1)", [newStaff]);
  assert.deepEqual((await db.query("select role from public.staff_module_profiles where user_id=$1", [newStaff])).rows,
    [{ role: null }]);
  await check("/admin/scores", "GET", false, newStaff);
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [newStaff]);
  await db.exec("set role authenticated");
  assert.equal((await db.query("select * from public.tournaments")).rows.length, 0);
  await assert.rejects(db.query("insert into public.tournaments values (2)"), /row-level security/);
  await db.exec("reset role");
  const { rows } = await db.query<{ revision: string }>(
    "select revision from public.staff_module_profiles where user_id=$1", [newStaff],
  );
  await db.query("select public.save_staff_module_profile($1,$2,'shift_manager','{}',$3)", [owner, newStaff, rows[0].revision]);
  assert.equal((await effectivePermissions(newStaff)).leagues, "operate");
});
