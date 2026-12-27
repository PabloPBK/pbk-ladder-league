import assert from "node:assert/strict";
import test from "node:test";
import { PDFDocument } from "pdf-lib";
import { giftAccountantCsv,giftAccountantFilename,giftAccountantPdfReport,accountantGiftLines,summarizeGiftAccountantReport,validGiftAccountantPeriod,type GiftAccountantData } from "../lib/data/gift-accountant-report";
import { mergeGiftRedemptionRegister,type GiftLookupRecord,type GiftRegisterRecord } from "../lib/data/gift-certificates";
import { buildSessionPdf } from "../lib/data/session-report-pdf";

const base:GiftLookupRecord={
  id:"active",kind:"historical",certificate_number:1001,amount_cents:10000,purchaser:"=DANGEROUS()",recipient:null,organization:null,
  podplay_receipt:"PB-1",gift_message:null,issued_at:"2026-12-01T08:00:00Z",sale_date:"2026-11-30",
  verification_status:"open",verification_version:0,remaining_gift_cents:null,notes:null,needs_review:false,redemption_state:null,
  redemption_employee:null,redemption_date:null,redemption_value:null,podplay_account:null,transaction_reference:null,redemption_notes:null,
};
const source:GiftRegisterRecord={
  certificate_reference:"1031.1",purchaser:"Archive, Buyer",recorded_base_cents:25000,recorded_credit_cents:6500,
  recorded_redeemed_cents:31500,source_name:"Historical register",source_entry:null,source_date:"12/26",
  source_notes:"Year not recorded",redeemed_value_cents:31500,redemption_date:null,customer_name:null,employee_name:null,podplay_account:null,
  transaction_reference:null,notes:null,version:0,updated_at:"2026-12-27T08:00:00Z",
};
const records=mergeGiftRedemptionRegister([
  base,
  {...base,id:"redeemed",kind:"issued",certificate_number:1150,amount_cents:15000,purchaser:"Customer",sale_date:"2026-12-01",
    verification_status:"redeemed",redemption_state:"completed",redemption_date:"2026-12-02T02:30:00Z",
    redemption_value:15000,transaction_reference:"R-1",podplay_account:"private-account-not-needed"},
  {...base,id:"pending",certificate_number:1130,amount_cents:10000,sale_date:null,verification_status:"pending",podplay_receipt:null},
  {...base,id:"review",certificate_number:1132,amount_cents:10000,sale_date:null,needs_review:true},
  {...base,id:"reserved",certificate_number:1133,amount_cents:5000,redemption_state:"reserved",sale_date:null},
  {...base,id:"void",certificate_number:1134,amount_cents:10000,verification_status:"void",sale_date:"2026-12-01"},
  {...base,id:"training",certificate_number:0,amount_cents:50000,podplay_receipt:"TRAINING-0000"},
],[
  source,
  {...source,certificate_reference:"1132",recorded_base_cents:10000,recorded_credit_cents:0,recorded_redeemed_cents:10000,redeemed_value_cents:10000},
  {...source,certificate_reference:"1073",recorded_base_cents:null,recorded_credit_cents:null,recorded_redeemed_cents:null,redeemed_value_cents:null},
]);
const data:GiftAccountantData={records,historyValues:[{certificate_number:1001,recorded_gift_cents:9500,recorded_club_credit_cents:2500}],
  generatedAt:"2026-12-27T03:30:00Z"};
const period={from:"2026-12-01",to:"2026-12-01"};

test("accountant reconciliation holds disputed and reserved certificates separately and does not double count or invent historical dates",()=>{
  const report=summarizeGiftAccountantReport(data,period);
  assert.equal(report.lines.length,8);
  assert.equal(report.nonVoidCount,7);
  assert.equal(report.nonVoidValue,81500);
  assert.equal(report.available,10000);
  assert.equal(report.redeemed,46500);
  assert.equal(report.unknownValueCount,1);
  assert.deepEqual(report.group.map(g=>[g.category,g.count,g.recorded]),[
    ["Active / available",1,10000],["Redeemed",3,46500],["Pending verification",1,10000],
    ["Management review",2,15000],["Voided",1,10000],
  ]);
  assert.equal(report.issues.count,1);
  assert.equal(report.issues.value,15000);
  assert.equal(report.redemptions.count,1);
  assert.equal(report.redemptions.value,15000);
  assert.equal(report.undatedRedemptions.count,2);
  assert.equal(report.undatedRedemptions.value,31500);
  assert.equal(report.undatedRedemptions.unknown,1);
  const rows=accountantGiftLines(data,period);
  assert.equal(rows.find(l=>l.reference==="1150")?.redemptionDate,"2026-12-01");
  assert.equal(rows.find(l=>l.reference==="1031.1")?.redemptionDate,null);
  assert.equal(rows.find(l=>l.reference==="1132")?.confirmedRedemption,null);
  assert.equal(rows.find(l=>l.reference==="1132")?.recordedRedemption,10000);
  assert.equal(rows.find(l=>l.reference==="1001")?.originalBase,9500);
  assert.equal(rows.find(l=>l.reference==="1001")?.originalCredit,2500);
  const all=summarizeGiftAccountantReport(data,{from:"",to:""});
  assert.equal(all.nonVoidValue,report.nonVoidValue);
  assert.equal(all.issues.count,2);
  assert.equal(all.redemptions.count,1);
  assert.equal(validGiftAccountantPeriod({from:"2026-02-30",to:""}),false);
  assert.equal(validGiftAccountantPeriod({from:"2026-12-02",to:"2026-12-01"}),false);
  assert.throws(()=>accountantGiftLines(data,{from:"bad",to:""}),/date range/);
});

test("accountant exports are printable, dated, protect spreadsheet formulas, and distinguish unknown amounts",async()=>{
  const csv=giftAccountantCsv(data,period);
  assert.ok(csv.includes('"\'=DANGEROUS()"'));
  assert.ok(csv.includes('"Archive, Buyer"'));
  assert.ok(csv.includes('"1031.1"'));
  assert.ok(csv.includes('"Unknown date"'));
  assert.ok(csv.includes('"315.00"'));
  assert.ok(csv.includes('"12/26"'));
  assert.ok(!csv.includes("private-account-not-needed"));
  assert.ok(!csv.includes("TRAINING-0000"));
  assert.ok(giftAccountantFilename(data,period,"summary").includes("2026-12-26"));
  const summary=giftAccountantPdfReport(data,period);
  assert.ok(summary.sections.some(s=>s.notes?.some(note=>note.includes("#1132"))));
  assert.ok(summary.sections.some(s=>s.title==="Current status reconciliation"));
  const detailed=giftAccountantPdfReport(data,period,true);
  assert.ok(detailed.sections.some(s=>s.title==="Management exceptions"));
  assert.ok(detailed.sections.some(s=>s.title==="Dated confirmed redemptions — selected period"));
  assert.ok(detailed.sections.some(s=>s.title==="Dated issues — selected period"));
  assert.ok(detailed.sections.some(s=>s.title==="Redeemed · 3 certificates"));
  assert.ok((await PDFDocument.load(await buildSessionPdf(summary))).getPageCount()>=1);
  assert.ok((await PDFDocument.load(await buildSessionPdf(detailed))).getPageCount()>1);
});
