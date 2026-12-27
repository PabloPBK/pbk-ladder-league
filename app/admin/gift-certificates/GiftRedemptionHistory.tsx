"use client";

import { useRef, useState, type FormEvent } from "react";
import { certificateDate, certificateValue, giftRedeemedValue, type GiftLookupRecord } from "@/lib/data/gift-certificates";
import { saveGiftRedemptionHistory, saveGiftRegisterDetails } from "./actions";

const field = "w-full rounded-lg border border-[#50637c] bg-[#0f1726] px-3 py-2.5 text-white";
const secondary = "rounded-lg border border-[#50637c] px-4 py-2.5 font-semibold text-white hover:bg-[#25354c] disabled:opacity-60";

export function GiftRedemptionDetails({ record }: { record: GiftLookupRecord }) {
  if (record.verification_status !== "redeemed" && !record.historical_register) return null;
  const source=record.historical_register;
  const redeemed=record.verification_status==="redeemed";
  const redeemedValue=giftRedeemedValue(record);
  const recorded = record.redemption_state === "completed";
  const date = recorded
    ? record.redemption_date && new Date(record.redemption_date).toLocaleString("en-US",{timeZone:"America/Los_Angeles"})
    : record.historical_redemption_date && certificateDate(record.historical_redemption_date+"T20:00:00Z");
  const entries: [string,string|null|undefined][] = [
    ["Redemption date",date],
    [recorded ? "Named recipient" : "Redeemed by (customer)",recorded ? record.recipient : record.historical_redemption_customer],
    ["Processed by (employee)",recorded ? record.redemption_employee : record.historical_redemption_employee],
    ["Redeemed value",redeemedValue===null?"Not recorded":certificateValue(redeemedValue)],
    ...(source ? [["Original register value",source.recorded_redeemed_cents===null?"Not recorded":certificateValue(source.recorded_redeemed_cents)],["Recorded promotional credit",source.recorded_credit_cents===null?"Not recorded separately":certificateValue(source.recorded_credit_cents)]] as [string,string][]:[]),
    ["Receiving PodPlay account",recorded ? record.podplay_account : record.historical_redemption_account],
    ["PodPlay transaction reference",recorded ? record.transaction_reference : record.historical_redemption_reference],
    ["Redemption notes",recorded ? record.redemption_notes : record.historical_redemption_notes],
  ];
  return <section className="rounded-lg border border-[#50637c] p-3 space-y-2" aria-label="Redemption details">
    <p className="font-semibold text-green-200">{redeemed?"Redeemed — not available for another redemption":"Original register shows redeemed — management review required; do not redeem"}</p>
    <p className="text-sm text-[#b4c5db]">{recorded ? "Full transfer confirmed by staff." : "Historical redemption. Details are optional and may be unknown."}</p>
    {source&&<p className="text-sm text-[#b4c5db]">Source: {source.source}. {source.source_entry&&<>Register entry: {source.source_entry}. </>}{source.source_date&&<>Date as written: {source.source_date}. </>}{source.source_notes}</p>}
    <dl className="grid gap-2 text-sm sm:grid-cols-2">
      {entries.map(([label,value])=><div key={label}><dt className="text-[#b4c5db]">{label}</dt><dd className="break-words">{value||"Not recorded"}</dd></div>)}
    </dl>
  </section>;
}

export function GiftRedemptionHistoryEditor({ record, onSaved }: {record:GiftLookupRecord;onSaved:()=>void}) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const inFlight=useRef(false);
  const alreadyRedeemed=record.verification_status==="redeemed";
  const canRecordPrior=record.kind==="historical" && (record.verification_status==="open"||record.verification_status==="pending");
  const source=record.historical_register;
  const canConfirmRegister=!!source&&record.kind==="historical"&&["pending","open"].includes(record.verification_status);
  if (record.redemption_state || (source ? (!alreadyRedeemed&&!canConfirmRegister) : (record.needs_review||record.amount_cents<=0||(!alreadyRedeemed&&!canRecordPrior))) ) return null;
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(inFlight.current)return;
    inFlight.current=true;setBusy(true);setError("");
    try{
      const form=new FormData(event.currentTarget);
      const result=source?await saveGiftRegisterDetails(source.reference,source.version,form):record.kind!=="archive"?await saveGiftRedemptionHistory(record.kind,record.certificate_number,record.verification_version,record.historical_redemption_version??0,form):{error:"Historical record unavailable."};
      if("error" in result)setError(result.error);
      else onSaved();
    }catch{setError("The save was interrupted. Search again to check the record.");}
    finally{inFlight.current=false;setBusy(false);}
  }
  return <details>
    <summary className="cursor-pointer font-semibold text-pbk-gold">{alreadyRedeemed?"Add / edit historical redemption details":source?"Confirm historical register redemption":"Record prior full redemption"}</summary>
    <form className="mt-3 space-y-3" onSubmit={save}>
      <p className="text-sm text-[#b4c5db]">{alreadyRedeemed?"Enter any known details. Leave unknown fields blank.":source?"Confirm the original register before correcting this certificate. This does not apply new club credit.":"Use only when the entire certificate value was previously transferred to PodPlay. This does not apply new club credit."}</p>
      <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
        {source&&<label>Redeemed value (optional)<input className={field} type="number" min="0.01" step="0.01" name="redeemedValue" defaultValue={source.redeemed_value_cents===null?"":(source.redeemed_value_cents/100).toFixed(2)}/></label>}
        <label>Redemption date (optional)<input className={field} type="date" name="redemptionDate" defaultValue={record.historical_redemption_date??""}/></label>
        <label>Redeemed by / customer (optional)<input className={field} name="customer" maxLength={120} defaultValue={record.historical_redemption_customer??""}/></label>
        <label>Processed by / employee (optional)<input className={field} name="employee" maxLength={120} defaultValue={record.historical_redemption_employee??""}/></label>
        <label>Receiving PodPlay account (optional)<input className={field} name="account" maxLength={200} defaultValue={record.historical_redemption_account??""}/></label>
        <label>Transaction reference (optional)<input className={field} name="reference" maxLength={200} defaultValue={record.historical_redemption_reference??""}/></label>
        <label>Notes (optional)<textarea className={field} name="notes" maxLength={2000} defaultValue={record.historical_redemption_notes??""}/></label>
        {!alreadyRedeemed&&<label className="sm:col-span-2 flex gap-2"><input type="checkbox" name="confirmPrior" required/> {source?"I confirmed the original historical redemption record. Do not issue another credit.":<>I verified that the full {certificateValue(record.amount_cents)} was already transferred to the customer in PodPlay. Do not issue another credit.</>}</label>}
      </fieldset>
      {error&&<p role="alert" className="text-red-200">{error}</p>}
      <button type="submit" className={secondary} disabled={busy}>{busy?"Saving…":alreadyRedeemed?"Save redemption details":"Record as redeemed"}</button>
    </form>
  </details>;
}
