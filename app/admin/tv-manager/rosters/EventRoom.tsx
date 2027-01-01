"use client";

import Link from "next/link";
import PrizePanel from "./PrizePanel";
import { useCallback, useEffect, useState } from "react";
import { isReadyToFinish, roomStandings, roundComplete, roomDisplaySlides, nextRoomDisplaySlide, roomDisplayDurationMs, roomRulesDurationMs, roomTeamCourts, usesDifferential, moneyBallRules, type RoomRound, type RoomDisplaySlide, type RoomAction, type RoomMatch, type RoomState, type RoomTeam } from "@/lib/data/event-room";

type Snapshot = { room: RoomState | null; revision: number; teams?: RoomTeam[]; freeAgents?: number };
type View = "overview" | "courts" | "scores" | "standings" | "prizes" | "final";
const panel = "rounded-2xl border border-zinc-800 bg-zinc-900 p-5";
const btn = "rounded-lg border border-zinc-700 px-4 py-2 font-semibold text-sm hover:bg-zinc-800 disabled:opacity-40";
const primary = "rounded-lg bg-yellow-400 px-4 py-2 font-bold text-black hover:bg-yellow-300 disabled:opacity-40";
const field = "rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-white";
function ScoreCard({match,round,names,busy,save,printSheet,printing}: {match:RoomMatch;round:number;names:Map<string,string>;busy:boolean;save:(a:RoomAction)=>Promise<void>;printSheet:()=>void;printing:boolean}) {
  const [a,setA]=useState(match.scoreA?.toString()??"");
  const [b,setB]=useState(match.scoreB?.toString()??"");
  const valid=a!==""&&b!==""&&Number.isInteger(Number(a))&&Number.isInteger(Number(b))&&Number(a)>=0&&Number(b)>=0&&Number(a)<=99&&Number(b)<=99&&Number(a)!==Number(b);
  return <form className="rounded-xl border border-zinc-700 bg-zinc-950 p-4 space-y-3" onSubmit={e=>{e.preventDefault();if(valid)void save({type:"score",round,court:match.court,scoreA:Number(a),scoreB:Number(b)});}}>
    <div className="flex items-center justify-between"><h3 className="font-bold text-yellow-400">Court {match.court}</h3><span className="text-xs text-zinc-400">{match.scoreA!==null?"Saved":"Awaiting score"}</span></div>
    <label className="flex items-center gap-3 justify-between"><span>{names.get(match.a)}</span><input aria-label="Team A score" type="number" min={0} max={99} step={1} className={field+" w-20 text-center text-xl"} value={a} onChange={e=>setA(e.target.value)} disabled={busy}/></label>
    <label className="flex items-center gap-3 justify-between"><span>{names.get(match.b)}</span><input aria-label="Team B score" type="number" min={0} max={99} step={1} className={field+" w-20 text-center text-xl"} value={b} onChange={e=>setB(e.target.value)} disabled={busy}/></label>
    <button type="submit" className={primary+" w-full"} disabled={busy||!valid|| (Number(a)===match.scoreA&&Number(b)===match.scoreB)}>{match.scoreA!==null?"Update Score":"Save Score"}</button>
    <button type="button" className={btn+" w-full"} disabled={printing} onClick={printSheet}>Print score sheet</button>
  </form>;
}
function rankingFootnote(room:RoomState) {
  return usesDifferential(room)?"Ranked by most wins, fewest losses, then point differential. Exact ties share a place.":"Historical results: ranked by wins only; tied teams share a place.";
}
function Rankings({room}: {room:RoomState}) {
  const rows=roomStandings(room);
  return <div className="overflow-x-auto"><table className="w-full text-left text-sm md:text-base">
    <thead className="text-zinc-400 border-b border-zinc-700"><tr>{["Rank","Team","Played","W","L","PF","PA","±"].map(s=><th key={s} scope="col" className="p-2 whitespace-nowrap">{s}</th>)}</tr></thead>
    <tbody>{rows.map(row=><tr key={row.id} className="border-b border-zinc-800"><td className="p-2 font-black text-yellow-400">{row.rank}</td><td className="p-2 font-semibold">{row.name}</td><td className="p-2">{row.played}</td><td className="p-2 font-bold text-green-400">{row.wins}</td><td className="p-2">{row.losses}</td><td className="p-2">{row.pointsFor}</td><td className="p-2">{row.pointsAgainst}</td><td className="p-2">{row.differential>0?"+":""}{row.differential}</td></tr>)}</tbody>
  </table><p className="text-sm mt-3 text-zinc-400">{rankingFootnote(room)}</p></div>;
}
function CourtCards({matches,names,printSheet,printing}: {matches:RoomMatch[];names:Map<string,string>;printSheet:(court:number)=>void;printing:boolean}) {
  return <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{matches.map(m=><div key={m.court} className="rounded-xl border border-zinc-700 bg-zinc-950 p-4 break-inside-avoid">
    <h3 className="font-bold text-yellow-400 mb-2">Court {m.court}</h3>
    <div className="flex justify-between gap-2 font-semibold"><span>{names.get(m.a)}</span><span>{m.scoreA??"—"}</span></div>
    <div className="my-2 text-xs text-zinc-500">VS</div>
    <div className="flex justify-between gap-2 font-semibold"><span>{names.get(m.b)}</span><span>{m.scoreB??"—"}</span></div>
    <button className={btn+" mt-3 w-full print:hidden"} type="button" disabled={printing} onClick={()=>printSheet(m.court)}>Print score sheet</button>
  </div>)}</div>;
}
const displayLabels: Record<RoomDisplaySlide,string> = {teams:"Teams & Courts",standings:"Live Standings",podium:"Prizes & Podium",courts:"Current Court Assignments",rules:"Rules"};
function displayColumns<T>(items:T[]) {
  const half=Math.ceil(items.length/2);
  return items.length>12?[items.slice(0,half),items.slice(half)]:[items];
}
function TVTeams({room}: {room:RoomState}) {
  const columns=displayColumns(roomTeamCourts(room));
  return <div className={"grid gap-4 "+(columns.length>1?"md:grid-cols-2":"max-w-5xl mx-auto")}>
    {columns.map((rows,i)=><div key={i} className="rounded-xl border border-zinc-700 overflow-hidden"><table className="w-full text-left text-base lg:text-xl">
      <thead className="bg-zinc-800 text-zinc-300"><tr><th scope="col" className="px-4 py-2">Team</th><th scope="col" className="px-3 py-2 text-right whitespace-nowrap">Combined DUPR</th><th scope="col" className="px-4 py-2 text-right">Court</th></tr></thead>
      <tbody>{rows.map(team=><tr key={team.id} className="odd:bg-zinc-900 even:bg-zinc-950 border-t border-zinc-800"><td className="px-4 py-1.5 font-semibold">{team.name}</td><td className="px-3 py-1.5 text-right tabular-nums">{team.rating===null?"NR":team.rating.toFixed(3)}</td><td className="px-4 py-1.5 font-black text-yellow-400 text-right tabular-nums">{team.court??"—"}</td></tr>)}</tbody>
    </table></div>)}
  </div>;
}
function TVStandings({room}: {room:RoomState}) {
  const columns=displayColumns(roomStandings(room));
  return <><div className={"grid gap-4 "+(columns.length>1?"md:grid-cols-2":"max-w-5xl mx-auto")}>
    {columns.map((rows,i)=><div key={i} className="rounded-xl border border-zinc-700 overflow-hidden"><table className="w-full text-left text-base lg:text-lg">
      <thead className="bg-zinc-800 text-zinc-300"><tr>{["Rank","Team","W","L","±"].map(label=><th key={label} scope="col" className="px-2 py-2">{label}</th>)}</tr></thead>
      <tbody>{rows.map(row=><tr key={row.id} className="odd:bg-zinc-900 even:bg-zinc-950 border-t border-zinc-800"><td className="px-2 py-1.5 font-black text-yellow-400">{row.rank}</td><td className="px-2 py-1.5 font-semibold">{row.name}</td><td className="px-2 py-1.5 font-bold text-green-400">{row.wins}</td><td className="px-2 py-1.5">{row.losses}</td><td className="px-2 py-1.5 tabular-nums">{row.differential>0?"+":""}{row.differential}</td></tr>)}</tbody>
    </table></div>)}
  </div><p className="mt-3 text-sm text-zinc-400">{rankingFootnote(room)}</p></>;
}
function TVCurrentCourts({matches,names}: {matches:RoomMatch[];names:Map<string,string>}) {
  return <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">{matches.map(m=><article key={m.court} className="rounded-xl border border-zinc-700 bg-zinc-900 p-3">
    <div className="flex items-center justify-between gap-2 mb-2"><h3 className="text-xl font-black text-yellow-400">Court {m.court}</h3><span className="text-xs text-zinc-400">{m.scoreA!==null&&m.scoreB!==null?"Completed":"Awaiting score"}</span></div>
    <div className="flex justify-between items-center gap-2 text-lg font-semibold"><span>{names.get(m.a)}</span><span className="text-xl tabular-nums">{m.scoreA??"—"}</span></div>
    <div className="border-t border-zinc-700 my-2"/>
    <div className="flex justify-between items-center gap-2 text-lg font-semibold"><span>{names.get(m.b)}</span><span className="text-xl tabular-nums">{m.scoreB??"—"}</span></div>
  </article>)}</div>;
}
function TVRules({room}: {room:RoomState}) {
  const groups=moneyBallRules(room);
  return <div className="space-y-4"><h2 className="text-3xl lg:text-4xl font-black text-yellow-400">Money Ball Rules</h2><div className="grid gap-4 md:grid-cols-2">{groups.map(group=><article key={group.title} className="rounded-2xl border border-zinc-700 bg-zinc-900 p-4 lg:p-5"><h3 className="font-black text-yellow-400 text-xl lg:text-2xl mb-3">{group.title}</h3><ul className="list-disc pl-6 space-y-2 text-base lg:text-xl leading-snug">{group.items.map(item=><li key={item}>{item}</li>)}</ul></article>)}</div></div>;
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
  const [printing,setPrinting]=useState(false);
  const [printNotice,setPrintNotice]=useState("");
  const [view,setView]=useState<View>("overview");
  const [planned,setPlanned]=useState(7);
  const [roundNumber,setRoundNumber]=useState(0);
  const [screenType,setScreenType]=useState<RoomDisplaySlide>("teams");
  const [rotating,setRotating]=useState(true);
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
      setSnapshot(data);if(action.type==="start"||action.type==="round"){setRoundNumber(0);setView("courts");setPrintNotice("");}if(action.type==="finalize")setView("final");
    }catch(e){setError(e instanceof Error?e.message:"Unable to save.");}finally{setBusy(false);}
  }
  const room=snapshot?.room;
  const started=!!room;
  useEffect(()=>{
    if(!screen||!started||!rotating)return;
    const timer=window.setTimeout(()=>setScreenType(nextRoomDisplaySlide(screenType)),screenType==="rules"?roomRulesDurationMs:roomDisplayDurationMs);
    return()=>window.clearTimeout(timer);
  },[screen,started,rotating,screenType]);
  const teams=room?.teams??snapshot?.teams??[];
  const names=new Map(teams.map(t=>[t.id,t.name]));
  const current=room?.rounds[room.rounds.length-1];
  const chosen=room?.rounds.find(r=>r.number===roundNumber)??current;
  const total=room?.rounds.reduce((a,r)=>a+r.matches.filter(m=>m.scoreA!==null&&m.scoreB!==null).length,0)??0;
  const ready=!!room&&isReadyToFinish(room);
  const pending=chosen?.matches.filter(m=>m.scoreA===null||m.scoreB===null)??[];
  async function printSheets(round:RoomRound,courts?: number[]) {
    if(!room||printing)return;
    setPrinting(true);setPrintNotice("");setError("");
    // Open synchronously from the click so normal popup blockers permit the preview.
    const preview=window.open("about:blank","_blank");
    if(preview){preview.opener=null;preview.document.title="Preparing score sheets";preview.document.body.textContent="Preparing your printable score sheets…";}
    try{
      const {buildScoreSheetsPdf}=await import("@/lib/data/event-score-sheets");
      const bytes=await buildScoreSheetsPdf({eventName,eventDate,room,roundNumber:round.number,courts});
      const url=URL.createObjectURL(new Blob([new Uint8Array(bytes).buffer],{type:"application/pdf"}));
      if(preview&&!preview.closed){preview.location.replace(url);setPrintNotice("Score sheets opened in a new tab. Print on Letter (8.5 × 11 in) at Actual Size / 100%, then fold in half.");}
      else {
        const a=document.createElement("a");a.href=url;a.download=`Money_Ball_Round_${round.number}${courts?.length===1?"_Court_"+courts[0]:""}_Score_Sheets.pdf`;
        document.body.appendChild(a);a.click();a.remove();
        setPrintNotice("Score sheets downloaded. Open the PDF and print on Letter (8.5 × 11 in) at Actual Size / 100%.");
      }
      window.setTimeout(()=>URL.revokeObjectURL(url),300_000);
    }catch(e){if(preview&&!preview.closed)preview.close();setError(e instanceof Error?e.message:"Unable to create score sheets.");}finally{setPrinting(false);}
  }
  if(screen) return <main className="min-h-screen bg-black text-white px-4 py-4 lg:px-8 space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-3"><div><h1 className="text-2xl lg:text-4xl font-black text-yellow-400">{eventName}</h1>{room&&current&&<p className="text-zinc-300 text-sm lg:text-base">{room.finalized?"Event completed":`Round ${current.number} of ${room.planned}`} · {teams.length} teams</p>}</div>
      <div className="flex flex-wrap gap-1.5 print:hidden items-center"><button className={rotating?primary:btn} aria-pressed={rotating} onClick={()=>setRotating(v=>!v)}>{rotating?"Pause rotation":"Resume rotation"}</button>{roomDisplaySlides.map(slide=><button key={slide} className={screenType===slide?primary:btn} aria-pressed={screenType===slide} onClick={()=>{setScreenType(slide);setRotating(false);}}>{displayLabels[slide]}</button>)}<button className={btn} onClick={()=>{setRotating(false);window.print();}}>Print</button></div>
    </header>
    {error&&<p role="alert" className="text-red-400">Live update unavailable: {error}</p>}
    {!snapshot?<p>Loading event…</p>:!room?<div className="text-center py-24"><h2 className="text-4xl font-bold">Waiting for the event to start</h2><p className="text-zinc-400 mt-3 text-xl">The slideshow will begin automatically.</p></div>:<>
      <section hidden={screenType!=="teams"}><h2 className="text-2xl lg:text-3xl font-black mb-3">Teams &amp; Courts</h2><TVTeams room={room}/></section>
      <section hidden={screenType!=="standings"}><h2 className="text-2xl lg:text-3xl font-black mb-3">{room.finalized?"Final Standings":"Live Standings"}</h2><TVStandings room={room}/></section>
      <section hidden={screenType!=="podium"}><PrizePanel eventId={eventId} eventName={eventName} eventDate={eventDate} room={room} live /></section>
      <section hidden={screenType!=="courts"}><h2 className="text-2xl lg:text-3xl font-black mb-3">{room.finalized?"Final Round Court Results":"Current Court Assignments"}{current?` · Round ${current.number}`:""}</h2>{current&&<TVCurrentCourts matches={current.matches} names={names}/>}</section>
      <section hidden={screenType!=="rules"}><TVRules room={room}/></section>
    </>}
    <footer className="flex flex-wrap justify-between items-center gap-2 text-zinc-400 text-sm print:hidden"><span>{rotating?(screenType==="rules"?"Auto-rotate in 30 seconds":"Auto-rotate every 20 seconds"):"Rotation paused"} · Live updates every 5 seconds</span><span>{roomDisplaySlides.indexOf(screenType)+1} / {roomDisplaySlides.length}</span></footer>
    <style jsx global>{`@media print { main, main * { background: white !important; color: black !important; } }`}</style>
  </main>;
  const views: {id:View;label:string}[]=[{id:"overview",label:"Overview"},{id:"courts",label:"Court Assignments"},{id:"scores",label:"Enter Scores"},{id:"standings",label:"Live Standings"},{id:"prizes",label:"Prizes & Podium"},{id:"final",label:"Final Results"}];
  return <div className="space-y-5">
    <div className={panel+" flex flex-wrap items-center justify-between gap-4 print:hidden"}><div><h2 className="text-2xl font-black text-yellow-400">Event Room</h2><p className="text-sm text-zinc-400">Partnered Money Ladder · Fixed partners · {room?.planned??planned} rounds · Not reported to DUPR</p></div><div className="flex flex-wrap gap-2"><Link className={btn} href={href+"&tab=screen"} target="_blank" rel="noopener noreferrer">Open TV Display ↗</Link><button className={btn} onClick={()=>void load()} disabled={busy}>Refresh</button></div></div>
    {error&&<div className="rounded-xl border border-red-800 bg-red-950 p-3 text-red-200" role="alert">{error}</div>}
    {printNotice&&<p role="status" className="rounded-lg bg-zinc-800 p-3 text-sm text-green-300">{printNotice}</p>}
    {!snapshot&&!error&&<p role="status">Loading event room…</p>}
    <nav className="flex flex-wrap gap-2 print:hidden" aria-label="Event room tools">{views.map(v=><button key={v.id} onClick={()=>setView(v.id)} className={view===v.id?primary:btn}>{v.label}</button>)}</nav>
    {snapshot&&view==="overview"&&<>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{[["Registered teams",teams.length],["Free agents",snapshot.freeAgents??0],["Round",current?.number??0],["Scores saved",total]].map(([label,value])=><div key={label} className={panel}><p className="text-sm text-zinc-400">{label}</p><p className="text-3xl font-bold text-yellow-400">{value}</p></div>)}</div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 print:hidden">
        <Link className={panel+" hover:border-yellow-400"} href={href+"&tab=roster"}><h3 className="font-bold text-lg">Registrations</h3><p className="text-sm text-zinc-400 mt-1">Import CSV and confirm ratings.</p></Link>
        <Link className={panel+" hover:border-yellow-400"} href={href+"&tab=teams"}><h3 className="font-bold text-lg">Teams</h3><p className="text-sm text-zinc-400 mt-1">Pair players and review free agents.</p></Link>
        {views.filter(v=>v.id!=="overview").map(v=><button key={v.id} className={panel+" text-left hover:border-yellow-400"} onClick={()=>setView(v.id)}><h3 className="font-bold text-lg">{v.label}</h3></button>)}
        <Link className={panel+" hover:border-yellow-400"} href={href+"&tab=screen"} target="_blank" rel="noopener noreferrer"><h3 className="font-bold text-lg">TV Displays &amp; Print Sheets</h3><p className="text-sm text-zinc-400 mt-1">Automatic rotating TV display with teams, standings, cash prizes, current courts, and event rules.</p></Link>
      </div>
      {!room?<div className={panel+" space-y-3"}><h3 className="text-lg font-bold">Start the Money Ball</h3><p className="text-sm text-zinc-400">Starting snapshots the fixed teams, and generates Round 1 by combined doubles DUPR. Later rounds are assigned manually.</p><label className="block text-sm">Number of games per team <input className={field+" ml-2 w-20"} type="number" min={1} max={12} value={planned} onChange={e=>setPlanned(Number(e.target.value))}/></label><button className={primary} disabled={busy||teams.length<2||teams.length>24||teams.length%2!==0||!!snapshot.freeAgents||teams.some(t=>t.rating===null)||!Number.isInteger(planned)||planned<1||planned>12} onClick={()=>{if(window.confirm("Start event with these fixed teams and open the rotating TV display?")){window.open(href+"&tab=screen","_blank","noopener,noreferrer");void save({type:"start",planned});}}}>Start Event &amp; Assign Round 1</button><p className="text-sm text-zinc-400">Requires 2–24 rated teams, an even number, and no unpaired registrations.</p></div>:<div className={panel}><h3 className="font-bold">{room.finalized?"Completed": "Event in progress"}</h3><p className="text-sm text-zinc-400">The competition uses the fixed team snapshot taken at start. Roster changes do not change saved match history.</p><button className={primary+" mt-3"} onClick={()=>setView(room.finalized?"final":"scores")}>{room.finalized?"View final results":"Open score entry"}</button></div>}
    </>}
    {snapshot&&view==="prizes"&&<PrizePanel eventId={eventId} eventName={eventName} eventDate={eventDate} room={room??null} editable />}
    {snapshot&&!room&&view!=="overview"&&view!=="prizes"&&<div className={panel}><p>Start the event from Overview to activate this tool.</p><button className={primary+" mt-3"} onClick={()=>setView("overview")}>Back to Overview</button></div>}
    {room&&(view==="courts"||view==="scores")&&chosen&&<>
      <div className={panel+" flex flex-wrap items-center justify-between gap-3"}><h2 className="text-xl font-bold">Round {chosen.number} / {room.planned}</h2><div className="flex items-center gap-2 print:hidden"><label>Round <select className={field} value={chosen.number} onChange={e=>setRoundNumber(Number(e.target.value))}>{room.rounds.map(r=><option key={r.number} value={r.number}>{r.number}</option>)}</select></label><button className={btn} disabled={printing} onClick={()=>void printSheets(chosen)}>{printing?"Preparing…":"Print all round sheets"}</button></div></div>
      {!room.finalized&&current?.number===chosen.number&&pending.length>0&&<div className="rounded-xl border border-yellow-500 bg-yellow-950/30 p-4 flex flex-wrap justify-between items-center gap-3"><div><h3 className="font-bold text-yellow-400">Round {chosen.number} score sheets ready</h3><p className="text-sm text-zinc-300">{pending.length} court{pending.length===1?"":"s"} awaiting scores. Print the assigned matchup sheets before play. Letter size · fold in half.</p></div><button className={primary} disabled={printing} onClick={()=>void printSheets(chosen,pending.map(m=>m.court))}>{printing?"Preparing…":`Print ${pending.length} pending sheet${pending.length===1?"":"s"}`}</button></div>}
      {view==="courts"||room.finalized?<CourtCards matches={chosen.matches} names={names} printing={printing} printSheet={court=>void printSheets(chosen,[court])}/>:<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{chosen.matches.map(m=><ScoreCard key={chosen.number+":"+m.court+":"+m.scoreA+":"+m.scoreB} match={m} round={chosen.number} names={names} busy={busy} save={save} printing={printing} printSheet={()=>void printSheets(chosen,[m.court])}/>)}</div>}
      {!room.finalized&&current&&current.number===chosen.number&&roundComplete(current)&&room.rounds.length<room.planned&&<NextRound key={current.number} room={room} busy={busy} save={save}/>}
    </>}
    {room&&view==="standings"&&<section className={panel}><div className="flex justify-between items-center gap-2 mb-4"><h2 className="text-xl font-bold">Live Standings</h2><button className={btn+" print:hidden"} onClick={()=>window.print()}>Print</button></div><Rankings room={room}/></section>}
    {room&&view==="final"&&<PrizePanel eventId={eventId} eventName={eventName} eventDate={eventDate} room={room} />}
    {room&&view==="final"&&<section className={panel+" space-y-4"}><h2 className="text-xl font-bold">{room.finalized?"Final Results":"Provisional Results"}</h2><Rankings room={room}/>{!room.finalized&&<><p className="text-sm text-zinc-400">{ready?"All games are recorded. Review standings before locking results. Exact ties remain tied.":"Complete all planned rounds to finalize results."}</p><button className={primary+" print:hidden"} disabled={!ready||busy} onClick={()=>{if(window.confirm("Finalize and lock all event scores? Exact ties remain tied."))void save({type:"finalize"});}}>Finalize Results</button></>}<button className={btn+" print:hidden"} onClick={()=>window.print()}>Print Results</button></section>}
    <style jsx global>{`@media print { nav, aside, button, header { display: none !important; } main { background: white !important; color: black !important; } main * { color: black !important; background: white !important; } }`}</style>
  </div>;
}


