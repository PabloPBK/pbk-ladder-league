import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { canShowOperationsShortcut } from "../lib/data/operations-navigation";
import { canUseStaffRoute } from "../lib/data/staff-access-context";
import { staffModules, type StaffPermissionMap } from "../lib/data/staff-module-access";
import { staffRouteRule } from "../lib/data/staff-route-access";
import { giftCertificateInput, giftCertificatePath, certificateNumber, certificateDate } from "../lib/data/gift-certificates";

test("gift certificates require a receipt and preserve exact cents", () => {
  const form = new FormData();
  form.set("amount", "42.09");
  assert.ok(giftCertificateInput(form).error);
  form.set("receipt", "  P-00312  ");
  form.set("recipient", "  Alex & Sam  ");
  assert.deepEqual(giftCertificateInput(form), {
    receipt: "P-00312", amountCents: 4209, purchaser: null, recipient: "Alex & Sam",
  });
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

  await db.exec("reset role; set role authenticated");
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
