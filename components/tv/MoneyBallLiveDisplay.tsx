"use client";
import {useEffect,useState} from "react";
import {roomStandings,roomTeamCourts,usesDifferential,moneyBallRules,roomDisplaySlides,nextRoomDisplaySlide,roomDisplayDurationMs,roomRulesDurationMs,type RoomDisplaySlide,type RoomState,type RoomMatch} from "@/lib/data/event-room";
import type {MoneyBallTvData} from "@/lib/data/moneyball-tv";
function rankingFootnote(room:RoomState) {
  return usesDifferential(room)?"Ranked by most wins, fewest losses, then point differential. Exact ties share a place.":"Historical results: ranked by wins only; tied teams share a place.";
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

export default function MoneyBallLiveDisplay({data,stale=false}:{data:MoneyBallTvData|null;stale?:boolean}) {
  const [slide,setSlide]=useState<RoomDisplaySlide>("teams");
  const room=data?.room;
  const started=Boolean(room);
  useEffect(()=>{
    if(!started)return;
    const timer=window.setTimeout(()=>setSlide(nextRoomDisplaySlide(slide)),slide==="rules"?roomRulesDurationMs:roomDisplayDurationMs);
    return()=>window.clearTimeout(timer);
  },[slide,started]);
  if(!data||!room) return <div className="h-full flex flex-col items-center justify-center p-8 text-center bg-zinc-950"><h1 className="text-5xl font-black text-yellow-400">{data?.eventName??"Live Money Ball"}</h1><p className="text-2xl mt-6">{data?"Waiting for event to start":"No event available – check the TV assignment"}</p>{stale&&<p className="mt-4 text-amber-400">Connection interrupted</p>}</div>;
  const names=new Map(room.teams.map(t=>[t.id,t.name]));
  const round=room.rounds[room.rounds.length-1];
  const standings=room.finalized?roomStandings(room):[];
  return <div className="h-full overflow-auto bg-zinc-950 p-5 lg:p-7">
    <header className="flex justify-between items-start gap-4 mb-4"><div><p className="text-lg font-bold text-yellow-400 uppercase tracking-wider">Money Ball · {displayLabels[slide]}</p><h1 className="text-3xl lg:text-5xl font-black">{data.eventName}</h1></div><div className="text-right"><p className="text-lg lg:text-2xl font-bold text-yellow-400">{room.finalized?"Final results":`Round ${round?.number??1} / ${room.planned}`}</p><p className="text-sm text-zinc-400">{stale?"Reconnecting · last saved results":"LIVE · Auto updating"}</p></div></header>
    {slide==="teams"&&<TVTeams room={room}/>}
    {slide==="standings"&&<TVStandings room={room}/>}
    {slide==="courts"&&<TVCurrentCourts matches={round?.matches??[]} names={names}/>}
    {slide==="rules"&&<TVRules room={room}/>}
    {slide==="podium"&&(data.podium.length===3?<div className="grid grid-cols-3 gap-4 items-end max-w-6xl mx-auto mt-12">{[1,0,2].map(i=>{
      const prize=data.podium[i],winners=standings.filter(t=>t.rank===prize.place);
      const name=room.finalized?(winners.length===1?winners[0].name:"Tie / placement pending"):"To be determined";
      return <article key={prize.place} className={"border-2 rounded-2xl p-6 text-center "+(["border-yellow-500 bg-yellow-950/30 py-14","border-zinc-400 bg-zinc-800/50 py-9","border-orange-500 bg-orange-950/25 py-6"][i])}><h2 className="text-2xl font-bold">{["1st Place","2nd Place","3rd Place"][i]}</h2><p className="text-xl my-4">{name}</p><p className="text-4xl lg:text-6xl font-black text-yellow-400">{(prize.cashCents/100).toLocaleString("en-US",{style:"currency",currency:"USD"})}</p><p className="mt-3 text-zinc-300">Cash prize · per team</p></article>
    })}</div>:<p className="text-center text-3xl mt-24 text-zinc-300">Prizes to be announced</p>)}
    <footer className="mt-4 flex justify-center gap-2">{roomDisplaySlides.map(s=><span key={s} aria-label={displayLabels[s]} className={"h-2 w-8 rounded-full "+(s===slide?"bg-yellow-400":"bg-zinc-700")}/>)}</footer>
  </div>;
}
