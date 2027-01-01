"use client";

import Link from "next/link";
import PrizePanel from "./PrizePanel";
import { useCallback, useEffect, useState } from "react";
import { isReadyToFinish, roomStandings, roundComplete, type RoomAction, type RoomMatch, type RoomState, type RoomTeam } from "@/lib/data/event-room";

type Snapshot = { room: RoomState | null; revision: number; teams?: RoomTeam[]; freeAgents?: number };
type View = "overview" | "courts" | "scores" | "standings" | "prizes" | "final";
const panel = "rounded-2xl border border-zinc-800 bg-zinc-900 p-5";
const btn = "rounded-lg border border-zinc-700 px-4 py-2 font-semibold text-sm hover:bg-zinc-800 disabled:opacity-40";
const primary = "rounded-lg bg-yellow-400 px-4 py-2 font-bold text-black hover:bg-yellow-300 disabled:opacity-40";
const field = "rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-white";
function ScoreCard({match,round,names,busy,save}: {match:RoomMatch;round:number;names:Map<string,string>;busy:boolean;save:(a:RoomAction)=>Promise<void>}) {
  const [a,setA]=useState(match.scoreA?.toString()??"");
  const [b,setB]=useState(match.scoreB?.toString()??"");
  const valid=a!==""&&b!==""&&Number.isInteger(Number(a))&&Number.isInteger(Number(b))&&Number(a)>=0&&Number(b)>=0&&Number(a)<=99&&Number(b)<=99&&Number(a)!==Number(b);
  return <form className="rounded-xl border border-zinc-700 bg-zinc-950 p-4 space-y-3" onSubmit={e=>{e.preventDefault();if(valid)void save({type:"score",round,court:match.court,scoreA:Number(a),scoreB:Number(b)});}}>
    <div className="flex items-center justify-between"><h3 className="font-bold text-yellow-400">Court {match.court}</h3><span className="text-xs text-zinc-400">{match.scoreA!==null?"Saved":"Awaiting score"}</span></div>
    <label className="flex items-center gap-3 justify-between"><span>{names.get(match.a)}</span><input aria-label="Team A score" type="number" min={0} max={99} step={1} className={field+" w-20 text-center text-xl"} value={a} onChange={e=>setA(e.target.value)} disabled={busy}/></label>
    <label className="flex items-center gap-3 justify-between"><span>{names.get(match.b)}</span><input aria-label="Team B score" type="number" min={0} max={99} step={1} className={field+" w-20 text-center text-xl"} value={b} onChange={e=>setB(e.target.value)} disabled={busy}/></label>
    <button type="submit" className={primary+" w-full"} disabled={busy||!valid|| (Number(a)===match.scoreA&&Number(b)===match.scoreB)}>{match.scoreA!==null?"Update Score":"Save Score"}</button>
  </form>;
}
function Rankings({room}: {room:RoomState}) {
  const rows=roomStandings(room);
  return <div className="overflow-x-auto"><table className="w-full text-left text-sm md:text-base">
    <thead className="text-zinc-400 border-b border-zinc-700"><tr>{["Rank","Team","Played","W","L","PF","PA","±"].map(s=><th key={s} scope="col" className="p-2 whitespace-nowrap">{s}</th>)}</tr></thead>
    <tbody>{rows.map(row=><tr key={row.id} className="border-b border-zinc-800"><td className="p-2 font-black text-yellow-400">{row.rank}</td><td className="p-2 font-semibold">{row.name}</td><td className="p-2">{row.played}</td><td className="p-2 font-bold text-green-400">{row.wins}</td><td className="p-2">{row.losses}</td><td className="p-2">{row.pointsFor}</td><td className="p-2">{row.pointsAgainst}</td><td className="p-2">{row.differential>0?"+":""}{row.differential}</td></tr>)}</tbody>
  </table><p className="text-sm mt-3 text-zinc-400">Ranked by wins. Teams tied on wins share a place; point differential is informational until a tiebreaker is approved.</p></div>;
}
function CourtCards({matches,names}: {matches:RoomMatch[];names:Map<string,string>}) {
  return <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{matches.map(m=><div key={m.court} className="rounded-xl border border-zinc-700 bg-zinc-950 p-4 break-inside-avoid">
    <h3 className="font-bold text-yellow-400 mb-2">Court {m.court}</h3>
    <div className="flex justify-between gap-2 font-semibold"><span>{names.get(m.a)}</span><span>{m.scoreA??"—"}</span></div>
    <div className="my-2 text-xs text-zinc-500">VS</div>
    <div className="flex justify-between gap-2 font-semibold"><span>{names.get(m.b)}</span><span>{m.scoreB??"—"}</span></div>
  </div>)}</div>;
}
function NextRound({room,busy,save}: {room:RoomState;busy:boolean;save:(a:RoomAction)=>Promise<void>}) {
  const [matches,setMatches]=useState(()=>Array.from({length:room.teams.length/2},(_,i)=>({court:i+1,a:"",b:""})));
  const chosen=matches.flatMap(m=>[m.a,m.b]);
  const ready=chosen.every(Boolean)&&new Set(chosen).size===chosen.length;
  return <form className={panel+" space-y-4"} onSubmit={e=>{e.preventDefault();if(ready)void save({type:"round",matches});}}>
    <div><h2 className="text-xl font-bold">Assign Round {room.rounds.length+1}</h2><p className="text-sm text-zinc-400 mt-1">Select both teams for every court. Automatic movement rules are not configured yet.</p></div>
    <div className="grid gap-3 lg:grid-cols-2">{matches.map((m,i)=><div key={m.court} className="border border-zinc-700 rounded-xl p-3 space-y-2">
      <h3 className="font-semibold text-yellow-400">Court {m.court}</h3>
      {(["a","b"] as const).map(side=><label className="block" key={side}><span className="text-xs text-zinc-400">Team {side.toUpperCase()}</span><select className={field+" w-full"} value={m[side]} onChange={e=>setMatches(old=>old.map((v,j)=>j===i?{...v,[side]:e.target.value}:v))}><option value="">Choose team</option>{room.teams.map(t=><option key={t.id} value={t.id} disabled={chosen.includes(t.id)&&m[side]!==t.id}>{t.name}</option>)}</select></label>)}
    </div>)}</div>
    <button className={primary} type="submit" disabled={!ready||busy}>Publish Round {room.rounds.length+1} Courts</button>
  </form>;
}
export default function EventRoom({eventId,eventName,eventDate,screen=false}: {eventId:string;eventName:string;eventDate?:string|null;screen?:boolean}) {
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [view,setView]=useState<View>("overview");
  const [planned,setPlanned]=useState(7);
  const [roundNumber,setRoundNumber]=useState(0);
  const [screenType,setScreenType]=useState<"courts"|"standings"|"podium">("courts");
  const href="/admin/tv-manager/rosters?event="+encodeURIComponent(eventId);
  const load=useCallback(async(signal?:AbortSignal)=>{
    try {
      const res=await fetch("/api/roster-events?room="+encodeURIComponent(eventId),{cache:"no-store",signal});
      const data=await res.json();
      if(!res.ok)throw new Error(data.error??"Unable to load event room.");
      if(!signal?.aborted){setSnapshot(data);setError("");}
    }catch(e){if(!signal?.aborted)setError(e instanceof Error?e.message:"Unable to load event room.");}
  },[eventId]);
  useEffect(()=>{
    const controller=new AbortController();void load(controller.signal);
    const timer=screen?window.setInterval(()=>void load(controller.signal),5000):undefined;
    return()=>{controller.abort();if(timer!==undefined)window.clearInterval(timer);};
  },[load,screen]);
  async function save(action:RoomAction) {
    if(!snapshot||busy||screen)return;
    setBusy(true);setError("");
    try {
      const res=await fetch("/api/roster-events",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:eventId,room_action:action,revision:snapshot.revision})});
      const data=await res.json();if(!res.ok)throw new Error(data.error??"Unable to save.");
      setSnapshot(data);if(action.type==="start"||action.type==="round"){setRoundNumber(0);setView("courts");}if(action.type==="finalize")setView("final");
    }catch(e){setError(e instanceof Error?e.message:"Unable to save.");}finally{setBusy(false);}
  }
  const room=snapshot?.room;
  const teams=room?.teams??snapshot?.teams??[];
  const names=new Map(teams.map(t=>[t.id,t.name]));
  const current=room?.rounds[room.rounds.length-1];
  const chosen=room?.rounds.find(r=>r.number===roundNumber)??current;
  const total=room?.rounds.reduce((a,r)=>a+r.matches.filter(m=>m.scoreA!==null&&m.scoreB!==null).length,0)??0;
  const ready=!!room&&isReadyToFinish(room);
  if(screen) return <main className="min-h-screen bg-black text-white p-6 md:p-10 space-y-6">
    <header className="flex flex-wrap gap-4 items-center justify-between print:hidden"><h1 className="text-3xl md:text-5xl font-black text-yellow-400">{eventName}</h1><div className="flex gap-2"><button className={btn} onClick={()=>setScreenType("courts")}>Courts</button><button className={btn} onClick={()=>setScreenType("standings")}>Standings</button><button className={btn} onClick={()=>setScreenType("podium")}>Prize Podium</button><button className={btn} onClick={()=>window.print()}>Print</button></div></header>
    <h1 className="hidden print:block text-2xl font-bold">{eventName}</h1>
    {error&&<p role="alert" className="text-red-400">{error}</p>}
    {screenType==="podium"?<PrizePanel eventId={eventId} eventName={eventName} eventDate={eventDate} room={room??null} live />:!snapshot?<p>Loading event…</p>:!room?<p>Waiting for the event to start.</p>:room.finalized||screenType==="standings"?<section><h2 className="text-2xl font-bold mb-4">{room.finalized?"Final Results":"Live Standings"}</h2><Rankings room={room}/></section>:current&&<section><h2 className="text-2xl font-bold mb-4">Round {current.number} / {room.planned} · Court Assignments</h2><CourtCards matches={current.matches} names={names}/></section>}
    <p className="text-zinc-400 text-sm print:hidden">Refreshes every 5 seconds · Staff sign-in required</p>
    <style jsx global>{`@media print { main, main * { background: white !important; color: black !important; } }`}</style>
  </main>;
  const views: {id:View;label:string}[]=[{id:"overview",label:"Overview"},{id:"courts",label:"Court Assignments"},{id:"scores",label:"Enter Scores"},{id:"standings",label:"Live Standings"},{id:"prizes",label:"Prizes & Podium"},{id:"final",label:"Final Results"}];
  return <div className="space-y-5">
    <div className={panel+" flex flex-wrap items-center justify-between gap-4 print:hidden"}><div><h2 className="text-2xl font-black text-yellow-400">Event Room</h2><p className="text-sm text-zinc-400">Partnered Money Ladder · Fixed partners · {room?.planned??planned} rounds · Not reported to DUPR</p></div><div className="flex flex-wrap gap-2"><Link className={btn} href={href+"&tab=screen"} target="_blank" rel="noopener noreferrer">Open TV Display ↗</Link><button className={btn} onClick={()=>void load()} disabled={busy}>Refresh</button></div></div>
    {error&&<div className="rounded-xl border border-red-800 bg-red-950 p-3 text-red-200" role="alert">{error}</div>}
    {!snapshot&&!error&&<p role="status">Loading event room…</p>}
    <nav className="flex flex-wrap gap-2 print:hidden" aria-label="Event room tools">{views.map(v=><button key={v.id} onClick={()=>setView(v.id)} className={view===v.id?primary:btn}>{v.label}</button>)}</nav>
    {snapshot&&view==="overview"&&<>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{[["Registered teams",teams.length],["Free agents",snapshot.freeAgents??0],["Round",current?.number??0],["Scores saved",total]].map(([label,value])=><div key={label} className={panel}><p className="text-sm text-zinc-400">{label}</p><p className="text-3xl font-bold text-yellow-400">{value}</p></div>)}</div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 print:hidden">
        <Link className={panel+" hover:border-yellow-400"} href={href+"&tab=roster"}><h3 className="font-bold text-lg">Registrations</h3><p className="text-sm text-zinc-400 mt-1">Import CSV and confirm ratings.</p></Link>
        <Link className={panel+" hover:border-yellow-400"} href={href+"&tab=teams"}><h3 className="font-bold text-lg">Teams</h3><p className="text-sm text-zinc-400 mt-1">Pair players and review free agents.</p></Link>
        {views.filter(v=>v.id!=="overview").map(v=><button key={v.id} className={panel+" text-left hover:border-yellow-400"} onClick={()=>setView(v.id)}><h3 className="font-bold text-lg">{v.label}</h3></button>)}
        <Link className={panel+" hover:border-yellow-400"} href={href+"&tab=screen"} target="_blank" rel="noopener noreferrer"><h3 className="font-bold text-lg">TV Displays &amp; Print Sheets</h3><p className="text-sm text-zinc-400 mt-1">Read-only live courts and standings.</p></Link>
      </div>
      {!room?<div className={panel+" space-y-3"}><h3 className="text-lg font-bold">Start the Money Ball</h3><p className="text-sm text-zinc-400">Starting snapshots the fixed teams, and generates Round 1 by combined doubles DUPR. Later rounds are assigned manually.</p><label className="block text-sm">Number of games per team <input className={field+" ml-2 w-20"} type="number" min={1} max={12} value={planned} onChange={e=>setPlanned(Number(e.target.value))}/></label><button className={primary} disabled={busy||teams.length<2||teams.length>24||teams.length%2!==0||!!snapshot.freeAgents||teams.some(t=>t.rating===null)||!Number.isInteger(planned)||planned<1||planned>12} onClick={()=>{if(window.confirm("Start event with these fixed teams?"))void save({type:"start",planned});}}>Start Event &amp; Assign Round 1</button><p className="text-sm text-zinc-400">Requires 2–24 rated teams, an even number, and no unpaired registrations.</p></div>:<div className={panel}><h3 className="font-bold">{room.finalized?"Completed": "Event in progress"}</h3><p className="text-sm text-zinc-400">The competition uses the fixed team snapshot taken at start. Roster changes do not change saved match history.</p><button className={primary+" mt-3"} onClick={()=>setView(room.finalized?"final":"scores")}>{room.finalized?"View final results":"Open score entry"}</button></div>}
    </>}
    {snapshot&&view==="prizes"&&<PrizePanel eventId={eventId} eventName={eventName} eventDate={eventDate} room={room??null} editable />}
    {snapshot&&!room&&view!=="overview"&&view!=="prizes"&&<div className={panel}><p>Start the event from Overview to activate this tool.</p><button className={primary+" mt-3"} onClick={()=>setView("overview")}>Back to Overview</button></div>}
    {room&&(view==="courts"||view==="scores")&&chosen&&<>
      <div className={panel+" flex flex-wrap items-center justify-between gap-3"}><h2 className="text-xl font-bold">Round {chosen.number} / {room.planned}</h2><div className="flex items-center gap-2 print:hidden"><label>Round <select className={field} value={chosen.number} onChange={e=>setRoundNumber(Number(e.target.value))}>{room.rounds.map(r=><option key={r.number} value={r.number}>{r.number}</option>)}</select></label><button className={btn} onClick={()=>window.print()}>Print Sheets</button></div></div>
      {view==="courts"||room.finalized?<CourtCards matches={chosen.matches} names={names}/>:<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{chosen.matches.map(m=><ScoreCard key={chosen.number+":"+m.court+":"+m.scoreA+":"+m.scoreB} match={m} round={chosen.number} names={names} busy={busy} save={save}/>)}</div>}
      {!room.finalized&&current&&current.number===chosen.number&&roundComplete(current)&&room.rounds.length<room.planned&&<NextRound key={current.number} room={room} busy={busy} save={save}/>}
    </>}
    {room&&view==="standings"&&<section className={panel}><div className="flex justify-between items-center gap-2 mb-4"><h2 className="text-xl font-bold">Live Standings</h2><button className={btn+" print:hidden"} onClick={()=>window.print()}>Print</button></div><Rankings room={room}/></section>}
    {room&&view==="final"&&<PrizePanel eventId={eventId} eventName={eventName} eventDate={eventDate} room={room} />}
    {room&&view==="final"&&<section className={panel+" space-y-4"}><h2 className="text-xl font-bold">{room.finalized?"Final Results":"Provisional Results"}</h2><Rankings room={room}/>{!room.finalized&&<><p className="text-sm text-zinc-400">{ready?"All games are recorded. Review standings before locking results. Tied places remain tied.":"Complete all planned rounds to finalize results."}</p><button className={primary+" print:hidden"} disabled={!ready||busy} onClick={()=>{if(window.confirm("Finalize and lock all event scores? Tied places remain tied."))void save({type:"finalize"});}}>Finalize Results</button></>}<button className={btn+" print:hidden"} onClick={()=>window.print()}>Print Results</button></section>}
    <style jsx global>{`@media print { nav, aside, button, header { display: none !important; } main { background: white !important; color: black !important; } main * { color: black !important; background: white !important; } }`}</style>
  </div>;
}


