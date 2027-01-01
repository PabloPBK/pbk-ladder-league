import {test} from "node:test";
import assert from "node:assert/strict";
import {PDFDocument, PrintScaling} from "pdf-lib";
import {buildScoreSheetsPdf} from "../lib/data/event-score-sheets";
import {startRoom,applyRoomAction} from "../lib/data/event-room";
const teams=Array.from({length:24},(_,i)=>({id:String(i),name:`Player ${i} / Partner ${i}`,rating:100-i}));
test("one printable page per assigned court, individually or in a batch",async()=>{
  const room=startRoom(teams,7);
  const request={eventName:"1st Smash of 2027",eventDate:"2027-01-01",room,roundNumber:1};
  const batch=await PDFDocument.load(await buildScoreSheetsPdf(request));
  assert.equal(batch.getPageCount(),12);
  for(const page of batch.getPages())assert.deepEqual(page.getSize(),{width:612,height:792});
  assert.equal(batch.catalog.getOrCreateViewerPreferences().getPrintScaling(),PrintScaling.None);
  assert.equal((await PDFDocument.load(await buildScoreSheetsPdf({...request,courts:[4]}))).getPageCount(),1);
  assert.equal((await PDFDocument.load(await buildScoreSheetsPdf({...request,courts:[3,6]}))).getPageCount(),2);
  await assert.rejects(()=>buildScoreSheetsPdf({...request,courts:[13]}));
  await assert.rejects(()=>buildScoreSheetsPdf({...request,roundNumber:2}));
});
test("reprint supports saved scores and long team and event names",async()=>{
  let room=startRoom(teams.slice(0,2).map(t=>({...t,name:"Alexandria Longsurname / Christopher Verylongsurname"})),2);
  room=applyRoomAction(room,{type:"score",round:1,court:1,scoreA:14,scoreB:12});
  const bytes=await buildScoreSheetsPdf({eventName:"First Smash of 2027 — Championship "+"Long Event Name ".repeat(5),room,roundNumber:1});
  const reprint=await PDFDocument.load(bytes);
  assert.equal(reprint.getPageCount(),1);
  assert.deepEqual(reprint.getPage(0).getSize(),{width:612,height:792});
});
