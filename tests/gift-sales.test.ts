import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { PDFDocument } from "pdf-lib";
import { giftCertificateSearchNumber, mergeGiftRedemptionRegister, summarizeGiftCertificates, summarizeRecordedCertificateValue, type GiftCertificate, type GiftLookupRecord, type GiftRegisterRecord } from "../lib/data/gift-certificates";
import { filterGiftSales, giftSalesReport } from "../lib/data/gift-sales-report";
import { buildSessionPdf } from "../lib/data/session-report-pdf";

test("sales reports total original gift value, exclude training, and produce a printable PDF", async () => {
  const fixtures: GiftCertificate[] = [11700, 12000, 20000, 1000].map((amount, index) => ({
    id: String(index), certificate_number: 1150 + index, amount_cents: amount,
    purchaser: index === 0 ? "Sample Buyer" : null, sold_by_name: index === 0 ? "First Seller" : "Second Seller",
    podplay_receipt: index === 3 ? "TRAINING-0000" : null, sale_date: null, issued_at: "2026-12-27T08:00:00Z",
    verification_status: "pending", verification_version: 0, remaining_gift_cents: null, recipient: null, gift_message: null,
  }));
  const empty = { query: "", employee: "", from: "", to: "", receipt: "", balance: "" };
  assert.deepEqual(filterGiftSales(fixtures, empty).map(row => row.certificate_number), [1150, 1151, 1152]);
  assert.equal(giftCertificateSearchNumber("#001132"), 1132);
  assert.deepEqual(filterGiftSales(fixtures, { ...empty, query: "sample" }), [fixtures[0]]);
  assert.deepEqual(filterGiftSales(fixtures, { ...empty, employee: "First Seller" }), [fixtures[0]]);
  assert.equal(filterGiftSales(fixtures, { ...empty, from: "2026-12-01" }).length, 0);
  const report = giftSalesReport(fixtures, empty);
  assert.deepEqual(report.sections[0].rows?.slice(2,4), [
    ["Certificates (non-void)", 3], ["Total recorded certificate value", "$437.00"],
  ]);
  assert.equal(report.sections[1].rows?.[0][3], "Not recorded");
  const originalRecord=giftSalesReport([fixtures[0]],empty,true);
  assert.deepEqual(originalRecord.sections[0].rows?.slice(-2),[
    ["Total certificates sold",1],["Total original sales value","$117.00"]
  ]);
  assert.equal(originalRecord.sections[1].rows?.[0][3],"Pending receipt verification");
  const logo = await readFile(new URL("../public/pbk-logo.png", import.meta.url));
  const pdf = await buildSessionPdf(report, Uint8Array.from(logo).buffer);
  assert.equal((await PDFDocument.load(pdf)).getPageCount(), 1);
});

test("one certificate value total and report combine history and new sales without counting voids or duplicated redemptions",async()=>{
  const base:GiftLookupRecord={id:"old",kind:"historical",certificate_number:1001,amount_cents:12000,purchaser:"Historical Buyer",
    recipient:null,organization:null,podplay_receipt:null,gift_message:null,issued_at:"2026-12-22T20:00:00Z",sale_date:null,notes:null,
    verification_status:"redeemed",verification_version:1,remaining_gift_cents:null,needs_review:false,
    redemption_state:null,redemption_employee:null,redemption_date:null,redemption_value:null,podplay_account:null,transaction_reference:null,redemption_notes:null};
  const src:GiftRegisterRecord={certificate_reference:"1001",purchaser:"Historical Buyer",recorded_base_cents:12000,
    recorded_credit_cents:0,recorded_redeemed_cents:12000,source_name:"Original",source_entry:null,source_date:null,source_notes:null,
    redeemed_value_cents:12000,redemption_date:null,customer_name:null,employee_name:null,podplay_account:null,transaction_reference:null,
    notes:null,version:0,updated_at:"2026-12-22T20:00:00Z"};
  const records=mergeGiftRedemptionRegister([
    base,{...base,id:"active",certificate_number:1002,amount_cents:5000,verification_status:"open"},
    {...base,id:"void",certificate_number:1003,amount_cents:8000,verification_status:"void"},
    {...base,id:"new",kind:"issued",certificate_number:1150,amount_cents:11700,verification_status:"open",sale_date:"2026-12-22"},
  ],[src,{...src,certificate_reference:"1031.1",recorded_base_cents:25000,recorded_credit_cents:6500,recorded_redeemed_cents:31500,redeemed_value_cents:31500},
    {...src,certificate_reference:"1073",recorded_base_cents:null,recorded_credit_cents:null,recorded_redeemed_cents:17500,redeemed_value_cents:17500},
    {...src,certificate_reference:"1074",recorded_base_cents:null,recorded_credit_cents:null,recorded_redeemed_cents:null,redeemed_value_cents:null}]);
  assert.equal(records.length,7);
  assert.equal(records.filter(row=>row.certificate_number===1001).length,1);
  const totals=summarizeRecordedCertificateValue(records);
  assert.deepEqual(totals,{count:6,value:77700,unknownCount:1});
  const summary=summarizeGiftCertificates(records);
  assert.equal(summary.sales_value,totals.value);
  assert.equal(summary.sales_count,totals.count);
  assert.equal(summary.sales_unknown_count,totals.unknownCount);
  const filters={query:"",employee:"",from:"",to:"",receipt:"",balance:""};
  assert.equal(filterGiftSales(records,{...filters,query:"#1031.1"}).length,1);
  assert.deepEqual(filterGiftSales(records,{...filters,from:"2026-12-22"}).map(r=>r.certificate_number),[1150]);
  const report=giftSalesReport(records,filters);
  assert.deepEqual(report.sections[0].rows?.slice(2,6),[
    ["Certificates (non-void)",6],["Total recorded certificate value","$777.00"],
    ["Voided certificates (excluded from total)",1],["Unrecorded certificate values (excluded)",1],
  ]);
  assert.equal(report.sections[1].rows?.find(row=>row[0]===1031.1)?.[2],"$315.00");
  assert.equal(report.sections[1].rows?.find(row=>row[0]===1074)?.[2],"Not recorded");
  const individual=giftSalesReport(records.filter(row=>row.certificate_number===1031.1),filters,true);
  assert.equal(individual.sections[0].title,"Internal Historical Certificate Record");
  assert.equal(individual.sections[1].rows?.[0][2],"$315.00");
  assert.ok((await PDFDocument.load(await buildSessionPdf(report))).getPageCount()>=1);
});

test("sale issuance separates seller and authenticated entrant and protects the official number in training", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const actor = "10000000-0000-4000-8000-000000000001";
  const seller = "10000000-0000-4000-8000-000000000002";
  const outside = "10000000-0000-4000-8000-000000000003";
  const id = "10000000-0000-4000-8000-000000000004";
  await db.exec(`create schema auth; create table auth.users(id uuid primary key);
    insert into auth.users values ('${actor}');
    create role anon; create role authenticated; create role service_role bypassrls;
    create table public.communication_employees(id uuid primary key, display_name text, active boolean, facilities text[]);
    insert into public.communication_employees values
      ('${seller}', 'Sale employee', true, ARRAY['lynnwood']),
      ('${outside}', 'Other location', true, ARRAY['poulsbo']);
    grant select on public.communication_employees to service_role;`);
  for (const file of ["20261222202000_facility_gift_certificates.sql", "20261222202400_continue_gift_certificate_numbering.sql",
    "20261222205000_historical_gift_certificate_inventory.sql", "20261226183100_gift_certificate_reconciliation.sql",
    "20261226185000_gift_certificate_messages.sql", "20261227003200_gift_certificate_sales_tracking.sql"]) {
    await db.exec(await readFile(new URL("../supabase/migrations/" + file, import.meta.url), "utf8"));
  }
  await db.exec("set role service_role");
  const issue = async (receipt: string, employee = seller) =>
    (await db.query<{ result: { status: string; certificate?: GiftCertificate } }>(
      "select public.issue_facility_gift_sale($1,'lynnwood',$2,4500,null,null,$3,false,null,$4,'Entry employee') as result",
      [id, receipt, actor, employee],
    )).rows[0].result;
  assert.equal((await issue(" training-0000 ")).status, "invalid_receipt");
  assert.equal((await issue("TRAINING-0000")).status, "invalid_receipt");
  const legacy = await db.query(`select public.issue_facility_gift_certificate(
    $1,'lynnwood','TRAINING-0000',4500,null,null,$2,false) as result`, [id, actor]);
  assert.deepEqual(legacy.rows[0], { result: { status: "invalid_receipt" } });
  assert.equal((await issue("PB-1", outside)).status, "invalid_seller");
  const issued = await issue("PB-1");
  assert.equal(issued.certificate?.certificate_number, 1150);
  assert.equal(issued.certificate?.sold_by_name, "Sale employee");
  assert.equal(issued.certificate?.entered_by_name, "Entry employee");
  assert.deepEqual(await issue("PB-1"), issued);

  const correct = async (version: number) => (await db.query(
    "select public.correct_facility_gift_sale('lynnwood',1150,$1,$2,null,'PB-2','2026-12-26') as status",
    [version, actor],
  )).rows[0];
  assert.deepEqual(await correct(0), { status: "saved" });
  assert.deepEqual(await correct(0), { status: "conflict" });
  await db.exec("reset role");
  const audit = await db.query(`select actor_user_id, previous->>'podplay_receipt' as before, updated->>'podplay_receipt' as after
    from public.facility_gift_certificate_sales_audit`);
  assert.deepEqual(audit.rows, [{ actor_user_id: actor, before: "PB-1", after: "PB-2" }]);
  await db.exec("set role authenticated");
  await assert.rejects(issue("PB-3"), /permission denied/);
  await assert.rejects(correct(1), /permission denied/);
});
