"use client";

import { useRef, useState } from "react";
import { giftAccountantReportData } from "./actions";
import {
  giftAccountantCsv,giftAccountantFilename,giftAccountantPdfReport,validGiftAccountantPeriod,
  type GiftAccountantPeriod,
} from "@/lib/data/gift-accountant-report";

const secondary="rounded-lg border border-[#50637c] px-4 py-2.5 font-semibold text-white hover:bg-[#25354c] disabled:opacity-60";
const field="w-full rounded-lg border border-[#50637c] bg-[#0f1726] px-3 py-2.5 text-white";

function downloadFile(blob:Blob,name:string){
  const url=URL.createObjectURL(blob);
  const anchor=document.createElement("a");
  anchor.href=url;anchor.download=name;document.body.appendChild(anchor);
  anchor.click();anchor.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),60000);
}

export function GiftAccountantReports({onClose}:{onClose:()=>void}){
  const [period,setPeriod]=useState<GiftAccountantPeriod>({from:"",to:""});
  const [busy,setBusy]=useState<"summary"|"detail"|"register"|null>(null);
  const [message,setMessage]=useState("");
  const running=useRef(false);
  const valid=validGiftAccountantPeriod(period);
  async function exportReport(variant:"summary"|"detail"|"register"){
    if(running.current||!valid)return;
    running.current=true;setBusy(variant);setMessage("");
    try{
      const data=await giftAccountantReportData();
      if("error" in data){setMessage(data.error);return;}
      if(variant==="register"){
        downloadFile(new Blob([giftAccountantCsv(data,period)],{type:"text/csv;charset=utf-8"}),giftAccountantFilename(data,period,"register")+".csv");
      }else{
        const [{buildSessionPdf},logo]=await Promise.all([
          import("@/lib/data/session-report-pdf"),
          fetch("/pbk-logo.png").then(response=>response.ok?response.arrayBuffer():undefined).catch(()=>undefined),
        ]);
        const pdf=await buildSessionPdf(giftAccountantPdfReport(data,period,variant==="detail"),logo);
        downloadFile(new Blob([pdf],{type:"application/pdf"}),giftAccountantFilename(data,period,variant)+".pdf");
      }
      setMessage("Report generated. Check your downloads.");
    }catch{setMessage("Unable to generate the report. Please try again.");}
    finally{running.current=false;setBusy(null);}
  }
  return <section aria-label="Accountant reports" className="rounded-2xl border border-[#33465d] bg-[#152237] p-5 sm:p-6 space-y-4">
    <div className="flex flex-wrap justify-between items-center gap-2">
      <h2 className="text-lg font-bold">Accountant Reports</h2>
      <button type="button" className={secondary} onClick={onClose}>Close</button>
    </div>
    <p className="text-sm text-[#b4c5db]">Downloads include a current reconciliation of all certificates. Choose an optional date range for dated issues and redemptions; unknown dates remain separate.</p>
    <fieldset disabled={!!busy} className="grid gap-3 sm:grid-cols-2">
      <label>Activity from (optional)<input type="date" className={field} value={period.from} onChange={e=>setPeriod(p=>({...p,from:e.target.value}))}/></label>
      <label>Activity through (optional)<input type="date" className={field} value={period.to} onChange={e=>setPeriod(p=>({...p,to:e.target.value}))}/></label>
    </fieldset>
    {!valid&&<p role="alert" className="text-red-200">Choose a valid date range. The through date cannot be before the from date.</p>}
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="space-y-1"><button type="button" className={secondary+" w-full"} disabled={!!busy||!valid} onClick={()=>void exportReport("summary")}>{busy==="summary"?"Generating…":"Download Summary PDF"}</button><p className="text-xs text-[#b4c5db]">Reconciliation, dated activity and exceptions.</p></div>
      <div className="space-y-1"><button type="button" className={secondary+" w-full"} disabled={!!busy||!valid} onClick={()=>void exportReport("detail")}>{busy==="detail"?"Generating…":"Download Detailed PDF"}</button><p className="text-xs text-[#b4c5db]">Summary plus itemized certificate records.</p></div>
      <div className="space-y-1"><button type="button" className={secondary+" w-full"} disabled={!!busy||!valid} onClick={()=>void exportReport("register")}>{busy==="register"?"Generating…":"Download Register CSV"}</button><p className="text-xs text-[#b4c5db]">Spreadsheet with values, dates, references and review status.</p></div>
    </div>
    <p className="text-xs text-[#b4c5db]">Recorded value is not verified cash revenue. A date range does not reconstruct past liability.</p>
    {message&&<p role="status" className="text-sm">{message}</p>}
  </section>;
}
