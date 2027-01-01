import { NextResponse } from "next/server";
import { getTVDatabase } from "@/lib/server/tv-database";
import { validPrizeBudget } from "@/lib/data/event-prizes";

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reply=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"no-store"}});
const fields="budget,revision";
type DB=ReturnType<typeof getTVDatabase>;
async function eventExists(db:DB,id:string) {
  const {data,error}=await db.from("roster_events").select("id,event_type").eq("id",id).maybeSingle();
  if(error)throw error;
  return data?.event_type==="partnered";
}
// The caller must pass the existing roster-events staff authorization first.
export async function getPrizes(id:string) {
  if(!uuid.test(id))return reply({error:"Invalid event."},400);
  const db=getTVDatabase();
  if(!await eventExists(db,id))return reply({error:"Partnered event not found."},404);
  const {data,error}=await db.from("roster_event_prizes").select(fields).eq("event_id",id).maybeSingle();
  if(error)throw error;
  return reply({budget:data?.budget??null,revision:data?.revision??0});
}
export async function changePrizes(id:unknown,revision:unknown,budget:unknown) {
  if(typeof id!=="string"||!uuid.test(id)||typeof revision!=="number"||!Number.isInteger(revision)||revision<0||!validPrizeBudget(budget))return reply({error:"Invalid revenue or prize amounts."},400);
  const db=getTVDatabase();
  if(!await eventExists(db,id))return reply({error:"Partnered event not found."},404);
  // Whitelist fields; no computed balances are accepted from the browser.
  const clean={cashCents:budget.cashCents,creditCents:budget.creditCents,split:budget.split,...(budget.payoutCents!==undefined?{payoutCents:budget.payoutCents}:{})};
  if(revision===0){
    const inserted=await db.from("roster_event_prizes").insert({event_id:id,budget:clean,revision:1}).select(fields).single();
    if(inserted.error?.code==="23505")return reply({error:"Another operator saved the prize budget. Refresh before trying again."},409);
    if(inserted.error)throw inserted.error;
    return reply(inserted.data);
  }
  const updated=await db.from("roster_event_prizes").update({budget:clean,revision:revision+1,updated_at:new Date().toISOString()}).eq("event_id",id).eq("revision",revision).select(fields).maybeSingle();
  if(updated.error)throw updated.error;
  if(!updated.data)return reply({error:"Another operator updated the prize budget. Refresh before trying again."},409);
  return reply(updated.data);
}

