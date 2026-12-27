import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { giftMatches, giftLookupCertificateValue, giftRedeemedValue, mergeGiftRedemptionRegister, summarizeGiftCertificates, type GiftLookupRecord, type GiftRegisterRecord } from "../lib/data/gift-certificates";

test("historical register restores exact distinct references without double counting or allowing another redemption",async t=>{
  const db=new PGlite();t.after(()=>db.close());
  const actor="10000000-0000-4000-8000-000000000001";
  await db.exec(`create schema auth; create table auth.users(id uuid primary key);insert into auth.users values ('${actor}');
    create role anon;create role authenticated;create role service_role bypassrls;
    create table public.communication_employees(id uuid primary key,display_name text,active boolean,facilities text[]);
    grant select on public.communication_employees to service_role;`);
  for(const file of ["20261222202000_facility_gift_certificates.sql","20261222202400_continue_gift_certificate_numbering.sql",
    "20261222205000_historical_gift_certificate_inventory.sql","20261226183100_gift_certificate_reconciliation.sql",
    "20261226183500_gift_certificate_inventory_summary.sql","20261226185000_gift_certificate_messages.sql",
    "20261227003200_gift_certificate_sales_tracking.sql","20261227154045_gift_certificate_full_redemption.sql",
    "20261227155153_confirmed_historical_gift_values.sql","20261227155806_gift_redemption_history_details.sql",
    "20261227160810_restore_historical_gift_redemption_register.sql"])
    await db.exec(await readFile(new URL("../supabase/migrations/"+file,import.meta.url),"utf8"));
  await db.exec(`insert into public.facility_gift_certificate_inventory
    (facility_code,certificate_number,purchaser,recorded_gift_cents,recorded_club_credit_cents,source_page,verification_status,remaining_gift_cents,remaining_club_credit_cents,verified_at)
    values ('lynnwood',1033,'Existing sale',12000,0,1,'redeemed',0,0,now()),('lynnwood',1132,'Existing active sale',10000,0,1,'open',10000,0,now()),
    ('lynnwood',1150,'Other active',5000,0,1,'open',5000,0,now()),('poulsbo',1132,'Other club',10000,0,1,'open',10000,0,now());
    insert into public.facility_gift_redeemed_register(facility_code,certificate_reference,purchaser,recorded_base_cents,recorded_credit_cents,
      recorded_redeemed_cents,source_name,source_entry,source_date,redeemed_value_cents,customer_name) values
    ('lynnwood','1033','Register purchaser',12000,0,12000,'Original register','Customer',null,12000,'Customer'),
    ('lynnwood','1031','Buyer',15000,4000,19000,'Original register',null,null,19000,null),
    ('lynnwood','1031.1','Other buyer',25000,6500,31500,'Original register','Recorded customer',null,31500,'Recorded customer'),
    ('lynnwood','1073','Unknown buyer',null,null,17500,'Original register',null,'12/26',17500,null),
    ('lynnwood','1132','Original register purchaser',10000,0,10000,'Original register',null,null,10000,null),
    ('lynnwood','1140','Unknown value',null,null,null,'Original register',null,null,null,null),
    ('poulsbo','1033','Other club',1000,0,1000,'Other register',null,null,1000,null);`);
  const lookup=async()=>mergeGiftRedemptionRegister(
    (await db.query<GiftLookupRecord>("select * from public.facility_gift_lookup where facility_code='lynnwood'")).rows,
    (await db.query<GiftRegisterRecord>("select * from public.facility_gift_redeemed_register where facility_code='lynnwood'")).rows);
  let rows=await lookup();
  assert.equal(rows.length,7);
  assert.equal(rows.filter(row=>row.certificate_number===1033).length,1);
  assert.equal(rows.find(row=>row.certificate_number===1033)?.purchaser,"Existing sale");
  assert.equal(rows.filter(row=>giftMatches(row,"#1031.1")).length,1);
  assert.equal(rows.filter(row=>giftMatches(row,"#1031")).length,1);
  assert.equal(rows.find(row=>giftMatches(row,"Recorded customer"))?.certificate_number,1031.1);
  assert.equal(giftRedeemedValue(rows.find(row=>row.certificate_number===1031.1)!),31500);
  assert.equal(giftLookupCertificateValue(rows.find(row=>row.certificate_number===1073)!),"Not recorded separately");
  assert.equal(summarizeGiftCertificates(rows).redeemed_count,5);
  assert.equal(summarizeGiftCertificates(rows).redeemed_value,80000);
  assert.equal(summarizeGiftCertificates(rows).redeemed_unknown_count,1);
  assert.equal(summarizeGiftCertificates(rows).active_count,1);
  assert.equal(rows.find(row=>row.certificate_number===1132)?.needs_review,true);
  await db.exec("set role service_role");
  await assert.rejects(db.query("select public.gift_certificate_full_operation('lynnwood','historical',1132,$1,'Employee','reserve',null,'Account',true,true,null,null,0)",[actor]),/Prior redemption/);
  async function save(ref:string,version:number,value:number|null,confirm=false){
    return (await db.query<{status:string}>("select public.save_gift_register_details('lynnwood',$1,$2,$3,$4,null,'Customer',null,null,null,'Correction',$5) as status",[ref,actor,version,value,confirm])).rows[0].status;
  }
  assert.equal(await save("1132",0,10000),"unavailable");
  assert.equal(await save("1132",0,10000,true),"saved");
  assert.equal(await save("1031.1",0,31500),"saved");
  assert.equal(await save("1031.1",0,32000),"conflict");
  assert.equal(await save("1140",0,2500),"saved");
  rows=await lookup();
  assert.equal(summarizeGiftCertificates(rows).redeemed_count,6);
  assert.equal(summarizeGiftCertificates(rows).redeemed_value,92500);
  assert.equal(summarizeGiftCertificates(rows).redeemed_unknown_count,0);
  assert.equal(rows.find(row=>row.certificate_number===1132)?.purchaser,"Existing active sale");
  assert.equal((await db.query<{count:number}>("select count(*)::int as count from public.facility_gift_redemptions")).rows[0].count,0);
  assert.equal((await db.query<{count:number}>("select count(*)::int as count from public.facility_gift_register_audit")).rows[0].count,3);
  assert.equal((await db.query<{verification_status:string}>("select verification_status from public.facility_gift_certificate_inventory where facility_code='poulsbo' and certificate_number=1132")).rows[0].verification_status,"open");
  await db.exec("reset role;set role authenticated");
  await assert.rejects(db.query("select * from public.facility_gift_redeemed_register"),/permission denied/);
  await assert.rejects(db.query("select public.save_gift_register_details('lynnwood','1031.1',$1,1,1,null,null,null,null,null,null,false)",[actor]),/permission denied/);
});
