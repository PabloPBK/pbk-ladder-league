import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { canShowOperationsShortcut } from "../lib/data/operations-navigation";
import { canUseStaffRoute } from "../lib/data/staff-access-context";
import { staffModules, type StaffPermissionMap } from "../lib/data/staff-module-access";
import { staffRouteRule } from "../lib/data/staff-route-access";
import { giftCertificateInput, giftCertificatePath, certificateNumber, certificateDate, giftVerificationInput } from "../lib/data/gift-certificates";

test("gift certificates require a receipt and preserve exact cents", () => {
  const form = new FormData();
  form.set("amount", "42.09");
  assert.ok(giftCertificateInput(form).error);
  form.set("receipt", "  P-00312  ");
  form.set("recipient", "  Alex & Sam  ");
  assert.deepEqual(giftCertificateInput(form), {
    receipt: "P-00312", amountCents: 4209, purchaser: null, recipient: "Alex & Sam", message: null,
  });
  form.set("message", "  Happy Birthday!  ");
  assert.equal(giftCertificateInput(form).message, "Happy Birthday!");
  for (const message of ["A".repeat(121), "Merry\nChristmas"]) {
    form.set("message", message);
    assert.ok(giftCertificateInput(form).error);
  }
  form.delete("message");
  for (const amount of ["0", "-10", "1e3", "1.999", "12345678", "0.00"]) {
    form.set("amount", amount);
    assert.ok(giftCertificateInput(form).error, amount);
  }
  assert.equal(certificateNumber(1150), "1150");
  assert.equal(certificateDate("2026-12-20T03:00:00Z"), "Dec 19, 2026");
});

test("the gift certificate route requires Facility Operations Operate and remains available to Lynnwood front desk", () => {
  const noAccess = Object.fromEntries(staffModules.map(({ id }) => [id, "none"])) as StaffPermissionMap;
  const context = { staff: true, suspended: false, managed: true, facilities: ["lynnwood" as const],
    permissions: { ...noAccess, facility: "operate" as const } };
  const session = { activeStaffSession: true, context, frontDesk: true, facilityAccessEnabled: true };
  assert.equal(canShowOperationsShortcut(session, "/admin/programs/facility"), true);
  assert.equal(canShowOperationsShortcut(session, giftCertificatePath), true);
  assert.equal(canShowOperationsShortcut({ ...session, context: { ...context, facilities: [] } }, giftCertificatePath), false);
  assert.equal(canUseStaffRoute({ ...context, permissions: { ...noAccess, facility: "view" } },
    staffRouteRule(giftCertificatePath, "POST")), false);
});

test("issuance warns on reused receipts, allows a separate certificate, and returns the same number on retry", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const actor = "10000000-0000-4000-8000-000000000001";
  const first = "10000000-0000-4000-8000-000000000011";
  const second = "10000000-0000-4000-8000-000000000012";
  await db.exec(`create schema auth; create table auth.users(id uuid primary key);
    insert into auth.users values ('${actor}');
    create role anon; create role authenticated; create role service_role bypassrls;`);
  await db.exec(await readFile(new URL("../supabase/migrations/20261222202000_facility_gift_certificates.sql", import.meta.url), "utf8"));
  const numbering = await readFile(new URL("../supabase/migrations/20261222202400_continue_gift_certificate_numbering.sql", import.meta.url), "utf8");
  await db.exec(numbering);
  await db.exec(await readFile(new URL("../supabase/migrations/20261226185000_gift_certificate_messages.sql", import.meta.url), "utf8"));
  await db.exec("set role service_role");
  const issue = async (id: string, receipt: string, repeat: boolean, facility = "lynnwood") =>
    (await db.query<{ result: { status: string; certificate?: { certificate_number: number } } }>(
      "select public.issue_facility_gift_certificate($1,$2,$3,4500,null,null,$4,$5) as result",
      [id, facility, receipt, actor, repeat],
    )).rows[0].result;

  const issued = await issue(first, "PB-1", false);
  assert.equal(issued.status, "issued");
  assert.equal(issued.certificate?.certificate_number, 1150);
  assert.deepEqual(await issue(first, "PB-1", false), issued);
  assert.equal((await issue(first, "PB-2", false)).status, "conflict");
  assert.equal((await issue(second, "pb-1", false)).status, "duplicate");
  assert.equal((await issue(second, "pb-1", true)).status, "issued");
  assert.equal((await issue("10000000-0000-4000-8000-000000000013", "PB-1", false, "poulsbo")).status, "issued");

  await db.exec("reset role");
  await db.exec(numbering);
  await db.exec("set role service_role");
  const later = await issue("10000000-0000-4000-8000-000000000014", "PB-2", false);
  assert.equal(later.certificate?.certificate_number, 1153);
  const withMessage = (message: string) => db.query<{ result: { status: string; certificate?: { gift_message: string } } }>(
    "select public.issue_facility_gift_certificate($1,'lynnwood','PB-3',4500,null,null,$2,false,$3) as result",
    ["10000000-0000-4000-8000-000000000015", actor, message],
  ).then(response => response.rows[0].result);
  const holiday = await withMessage("Merry Christmas!");
  assert.equal(holiday.certificate?.gift_message, "Merry Christmas!");
  assert.deepEqual(await withMessage("Merry Christmas!"), holiday);
  assert.equal((await withMessage("Happy Birthday!")).status, "conflict");
  const stored = await db.query("select gift_message from public.facility_gift_certificates where podplay_receipt='PB-3'");
  assert.deepEqual(stored.rows, [{ gift_message: "Merry Christmas!" }]);

  await db.exec("reset role; set role authenticated");
  await assert.rejects(withMessage("Merry Christmas!"), /permission denied/);
  await assert.rejects(issue(first, "PB-1", false), /permission denied/);
  await assert.rejects(db.query("select * from public.facility_gift_certificates"), /permission denied/);
});

test("historical inventory keeps imported values pending and has server-only read access", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls;");
  const migration = new URL("../supabase/migrations/20261222205000_historical_gift_certificate_inventory.sql", import.meta.url);
  await db.exec(await readFile(migration, "utf8"));
  await db.exec(`insert into public.facility_gift_certificate_inventory
    (facility_code, certificate_number, recorded_gift_cents, recorded_club_credit_cents, source_page)
    values ('lynnwood', 1149, 5000, 1000, 4);`);
  await db.exec("set role service_role");
  const result = await db.query(`select certificate_number, recorded_gift_cents, recorded_club_credit_cents, verification_status
    from public.facility_gift_certificate_inventory where facility_code='lynnwood'`);
  assert.deepEqual(result.rows, [{ certificate_number: 1149, recorded_gift_cents: 5000,
    recorded_club_credit_cents: 1000, verification_status: "pending" }]);
  await assert.rejects(db.exec("update public.facility_gift_certificate_inventory set verification_status='open'"), /permission denied/);
  await db.exec("reset role; set role authenticated");
  await assert.rejects(db.query("select * from public.facility_gift_certificate_inventory"), /permission denied/);
});

test("reconciliation uses exact cents and only outstanding certificates can carry a balance", () => {
  const form = new FormData();
  form.set("status", "open");
  assert.ok(giftVerificationInput(form, true).error);
  form.set("giftBalance", "0");
  assert.ok(giftVerificationInput(form, true).error);
  form.set("creditBalance", "12.09");
  assert.deepEqual(giftVerificationInput(form, true), { status: "open", giftCents: 0, creditCents: 1209 });
  assert.ok(giftVerificationInput(form, false).error);
  form.set("giftBalance", "24.91");
  assert.deepEqual(giftVerificationInput(form, false), { status: "open", giftCents: 2491, creditCents: 0 });
  for (const status of ["redeemed", "void"]) {
    form.set("status", status);
    assert.deepEqual(giftVerificationInput(form, true), { status, giftCents: 0, creditCents: 0 });
  }
  form.set("status", "open");
  for (const balance of ["-1", "1.234", "1e3"]) {
    form.set("giftBalance", balance);
    assert.ok(giftVerificationInput(form, true).error);
  }
});

test("database reconciliation protects recorded figures and rejects a stale version", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const actor = "10000000-0000-4000-8000-000000000001";
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key); insert into auth.users values ('${actor}');`);
  for (const file of ["20261222202000_facility_gift_certificates.sql", "20261222205000_historical_gift_certificate_inventory.sql",
    "20261226183100_gift_certificate_reconciliation.sql"]) {
    await db.exec(await readFile(new URL("../supabase/migrations/" + file, import.meta.url), "utf8"));
  }
  await db.exec(`insert into public.facility_gift_certificate_inventory
    (facility_code, certificate_number, recorded_gift_cents, recorded_club_credit_cents, source_page)
    values ('lynnwood', 1149, 5000, 1000, 4), ('poulsbo', 1149, 4000, 0, 1);`);
  await db.exec("set role service_role");
  const result = await db.query(`update public.facility_gift_certificate_inventory set verification_status='open',
    remaining_gift_cents=2500, remaining_club_credit_cents=1000, verified_at=now(), verified_by=$1, verification_version=1
    where facility_code='lynnwood' and certificate_number=1149 and verification_version=0
    returning recorded_gift_cents, remaining_gift_cents, remaining_club_credit_cents, verification_version`, [actor]);
  assert.deepEqual(result.rows, [{ recorded_gift_cents: 5000, remaining_gift_cents: 2500,
    remaining_club_credit_cents: 1000, verification_version: 1 }]);
  const stale = await db.query(`update public.facility_gift_certificate_inventory set verification_status='void',
    remaining_gift_cents=0, remaining_club_credit_cents=0, verification_version=1
    where facility_code='lynnwood' and certificate_number=1149 and verification_version=0 returning certificate_number`);
  assert.equal(stale.rows.length, 0);
  await assert.rejects(db.exec(`update public.facility_gift_certificate_inventory set verification_status='redeemed'
    where facility_code='lynnwood' and certificate_number=1149`), /check constraint/);
  await assert.rejects(db.exec("update public.facility_gift_certificate_inventory set recorded_gift_cents=10"), /permission denied/);
  const issued = await db.query<{ result: { certificate: { verification_status: string, certificate_number: number } } }>(
    `select public.issue_facility_gift_certificate('10000000-0000-4000-8000-000000000011','lynnwood','PB-1',4500,null,null,$1,false) as result`,
    [actor],
  );
  assert.equal(issued.rows[0].result.certificate.verification_status, "pending");
  const closed = await db.query(`update public.facility_gift_certificates
    set verification_status='void', remaining_gift_cents=0, verified_at=now(), verified_by=$1, verification_version=1
    where facility_code='lynnwood' and certificate_number=$2 and verification_version=0 returning verification_status`,
  [actor, issued.rows[0].result.certificate.certificate_number]);
  assert.deepEqual(closed.rows, [{ verification_status: "void" }]);
  assert.deepEqual((await db.query(`select verification_status from public.facility_gift_certificate_inventory
    where facility_code='poulsbo' and certificate_number=1149`)).rows, [{ verification_status: "pending" }]);
  await db.exec("reset role; set role authenticated");
  await assert.rejects(db.exec("update public.facility_gift_certificate_inventory set remaining_gift_cents=0"), /permission denied/);
});

test("the summary includes every Lynnwood certificate and only verified outstanding balances", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key);");
  for (const file of [
    "20261222202000_facility_gift_certificates.sql",
    "20261222205000_historical_gift_certificate_inventory.sql",
    "20261226183100_gift_certificate_reconciliation.sql",
    "20261226183500_gift_certificate_inventory_summary.sql",
  ]) await db.exec(await readFile(new URL("../supabase/migrations/" + file, import.meta.url), "utf8"));

  await db.exec(`
    insert into public.facility_gift_certificates
      (id, facility_code, podplay_receipt, amount_cents, verification_status, remaining_gift_cents, verified_at)
    values
      (gen_random_uuid(), 'lynnwood', 'p-1', 2000, 'open', 500, now()),
      (gen_random_uuid(), 'lynnwood', 'p-2', 100000, 'redeemed', 0, now()),
      (gen_random_uuid(), 'poulsbo', 'p-3', 100000, 'open', 100000, now());
    insert into public.facility_gift_certificates (id, facility_code, podplay_receipt, amount_cents)
      select gen_random_uuid(), 'lynnwood', 'pending-' || n, 9999 from generate_series(1, 30) as n;
    insert into public.facility_gift_certificate_inventory (
      facility_code, certificate_number, recorded_gift_cents, recorded_club_credit_cents,
      verification_status, remaining_gift_cents, remaining_club_credit_cents, verified_at, source_page
    ) values
      ('lynnwood', 1001, 5000, 2000, 'open', 1250, 450, now(), 1),
      ('lynnwood', 1002, 5000, 2000, 'pending', null, null, null, 1),
      ('lynnwood', 1003, 5000, 2000, 'void', 0, 0, now(), 1),
      ('poulsbo', 1001, 5000, 2000, 'open', 1000, 500, now(), 1);
    set role service_role;
  `);
  const summary = async () => (await db.query(
    "select public.facility_gift_certificate_summary('lynnwood') as summary"
  )).rows[0];
  assert.deepEqual(await summary(), { summary: {
    pending_count: 31, outstanding_gift_cents: 1750, outstanding_club_credit_cents: 450,
  } });
  await db.exec(`update public.facility_gift_certificate_inventory
    set verification_status='open', remaining_gift_cents=0, remaining_club_credit_cents=200, verified_at=now()
    where facility_code='lynnwood' and certificate_number=1002`);
  assert.deepEqual(await summary(), { summary: {
    pending_count: 30, outstanding_gift_cents: 1750, outstanding_club_credit_cents: 650,
  } });
  await db.exec("reset role; set role authenticated");
  await assert.rejects(summary(), /permission denied/);
});
