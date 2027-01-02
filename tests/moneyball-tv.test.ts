import assert from "node:assert/strict";
import {test} from "node:test";
import {publicMoneyBallData} from "../lib/data/moneyball-tv";
import {startRoom} from "../lib/data/event-room";
import {builtInTvMode,savedTvAssignment,tvAssignmentValue} from "../lib/data/tv-assignment";
test("live assignment is distinct from promotional MoneyBall display",()=>{
  assert.equal(builtInTvMode("moneyball_live"),"moneyball_live");
  assert.notEqual(tvAssignmentValue("moneyball_live"),tvAssignmentValue("moneyball_events"));
  assert.equal(savedTvAssignment({display_mode:"moneyball_live",presentation_id:null}),"__moneyball_live__");
});
test("TV feed excludes ownership finances and extra team data",()=>{
  const room=startRoom([{id:"a",name:"A",rating:7},{id:"b",name:"B",rating:6}],2);
  Object.assign(room.teams[0],{email:"private@example.com"});
  const tv=publicMoneyBallData("event","Money Ball",room,{cashCents:100000,creditCents:50000,split:[50,30,20],payoutCents:[20000,10000,5000]});
  assert.deepEqual(tv.podium.map(p=>p.cashCents),[20000,10000,5000]);
  assert.equal(tv.room?.teams[0].name,"A");
  assert.deepEqual(Object.keys(tv),["eventId","eventName","room","podium"]);
  assert.deepEqual(Object.keys(tv.room!.teams[0]),["id","name","rating"]);
  assert.equal(JSON.stringify(tv).includes("creditCents"),false);
});
test("unstarted events can be assigned without inventing standings or prizes",()=>{
  assert.deepEqual(publicMoneyBallData("event","Money Ball",null,null),{eventId:"event",eventName:"Money Ball",room:null,podium:[]});
});

import {moneyBallAssignment,moneyBallContent} from "../lib/data/tv-assignment";
test("standings-only applies to one TV assignment and preserves the original event",()=>{
  const id="00000000-0000-4000-8000-000000000001";
  assert.deepEqual(moneyBallAssignment(id),{eventId:id,standingsOnly:false});
  assert.deepEqual(moneyBallAssignment(moneyBallContent(id,true)),{eventId:id,standingsOnly:true});
  assert.equal(moneyBallContent(id,false),id);
  assert.equal(moneyBallContent("",true),"");
});
