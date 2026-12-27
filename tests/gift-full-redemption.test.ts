import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { giftMatches, summarizeGiftCertificates, type GiftLookupRecord } from "../lib/data/gift-certificates";

test("full redemption migration preserves records, activates completed sales, and serializes reservations", async t => {
  const db = new PGlite(); t.after(()=>db.close());
  const actor="10000000-0000-4000-8000-000000000001", seller="10000000-0000-4000-8000-000000000002",
    other="10000000-0000-4000-8000-000000000003", id="10000000-0000-4000-8000-000000000004";
  await db.exec(`create schema auth; create table auth.users(id uuid primary key);
    insert into auth.users values ('${actor}'),('${other}');
    create role anon; create role authenticated; create role service_role bypassrls;
    create table public.communication_employees(id uuid primary key, display_name text, active boolean, facilities text[]);
    insert into public.communication_employees values ('${seller}','Seller',true,ARRAY['lynnwood']);
    grant select on public.communication_employees to service_role;`);
  for (const file of ["20261222202000_facility_gift_certificates.sql","20261222202400_continue_gift_certificate_numbering.sql",
    "20261222205000_historical_gift_certificate_inventory.sql","20261226183100_gift_certificate_reconciliation.sql",
    "20261226183500_gift_certificate_inventory_summary.sql","20261226185000_gift_certificate_messages.sql",
    "20261227003200_gift_certificate_sales_tracking.sql"]) await db.exec(await readFile(new URL("../supabase/migrations/"+file,import.meta.url),"utf8"));
  await db.exec(`insert into public.facility_gift_certificate_inventory(facility_code,certificate_number,purchaser,recorded_gift_cents,recorded_club_credit_cents,source_page)
    values ('lynnwood',1001,'Historical Organization',5000,0,1),('poulsbo',1001,'Other facility',7000,0,1);
    insert into public.facility_gift_certificate_inventory(facility_code,certificate_number,recorded_gift_cents,recorded_club_credit_cents,source_page,verification_status,remaining_gift_cents,remaining_club_credit_cents,verified_at)
    values ('lynnwood',1002,400,0,1,'open',40000,0,now()), ('lynnwood',1003,5000,1000,1,'open',5000,0,now());`);
  await db.exec(await readFile(new URL("../supabase/migrations/20261227154045_gift_certificate_full_redemption.sql",import.meta.url),"utf8"));
  await db.exec("set role service_role");
  const sale=(await db.query<{result:{certificate:GiftLookupRecord}}>("select public.issue_facility_gift_sale_with_organization($1,'lynnwood','PB-1',4500,'Buyer','Recipient',$2,false,null,$3,'Entrant','Organization XYZ') as result",[id,actor,seller])).rows[0].result.certificate;
  assert.equal(sale.verification_status,"open");
  assert.equal(sale.certificate_number,1150);
  const rows=async()=> (await db.query<GiftLookupRecord>("select * from public.facility_gift_lookup where facility_code='lynnwood' order by certificate_number")).rows;
  assert.equal((await rows()).filter(x=>giftMatches(x,"recipient")).length,1);
  assert.equal((await rows()).filter(x=>giftMatches(x,"organization xyz")).length,1);
  assert.equal((await rows()).filter(x=>giftMatches(x,"historical organization")).length,1);
  assert.equal(summarizeGiftCertificates(await rows()).pending_count,1);
  assert.equal((await rows()).find(x=>x.certificate_number===1003)?.needs_review,false);
  const corrected=await db.query("select public.correct_historical_gift_details('lynnwood',1001,0,$1,'HIST-1','2026-01-01',null,'Historical Recipient','Historical Organization','Known seller',null,'Receipt reviewed') as status",[actor]);
  assert.deepEqual(corrected.rows,[{status:"saved"}]);
  assert.equal((await rows()).find(x=>x.certificate_number===1001)?.verification_status,"pending");
  assert.equal((await rows()).filter(x=>giftMatches(x,"HIST-1")).length,1);
  async function act(kind:string,number:number,operation:string,who=actor,token:string|null=null,identity=true,confirm=true,version=0) {
    return (await db.query<{result:{status:string;token?:string}}>(
      "select public.gift_certificate_full_operation('lynnwood',$1,$2,$3,'Employee',$4,$5,'Account',$6,$7,'Ref','Verified evidence',$8) as result",
      [kind,number,who,operation,token,identity,confirm,version])).rows[0].result;
  }
  assert.equal((await act("historical",1001,"verify",actor,null,true,true,1)).status,"saved");
  assert.equal(summarizeGiftCertificates(await rows()).pending_count,0);
  assert.equal((await act("historical",1002,"reserve")).status,"unavailable");
  assert.equal((await act("issued",1150,"reserve",actor,null,false)).status,"unavailable");
  const concurrent=await Promise.all([act("issued",1150,"reserve"),act("issued",1150,"reserve",other)]);
  assert.equal(concurrent.filter(r=>r.status==="reserved").length,1);
  const reserved=concurrent[0]; assert.ok(reserved.token);
  assert.equal((await act("issued",1150,"complete",other,reserved.token)).status,"unavailable");
  assert.equal((await act("issued",1150,"complete",actor,reserved.token,true,false)).status,"unavailable");
  assert.equal((await act("issued",1150,"complete",actor,reserved.token)).status,"completed");
  assert.equal((await act("issued",1150,"complete",actor,reserved.token)).status,"completed");
  assert.equal((await act("issued",1150,"reserve",other)).status,"unavailable");
  await assert.rejects(db.exec("update public.facility_gift_certificates set verification_status='open',remaining_gift_cents=amount_cents where certificate_number=1150"),/authorized full certificate operation/);
  const redeemed=(await rows()).find(x=>x.certificate_number===1150)!;
  assert.equal(redeemed.verification_status,"redeemed");
  assert.equal(redeemed.redemption_value,4500);
  assert.equal(redeemed.podplay_account,"Account");
  assert.equal((await act("historical",1001,"reserve")).status,"reserved");
  assert.equal((await act("historical",1001,"release")).status,"released");
  assert.equal((await rows()).find(x=>x.certificate_number===1001)?.verification_status,"open");
  assert.equal((await act("historical",1001,"reserve")).status,"reserved");
  const pendingId="10000000-0000-4000-8000-000000000005";
  const pendingSale=(await db.query<{result:{certificate:GiftLookupRecord}}>("select public.issue_facility_gift_certificate($1,'lynnwood','PB-PENDING',3200,null,null,$2,false,null) as result",[pendingId,actor])).rows[0].result.certificate;
  assert.equal(pendingSale.verification_status,"pending");
  const correction=await db.query("select public.correct_facility_gift_sale('lynnwood',$1,0,$2,$3,'PB-PENDING','2026-12-27') as status",[pendingSale.certificate_number,actor,seller]);
  assert.deepEqual(correction.rows,[{status:"saved"}]);
  assert.equal((await rows()).find(x=>x.certificate_number===pendingSale.certificate_number)?.verification_status,"open");
  await db.exec("reset role; set role authenticated");
  await assert.rejects(db.query("select * from public.facility_gift_lookup"),/permission denied/);
  await assert.rejects(db.query("select * from public.facility_gift_redemptions"),/permission denied/);
});
