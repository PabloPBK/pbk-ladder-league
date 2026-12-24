import { test } from "node:test";
import assert from "node:assert/strict";
import { act, initialGame, tvView, points, total } from "./game.ts";
import { renderScreen } from "./screen.ts";
test("complete written-answer game",()=>{
 let g=initialGame();
 assert.equal(g.categories.flat().length,10);
 assert.equal(g.categories.flat().flatMap(c=>c.cards).length,50);
 assert.throws(()=>act(g,{type:"select",id:0}));
 g=act(g,{type:"setup",names:["Elves","Reindeer"],mode:"teams"});
 for(const r of [0,1]){
   assert.equal(g.round,r);
   assert.equal(Array.from({length:25},(_,i)=>points(r,i)).reduce((a,b)=>a+b),r===0?7500:15000);
   for(let id=0;id<25;id++){
     g=act(g,{type:"select",id},1000);
     assert.equal(g.deadline,31000);
     assert.equal(tvView(g).card?.answer,null);
     assert.throws(()=>act(g,{type:"reveal"}));
     g=act(g,{type:"board"});
     assert.throws(()=>act(g,{type:"select",id}));
     if(id<24)assert.throws(()=>act(g,{type:"review"}));
   }
   g=act(g,{type:"review"});
   for(let id=0;id<25;id++){g=act(g,{type:"reveal"});assert.equal(tvView(g).card?.answer,g.categories[r][id%5].cards[Math.floor(id/5)].answer);}
   g=act(g,{type:"standings"});g=act(g,{type:"scores",values:[1000,2000]});
   g=act(g,{type:"advance"});
 }
 assert.equal(tvView(g).final.question,null);
 assert.throws(()=>act(g,{type:"wagers",values:[2001,0]}));
 g=act(g,{type:"wagers",values:[2000,1000]});
 g=act(g,{type:"finalQuestion"},1000);
 assert.equal(g.deadline,61000);assert.equal(tvView(g).final.answer,null);
 g=act(g,{type:"finalAnswer"});assert.equal(tvView(g).final.answer,g.final.answer);
 g=act(g,{type:"finalScore",id:"1",correct:true});g=act(g,{type:"winner"});assert.equal(total(g.players[0],true),4000);assert.equal(total(g.players[1],true),3000);
 assert.equal(tvView(g).players[0].name,"Elves");
 const reset=act(g,{type:"reset"});assert.deepEqual(reset.played,[[],[]]);assert.equal(total(reset.players[0],true),0);
});
test("question edit locking and TV projection",()=>{
 let g=initialGame();g=act(g,{type:"setup",names:["Alice"],mode:"individuals"});
 const cat=g.categories[0][0];g=act(g,{type:"edit",round:0,category:0,name:"Custom",cards:cat.cards});
 assert.equal(tvView(g).categories[0],"Custom");assert.equal(Object.hasOwn(tvView(g),"rounds"),false);
 g=act(g,{type:"select",id:0});assert.throws(()=>act(g,{type:"edit",round:0,category:0,name:"Bad",cards:cat.cards}));
 const html=renderScreen("tv","testnonce");const script=html.match(/<script nonce="testnonce">([\s\S]*?)<\/script>/)[1];assert.doesNotThrow(()=>new Function(script));
 assert(!html.includes(cat.cards[0].answer));
});
