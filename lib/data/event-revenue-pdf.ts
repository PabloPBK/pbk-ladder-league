import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { calculatePrizes, prizePercent, type PrizeBudget } from "./event-prizes";
import type { RoomState } from "./event-room";

export type RevenueReport = { eventName:string; eventDate?:string|null; budget:PrizeBudget; room?:RoomState|null };
const money=(c:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(c/100);
// Standard embedded PDF fonts support WinAnsi. Preserve supported characters and
// replace unsupported characters, such as emoji, rather than failing the export.
function compatible(value:string,font:PDFFont) {
  return Array.from(value.replace(/\s+/g," ").trim()).map(ch=>{try{font.encodeText(ch);return ch;}catch{return "?";}}).join("");
}
function wrap(value:string,font:PDFFont,size:number,max:number){
  const result:string[]=[];let line="";
  for(const word of value.split(" ")){
    const chunks:string[]=[];let chunk="";
    for(const ch of word){if(chunk&&font.widthOfTextAtSize(chunk+ch,size)>max){chunks.push(chunk);chunk=ch;}else chunk+=ch;}
    if(chunk)chunks.push(chunk);
    for(const part of chunks){const candidate=line?line+" "+part:part;if(line&&font.widthOfTextAtSize(candidate,size)>max){result.push(line);line=part;}else line=candidate;}
  }
  if(line)result.push(line);
  return result;
}
export async function buildRevenuePdf({eventName,eventDate,budget,room}:RevenueReport):Promise<Uint8Array>{
  const c=calculatePrizes(budget);
  const doc=await PDFDocument.create();
  const page=doc.addPage([612,792]);
  const normal=await doc.embedFont(StandardFonts.Helvetica);
  const bold=await doc.embedFont(StandardFonts.HelveticaBold);
  const ink=rgb(.07,.12,.20),muted=rgb(.30,.36,.44),gold=rgb(.97,.76,.17),white=rgb(1,1,1),line=rgb(.84,.87,.91),light=rgb(.95,.96,.98);
  const x=44,right=568,width=524;
  const text=(value:string,px:number,y:number,size=11,font=normal,color=ink)=>page.drawText(compatible(value,font),{x:px,y,size,font,color});
  const rightText=(value:string,y:number,size=11,font=normal,color=ink,edge=right)=>{const str=compatible(value,font);text(str,edge-font.widthOfTextAtSize(str,size),y,size,font,color);};
  const rect=(px:number,y:number,w:number,h:number,color:ReturnType<typeof rgb>)=>page.drawRectangle({x:px,y,width:w,height:h,color});
  const hline=(y:number)=>page.drawLine({start:{x,y},end:{x:right,y},thickness:.65,color:line});
  const name=compatible(eventName||"Money Ball event",bold);
  let nameSize=16, nameLines=wrap(name,bold,nameSize,width);
  while(nameLines.length>2&&nameSize>10){nameSize--;nameLines=wrap(name,bold,nameSize,width);}
  const dateText=eventDate&&/^\d{4}-\d{2}-\d{2}$/.test(eventDate)?eventDate:"Not specified";
  doc.setTitle("Money Ball Revenue Report - "+name);
  doc.setAuthor("Pickleball Kingdom");
  rect(0,648,612,144,ink);
  rect(0,648,612,4,gold);
  text("PICKLEBALL KINGDOM  /  OWNERSHIP",x,758,11,bold,gold);
  text("Event Revenue Report",x,721,27,bold,white);
  nameLines.slice(0,2).forEach((s,i)=>text(s,x,696-i*18,nameSize,bold,white));
  text("Event date: "+dateText,x,658,10,normal,white);
  const metric=[["CASH RECEIVED",budget.cashCents],["CREDITS RECEIVED",c.creditRevenue],["TOTAL REPORTED REVENUE",c.grossValue]] as const;
  metric.forEach(([label,amount],i)=>{const left=x+i*178;rect(left,572,168,61,light);text(label,left+11,613,8,bold,muted);text(money(amount),left+11,586,18,bold,ink);});
  text("Cash allocation",x,548,15,bold);
  text("Based on cash received only",x,531,9,normal,muted);
  const rows:[string,number,boolean][]=[
    ["Cash received",budget.cashCents,false],
    ["Royalties (10% of cash)",-c.royalties,false],
    ["Medals (10% of cash)",-c.medals,false],
    ["Cash remaining after deductions",c.cashRemaining,true],
    ["Recommended cash prizes (40% of remaining cash)",c.recommendedCashPool,false],
    ["Entered cash prizes",-c.cashPool,false],
    ["Cash retained after allocations",c.retainedCash,true],
  ];
  rows.forEach(([label,amount,em],i)=>{const y=509-i*22;if(em)rect(x-3,y-7,width+6,22,light);text(label,x+5,y,10,em?bold:normal);rightText(money(amount),y,10,em?bold:normal,ink,right-5);if(!em)hline(y-7);});
  text("Cash prize breakdown",x,347,15,bold);
  rightText(c.percentOfRemainingCash===null?"No remaining cash":prizePercent(c.percentOfRemainingCash)+"% of remaining cash",347,9,normal,muted);
  text("PLACE",x,324,9,bold,muted);text("SHARE",x+295,324,9,bold,muted);rightText("CASH PER TEAM",324,9,bold,muted);
  hline(317);
  c.podium.forEach((p,i)=>{const y=301-i*24;text(["1st Place","2nd Place","3rd Place"][i],x,y,11,bold);text(prizePercent(p.percent)+"%",x+295,y,11,normal);rightText(money(p.cashCents),y,11,bold);hline(y-7);});
  rect(x-3,222,width+6,24,ink);text("Total cash prize pool",x+5,230,11,bold,white);rightText(money(c.cashPool),230,11,bold,white,right-5);
  text("Remaining reported value",x,197,13,bold);
  text("Cash retained + credits received",x,179,10,normal,muted);rightText(money(c.remainingReportedValue),179,12,bold);
  hline(167);
  text("REPORT NOTES",x,148,9,bold,muted);
  const notes=[
    "Credits are reported separately and are not used for royalties, medals or prizes.",
    "Prize figures are budget allocations per team; this report does not certify payment.",
    "Remaining reported value is not net profit; other expenses are not included.",
  ];
  if(room)notes.push("Event status: "+(room.finalized?"Final standings recorded":"In progress")+" | "+room.teams.length+" teams.");
  notes.forEach((n,i)=>text(n,x,132-i*14,9,normal,muted));
  hline(58);
  const generated=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",year:"numeric",month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZoneName:"short"}).format(new Date());
  text("Generated: "+generated,x,40,9,normal,muted);rightText("1 / 1",40,9,normal,muted);
  return doc.save();
}

