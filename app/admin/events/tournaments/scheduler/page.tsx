import { AppLayout } from "@/components/layout/AppLayout";
import { requireStaffRoute } from "@/lib/server/require-auth";
import { staffTournamentClient } from "@/lib/server/staff-tournament-client";
import { notFound } from "next/navigation";
import { isUuid } from "@/zz2-site/lib/league-contract";
import { defaultDay, emptyPlan } from "@/lib/data/tournament-scheduler";
import { Scheduler } from "./scheduler";

export const dynamic = "force-dynamic";

export default async function Page({searchParams}:{searchParams:Promise<{tournament?:string}>}) {
  await requireStaffRoute("/admin/events/tournaments/scheduler");
  const {tournament}=await searchParams;
  let initial=emptyPlan();
  if(tournament){
    if(!isUuid(tournament))notFound();
    const db=await staffTournamentClient("view");
    const {data,error}=await db.from("tournaments").select("id,name,start_date,end_date").eq("id",tournament).maybeSingle();
    if(error)throw error;
    if(!data)notFound();
    const start=new Date(data.start_date+"T00:00:00Z");
    const end=new Date(data.end_date+"T00:00:00Z");
    const days=[];
    for(let date=start;date<=end&&days.length<14;date=new Date(date.valueOf()+86400000)){
      days.push(defaultDay("day-"+(days.length+1),date.toISOString().slice(0,10)));
    }
    initial={...initial,tournamentId:data.id,name:data.name,days:days.length?days:initial.days};
  }
  return <AppLayout title="Tournament Scheduler" description="Plan court reservations across any competition category and tournament day." backLink={{href:"/admin/events/tournaments",label:"Tournament Management"}}>
    <Scheduler key={initial.tournamentId||"standalone"} initialPlan={initial}/>
  </AppLayout>;
}
