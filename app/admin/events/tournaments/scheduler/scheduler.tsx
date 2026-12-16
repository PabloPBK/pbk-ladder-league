"use client";

import { useRef, useState } from "react";
import { categoryLabels, categories, defaultDay, defaultDivision, emptyPlan, generateDay, importDraft, mixedExample, moveGame, slotCount, timeLabel, validatePlan, type Category, type Day, type Division, type Draft, type Plan, type Schedule } from "@/lib/data/tournament-scheduler";

const panel="rounded-xl border border-pbk-line bg-pbk-panel p-4 sm:p-5";
const field="min-w-0 rounded-md border border-pbk-line bg-pbk-ink px-2 py-2 text-sm text-white focus:outline-2 focus:outline-pbk-gold";
const secondary="rounded-lg border border-pbk-line px-3 py-2 text-sm font-semibold hover:bg-slate-700 disabled:opacity-40";
const primary="rounded-lg bg-pbk-gold px-4 py-2 text-sm font-bold text-pbk-ink hover:bg-pbk-gold-hover disabled:opacity-40";
const colors=["#1e40af","#7e22ce","#047857","#9a3412","#0e7490","#be123c","#4338ca","#4d7c0f","#854d0e"];
const storeKey="zz2-scheduler-v2";
const makeId=()=>crypto.randomUUID();
function fileDownload(name:string,data:BlobPart,type:string){
  const url=URL.createObjectURL(new Blob([data],{type}));const a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const basename=(name:string)=>name.replace(/[^a-zA-Z0-9_-]+/g,"_").slice(0,100)||"tournament";
const csv=(s:unknown)=>'"'+String(s??"").replace(/^[=+\-@\t\r]/,"'$&").replace(/"/g,'""')+'"';
function dayName(day: Day, index: number){return day.date||`Day ${index+1} (date not set)`;}
function daySignature(plan:Plan,id:string){return JSON.stringify([plan.days.find(d=>d.id===id),plan.divisions.filter(d=>d.dayId===id)]);}
function Label({title,children}:{title:string;children:React.ReactNode}){return <label className="grid min-w-0 gap-1 text-xs font-semibold text-pbk-muted">{title}{children}</label>;}

export function Scheduler({initialPlan=emptyPlan()}:{initialPlan?:Plan}){
 const [draft,setDraft]=useState<Draft>({version:2,plan:initialPlan,schedules:[]});
 const [dayId,setDayId]=useState(initialPlan.days[0].id);
 const [filter,setFilter]=useState<Category|"all">("all");
 const [selected,setSelected]=useState<string|null>(null);
 const [undo,setUndo]=useState<Schedule[]>([]);
 const [notice,setNotice]=useState("");
 const [error,setError]=useState("");
 const fileRef=useRef<HTMLInputElement>(null);
 const {plan,schedules}=draft;
 const localKey=storeKey+(initialPlan.tournamentId?":"+initialPlan.tournamentId:"");
 const day=plan.days.find(d=>d.id===dayId)??plan.days[0];
 const schedule=schedules.find(s=>s.dayId===day.id);
 const divisions=plan.divisions.filter(d=>d.dayId===day.id);
 const errors=validatePlan(plan);
 const color=new Map(plan.divisions.map((d,i)=>[d.id,colors[i%colors.length]]));
 const name=new Map(plan.divisions.map(d=>[d.id,d.name]));
 function update(next:Plan){
   setDraft(old=>({version:2,plan:next,schedules:old.schedules.filter(s=>daySignature(old.plan,s.dayId)===daySignature(next,s.dayId))}));
   setSelected(null);setUndo([]);setError("");setNotice("");
 }
 function updateDay(changes:Partial<Day>){update({...plan,days:plan.days.map(d=>d.id===day.id?{...d,...changes}:d)});}
 function updateDivision(id:string,changes:Partial<Division>){
   update({...plan,divisions:plan.divisions.map(d=>d.id===id?{...d,...changes}:d)});
 }
 function replace(next:Draft){setDraft(next);setDayId(next.plan.days[0].id);setSelected(null);setUndo([]);setError("");}
 function newPlan(){
   if((plan.divisions.length||schedules.length)&&!window.confirm("Start a new plan? Export your current draft first if you want to keep it."))return;
   replace({version:2,plan:initialPlan,schedules:[]});setNotice("");
 }
 function loadExample(){
   if((plan.divisions.length||schedules.length)&&!window.confirm("Replace this plan with the Mixed Doubles example?"))return;
   const p=mixedExample();p.tournamentId=initialPlan.tournamentId;replace({version:2,plan:p,schedules:p.days.map(d=>generateDay(p,d))});setNotice("Winter Winnerland mixed example loaded. Set the tournament date.");
 }
 function generate(all:boolean){
   if(errors.length){setError(errors.join(" "));return;}
   const days=all?plan.days:[day];
   if(days.some(d=>schedules.some(s=>s.dayId===d.id))&&!window.confirm("Regenerate and replace the existing court assignments for the selected day(s)?"))return;
   const generated=days.map(d=>generateDay(plan,d));
   setDraft({...draft,schedules:[...schedules.filter(s=>!days.some(d=>d.id===s.dayId)),...generated]});
   setNotice(all?"All tournament days generated.":"Day generated.");setError("");setSelected(null);setUndo([]);
 }
 function save(){
   if(errors.length){setError(errors.join(" "));return;}
   try{localStorage.setItem(localKey,JSON.stringify(draft));setNotice("Saved on this browser. Export JSON for a portable backup.");setError("");}catch{setError("Local storage is unavailable. Export a JSON backup instead.");}
 }
 function restore(){
   try{const data=localStorage.getItem(localKey);if(!data)throw new Error("No draft saved in this browser.");
     const next=importDraft(JSON.parse(data));if(plan.divisions.length&&!window.confirm("Replace your current plan with the saved draft?"))return;replace(next);setNotice("Saved draft restored.");
   }catch(e){setError(e instanceof Error?e.message:"Unable to restore draft.");}
 }
 async function importFile(file:File|undefined){
   if(!file)return;try{if(file.size>5_000_000)throw new Error("Draft is too large (5 MB maximum).");
     const next=importDraft(JSON.parse(await file.text()));if(initialPlan.tournamentId&&next.plan.tournamentId&&next.plan.tournamentId!==initialPlan.tournamentId)throw new Error("This draft is attached to a different tournament. Open the standalone scheduler to import it.");if(initialPlan.tournamentId)next.plan.tournamentId=initialPlan.tournamentId;if(plan.divisions.length&&!window.confirm("Replace your current plan with the imported draft?"))return;replace(next);setNotice("Draft imported.");
   }catch(e){setError(e instanceof Error?e.message:"Unable to import draft.");}
 }
 function cell(slot:number,court:number,id?:string){
   if(!schedule)return;
   if(id){setSelected(selected===id?null:id);setError("");return;}
   if(!selected)return;
   const next=moveGame(plan,schedule,selected,slot,court);
   if(typeof next==="string"){setError(next);return;}
   setUndo(prev=>[...prev.slice(-29),schedule]);setDraft({...draft,schedules:schedules.map(s=>s.dayId===day.id?next:s)});
   setSelected(null);setError("");setNotice("Reservation moved.");
 }
 function undoMove(){const prev=undo.at(-1);if(!prev)return;setDraft({...draft,schedules:schedules.map(s=>s.dayId===day.id?prev:s)});setUndo(undo.slice(0,-1));setSelected(null);}
 function exportCsv(){
   const rows=[["Date / day","Time","Court","Division","Category","Reservation","Status"]];
   for(const d of plan.days){const s=schedules.find(s=>s.dayId===d.id);if(!s)continue;
     for(const g of [...s.placements].sort((a,b)=>a.slot-b.slot||a.court-b.court)){
       const division=plan.divisions.find(v=>v.id===g.divisionId);rows.push([d.date||dayName(d,plan.days.indexOf(d)),timeLabel(d,g.slot),g.court<d.courts?`Court ${g.court+1}`:`Extra demand ${g.court-d.courts+1}`,division?.name??"",division?categoryLabels[division.category]:"",g.label,g.court>=d.courts?"Unresolved capacity":"Reserved"]);
     }
   }
   fileDownload(basename(plan.name)+"_court_schedule.csv",rows.map(r=>r.map(csv).join(",")).join("\r\n"),"text/csv;charset=utf-8");
 }
 async function exportPdf(){
   try{const {schedulePdf}=await import("./schedule-pdf");const bytes=await schedulePdf(plan,schedules);fileDownload(basename(plan.name)+"_schedule.pdf",new Uint8Array(bytes).buffer,"application/pdf");setNotice("PDF downloaded; open it to print.");}
   catch(e){setError(e instanceof Error?e.message:"Unable to create PDF.");}
 }
 const width=Math.max(day.courts,...(schedule?.placements??[]).map(g=>g.court+1));
 const cells=new Map(schedule?.placements.map(g=>[`${g.slot}:${g.court}`,g])??[]);
 const total=schedule?.summaries.reduce((n,s)=>n+s.total,0)??0;
 const extra=schedule?.placements.filter(g=>g.court>=day.courts).length??0;
 const finish=schedule?.placements.length?timeLabel(day,Math.max(...schedule.placements.map(g=>g.slot))+1):"—";
 const occupancy=schedule?.rows?Math.round((schedule.placements.length-extra)/(schedule.rows*day.courts)*100):0;
 const complete=!!schedule&&schedule.placements.length===total;
 return <div className="min-w-0 space-y-5">
  <section className={panel}>
   <div className="flex flex-wrap items-center justify-between gap-3">
    <h2 className="text-lg font-bold">Tournament setup</h2>
    <div className="flex flex-wrap gap-2">
     <button className={secondary} onClick={newPlan}>New plan</button><button className={secondary} onClick={loadExample}>Winter Winnerland mixed example</button>
     <button className={secondary} onClick={restore}>Restore local draft</button><button className={secondary} onClick={()=>fileRef.current?.click()}>Import JSON</button>
     <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={e=>{void importFile(e.target.files?.[0]);e.target.value="";}}/>
    </div>
   </div>
   <div className="my-4 max-w-xl"><Label title="Tournament name"><input className={field} maxLength={160} value={plan.name} onChange={e=>update({...plan,name:e.target.value})}/></Label></div>
   <div className="flex flex-wrap gap-2" aria-label="Tournament days">
    {plan.days.map((d,i)=><button key={d.id} className={d.id===day.id?primary:secondary} aria-pressed={d.id===day.id} onClick={()=>{setDayId(d.id);setSelected(null);setUndo([]);}}>{dayName(d,i)}</button>)}
    <button className={secondary} disabled={plan.days.length>=14} onClick={()=>{const id=makeId();update({...plan,days:[...plan.days,defaultDay(id)]});setDayId(id);}}>+ Add day</button>
   </div>
   <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-8">
    <Label title="Date"><input className={field} type="date" value={day.date} onChange={e=>updateDay({date:e.target.value})}/></Label>
    <Label title="First slot"><input type="time" className={field} value={day.start} onChange={e=>updateDay({start:e.target.value})}/></Label>
    <Label title="Court closing"><input type="time" className={field} value={day.end} onChange={e=>updateDay({end:e.target.value})}/></Label>
    {([["Courts","courts",1,32],["Minutes / match","minutes",5,120],["Rest slots","rest",0,6],["Min. games","guarantee",0,20],["Max extra demand","maxOverbook",0,2]] as const).map(([title,key,min,max])=><Label key={key} title={title}><input type="number" className={field} min={min} max={max} value={day[key]} onChange={e=>updateDay({[key]:Number(e.target.value)})}/></Label>)}
   </div>
   {plan.days.length>1&&<button className="mt-3 text-sm font-semibold text-rose-300 disabled:opacity-40" disabled={divisions.length>0} onClick={()=>{update({...plan,days:plan.days.filter(d=>d.id!==day.id)});setDayId(plan.days.find(d=>d.id!==day.id)!.id);}}>Remove empty day</button>}
  </section>
  <section className={panel}>
   <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
    <div><h2 className="text-lg font-bold">Divisions</h2><p className="text-xs text-pbk-muted">All categories on the same day share the same courts. Waitlisted entries are excluded.</p></div>
    <div className="flex gap-2"><Label title="Category filter"><select className={field} value={filter} onChange={e=>setFilter(e.target.value as Category|"all")}><option value="all">All categories</option>{categories.map(c=><option key={c} value={c}>{categoryLabels[c]}</option>)}</select></Label><button className={primary+" self-end"} disabled={plan.divisions.length>=80} onClick={()=>update({...plan,divisions:[...plan.divisions,{...defaultDivision(makeId(),day.id),category:filter==="all"?"gender_doubles":filter}]})}>+ Add division</button></div>
   </div>
   <div className="overflow-x-auto"><table className="w-full min-w-[1130px] text-left text-xs">
    <thead className="text-pbk-muted"><tr>{["Division","Category","Day","Entered","WL","Pools","RR laps","Playoff","Advance","Bronze","Fixed start",""].map((h,i)=><th key={i} className="px-1.5 py-2">{h}</th>)}</tr></thead>
    <tbody>{divisions.filter(d=>filter==="all"||d.category===filter).map(d=><tr key={d.id} className="border-t border-pbk-line">
     <td className="min-w-44 p-1.5"><input aria-label="Division name" className={field+" w-full"} value={d.name} maxLength={160} onChange={e=>updateDivision(d.id,{name:e.target.value})}/></td>
     <td className="p-1.5"><select aria-label={d.name+" category"} className={field} value={d.category} onChange={e=>updateDivision(d.id,{category:e.target.value as Category})}>{categories.map(c=><option key={c} value={c}>{categoryLabels[c]}</option>)}</select></td>
     <td className="p-1.5"><select aria-label={d.name+" day"} className={field} value={d.dayId} onChange={e=>updateDivision(d.id,{dayId:e.target.value,fixedStart:""})}>{plan.days.map((v,i)=><option key={v.id} value={v.id}>{dayName(v,i)}</option>)}</select></td>
     {(["teams","waitlist","pools","cycles"] as const).map(key=><td className="p-1.5" key={key}><input aria-label={d.name+" "+key} className={field+" w-[66px]"} type="number" min={key==="waitlist"?0:1} max={key==="teams"?64:key==="waitlist"?200:key==="pools"?d.teams:4} value={d[key]} onChange={e=>{const value=Number(e.target.value);updateDivision(d.id,key==="teams"?{teams:value,pools:Math.min(d.pools,value),advance:Math.min(d.advance,value)}:{[key]:value});}}/></td>)}
     <td className="p-1.5"><select aria-label={d.name+" playoff"} className={field} value={d.playoff} onChange={e=>updateDivision(d.id,{playoff:e.target.value as Division["playoff"],advance:e.target.value==="none"?0:d.advance<2?Math.min(d.teams,4):d.advance})}><option value="none">None</option><option value="single">Single elim.</option><option value="double">Double elim.</option></select></td>
     <td className="p-1.5"><input aria-label={d.name+" advancing"} type="number" min={2} max={d.teams} className={field+" w-[64px]"} disabled={d.playoff==="none"} value={d.advance} onChange={e=>updateDivision(d.id,{advance:Number(e.target.value)})}/></td>
     <td className="p-1.5 text-center"><input aria-label={d.name+" bronze"} type="checkbox" checked={d.playoff==="single"&&d.bronze&&d.advance>=4} disabled={d.playoff!=="single"||d.advance<4} onChange={e=>updateDivision(d.id,{bronze:e.target.checked})}/></td>
     <td className="p-1.5"><input aria-label={d.name+" optional fixed start"} type="time" className={field} value={d.fixedStart} onChange={e=>updateDivision(d.id,{fixedStart:e.target.value})}/></td>
     <td className="p-1.5"><button aria-label={"Remove "+d.name} className="text-rose-300" onClick={()=>update({...plan,divisions:plan.divisions.filter(v=>v.id!==d.id)})}>Remove</button></td>
    </tr>)}</tbody>
   </table>{!divisions.length&&<p className="py-8 text-center text-sm text-pbk-muted">Add a division to start planning this day.</p>}</div>
   {errors.length>0&&<ul className="my-3 list-disc pl-5 text-sm text-rose-300">{errors.map(e=><li key={e}>{e}</li>)}</ul>}
   <div className="mt-4 flex flex-wrap gap-2"><button className={primary} disabled={!!errors.length||!divisions.length} onClick={()=>generate(false)}>Generate day</button><button className={secondary} disabled={!!errors.length||!plan.divisions.length} onClick={()=>generate(true)}>Generate all days</button><button className={secondary} disabled={!!errors.length} onClick={save}>Save local draft</button><button className={secondary} disabled={!!errors.length} onClick={()=>fileDownload(basename(plan.name)+"_draft.json",JSON.stringify(draft,null,2),"application/json")}>Export JSON</button></div>
   {notice&&<p role="status" className="mt-3 text-sm text-emerald-300">{notice}</p>}{error&&<p role="alert" className="mt-3 text-sm text-rose-300">{error}</p>}
  </section>
  <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
    {([["Entered / waitlist",divisions.reduce((n,d)=>n+d.teams,0)+" / "+divisions.reduce((n,d)=>n+d.waitlist,0)],["Games reserved",schedule?`${schedule.placements.length} / ${total}`:"—"],["Estimated finish",schedule?(complete?finish:"Incomplete"):"—"],["Occupancy",schedule?`${occupancy}%`:"—"]] as const).map(([label,value])=><div className={panel} key={label}><p className="text-xs font-semibold text-pbk-muted">{label}</p><p className="mt-2 text-2xl font-bold tabular-nums">{value}</p></div>)}
  </section>
  {!!schedule?.warnings.length&&<section className="rounded-xl border border-amber-600 bg-amber-950/50 p-4"><h2 className="font-bold text-amber-300">Review before finalizing</h2><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-100">{schedule.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul></section>}
  <section className={panel}>
   <h2 className="mb-3 text-lg font-bold">Division breakdown</h2>
   {schedule?<div className="overflow-x-auto"><table className="w-full min-w-[780px] text-left text-sm"><thead className="text-xs text-pbk-muted"><tr>{["Division","Pools","RR games","Playoff games","Guaranteed","Start","Finish","Reserved"].map(h=><th className="p-2" key={h}>{h}</th>)}</tr></thead><tbody>{[...schedule.summaries].sort((a,b)=>(a.first??999)-(b.first??999)).map(s=><tr className="border-t border-pbk-line" key={s.division.id}><td className="p-2 font-semibold">{s.division.name}</td><td className="p-2">{s.poolSizes.join(" / ")}</td><td className="p-2">{s.rrGames}</td><td className="p-2">{s.playoffGames}{s.division.playoff==="double"?"*":""}</td><td className={"p-2 "+(s.guaranteed<day.guarantee?"text-amber-300":"")}>{s.guaranteed}</td><td className="p-2">{s.first===null?"—":timeLabel(day,s.first)}</td><td className="p-2">{s.last===null?"—":timeLabel(day,s.last+1)}</td><td className="p-2">{s.allocated}/{s.total}</td></tr>)}</tbody></table></div>:<p className="text-sm text-pbk-muted">Generate the selected day to view start times and court reservations.</p>}
   <p className="mt-3 text-xs text-pbk-muted">*Double-elimination reservations include an optional final reset. These are capacity reservations, not seeded brackets; individual-player conflicts are not checked.</p>
  </section>
  <section className={panel}>
   <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-bold">Court schedule</h2><p className="text-xs text-pbk-muted">{dayName(day,plan.days.indexOf(day))} · {day.courts} courts · {day.minutes}-minute slots</p></div>
    <div className="flex flex-wrap gap-2"><button className={secondary} disabled={!undo.length} onClick={undoMove}>Undo move</button><button className={secondary} disabled={!schedule||schedule.rows>=slotCount(day)} onClick={()=>schedule&&setDraft({...draft,schedules:schedules.map(s=>s.dayId===day.id?{...s,rows:s.rows+1}:s)})}>+ Add slot</button><button className={secondary} disabled={!schedules.length} onClick={exportCsv}>Export CSV (all generated days)</button><button className={primary} disabled={!schedules.length} onClick={()=>void exportPdf()}>Download PDF</button></div>
   </div>
   {schedule&&<><div className="my-3 flex flex-wrap gap-2">{divisions.map(d=><span className="rounded px-2 py-1 text-xs font-semibold text-white" style={{backgroundColor:color.get(d.id)}} key={d.id}>{d.name}</span>)}</div>
    <p className="mb-3 text-xs text-pbk-muted">{selected?"Select an empty physical court and time to move the reservation.":"Select a reservation, then an empty court to move it. Round order and full opening rounds are enforced."}</p>
    {!!extra&&<p className="mb-3 rounded bg-amber-950 p-3 text-sm text-amber-200">{extra} reservations have no physical court. Resolve these before play.</p>}
    <div className="overflow-x-auto"><table className="w-full border-collapse text-xs" style={{minWidth:90+width*96}}><thead><tr><th className="sticky left-0 z-10 bg-pbk-panel p-2 text-left">Time</th>{Array.from({length:width},(_,c)=><th key={c} className={"border border-pbk-line p-2 "+(c>=day.courts?"text-amber-300":"")}>{c<day.courts?`Court ${c+1}`:`Extra demand ${c-day.courts+1}`}</th>)}</tr></thead><tbody>
     {Array.from({length:schedule.rows},(_,slot)=><tr key={slot}><th className="sticky left-0 z-10 whitespace-nowrap border border-pbk-line bg-pbk-panel p-2 text-left">{timeLabel(day,slot)}</th>{Array.from({length:width},(_,court)=>{const g=cells.get(`${slot}:${court}`);return <td key={court} className="h-[65px] border border-pbk-line p-0.5"><button aria-label={g?`${name.get(g.divisionId)} ${g.label}, ${timeLabel(day,slot)}, ${court<day.courts?"court "+(court+1):"extra demand"}`:`Empty ${timeLabel(day,slot)} court ${court+1}`} disabled={!g&&(!selected||court>=day.courts)} onClick={()=>cell(slot,court,g?.id)} className={`h-full min-h-[60px] w-full rounded p-1 text-center text-[11px] leading-tight ${g?"text-white":"text-pbk-muted"} ${g?.id===selected?"ring-2 ring-pbk-gold":""} ${court>=day.courts?"border-2 border-amber-400":""}`} style={g?{backgroundColor:color.get(g.divisionId)}:undefined}>{g?<><span className="block font-bold">{name.get(g.divisionId)}</span><span>{g.label}</span></>:"—"}</button></td>;})}</tr>)}
    </tbody></table></div>
   </>}
   {!schedule&&<div className="mt-4 rounded border border-pbk-line p-8 text-center text-sm text-pbk-muted">No current schedule for this day. Generate after changing division or day settings.</div>}
  </section>
  <p className="text-xs text-pbk-muted">Private planning workspace. Local drafts are not shared across devices, and exporting or generating reservations does not publish start times or change registrations.</p>
 </div>;
}
