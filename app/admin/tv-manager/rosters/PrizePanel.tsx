"use client";

import { useCallback, useEffect, useState } from "react";
import { calculatePrizes, defaultPrizeBudget, parseMoney, validPrizeBudget, type PrizeBudget } from "@/lib/data/event-prizes";
import { roomStandings, type RoomState } from "@/lib/data/event-room";

const panel="rounded-2xl border border-zinc-800 bg-zinc-900 p-5";
const field="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-3 text-lg text-white";
const primary="rounded-lg bg-yellow-400 px-4 py-2 font-bold text-black disabled:opacity-40";
const usd=(c:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(c/100);
type Saved={budget:PrizeBudget|null;revision:number};

function Podium({budget,room}: {budget:PrizeBudget;room:RoomState|null}) {
  const calc=calculatePrizes(budget);
  const standings=room?.finalized?roomStandings(room):[];
  const order=[1,0,2];
  const colors=["border-yellow-500 bg-yellow-950/30","border-zinc-400 bg-zinc-800/50","border-orange-500 bg-orange-950/25"];
  const labels=["1st Place","2nd Place","3rd Place"];
  return <section className="space-y-4">
    <div className="flex items-center justify-between flex-wrap gap-2"><h2 className="text-xl font-bold">Prize Podium</h2><div className="text-right"><p className="text-xs text-zinc-400">Total cash prizes</p><p className="text-2xl font-black text-yellow-400">{usd(calc.totalPrizeValue)}</p></div></div>
    <div className="grid sm:grid-cols-3 gap-3 items-end">
      {order.map(i=>{
        const p=calc.podium[i],winners=standings.filter(t=>t.rank===p.place);
        const winner=room?.finalized?(winners.length===1?winners[0].name:"Tie / placement not resolved"):"To be determined";
        return <article key={p.place} className={`rounded-2xl border-2 p-5 text-center space-y-3 ${colors[i]} ${i===0?"sm:py-10":"sm:py-6"} ${i===0?"order-first sm:order-none":""}`}>
          <p className="uppercase tracking-wider text-sm font-bold">{labels[i]}</p>
          <p className="font-semibold text-lg">{winner}</p>
          <p className="text-3xl md:text-4xl font-black">{usd(p.cashCents)}</p>
          <p className="text-xs text-zinc-400">{p.percent}% of prize pool · per team</p>
        </article>;
      })}
    </div>
    <p className="text-xs text-zinc-400">Prize amounts are per team. Tied or unresolved places remain pending rather than assigning prizes arbitrarily.</p>
  </section>;
}

export default function PrizePanel({eventId,eventName,eventDate,room,editable=false,live=false}: {eventId:string;eventName:string;eventDate?:string|null;room:RoomState|null;editable?:boolean;live?:boolean}) {
  const [saved,setSaved]=useState<Saved|null>(null);
  const [cash,setCash]=useState("0.00"),[credits,setCredits]=useState("0.00");
  const [split,setSplit]=useState(["50","30","20"]);
  const [error,setError]=useState(""),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
  const [exporting,setExporting]=useState(false);
  const load=useCallback(async(signal?:AbortSignal)=>{
    try{
      const res=await fetch("/api/roster-events?prizes="+encodeURIComponent(eventId),{cache:"no-store",signal});
      const data=await res.json();
      if(!res.ok)throw new Error(data.error??"Unable to load prizes.");
      if(signal?.aborted)return;
      setSaved(data);
      const b=data.budget??defaultPrizeBudget;
      setCash((b.cashCents/100).toFixed(2));setCredits((b.creditCents/100).toFixed(2));setSplit(b.split.map(String));setError("");
    }catch(e){if(!signal?.aborted)setError(e instanceof Error?e.message:"Unable to load prizes.");}
  },[eventId]);
  useEffect(()=>{
    const controller=new AbortController();void load(controller.signal);
    const timer=live?window.setInterval(()=>void load(controller.signal),5000):undefined;
    return()=>{controller.abort();if(timer!==undefined)window.clearInterval(timer);};
  },[load,live]);
  const draft:PrizeBudget={cashCents:parseMoney(cash)??-1,creditCents:parseMoney(credits)??-1,split:split.map(x=>x.trim()===""?-1:Number(x)) as PrizeBudget["split"]};
  const valid=validPrizeBudget(draft),calc=valid?calculatePrizes(draft):null;
  const dirty=!!saved&&(!saved.budget || saved.budget.cashCents!==draft.cashCents || saved.budget.creditCents!==draft.creditCents || saved.budget.split.some((p,i)=>p!==draft.split[i]));
  async function save(){
    if(!saved||!valid||busy)return;
    setBusy(true);setError("");setMessage("");
    try{
      const response=await fetch("/api/roster-events",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:eventId,prize_budget:draft,prize_revision:saved.revision})});
      const data=await response.json();if(!response.ok)throw new Error(data.error??"Unable to save prizes.");
      setSaved(data);setMessage("Prize budget saved.");
    }catch(e){setError(e instanceof Error?e.message:"Unable to save prizes.");}finally{setBusy(false);}
  }
  async function exportReport(){
    if(!saved?.budget||dirty||exporting||!editable)return;
    setExporting(true);setError("");
    try{
      const {buildRevenuePdf}=await import("@/lib/data/event-revenue-pdf");
      const bytes=await buildRevenuePdf({eventName,eventDate,budget:saved.budget,room});
      const blob=new Blob([new Uint8Array(bytes).buffer],{type:"application/pdf"});
      const url=URL.createObjectURL(blob);
      const a=document.createElement("a");
      a.href=url;a.download=(eventName.replace(/[^a-zA-Z0-9_-]+/g,"_").replace(/^_+|_+$/g,"")||"Money_Ball")+"_Revenue_Report.pdf";
      document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(e){setError(e instanceof Error?e.message:"Unable to create revenue report.");}finally{setExporting(false);}
  }
  if(!saved)return <section className={panel}>{error?<p role="alert" className="text-red-300">{error}</p>:<p>Loading prize budget…</p>}</section>;
  if(!editable)return <section className={panel}>{error&&<p role="alert" className="text-red-300">{error}</p>}{saved.budget?<Podium budget={saved.budget} room={room}/>:<p className="text-zinc-400">Prize budget has not been configured.</p>}</section>;
  return <div className="space-y-5">
    <form className={panel+" space-y-5"} onSubmit={e=>{e.preventDefault();void save();}}>
      <div><h2 className="text-xl font-bold text-yellow-400">Prize Budget</h2><p className="text-sm text-zinc-400">Enter cash and credits received. Credits are tracked for the ownership revenue report only and never included in prizes.</p></div>
      <div className="grid sm:grid-cols-2 gap-4">
        <label className="text-sm font-semibold">Total cash ($)<input className={field+" mt-1"} inputMode="decimal" value={cash} onChange={e=>setCash(e.target.value)} disabled={busy}/></label>
        <label className="text-sm font-semibold">Credits received ($)<input className={field+" mt-1"} inputMode="decimal" value={credits} onChange={e=>setCredits(e.target.value)} disabled={busy}/></label>
      </div>
      {calc&&<div className="rounded-xl border border-zinc-700 p-4"><div className="flex items-center justify-between"><span>Total reported revenue (cash + credits)</span><strong className="text-2xl text-yellow-400">{usd(calc.grossValue)}</strong></div>
        <dl className="mt-4 space-y-2 text-sm">
          {([["Cash entered",draft.cashCents],["Royalties · 10% of cash",-calc.royalties],["Medals · 10% of cash",-calc.medals],["Cash after deductions",calc.cashRemaining],["Cash prize pool · 40% of remaining cash",calc.cashPool],["Credits received · revenue only",calc.creditRevenue],["Cash retained after prizes",calc.retainedCash],["Remaining reported value (cash + credits)",calc.remainingReportedValue]] as [string,number][]).map(([label,value])=><div key={label} className="flex justify-between gap-3"><dt className="text-zinc-300">{label}</dt><dd className="font-semibold tabular-nums">{usd(value)}</dd></div>)}
        </dl><div className="border-t border-zinc-700 mt-4 pt-3 flex justify-between font-bold"><span>Total cash prizes</span><span className="text-yellow-400 text-xl">{usd(calc.totalPrizeValue)}</span></div>
      </div>}
      <div><h3 className="font-bold">Prize split</h3><p className="text-xs text-zinc-400 mb-2">Percentages divide the cash prize pool only. Total must be 100%.</p><div className="grid grid-cols-3 gap-3">
        {split.map((value,i)=><label className="text-sm" key={i}>{["1st place","2nd place","3rd place"][i]} (%)<input className={field+" mt-1"} type="number" min={0} max={100} step={1} value={value} onChange={e=>setSplit(old=>old.map((p,j)=>j===i?e.target.value:p))} disabled={busy}/></label>)}
      </div><p className="mt-2 text-sm">Total: {split.reduce((a,b)=>a+(Number(b)||0),0)}%</p></div>
      {!valid&&<p role="alert" className="text-amber-300">Enter nonnegative dollar amounts (up to two decimals) and whole-number percentages totaling 100%.</p>}
      {error&&<p role="alert" className="text-red-300">{error}</p>}{message&&<p role="status" className="text-green-300">{message}</p>}
      <div className="flex flex-wrap gap-3 items-center"><button className={primary} type="submit" disabled={!valid||busy||!dirty}>{busy?"Saving…":"Save Prize Budget"}</button><button className="rounded-lg border border-zinc-700 px-4 py-2 text-sm" type="button" onClick={()=>{setMessage("");void load();}} disabled={busy}>Reload saved budget</button><button className="rounded-lg border border-yellow-500 px-4 py-2 text-sm font-semibold text-yellow-400 disabled:opacity-40" type="button" onClick={()=>void exportReport()} disabled={dirty||!saved.budget||busy||exporting}>{exporting?"Creating PDF…":"Download Ownership Revenue PDF"}</button>{dirty&&<span className="text-xs text-zinc-400">Save changes before exporting · preview updates below</span>}</div>
    </form>
    {valid&&<section className={panel}><Podium budget={draft} room={room}/></section>}
  </div>;
}

