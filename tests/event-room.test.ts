import { test } from "node:test";
import assert from "node:assert/strict";
import { applyRoomAction, isReadyToFinish, roomStandings, startRoom, roomDisplaySlides, nextRoomDisplaySlide, roomDisplayDurationMs, roomRulesDurationMs, roomTeamCourts } from "../lib/data/event-room";

const teams = [
  {id:"a",name:"A",rating:6.4},
  {id:"b",name:"B",rating:7.1},
  {id:"c",name:"C",rating:6.8},
  {id:"d",name:"D",rating:7.4},
];
test("Round 1 seeds by combined DUPR and requires complete teams",()=>{
  const room=startRoom(teams,7);
  assert.equal(room.planned,7);
  assert.deepEqual(room.rounds[0].matches.map(m=>[m.a,m.b]),[["d","b"],["c","a"]]);
  assert.throws(()=>startRoom(teams.slice(1),7));
  assert.throws(()=>startRoom(teams.map(t=>({...t,rating:null})),7));
});
test("scores are correctable and differential breaks equal win/loss records",()=>{
  let room=startRoom(teams,2);
  assert.throws(()=>applyRoomAction(room,{type:"score",round:1,court:1,scoreA:11,scoreB:11}));
  assert.throws(()=>applyRoomAction(room,{type:"round",matches:[]}));
  room=applyRoomAction(room,{type:"score",round:1,court:1,scoreA:11,scoreB:4});
  room=applyRoomAction(room,{type:"score",round:1,court:2,scoreA:11,scoreB:9});
  assert.deepEqual(roomStandings(room).filter(t=>t.wins===1).map(t=>t.rank),[1,2]);
  room=applyRoomAction(room,{type:"score",round:1,court:1,scoreA:5,scoreB:11});
  assert.equal(roomStandings(room).find(t=>t.id==="d")?.wins,0);
  assert.throws(()=>applyRoomAction(room,{type:"round",matches:[{court:1,a:"a",b:"b"},{court:2,a:"a",b:"d"}]}));
  room=applyRoomAction(room,{type:"round",matches:[{court:1,a:"a",b:"b"},{court:2,a:"c",b:"d"}]});
  assert.equal(room.rounds.length,2);
  assert.throws(()=>applyRoomAction(room,{type:"finalize"}));
  room=applyRoomAction(room,{type:"score",round:2,court:1,scoreA:11,scoreB:5});
  room=applyRoomAction(room,{type:"score",round:2,court:2,scoreA:11,scoreB:8});
  assert.equal(isReadyToFinish(room),true);
  room=applyRoomAction(room,{type:"finalize"});
  assert.equal(room.finalized,true);
  assert.throws(()=>applyRoomAction(room,{type:"score",round:2,court:2,scoreA:9,scoreB:11}));
});

test("TV rotation follows the five requested slides and wraps",()=>{
  assert.deepEqual(roomDisplaySlides,["teams","standings","podium","courts","rules"]);
  assert.equal(roomDisplayDurationMs,20000);
  assert.equal(roomRulesDurationMs,30000);
  assert.deepEqual(roomDisplaySlides.map(nextRoomDisplaySlide),["standings","podium","courts","rules","teams"]);
});
test("TV teams remain in descending combined DUPR order while courts update",()=>{
  let room=startRoom(teams,2);
  assert.deepEqual(roomTeamCourts(room).map(t=>[t.name,t.court]),[["D",1],["B",1],["C",2],["A",2]]);
  room=applyRoomAction(room,{type:"score",round:1,court:1,scoreA:11,scoreB:4});
  room=applyRoomAction(room,{type:"score",round:1,court:2,scoreA:11,scoreB:4});
  room=applyRoomAction(room,{type:"round",matches:[{court:1,a:"a",b:"b"},{court:2,a:"c",b:"d"}]});
  assert.deepEqual(roomTeamCourts(room).map(t=>[t.name,t.court]),[["D",2],["B",1],["C",2],["A",1]]);
});

test("rank by wins, then losses, then differential; exact ties stay tied",()=>{
  let room=startRoom(teams,2);
  room=applyRoomAction(room,{type:"score",round:1,court:1,scoreA:11,scoreB:5});
  room=applyRoomAction(room,{type:"score",round:1,court:2,scoreA:11,scoreB:5});
  assert.deepEqual(roomStandings(room).map(r=>[r.id,r.rank]),[["c",1],["d",1],["a",3],["b",3]]);
  room=applyRoomAction(room,{type:"round",matches:[{court:1,a:"b",b:"c"},{court:2,a:"a",b:"d"}]});
  room=applyRoomAction(room,{type:"score",round:2,court:1,scoreA:11,scoreB:9});
  assert.ok(roomStandings(room).find(r=>r.id==="d")!.rank < roomStandings(room).find(r=>r.id==="c")!.rank);
  room=applyRoomAction(room,{type:"score",round:2,court:2,scoreA:11,scoreB:3});
  const finalized=applyRoomAction(room,{type:"finalize"});
  assert.equal(finalized.rankingRule,"wins-losses-differential");
  assert.deepEqual(roomStandings(finalized),roomStandings(room));
  const legacy={...finalized,rankingRule:undefined};
  assert.ok(roomStandings(legacy).every(r=>r.rank===1));
});

test("TV team order uses the original seed tiebreak and puts unrated teams last",()=>{
  const room=startRoom(teams.map(t=>({...t,rating:7})),2);
  const display=roomTeamCourts({...room,teams:[...room.teams].reverse().map(t=>t.id==="b"?{...t,rating:null}:t)});
  assert.deepEqual(display.map(t=>t.id),["a","c","d","b"]);
});
