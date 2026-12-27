import {
  certificateValue, giftRecordedCertificateValue, giftRedeemedValue, isGiftTrainingReceipt,
  type GiftLookupRecord,
} from "./gift-certificates";
import { giftBalanceLabels } from "./gift-sales-report";
import type { SessionReport } from "./session-report";

export type GiftAccountantPeriod = { from: string; to: string };
export type GiftAccountantHistoryValue = {
  certificate_number: number;
  recorded_gift_cents: number;
  recorded_club_credit_cents: number;
};
export type GiftAccountantData = {
  records: GiftLookupRecord[];
  historyValues: GiftAccountantHistoryValue[];
  generatedAt: string;
};

const categories = ["Active / available", "Redeemed", "Pending verification", "Management review", "Voided"] as const;
type Category = typeof categories[number];
type Line = {
  record: GiftLookupRecord;
  reference: string;
  category: Category;
  value: number | null;
  face: number | null;
  originalBase: number | null;
  originalCredit: number | null;
  available: number | null;
  recordedRedemption: number | null;
  confirmedRedemption: number | null;
  saleDate: string | null;
  redemptionDate: string | null;
  issueInPeriod: boolean;
  redemptionInPeriod: boolean;
  reason: string;
};

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
export function validGiftAccountantPeriod(period: GiftAccountantPeriod) {
  return (!period.from || validDate(period.from)) && (!period.to || validDate(period.to))
    && (!period.from || !period.to || period.from <= period.to);
}
function pacificDate(timestamp: string) {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", year:"numeric",month:"2-digit",day:"2-digit" }).formatToParts(date);
  const part = (type: string) => parts.find(p=>p.type===type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function dateOnly(date: string | null | undefined) { return date && validDate(date) ? date : null; }
function inPeriod(date: string | null, period: GiftAccountantPeriod) {
  return !!date && (!period.from || date >= period.from) && (!period.to || date <= period.to);
}
export function giftAccountantPeriodLabel(period: GiftAccountantPeriod) {
  return period.from && period.to ? `${period.from} through ${period.to}`
    : period.from ? `From ${period.from}` : period.to ? `Through ${period.to}` : "All known dates";
}

export function accountantGiftLines(data: GiftAccountantData, period: GiftAccountantPeriod): Line[] {
  if (!validGiftAccountantPeriod(period)) throw new Error("Enter a valid reporting date range.");
  const history = new Map(data.historyValues.map(row=>[row.certificate_number,row]));
  return data.records.filter(row=>!isGiftTrainingReceipt(row.podplay_receipt)).map(record=>{
    const source=record.historical_register;
    const original=record.kind==="historical"?history.get(record.certificate_number):undefined;
    const review=record.needs_review||record.redemption_state==="reserved";
    const category: Category=record.verification_status==="void"?"Voided":review?"Management review":
      record.verification_status==="open"?"Active / available":record.verification_status==="redeemed"?"Redeemed":"Pending verification";
    const value=giftRecordedCertificateValue(record);
    const face=record.kind==="archive"?source?.recorded_base_cents??null:(record.amount_cents>0?record.amount_cents:null);
    const redemptionDate=record.redemption_state==="completed" && record.redemption_date
      ? pacificDate(record.redemption_date) : dateOnly(record.historical_redemption_date);
    const saleDate=dateOnly(record.sale_date);
    const recordedRedemption=record.verification_status==="redeemed"||record.redemption_state==="completed"||source
      ? giftRedeemedValue(record) : null;
    const confirmedRedemption=category==="Redeemed"?recordedRedemption:null;
    const reason=record.redemption_state==="reserved"?"Redemption reserved; confirm PodPlay transfer before releasing or completing."
      : record.needs_review&&source?"Original register and current certificate record conflict."
      : record.needs_review?"Historical value or status requires management review."
      : category==="Pending verification"?"Awaiting verification." : category==="Voided"?"Excluded from non-void totals." : "";
    return {record,reference:source?.reference??String(record.certificate_number),category,value,face,
      originalBase:original?.recorded_gift_cents??source?.recorded_base_cents??null,
      originalCredit:original?.recorded_club_credit_cents??source?.recorded_credit_cents??null,
      available:category==="Active / available"?face:null,recordedRedemption,confirmedRedemption,saleDate,redemptionDate,
      issueInPeriod:category!=="Voided"&&inPeriod(saleDate,period),
      redemptionInPeriod:category==="Redeemed"&&inPeriod(redemptionDate,period),reason};
  }).sort((a,b)=>a.record.certificate_number-b.record.certificate_number);
}
const sum=(lines:Line[],get:(line:Line)=>number|null)=>lines.reduce((total,line)=>total+(get(line)??0),0);
const money=(value:number|null)=>value===null?"Not recorded":certificateValue(value);
const amount=(value:number|null)=>value===null?"":(value/100).toFixed(2);

export function summarizeGiftAccountantReport(data:GiftAccountantData,period:GiftAccountantPeriod){
  const lines=accountantGiftLines(data,period);
  const nonVoid=lines.filter(line=>line.category!=="Voided");
  const redeemed=lines.filter(line=>line.category==="Redeemed");
  const group=categories.map(category=>{
    const rows=lines.filter(line=>line.category===category);
    return {category,count:rows.length,recorded:sum(rows,line=>line.value),unknown:rows.filter(line=>line.value===null).length,
      available:sum(rows,line=>line.available),redeemed:sum(rows,line=>line.confirmedRedemption),
      unknownRedeemed:rows.filter(line=>category==="Redeemed"&&line.confirmedRedemption===null).length};
  });
  const issues=lines.filter(line=>line.issueInPeriod),redemptions=lines.filter(line=>line.redemptionInPeriod);
  const receiptLinked=issues.filter(line=>!!line.record.podplay_receipt);
  const undatedIssues=nonVoid.filter(line=>!line.saleDate),undatedRedemptions=redeemed.filter(line=>!line.redemptionDate);
  return {lines,group,nonVoidCount:nonVoid.length,nonVoidValue:sum(nonVoid,line=>line.value),
    unknownValueCount:nonVoid.filter(line=>line.value===null).length,
    available:sum(lines,line=>line.available),redeemed:sum(redeemed,line=>line.confirmedRedemption),
    issues: {count:issues.length,value:sum(issues,line=>line.value),unknown:issues.filter(l=>l.value===null).length},
    receiptLinked:{count:receiptLinked.length,value:sum(receiptLinked,line=>line.value)},
    redemptions:{count:redemptions.length,value:sum(redemptions,line=>line.confirmedRedemption),unknown:redemptions.filter(l=>l.confirmedRedemption===null).length},
    undatedIssues:{count:undatedIssues.length,value:sum(undatedIssues,line=>line.value),unknown:undatedIssues.filter(l=>l.value===null).length},
    undatedRedemptions:{count:undatedRedemptions.length,value:sum(undatedRedemptions,line=>line.confirmedRedemption),unknown:undatedRedemptions.filter(l=>l.confirmedRedemption===null).length},
  };
}

export function giftAccountantFilename(data:GiftAccountantData,period:GiftAccountantPeriod,variant:"summary"|"detail"|"register"){
  const date=pacificDate(data.generatedAt)??"undated";
  const window=period.from||period.to?`-${period.from||"start"}-to-${period.to||"end"}`:"";
  return `Lynnwood-gift-certificate-accountant-${variant}-${date}${window}`;
}

export function giftAccountantPdfReport(data:GiftAccountantData,period:GiftAccountantPeriod,detail=false):SessionReport{
  const totals=summarizeGiftAccountantReport(data,period),snapshot=pacificDate(data.generatedAt)??"Unknown";
  const exceptions=totals.lines.filter(line=>line.category==="Management review"||line.category==="Pending verification");
  const sections:SessionReport["sections"]=[
    {title:"Gift certificate reconciliation",headers:["Report","Value"],rows:[
      ["Facility","PK Lynnwood LLC / Pickleball Kingdom Lynnwood"],
      ["Current snapshot date (Pacific)",snapshot],["Activity period",giftAccountantPeriodLabel(period)],
      ["Total non-void certificates",totals.nonVoidCount],["Total recorded certificate value",certificateValue(totals.nonVoidValue)],
      ["Unknown recorded values (non-void)",totals.unknownValueCount],
    ],notes:["This is a current register snapshot, not a reconstruction of balances at a prior month-end. Recorded values include historical donations and promotional credits and are not verified cash receipts or a reconciled general-ledger liability."]},
    {title:"Current status reconciliation",headers:["Status","Count","Recorded value","Unknown values","Available","Confirmed redeemed"],
      columnWidths:[.27,.09,.18,.12,.17,.17],rows:totals.group.map(g=>[g.category,g.count,certificateValue(g.recorded),g.unknown,
        g.category==="Active / available"?certificateValue(g.available):"—",g.category==="Redeemed"?certificateValue(g.redeemed):"—"]),
      notes:["Status groups are mutually exclusive. Voids are excluded from the non-void total. Reserved or disputed certificates are held for review, not counted as available or confirmed redeemed.",
        ...totals.group.filter(g=>g.unknownRedeemed>0).map(g=>`${g.unknownRedeemed} confirmed redemptions have no recorded redeemed value; omitted from the monetary total.`),
        ...(!detail&&exceptions.length?[exceptions.length<=10?`Review / verification references: ${exceptions.map(l=>"#"+l.reference).join(", ")}.`:`${exceptions.length} review / verification records are itemized in the detailed report.`]:[])]},
    {title:"Dated activity for selected period",headers:["Activity","Count","Recorded value","Unknown values"],columnWidths:[.49,.12,.24,.15],
      rows:[
        ["Certificate issues (known sale date)",totals.issues.count,certificateValue(totals.issues.value),totals.issues.unknown],
        ["Of these: PodPlay receipt recorded",totals.receiptLinked.count,certificateValue(totals.receiptLinked.value),"—"],
        ["Confirmed redemptions (known date)",totals.redemptions.count,certificateValue(totals.redemptions.value),totals.redemptions.unknown],
        ["Excluded: no sale date, all history",totals.undatedIssues.count,certificateValue(totals.undatedIssues.value),totals.undatedIssues.unknown],
        ["Excluded: no confirmed redemption date, all history",totals.undatedRedemptions.count,certificateValue(totals.undatedRedemptions.value),totals.undatedRedemptions.unknown],
      ],notes:["Date filters apply only to dated issuance and redemption activity. Unknown or ambiguous dates are not assigned to an accounting period; the receipt-linked value is not proof of payment. Club-credit transfers are redemptions, not additional sales."]},
  ];
  if(detail&&exceptions.length)sections.push({title:"Management exceptions",headers:["Certificate","Current status","Recorded value","Original register / review"],
    columnWidths:[.13,.21,.17,.49],rows:exceptions.map(line=>[line.reference,giftBalanceLabels[line.record.verification_status],money(line.value),
      [line.reason,line.record.historical_register?.source_notes].filter(Boolean).join(" ")])});
  if(detail){
    const activityIssues=totals.lines.filter(line=>line.issueInPeriod);
    const activityRedemptions=totals.lines.filter(line=>line.redemptionInPeriod);
    if(activityIssues.length)sections.push({title:"Dated issues — selected period",headers:["Certificate","Sale date","Purchaser / org.","Recorded value","PodPlay receipt"],
      columnWidths:[.15,.18,.25,.19,.23],rows:activityIssues.map(line=>[line.reference,line.saleDate,
        line.record.purchaser??line.record.organization??"Not recorded",money(line.value),line.record.podplay_receipt??"Not recorded"])});
    if(activityRedemptions.length)sections.push({title:"Dated confirmed redemptions — selected period",headers:["Certificate","Redemption date","Redeemed value","Transaction reference"],
      columnWidths:[.18,.25,.23,.34],rows:activityRedemptions.map(line=>[line.reference,line.redemptionDate,money(line.confirmedRedemption),
        (line.record.redemption_state==="completed"?line.record.transaction_reference:line.record.historical_redemption_reference)??"Not recorded"])});
    for(const category of categories){
      const lines=totals.lines.filter(line=>line.category===category);
      if(!lines.length)continue;
      sections.push({title:`${category} · ${lines.length} certificates`,headers:["Cert. no.","Purchaser / org.","Recorded value","Redeemed value*","Sale date","Redemption date","PodPlay receipt","Status"],
        columnWidths:[.095,.17,.12,.12,.115,.125,.135,.12],
        rows:lines.map(line=>[line.reference,line.record.purchaser??line.record.organization??"Not recorded",money(line.value),
          line.recordedRedemption===null?"—":money(line.recordedRedemption),line.saleDate??"Not recorded",line.redemptionDate??"Not recorded",
          line.record.podplay_receipt??"Not recorded",giftBalanceLabels[line.record.verification_status]]),
        notes:category==="Management review"?["* Recorded redemption evidence for disputed records is not included in confirmed redeemed totals."]:undefined});
    }
  }
  return {title:"Pickleball Kingdom Lynnwood",filename:giftAccountantFilename(data,period,detail?"detail":"summary"),sections};
}

// Cell escaping prevents spreadsheet formula execution from editable names, receipts and notes.
function csvCell(value: string | number | null | undefined) {
  let cell=value==null?"":String(value);
  if(/^[\s]*[=+\-@]/.test(cell)||/^[\t\r\n]/.test(cell))cell="'"+cell;
  return '"'+cell.replaceAll('"','""')+'"';
}
export function giftAccountantCsv(data:GiftAccountantData,period:GiftAccountantPeriod):string{
  const snapshot=pacificDate(data.generatedAt)??"";
  const headers=["Snapshot date (Pacific)","Activity from","Activity through","Certificate reference","Record source","Current status","Accounting group",
    "Purchaser","Organization","Certificate face value","Recorded certificate value","Original historical base value","Original historical credit",
    "Available value","Recorded redemption evidence value","Confirmed redeemed value","Sale date","Redemption date","Original redemption date as written",
    "PodPlay receipt","PodPlay redemption transaction reference","Sold by","Entered by","Dated issue in period","Dated confirmed redemption in period","Review reason","Source notes"];
  const rows=accountantGiftLines(data,period).map(line=>{
    const row=line.record,source=row.historical_register;
    return [snapshot,period.from,period.to,line.reference,row.kind==="archive"?"Historical register":row.kind==="historical"?"Historical inventory":"PBKNW issued",
      giftBalanceLabels[row.verification_status],line.category,row.purchaser,row.organization,amount(line.face),amount(line.value),
      amount(line.originalBase),amount(line.originalCredit),amount(line.available),amount(line.recordedRedemption),amount(line.confirmedRedemption),
      line.saleDate,line.redemptionDate,source?.source_date,row.podplay_receipt,
      row.redemption_state==="completed"?row.transaction_reference:row.historical_redemption_reference,
      row.sold_by_name,row.entered_by_name,line.saleDate?(line.issueInPeriod?"Yes":"No"):"Unknown date",
      line.category==="Redeemed"?(line.redemptionDate?(line.redemptionInPeriod?"Yes":"No"):"Unknown date"):"Not confirmed",
      line.reason,source?.source_notes??null];
  });
  return "\uFEFF"+[headers,...rows].map(row=>row.map(csvCell).join(",")).join("\r\n")+"\r\n";
}
