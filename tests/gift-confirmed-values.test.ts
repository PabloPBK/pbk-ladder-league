import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("management-confirmed legacy values preserve imported amounts and redeem exactly once", async t => {
  const db=new PGlite(); t.after(()=>db.close());
  const actor="10000000-0000-4000-8000-000000000001";
  await db.exec(`create schema auth; create table auth.users(id uuid primary key); insert into auth.users values ('${actor}');
    create role anon; create role authenticated; create role service_role bypassrls;
    create table public.communication_employees(id uuid primary key, display_name text, active boolean, facilities text[]);
    grant select on public.communication_employees to service_role;`);
  for(const file of ["20261222202000_facility_gift_certificates.sql","20261222202400_continue_gift_certificate_numbering.sql",
    "20261222205000_historical_gift_certificate_inventory.sql","20261226183100_gift_certificate_reconciliation.sql",
    "20261226183500_gift_certificate_inventory_summary.sql","20261226185000_gift_certificate_messages.sql",
    "20261227003200_gift_certificate_sales_tracking.sql","20261227154045_gift_certificate_full_redemption.sql"])
    await db.exec(await readFile(new URL("../supabase/migrations/"+file,import.meta.url),"utf8"));
  await db.exec(`insert into public.facility_gift_certificate_inventory
    (facility_code,certificate_number,recorded_gift_cents,recorded_club_credit_cents,source_page,verification_status,remaining_gift_cents,remaining_club_credit_cents,verified_at)
    values ('lynnwood',1130,6000,0,1,'open',10000,0,now()),('lynnwood',1131,400,0,1,'open',40000,0,now()),
    ('poulsbo',1130,6000,0,1,'open',10000,0,now()),('lynnwood',1132,500,0,1,'open',10000,0,now());`);
  const migration=await readFile(new URL("../supabase/migrations/20261227155153_confirmed_historical_gift_values.sql",import.meta.url),"utf8");
  await db.exec(migration);
  const results=await db.query("select certificate_number,amount_cents,needs_review from public.facility_gift_lookup where facility_code='lynnwood' order by certificate_number");
  assert.deepEqual(results.rows,[{certificate_number:1130,amount_cents:10000,needs_review:false},{certificate_number:1131,amount_cents:40000,needs_review:false},{certificate_number:1132,amount_cents:500,needs_review:true}]);
  assert.deepEqual((await db.query("select amount_cents,needs_review from public.facility_gift_lookup where facility_code='poulsbo'")).rows,[{amount_cents:6000,needs_review:true}]);
  assert.deepEqual((await db.query("select count(*)::int as count from public.facility_gift_certificate_sales_audit where action='confirmed_historical_face_value'")).rows,[{count:2}]);
  await db.exec("set role service_role");
  await assert.rejects(db.exec("update public.facility_gift_certificate_inventory set verified_value_cents=1234 where certificate_number=1130"),/permission denied/);
  async function act(number:number,operation:string,token:string|null=null) {
    return (await db.query<{result:{status:string;token?:string;amount_cents?:number}}>(
      "select public.gift_certificate_full_operation('lynnwood','historical',$1,$2,'Employee',$3,$4,'Account',true,true,'Ref','Evidence',1) as result",
      [number,actor,operation,token])).rows[0].result;
  }
  for(const [number,amount] of [[1130,10000],[1131,40000]]) {
    const reserved=await act(number,"reserve");
    assert.equal(reserved.status,"reserved"); assert.equal(reserved.amount_cents,amount);
    assert.equal((await act(number,"reserve")).status,"unavailable");
    assert.equal((await act(number,"complete",reserved.token!)).status,"completed");
    assert.equal((await act(number,"reserve")).status,"unavailable");
    const result=await db.query("select recorded_gift_cents,verified_value_cents,remaining_gift_cents,verification_status from public.facility_gift_certificate_inventory where facility_code='lynnwood' and certificate_number=$1",[number]);
    assert.deepEqual(result.rows,[{recorded_gift_cents:number===1130?6000:400,verified_value_cents:amount,remaining_gift_cents:0,verification_status:"redeemed"}]);
  }
});
