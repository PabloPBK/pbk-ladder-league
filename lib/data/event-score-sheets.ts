import {PDFDocument, StandardFonts, PrintScaling, rgb, type PDFFont} from "pdf-lib";
import {moneyBallRules, type RoomState} from "./event-room";

export type ScoreSheetRequest = {eventName:string;eventDate?:string|null;room:RoomState;roundNumber:number;courts?:number[]};

function compatible(value:string,font:PDFFont) {
  return Array.from(value.replace(/\s+/g," ").trim()).map(ch=>{try{font.encodeText(ch);return ch;}catch{return "?";}}).join("");
}
function wrap(value:string,font:PDFFont,size:number,max:number) {
  const lines:string[]=[];let line="";
  for(const word of compatible(value,font).split(" ")) {
    const parts:string[]=[];let part="";
    for(const ch of word){if(part&&font.widthOfTextAtSize(part+ch,size)>max){parts.push(part);part=ch;}else part+=ch;}
    if(part)parts.push(part);
    for(const piece of parts){const candidate=line?line+" "+piece:piece;if(line&&font.widthOfTextAtSize(candidate,size)>max){lines.push(line);line=piece;}else line=candidate;}
  }
  if(line)lines.push(line);
  return lines;
}
function fit(value:string,font:PDFFont,start:number,width:number,height:number){
  for(let size=start;size>=8;size--){
    const lines=wrap(value,font,size,width);
    if(lines.length*(size+3)<=height)return {lines,size};
  }
  throw new Error("A name is too long to fit on the printable score sheet.");
}
export async function buildScoreSheetsPdf({eventName,eventDate,room,roundNumber,courts}:ScoreSheetRequest):Promise<Uint8Array> {
  const round=room.rounds.find(r=>r.number===roundNumber);
  if(!round)throw new Error("Published round not found.");
  const selected=courts===undefined?round.matches:round.matches.filter(m=>courts.includes(m.court));
  if(!selected.length|| (courts!==undefined&&new Set(courts).size!==selected.length))throw new Error("Select valid assigned courts.");
  const names=new Map(room.teams.map(t=>[t.id,t.name]));
  const pdf=await PDFDocument.create();
  const normal=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
  const black=rgb(.06,.06,.06),gray=rgb(.3,.3,.3);
  const x=36,right=576,w=540;
  pdf.setTitle("Money Ball Score Sheets - "+compatible(eventName,normal));
  pdf.setAuthor("Pickleball Kingdom");
  pdf.catalog.getOrCreateViewerPreferences().setPrintScaling(PrintScaling.None);
  for(const match of [...selected].sort((a,b)=>a.court-b.court)){
    const page=pdf.addPage([612,792]); // US Letter, 8.5 x 11 inches
    const fold=396; // Exactly halfway: each folded half is 8.5 x 5.5 inches.
    const text=(s:string,px:number,y:number,size=12,font=normal,color=black)=>page.drawText(compatible(s,font),{x:px,y,size,font,color});
    const line=(y:number)=>page.drawLine({start:{x,y},end:{x:right,y},color:gray,thickness:.9});
    const border=(px:number,y:number,width:number,height:number)=>page.drawRectangle({x:px,y,width,height,borderWidth:1,borderColor:black});
    const named=(s:string,px:number,top:number,width:number,height:number,start:number)=>{
      const f=fit(s,bold,start,width,height);
      f.lines.forEach((v,i)=>text(v,px,top-f.size-i*(f.size+3),f.size,bold));
    };
    text("PICKLEBALL KINGDOM  /  MONEY BALL",x,760,10,bold,gray);
    named(eventName||"Money Ball",x,745,w,49,24);
    text("COURT "+match.court,x,674,30,bold);
    text("Round "+round.number+" of "+room.planned,390,678,16,bold);
    if(eventDate)text(eventDate,390,661,11,normal,gray);
    line(651);
    const recorded=match.scoreA!==null&&match.scoreB!==null;
    text(recorded?"RECORDED SCORE  /  REPRINT":"GAME SCORE  /  WRITE FINAL SCORE",x,635,11,bold);
    text("TEAM",x+15,622,9,bold,gray);text("SCORE",right-91,622,9,bold,gray);
    const rows=[[match.a,match.scoreA],[match.b,match.scoreB]] as const;
    rows.forEach(([id,score],i)=>{
      const name=names.get(id);if(!name)throw new Error("Assigned team not found.");
      const y=549-i*76;
      border(x,y,w,65);
      text("TEAM "+(i+1),x+15,y+51,9,bold,gray);
      named(name,x+15,y+41,w-132,36,19);
      border(right-103,y+6,90,53);
      if(recorded&&score!==null){const value=String(score);text(value,right-58-bold.widthOfTextAtSize(value,30)/2,y+21,30,bold);}
    });
    text("Winning team (circle one):   TEAM 1     /     TEAM 2",x,451,13,bold);
    text("Winner: bring the completed sheet to the director's desk.",x,429,12,bold);
    // Leave the fold clear of all matchup, score and rules content.
    for(const [left,end] of [[x,264],[348,right]]){
      page.drawLine({start:{x:left,y:fold},end:{x:end,y:fold},color:gray,thickness:.8,dashArray:[5,4]});
    }
    const foldLabel="FOLD HERE";
    text(foldLabel,306-bold.widthOfTextAtSize(foldLabel,10)/2,fold-3,10,bold,gray);
    text("MONEY BALL RULES",x,365,21,bold);
    let y=341;
    for(const group of moneyBallRules(room)){
      text(group.title.toUpperCase(),x,y,11,bold,gray);y-=17;
      for(const item of group.items){
        const lines=wrap(item,normal,12,w-18);
        lines.forEach((v,i)=>{text(i===0?"- "+v:v,x+(i===0?0:12),y,12);y-=15;});
      }
      y-=7;
    }
    if(y<36)throw new Error("Rules do not fit on a single score sheet.");
  }
  return pdf.save();
}
