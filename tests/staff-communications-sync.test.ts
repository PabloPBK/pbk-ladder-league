import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("staff directory sync backfills confirmed staff and processes invitation acceptance safely", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_app_meta_data jsonb not null default '{}',
      email_confirmed_at timestamptz, invited_at timestamptz, banned_until timestamptz);
    create table public.staff_users (
      user_id uuid primary key references auth.users(id), first_name text, last_name text, job_position text
    );
    create table public.staff_lifecycle_owner (owner_id uuid primary key references public.staff_users(user_id));
    create table public.staff_account_suspensions (user_id uuid primary key references public.staff_users(user_id));
    create table public.staff_facility_assignments (user_id uuid references public.staff_users(user_id), facility_code text);
    create table public.communication_employees (
      staff_user_id uuid unique references auth.users(id), display_name text not null check (length(display_name) between 1 and 150),
      preferred_email text not null unique, position text not null, facilities text[] not null check (cardinality(facilities)>0),
      active boolean not null, email_notifications boolean not null
    );
    alter table public.staff_users enable row level security;
    alter table public.communication_employees enable row level security;
  `);

  const staff = async (index: number, first: string, last: string, confirmed: boolean, facility = true) => {
    const id = "00000000-0000-4000-8000-" + String(index).padStart(12, "0");
    await db.query("insert into auth.users (id,email,email_confirmed_at,invited_at) values ($1,$2,case when $3 then now() end,now())",
      [id, `user${index}@example.invalid`, confirmed]);
    await db.query("insert into staff_users values ($1,$2,$3,'Coach')", [id, first, last]);
    if (facility) await db.query("insert into staff_facility_assignments values ($1,'lynnwood')", [id]);
    return id;
  };
  const owner = await staff(1, "Directory", "Owner", true);
  const confirmed = await staff(2, "Existing", "Staff", true);
  const pending = await staff(3, "Invited", "Staff", false);
  const shared = await staff(4, "Front Desk", "Computer", true);
  const incomplete = await staff(5, "", "Incomplete", false, false);
  const exactMatch = await staff(6, "Existing", "Employee", true);
  const conflicting = await staff(7, "Other", "Staff", true);
  const suspended = await staff(8, "Suspended", "Staff", true);
  await db.query("insert into staff_account_suspensions values ($1)", [suspended]);
  await db.query("insert into staff_lifecycle_owner values ($1)", [owner]);
  await db.query(`insert into communication_employees values
    ($1,'Directory Owner','separate@example.invalid','Director',ARRAY['poulsbo'],false,true),
    (null,'Existing Employee','user6@example.invalid','Existing position',ARRAY['poulsbo'],false,true),
    (null,'Different Person','user7@example.invalid','Coach',ARRAY['poulsbo'],true,false)`, [owner]);
  await db.exec(await readFile(new URL("../supabase/migrations/20261212184145_sync_staff_communications_directory.sql", import.meta.url), "utf8"));

  const directory = (id: string) => db.query(
    "select display_name,preferred_email,position,facilities,active,email_notifications from communication_employees where staff_user_id=$1",
    [id],
  ).then(result => result.rows);
  const status = (actor: string, id: string) => db.query<{ status: string; review: string[] }>(
    "select status,review from public.staff_communications_account_status($1,$2)", [actor,id],
  ).then(result => result.rows);
  assert.deepEqual(await directory(confirmed), [{
    display_name: "Existing Staff", preferred_email: "user2@example.invalid", position: "Coach",
    facilities: ["lynnwood"], active: true, email_notifications: false,
  }]);
  assert.deepEqual(await directory(owner), [{
    display_name: "Directory Owner", preferred_email: "separate@example.invalid", position: "Director",
    facilities: ["poulsbo"], active: false, email_notifications: true,
  }]);
  assert.deepEqual(await directory(exactMatch), [{
    display_name: "Existing Employee", preferred_email: "user6@example.invalid", position: "Existing position",
    facilities: ["poulsbo"], active: false, email_notifications: true,
  }]);
  assert.deepEqual(await directory(conflicting), []);
  assert.deepEqual(await status(owner, conflicting), [{ status: "confirmed", review: ["Employee Directory connection needed"] }]);
  assert.deepEqual(await status(owner, shared), []);
  assert.deepEqual(await directory(shared), []);
  await db.query("update staff_users set last_name='Desk' where user_id=$1", [shared]);
  assert.deepEqual(await directory(shared), []);
  assert.deepEqual(await directory(suspended), []);
  assert.deepEqual(await directory(pending), []);
  assert.deepEqual(await status(owner, pending), [{ status: "invited", review: [] }]);
  await assert.rejects(status(confirmed, pending), /owner required/);
  await db.exec("set role authenticated");
  await assert.rejects(status(owner, pending), /permission denied/);
  await db.exec("reset role");

  const accept = (id: string) => db.query("update auth.users set email_confirmed_at=now() where id=$1", [id]);
  await accept(pending);
  await accept(pending);
  assert.deepEqual(await status(owner, pending), [{ status: "confirmed", review: [] }]);
  assert.equal((await directory(pending)).length, 1);
  await accept(incomplete);
  assert.deepEqual(await directory(incomplete), []);
  assert.deepEqual(await status(owner, incomplete), [{ status: "confirmed", review: [
    "Staff name needed", "Facility assignment needed", "Employee Directory connection needed",
  ] }]);
  await db.query("update staff_users set first_name='New' where user_id=$1", [incomplete]);
  await db.query("insert into staff_facility_assignments values ($1,'lynnwood'),($1,'poulsbo')", [incomplete]);
  assert.deepEqual(await directory(incomplete), [{
    display_name: "New Incomplete", preferred_email: "user5@example.invalid", position: "Coach",
    facilities: ["lynnwood", "poulsbo"], active: true, email_notifications: false,
  }]);
});
