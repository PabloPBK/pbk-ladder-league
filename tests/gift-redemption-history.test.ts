import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { giftMatches, summarizeGiftCertificates, type GiftLookupRecord } from "../lib/data/gift-certificates";

test("legacy redemption history permits unknown details, audits corrections and cannot create credit", async t=>{
  const db=new PGlite();t.after(()=>db.close());
  const actor="10000000-0000-4000-8000-000000000001";
  await db.exec(`create schema auth; create table auth.users(id uuid primary key); insert into auth.users values ('${actor}');
    create role anon; create role authenticated; create role service_role bypassrls;
    create table public.communication_employees(id uuid primary key,display_name text,active boolean,facilities text[]);
    grant select on public.communication_employees to service_role;`);
  for(const file of ["20261222202000_facility_gift_certificates.sql","20261222202400_continue_gift_certificate_numbering.sql",
    "20261222205000_historical_gift_certificate_inventory.sql","20261226183100_gift_certificate_reconciliation.sql",
    "20261226183500_gift_certificate_inventory_summary.sql","20261226185000_gift_certificate_messages.sql",
    "20261227003200_gift_certificate_sales_tracking.sql","20261227154045_gift_certificate_full_redemption.sql",
    "20261227155153_confirmed_historical_gift_values.sql","20261227155806_gift_redemption_history_details.sql"])
    await db.exec(await readFile(new URL("../supabase/migrations/"+file,import.meta.url),"utf8"));
  await db.exec(`insert into public.facility_gift_certificate_inventory
    (facility_code,certificate_number,recorded_gift_cents,recorded_club_credit_cents,source_page,verification_status,remaining_gift_cents,remaining_club_credit_cents,verified_at)
    values ('lynnwood',1033,12000,0,1,'redeemed',0,0,now()),('lynnwood',1034,5000,0,1,'open',5000,0,now()),
    ('lynnwood',1035,6000,0,1,'void',0,0,now()),('lynnwood',1036,3000,0,1,'open',3000,0,now()),
    ('poulsbo',1033,12000,0,1,'redeemed',0,0,now());`);
  const lookup=async()=>(await db.query<GiftLookupRecord>("select * from public.facility_gift_lookup where facility_code='lynnwood' order by certificate_number")).rows;
  assert.equal(summarizeGiftCertificates(await lookup()).redeemed_count,1);
  assert.equal((await lookup())[0].historical_redemption_date,null);
  await db.exec("set role service_role");
  async function save(number:number,certificateVersion=0,historyVersion=0,confirmed=false,date:string|null=null,customer:string|null=null,employee:string|null=null) {
    return (await db.query<{status:string}>("select public.save_gift_redemption_history('lynnwood','historical',$1,$2,$3,$4,$5,$6,$7,$8,null,null,null) as status",
      [number,actor,certificateVersion,historyVersion,confirmed,date,customer,employee])).rows[0].status;
  }
  assert.equal(await save(1033),"saved"); // no fabricated date, customer or employee
  assert.equal((await lookup())[0].historical_redemption_date,null);
  assert.equal(await save(1033,0,0,false,"2026-01-15","Customer","Staff"),"conflict");
  assert.equal(await save(1033,0,1,false,"2026-01-15","Customer","Staff"),"saved");
  const row=(await lookup())[0];
  assert.equal(row.verification_status,"redeemed");
  assert.equal(row.amount_cents,12000);
  assert.equal(new Date(row.historical_redemption_date!).toISOString().slice(0,10),"2026-01-15");
  assert.equal(row.historical_redemption_customer,"Customer");
  assert.equal(row.historical_redemption_employee,"Staff");
  assert.equal(row.redemption_state,null);
  assert.equal(giftMatches(row,"Customer"),true);
  assert.equal(await save(1034),"unavailable"); // no past-credit confirmation
  assert.equal(await save(1034,0,0,true),"saved"); // explicit full prior transfer, no metadata required
  assert.equal(summarizeGiftCertificates(await lookup()).redeemed_count,2);
  assert.equal(await save(1035,0,0,true),"unavailable"); // void cannot be changed
  const locked=(await db.query<{result:{status:string;token:string}}>("select public.gift_certificate_full_operation('lynnwood','historical',1036,$1,'Employee','reserve',null,'Account',true,true,null,null,0) as result",[actor])).rows[0].result;
  assert.equal(locked.status,"reserved");
  assert.equal(await save(1036,0,0,true),"unavailable");
  const completed=(await db.query<{result:{status:string}}>("select public.gift_certificate_full_operation('lynnwood','historical',1036,$1,'Employee','complete',$2,'Account',true,true,null,null,0) as result",[actor,locked.token])).rows[0].result;
  assert.equal(completed.status,"completed");
  assert.equal(await save(1036,1,0,false),"unavailable"); // don't overwrite known actual ledger
  assert.deepEqual((await db.query("select count(*)::int as count from public.facility_gift_redemptions where certificate_number in(1033,1034)")).rows,[{count:0}]);
  assert.equal((await db.query<{count:number}>("select count(*)::int as count from public.facility_gift_certificate_sales_audit where action in('historical_redemption_details','record_prior_full_redemption')")).rows[0].count,3);
  assert.deepEqual((await db.query("select historical_redemption_date from public.facility_gift_lookup where facility_code='poulsbo' and certificate_number=1033")).rows,[{historical_redemption_date:null}]);
  await db.exec("reset role;set role authenticated");
  await assert.rejects(db.query("select * from public.facility_gift_redemption_history"),/permission denied/);
  await assert.rejects(db.query(`select public.save_gift_redemption_history('lynnwood','historical',1033,'${actor}',0,2,false,null,null,null,null,null,null)`),/permission denied/);
});
