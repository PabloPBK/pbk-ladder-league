import { NextResponse } from "next/server";
import { getTVDatabase } from "@/lib/server/tv-database";
import { applyRoomAction, startRoom, type RoomState, type RoomTeam, type RoomAction } from "@/lib/data/event-room";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reply = (data: unknown, status = 200) => NextResponse.json(data, {status,headers:{"Cache-Control":"no-store"}});
const fields = "revision,state";
type DB = ReturnType<typeof getTVDatabase>;
async function eventTeams(db: DB, eventId: string) {
  const [players,teams] = await Promise.all([
    db.from("roster_players").select("id,full_name,dupr_doubles").eq("event_id",eventId),
    db.from("roster_teams").select("id,player1_id,player2_id").eq("event_id",eventId),
  ]);
  if (players.error) throw players.error;
  if (teams.error) throw teams.error;
  const byId = new Map((players.data ?? []).map(p => [p.id,p]));
  const result: RoomTeam[] = [];
  for (const t of teams.data ?? []) {
    const a=byId.get(t.player1_id), b=byId.get(t.player2_id);
    if (!a || !b) throw new Error("A team has a missing player.");
    const ra=Number(a.dupr_doubles), rb=Number(b.dupr_doubles);
    result.push({id:t.id,name:a.full_name+" / "+b.full_name,rating:ra>0&&rb>0?Math.round((ra+rb)*1000)/1000:null});
  }
  return {teams:result,freeAgents:(players.data??[]).length-result.length*2};
}
async function eventExists(db: DB, id: string) {
  const {data,error}=await db.from("roster_events").select("id,event_type").eq("id",id).maybeSingle();
  if(error) throw error;
  return data?.event_type==="partnered";
}
// Called only by the existing authenticated roster-events route.
export async function getRoom(id: string) {
  if(!uuid.test(id)) return reply({error:"Invalid event"},400);
  const db=getTVDatabase();
  if(!await eventExists(db,id)) return reply({error:"Partnered event not found"},404);
  const {data,error}=await db.from("roster_event_rooms").select(fields).eq("event_id",id).maybeSingle();
  if(error) throw error;
  if(data) return reply({room:data.state,revision:data.revision});
  return reply({room:null,revision:0,...await eventTeams(db,id)});
}
export async function changeRoom(id: string, revision: unknown, action: RoomAction) {
  if(typeof id!=="string" || !uuid.test(id) || typeof revision!=="number" || !Number.isInteger(revision) || revision<0 || !action || typeof action!=="object") return reply({error:"Invalid room update"},400);
  const db=getTVDatabase();
  if(!await eventExists(db,id)) return reply({error:"Partnered event not found"},404);
  const {data,error}=await db.from("roster_event_rooms").select(fields).eq("event_id",id).maybeSingle();
  if(error) throw error;
  if((data?.revision??0)!==revision) return reply({error:"Another operator updated the event. Refresh before trying again."},409);
  let state: RoomState;
  if(!data) {
    if(action.type!=="start") return reply({error:"Start the event first."},400);
    const {teams,freeAgents}=await eventTeams(db,id);
    if(freeAgents!==0) return reply({error:"Pair all registered players or remove players who are not participating before starting."},400);
    try { state=startRoom(teams,action.planned); } catch(e) {return reply({error:(e as Error).message},400);}
    const inserted=await db.from("roster_event_rooms").insert({event_id:id,state,revision:1}).select(fields).single();
    if(inserted.error?.code==="23505") return reply({error:"Another operator started the event. Refresh."},409);
    if(inserted.error) throw inserted.error;
    return reply({room:inserted.data.state,revision:inserted.data.revision});
  }
  try { state=applyRoomAction(data.state as RoomState,action); } catch(e) {return reply({error:(e as Error).message},400);}
  const updated=await db.from("roster_event_rooms").update({state,revision:revision+1,updated_at:new Date().toISOString()}).eq("event_id",id).eq("revision",revision).select(fields).maybeSingle();
  if(updated.error) throw updated.error;
  if(!updated.data) return reply({error:"Another operator updated the event. Refresh before trying again."},409);
  return reply({room:updated.data.state,revision:updated.data.revision});
}
