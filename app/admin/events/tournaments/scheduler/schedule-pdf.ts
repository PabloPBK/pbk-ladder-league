import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { type Plan, type Schedule, timeLabel } from "@/lib/data/tournament-scheduler";

const palette=["E4F1FC","F2E9F8","DEF1E9","FCEBD7","DFF1F4","F9E1E5","E9E7FC"];
const rgbHex=(h:string)=>rgb(parseInt(h.slice(0,2),16)/255,parseInt(h.slice(2,4),16)/255,parseInt(h.slice(4,6),16)/255);
const plain=(s:string)=>s.normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[–—]/g,"-").replace(/·/g," / ").replace(/[^\x20-\x7e]/g,"?");
export async function schedulePdf(plan:Plan,schedules:Schedule[]){
 const pdf=await PDFDocument.create();
 const font=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
 const navy=rgbHex("193248"),border=rgbHex("BAC6CE"),white=rgb(1,1,1),muted=rgbHex("536577");
 const divisions=new Map(plan.divisions.map((d,i)=>[d.id,{...d,code:`D${i+1}`,fill:rgbHex(palette[i%palette.length])}]));
 for(const day of plan.days){
  const s=schedules.find(s=>s.dayId===day.id);if(!s)continue;
  const count=Math.max(day.courts,...s.placements.map(g=>g.court+1));
  for(let start=0;start<Math.max(1,s.rows);start+=15)for(let courtStart=0;courtStart<count;courtStart+=12){
   const page=pdf.addPage([792,612]);const margin=24,wide=744;const cols=Math.min(12,count-courtStart);const cw=(wide-58)/cols;
   function text(value:string,x:number,y:number,size=8,weight=false,color=navy,max=Infinity){
     let t=plain(value);const f=weight?bold:font;
     while(t&&f.widthOfTextAtSize(t,size)>max-8)t=t.slice(0,-1);
     if(t!==plain(value))t=t.slice(0,-2)+"..";
     page.drawText(t,{x,y,size,font:f,color});
   }
   function cell(x:number,y:number,w:number,h:number,fill=white){page.drawRectangle({x,y,width:w,height:h,color:fill,borderColor:border,borderWidth:.4});}
   text(plan.name,margin,582,18,true,navy,wide);
   text(`${day.date||"Date not set"} | ${day.courts} courts | ${day.minutes} min | slots ${start+1}-${Math.min(s.rows,start+15)} | courts ${courtStart+1}-${courtStart+cols}`,margin,564,9,true);
   text(`${s.placements.length} reservations | ${s.placements.filter(g=>g.court>=day.courts).length} extra demands | ${s.warnings.length} warning(s)`,margin,550,9,false,muted);
   const head=540,rh=25,hh=19;
   cell(margin,head-hh,58,hh,navy);text("Time",margin+5,head-hh+6,8,true,white);
   for(let i=0;i<cols;i++){const court=courtStart+i;const x=margin+58+i*cw;cell(x,head-hh,cw,hh,court<day.courts?navy:rgbHex("92400E"));text(court<day.courts?`Court ${court+1}`:`Extra ${court-day.courts+1}`,x+3,head-hh+6,7.5,true,white,cw);}
   const lookup=new Map(s.placements.map(g=>[`${g.slot}:${g.court}`,g]));
   for(let idx=start;idx<Math.min(s.rows,start+15);idx++){
     const y=head-hh-(idx-start+1)*rh;cell(margin,y,58,rh,rgbHex("EDF2F5"));text(timeLabel(day,idx),margin+4,y+9,8,true,navy,58);
     for(let i=0;i<cols;i++){
       const court=courtStart+i,x=margin+58+i*cw,g=lookup.get(`${idx}:${court}`),d=g&&divisions.get(g.divisionId);
       cell(x,y,cw,rh,d?.fill??white);if(!g||!d)continue;
       text(d.code,x+3,y+16,8,true,navy,cw);
       const parts=g.label.split(" · ");const a=parts.length===3?parts[0]+" "+parts[1]:parts[0].replace(" championship","");const b=parts.length===3?parts[2]:g.label.endsWith("championship")?"medal match":parts[1]??"";
       text(a,x+3,y+8.8,7,false,navy,cw);text(b,x+3,y+1.5,7,false,navy,cw);
     }
   }
   const y=131;const listed=s.summaries;
   for(let i=0;i<Math.min(listed.length,12);i++){
    const v=listed[i],d=divisions.get(v.division.id)!;const column=i%3,row=Math.floor(i/3);const x=margin+column*248;
    text(`${d.code}  ${v.division.name}`,x,y-row*19,8,true,navy,244);
    text(`${v.first===null?"Unscheduled":timeLabel(day,v.first)} - ${v.last===null?"":timeLabel(day,v.last+1)} | RR ${v.rrGames} / PO ${v.playoffGames} | ${v.allocated}/${v.total}`,x,y-row*19-9,7.3,false,muted,244);
   }
   if(listed.length>12)text("Additional divisions and all warnings appear on the breakdown pages.",margin,54,8,false,muted);
   text("Planning only. Extra demands are not physical courts. Double elimination includes the optional reset.",margin,35,8,false,muted,wide);
  }
  for(let from=0;(s.warnings.length>0||s.summaries.length>12)&&from<Math.max(s.summaries.length,s.warnings.length);from+=18){
    const page=pdf.addPage([792,612]);const line=(str:string,x:number,y:number,size=10,strong=false)=>page.drawText(plain(str).slice(0,135),{x,y,size,font:strong?bold:font,color:navy});
    line(plan.name,24,580,18,true);line(`${day.date||"Date not set"} - division breakdown and warnings`,24,557,12,true);
    const headers="Division | Teams | Pools | RR | Playoff | Guaranteed | Start / finish | Reservations";
    line(headers,24,536,9,true);
    s.summaries.slice(from,from+18).forEach((v,i)=>line(`${divisions.get(v.division.id)?.code} ${v.division.name} | ${v.division.teams} | ${v.poolSizes.join("/")} | ${v.rrGames} | ${v.playoffGames} | ${v.guaranteed} | ${v.first===null?"—":timeLabel(day,v.first)} / ${v.last===null?"—":timeLabel(day,v.last+1)} | ${v.allocated}/${v.total}`,24,518-i*12,8));
    line("Review before finalizing",24,287,11,true);
    if(!s.warnings.length)line("No capacity or minimum-game warnings.",24,269,9);
    s.warnings.slice(from,from+18).forEach((w,i)=>line(w,24,269-i*12,8));
    line("Pool numbers and playoff rounds are placeholders; individual-player conflicts are not checked.",24,34,8);
  }
 }
 return pdf.save();
}
