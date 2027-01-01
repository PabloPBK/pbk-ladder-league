import {test} from "node:test";
import assert from "node:assert/strict";
import {PDFDocument} from "pdf-lib";
import {buildRevenuePdf} from "../lib/data/event-revenue-pdf";

test("ownership report exports a valid single page PDF, including long event names",async()=>{
 const bytes=await buildRevenuePdf({eventName:"First Smash of 2027 — Money Ball 🎾 "+"Long Event Name ".repeat(5),eventDate:"2027-01-01",budget:{cashCents:100000,creditCents:10000,split:[50,30,20]}});
 const pdf=await PDFDocument.load(bytes);
 assert.equal(pdf.getPageCount(),1);
 assert.ok(bytes.length>1500);
});
