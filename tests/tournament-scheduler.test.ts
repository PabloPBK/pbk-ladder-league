import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultDay, defaultDivision, divisionGames, generateDay, importDraft, mixedExample, moveGame, timeLabel, validatePlan } from "../lib/data/tournament-scheduler";

test("Winter Winnerland mixed reproduces all 105 reservations and planned start times",()=>{
 const plan=mixedExample(),day=plan.days[0],s=generateDay(plan,day);
 assert.deepEqual(s.errors,[]);assert.equal(s.placements.length,105);assert.equal(s.warnings.length,0);
 assert.deepEqual(s.summaries.map(x=>[x.rrGames,x.playoffGames,x.guaranteed,timeLabel(day,x.first!),timeLabel(day,x.last!+1)]),[
 [30,15,5,"9:30 AM","12:30 PM"],[18,23,5,"9:30 AM","2:10 PM"],[15,4,5,"11:30 AM","1:50 PM"]]);
 assert.equal(new Set(s.placements.map(g=>`${g.slot}:${g.court}`)).size,105);
 assert.equal(s.placements.filter(g=>g.court>=12).length,0);
});
test("any competition category can share a day, other days are independent",()=>{
 const p=mixedExample();p.days.push(defaultDay("other","2026-12-20"));p.days[0].date="2026-12-19";
 p.divisions[0].category="singles";p.divisions[1].category="gender_doubles";p.divisions[2].dayId="other";
 assert.equal(generateDay(p,p.days[0]).placements.length,86);
 assert.equal(generateDay(p,p.days[1]).placements.length,19);
 p.days[1].date=p.days[0].date;assert.ok(validatePlan(p).some(e=>e.includes("calendar date")));
});
test("fixed starts use the specified slot and warn if unavailable",()=>{
 const p=mixedExample();p.divisions[2].fixedStart="11:30";
 const s=generateDay(p,p.days[0]);assert.equal(timeLabel(p.days[0],s.summaries[2].first!),"11:30 AM");
 p.days[0].courts=2;assert.ok(generateDay(p,p.days[0]).warnings.some(w=>w.includes("fixed start")));
});
test("draft round trip preserves appointments and rejects occupied reservations",()=>{
 const p=mixedExample(),s=generateDay(p,p.days[0]);
 const d=importDraft(JSON.parse(JSON.stringify({version:2,plan:p,schedules:[s]})));
 assert.deepEqual(d.schedules[0].placements,s.placements);
 const bad=structuredClone(s);bad.placements[1].court=bad.placements[0].court;
 assert.throws(()=>importDraft({version:2,plan:p,schedules:[bad]}),/conflicting/);
 assert.equal(typeof moveGame(p,s,s.placements[0].id,0,1),"string");
});
test("round-robin pairing counts, single elimination, double elimination",()=>{
 const d=defaultDivision("t","day");d.teams=5;d.advance=5;
 const x=divisionGames(d);assert.equal(x.rrGames,10);assert.equal(x.playoffGames,5);
 d.playoff="double";assert.equal(divisionGames(d).playoffGames,9);
});
