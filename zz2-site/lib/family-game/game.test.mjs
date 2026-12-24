import { test } from "node:test";
import assert from "node:assert/strict";
import { act, initialGame, tvView, points, total, resolveTimedState, categoryComplete } from "./game.ts";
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
   for(const id of g.reviewOrder){g=act(g,{type:"reveal"});assert.equal(tvView(g).card?.answer,g.categories[r][id%5].cards[Math.floor(id/5)].answer);}
   g=act(g,{type:"standings"});g=act(g,{type:"scores",values:[1000,2000]});
   g=act(g,{type:"advance"});
 }
 assert.equal(tvView(g).final.question,null);
 assert.throws(()=>act(g,{type:"wagers",values:[2001,0]}));
 assert.throws(()=>act(g,{type:"wagers",values:[1000,1000]}));
 g=act(g,{type:"finalQuestion"},1000);
 assert.equal(g.deadline,61000);assert.equal(tvView(g).final.answer,null);
 g=act(g,{type:"finalAnswer"});assert.equal(tvView(g).final.answer,g.final.answer);
 g=act(g,{type:"finalScore",id:"1",correct:true});g=act(g,{type:"winner"});assert.equal(total(g.players[0],true),3000);assert.equal(total(g.players[1],true),4000);
 assert.equal(tvView(g).players[0].name,"Reindeer");
 const reset=act(g,{type:"reset"});assert.deepEqual(reset.played,[[],[]]);assert.equal(total(reset.players[0],true),0);
});
test("question edit locking and TV projection",()=>{
 let g=initialGame();g=act(g,{type:"setup",names:["Alice"],mode:"individuals"});
 const cat=g.categories[0][0];g=act(g,{type:"edit",round:0,category:0,name:"Custom",cards:cat.cards});
 assert.equal(tvView(g).categories[0],"Custom");assert.equal(Object.hasOwn(tvView(g),"rounds"),false);
 g=act(g,{type:"select",id:0});assert.throws(()=>act(g,{type:"edit",round:0,category:0,name:"Bad",cards:cat.cards}));
 const html=renderScreen("tv","testnonce");const script=html.match(/<script nonce="testnonce">([\s\S]*?)<\/script>/)[1];assert.doesNotThrow(()=>new Function(script));
 assert.equal(tvView(g).card.answer,null);
 assert(!html.includes(cat.cards[0].question));
});
test("full-board saves are atomic, isolated and locked after play",()=>{
 const orig=initialGame();
 const edited=structuredClone(orig.categories[1]);
 edited.forEach((c,i)=>{c.name='Updated '+i;c.cards.forEach((card,j)=>{card.question='Question '+i+'-'+j;card.answer='Answer '+i+'-'+j;})});
 const result=act(orig,{type:'editBoard',round:1,categories:edited});
 assert.deepEqual(result.categories[1],edited);
 assert.deepEqual(result.categories[0],orig.categories[0]);
 assert.deepEqual(result.final,orig.final);
 assert.equal(result.revision,1);
 assert.notDeepEqual(orig.categories[1],edited);
 const bad=structuredClone(edited);bad[4].cards[4].answer='';
 assert.throws(()=>act(orig,{type:'editBoard',round:1,categories:bad}));
 assert.equal(orig.revision,0);
 assert.throws(()=>act(orig,{type:'editBoard',round:1,categories:edited.slice(0,4)}));
 const started=act(act(orig,{type:'setup',names:['Team A']}),{type:'select',id:0});
 assert.throws(()=>act(started,{type:'editBoard',round:0,categories:orig.categories[0]}),/locked/);
 assert.doesNotThrow(()=>act(started,{type:'editBoard',round:1,categories:edited}));
 const max=structuredClone(edited);max.forEach(c=>{c.name='x'.repeat(42);c.cards.forEach(q=>{q.question='q'.repeat(500);q.answer='a'.repeat(300)})});
 assert.doesNotThrow(()=>act(orig,{type:'editBoard',round:1,categories:max}));
});
test("host editor renders all 25 question and answer fields for either round",async()=>{
 const vm=await import('node:vm');
 const html=renderScreen('host','testnonce');
 const script=html.match(/<script nonce="testnonce">([\s\S]*?)<\/script>/)[1];
 const elements=new Map();
 const get=id=>{if(!elements.has(id))elements.set(id,{innerHTML:'',textContent:'',style:{},className:'',value:''});return elements.get(id)};
 const context=vm.createContext({document:{body:{dataset:{role:'host'},classList:{add(){},remove(){}}},getElementById:get,querySelector:()=>({classList:{add(){},remove(){}}}),addEventListener(){}},window:{addEventListener(){},scrollTo(){}},fetch:()=>new Promise(()=>{}),setInterval(){},structuredClone,game:initialGame()});
 vm.runInContext(script,context);
 vm.runInContext('g=game;editorOpen=true;boardDrafts=structuredClone(g.categories);finalDraft=structuredClone(g.final);editorPaint()',context);
 const round1=get('editor').innerHTML;
 assert.equal((round1.match(/<textarea id="q\d-\d"/g)||[]).length,25);
 assert.equal((round1.match(/<textarea id="a\d-\d"/g)||[]).length,25);
 assert.equal((round1.match(/<input id="catName\d"/g)||[]).length,5);
 assert(round1.includes('Christmas')&&round1.includes('Science &amp; Nature'));
 context.game.categories[0].forEach((c,i)=>{get('catName'+i).value=c.name;c.cards.forEach((card,j)=>{get('q'+i+'-'+j).value=card.question;get('a'+i+'-'+j).value=card.answer})});
 get('q0-0').value='Unsaved draft question';
 vm.runInContext('captureDraft()',context);
 assert.equal(vm.runInContext('dirty(0)',context),true);
 assert.equal(vm.runInContext('boardDrafts[0][0].cards[0].question',context),'Unsaved draft question');
 vm.runInContext('editRound=1;editorPaint()',context);
 const round2=get('editor').innerHTML;
 assert.equal((round2.match(/<textarea id="q\d-\d"/g)||[]).length,25);
 assert(round2.includes('Pacific Northwest')&&round2.includes('Brain Teasers')&&round2.includes('1,000 points'));
 vm.runInContext('editRound=0;editorPaint()',context);
 assert(get('editor').innerHTML.includes('Unsaved draft question'));
 vm.runInContext('editRound=2;editorPaint()',context);
 assert(get('editor').innerHTML.includes('finalQ'));
 vm.runInContext('editRound=0;g.played[0]=[0];editorPaint()',context);
 assert.equal((get('editor').innerHTML.match(/<fieldset class="editor-category" disabled/g)||[]).length,5);
});

test("downloadable answer sheets support saved category names and round selection", async () => {
 const { makeAnswerSheets } = await import("./answer-sheets.js");
 const { PDFDocument } = await import("pdf-lib");
 const g = initialGame();
 g.categories[0][0].name = "Family Traditions and Holiday Memories";
 g.categories[1][0].name = "Música y películas";
 const pdf = await PDFDocument.load(await makeAnswerSheets(g));
 assert.equal(pdf.getPageCount(), 2);
 for (const page of pdf.getPages()) assert.deepEqual(page.getSize(), {width:792,height:612});
 assert.equal((await PDFDocument.load(await makeAnswerSheets(g,"1"))).getPageCount(),1);
 assert.equal((await PDFDocument.load(await makeAnswerSheets(g,"2"))).getPageCount(),1);
 g.categories[0][0].name = "Unsupported 🚀";
 await assert.rejects(makeAnswerSheets(g), /Use Print sheets instead/);
});

test("peer grading awards points exactly once and supports corrections across both rounds",()=>{
 let g=act(initialGame(),{type:"setup",names:["Team A","Team B"]});
 assert.equal(g.players[0].grades,undefined); // Legacy persisted states work without migration.
 assert.throws(()=>act(g,{type:"grade",id:"1",card:0,correct:true}),/Reveal/);
 for(const round of [0,1]){
   const playedOrder=[24,...Array.from({length:24},(_,i)=>i)];
   for(const id of playedOrder){g=act(g,{type:"select",id});g=act(g,{type:"board"});}
   g=act(g,{type:"review"});
   const order=g.reviewOrder;
   assert.throws(()=>act(g,{type:"grade",id:"1",card:24,correct:true}),/Reveal/);
   g=act(g,{type:"reveal"});
   const mark=(state,id,card,correct)=>act(state,{type:"grade",id,card,correct});
   assert.throws(()=>mark(g,"1",24,true),/changed/);
   assert.throws(()=>mark(g,"1",0,"true"),/Choose/);
   assert.throws(()=>act(g,{type:"reviewCard",index:1}));
   const val=points(round,0);
   g=mark(g,"1",0,true);assert.equal(g.players[0].rounds[round],val);
   g=mark(g,"1",0,true);assert.equal(g.players[0].rounds[round],val);
   g=mark(g,"1",0,false);assert.equal(g.players[0].rounds[round],0);
   g=mark(g,"2",0,false);assert.equal(g.players[1].rounds[round],0);
   g=mark(g,"1",0,true);
   for(let i=1;i<25;i++){g=act(g,{type:"reveal"});g=mark(g,"1",order[i],true);}
   assert.equal(g.players[0].rounds[round],round===0?7500:15000);
   assert.equal(g.players[1].rounds[round],0);
   g=act(g,{type:"reviewCard",index:0});
   assert.equal(tvView(g).reviewIndex,1);assert.equal(g.revealed,25);
   assert.equal(tvView(g).card.points,val);
   g=mark(g,"1",0,false);
   assert.equal(g.players[0].rounds[round],(round===0?7500:15000)-val);
   assert.equal(tvView(g).players[0].score,g.players[0].rounds[0]+g.players[0].rounds[1]);
   assert.equal(Object.hasOwn(tvView(g).players[0],"grades"),false);
   g=mark(g,"1",0,true);
   g=act(g,{type:"standings"});
   assert.throws(()=>mark(g,"1",0,true),/Reveal/);
   assert.equal(g.players[0].rounds[round],round===0?7500:15000);
   g=act(g,{type:"scores",values:[round===0?7300:14900,0]});
   g=act(g,{type:"advance"});
 }
 assert.equal(g.players[0].rounds[0],7300);
 assert.equal(g.players[0].rounds[1],14900);
 assert.equal(tvView(g).players[0].score,22200);
 const reset=act(g,{type:"reset"});
 assert.deepEqual(reset.players[0].grades,[{},{}]);
 assert.deepEqual(reset.players[0].rounds,[0,0]);
});

test("host answer review displays grading controls, selected marks, and navigation",async()=>{
 const vm=await import("node:vm");
 const html=renderScreen("host","testnonce");
 const script=html.match(/<script nonce="testnonce">([\s\S]*?)<\/script>/)[1];
 const elements=new Map();
 const get=id=>{if(!elements.has(id))elements.set(id,{innerHTML:"",textContent:"",style:{}});return elements.get(id)};
 let g=act(initialGame(),{type:"setup",names:["Team A","Team B"]});
 for(let id=0;id<25;id++){g=act(g,{type:"select",id});g=act(g,{type:"board"});}
 g=act(g,{type:"review"});g=act(g,{type:"reveal"});
 g=act(g,{type:"grade",id:"1",card:0,correct:true});
 const ctx=vm.createContext({document:{body:{dataset:{role:"host"}},getElementById:get,addEventListener(){}},window:{addEventListener(){}},fetch:()=>new Promise(()=>{}),setInterval(){},structuredClone,game:g});
 vm.runInContext(script,ctx);vm.runInContext("g=game;hostPaint()",ctx);
 const rendered=get("game").innerHTML;
 assert.match(rendered,/Grade this answer/);
 assert.match(rendered,/data-action="grade:1:1" class="primary"/);
 assert.match(rendered,/data-action="grade:2:0"/);
 assert.match(rendered,/Correct \+100/);
 assert.match(rendered,/\+100 awarded/);
 assert.match(rendered,/Not marked/);
 assert.match(rendered,/Previous answer/);
 assert.match(get("standings").innerHTML,/100/);
});
test("participant saves show progress, success, and server failures beside the input", async()=>{
 const vm=await import("node:vm");
 const html=renderScreen("host","testnonce");
 const script=html.match(/<script nonce="testnonce">([\s\S]*?)<\/script>/)[1];
 const els=new Map(),get=id=>{if(!els.has(id))els.set(id,{innerHTML:"",textContent:"",className:"",style:{},value:"",disabled:false});return els.get(id)};
 const ctx=vm.createContext({document:{body:{dataset:{role:"host"}},getElementById:get,addEventListener(){}},window:{addEventListener(){}},fetch:()=>new Promise(()=>{}),setInterval(){},structuredClone,initial:initialGame(),next:act(initialGame(),{type:"setup",names:["A","B"],mode:"teams"}),btn:{disabled:false}});
 vm.runInContext(script,ctx);vm.runInContext("g=initial;hostPaint()",ctx);
 assert.match(get("game").innerHTML,/Save your teams in Participants/);
 assert.match(get("setup").innerHTML,/No participants saved yet/);
 get("mode").value="teams";get("names").value="A\nB";
 vm.runInContext("send=async()=>{ $('error').textContent='Could not save the game. Please retry.'; return false }",ctx);
 await vm.runInContext("saveParticipants(btn)",ctx);
 assert.equal(get("participantStatus").textContent,"Could not save the game. Please retry.");
 assert.equal(get("names").value,"A\nB");
 vm.runInContext("send=async()=>{g=next;hostPaint();return true}",ctx);
 await vm.runInContext("saveParticipants(btn)",ctx);
 assert.equal(get("participantStatus").textContent,"Saved 2 teams! Questions are unlocked.");
 assert(!get("game").innerHTML.includes("Save your teams in Participants"));
});

test("five 20-second standings breaks automatically continue on the server clock",()=>{
 let g=act(initialGame(),{type:"setup",names:["A","B"]});
 for(const round of [0,1]){
  for(let id=24;id>=0;id--){g=act(g,{type:"select",id});g=act(g,{type:"board"});}
  g=act(g,{type:"review"});
  assert.deepEqual(g.reviewOrder,[0,5,10,15,20,1,6,11,16,21,2,7,12,17,22,3,8,13,18,23,4,9,14,19,24]);
  g=act(g,{type:"reveal"});
  for(let category=0;category<5;category++){
   for(let row=0;row<5;row++){
    assert.equal(g.current,category+row*5);
    g=act(g,{type:"grade",id:"1",card:g.current,correct:true});
    if(row<4){assert(!categoryComplete(g));assert.throws(()=>act(g,{type:"categoryStandings"}));g=act(g,{type:"reveal"});}
   }
   assert(categoryComplete(g));
   const start=100000+category*30000;
   g=act(g,{type:"categoryStandings"},start);
   assert.equal(g.deadline,start+20000);
   const tv=tvView(g);
   assert.equal(tv.phase,"categoryStandings");
   assert.equal(tv.breakCategory,g.categories[round][category].name);
   assert.equal(tv.card,null);
   assert.equal(tv.players[0].score,(round===1?7500:0)+(category+1)*1500*(round+1));
   assert.equal(resolveTimedState(g,start+19999),g);
   const next=resolveTimedState(g,start+20000);
   assert.equal(next.revision,g.revision+1);
   assert.equal(next.deadline,null);
   assert.deepEqual(resolveTimedState(g,start+30000),next);
   assert.equal(resolveTimedState(next,start+30000),next);
   if(category<4){assert.equal(next.phase,"review");assert.equal(next.current,category+1);assert.equal(next.revealed,(category+1)*5+1);}
   else{assert.equal(next.phase,"standings");assert.equal(next.current,null);}
   assert.deepEqual(act(g,{type:"continueCategory"},start+1000),next);
   g=next;
  }
  g=act(g,{type:"advance"});
 }
 assert.equal(g.phase,"wager");assert.equal(tvView(g).players[0].score,22500);
});

test("TV shows compact ranked standings during play and hides them on full standings",async()=>{
 const vm=await import("node:vm");
 const html=renderScreen("tv","testnonce");
 assert.match(html,/<div class="tv-layout with-side" id="tvLayout"><div id="content"><\/div><aside class="tv-side"/);
 const script=html.match(/<script nonce="testnonce">([\s\S]*?)<\/script>/)[1];
 const els=new Map(),get=id=>{if(!els.has(id))els.set(id,{innerHTML:"",textContent:"",className:"",style:{},hidden:false});return els.get(id)};
 let game=act(initialGame(),{type:"setup",names:["A","B","C"]});
 const ctx=vm.createContext({document:{body:{dataset:{role:"tv"}},getElementById:get,addEventListener(){}},window:{addEventListener(){}},fetch:()=>new Promise(()=>{}),setInterval(){},structuredClone,state:tvView(game)});
 vm.runInContext(script,ctx);
 const paint=state=>{ctx.state=state;vm.runInContext("g=state;tvPaint()",ctx)};
 paint(tvView(game));
 assert.equal(get("compact").hidden,false);
 assert.match(get("compact").innerHTML,/Live standings/);assert.match(get("compact").innerHTML,/side-rank/);
 assert.equal(get("tvLayout").className,"tv-layout with-side");
 game=act(game,{type:"select",id:0});
 paint(tvView(game));assert.equal(get("compact").hidden,false);assert.match(get("content").innerHTML,/Write your answer/);
 game=act(game,{type:"board"});
 for(let id=1;id<25;id++){game=act(game,{type:"select",id});game=act(game,{type:"board"});}
 game=act(game,{type:"review"});
 for(let i=0;i<5;i++){game=act(game,{type:"reveal"});game=act(game,{type:"grade",id:"2",card:game.current,correct:true});}
 game=act(game,{type:"chips",values:[4,7,1]});
 paint(tvView(game));assert.match(get("compact").innerHTML,/7 chips/);assert.match(get("compact").innerHTML,/1,500/);assert(get("compact").innerHTML.indexOf('>B</span>')<get("compact").innerHTML.indexOf('>A</span>'));
 game=act(game,{type:"categoryStandings"});
 paint(tvView(game));assert.equal(get("compact").hidden,true);assert.equal(get("compact").innerHTML,"");assert.equal(get("tvLayout").className,"tv-layout");assert.match(get("content").innerHTML,/Updated standings/);
 paint(tvView(resolveTimedState(game,game.deadline)));assert.equal(get("compact").hidden,false);
});

test("digital chips are backward compatible, independent of points, and reset",()=>{
 let g=act(initialGame(),{type:"setup",names:["Elves","Reindeer"]});
 delete g.players[0].chips;
 assert.equal(tvView(g).players[0].chips,0);
 g=act(g,{type:"chips",values:[5,3]});
 assert.deepEqual(tvView(g).players.map(p=>p.chips),[5,3]);
 assert.throws(()=>act(g,{type:"chips",values:[-1,3]}));
 assert.throws(()=>act(g,{type:"chips",values:[1.5,3]}));
 assert.throws(()=>act(g,{type:"chips",values:[1]}));
 g=act(g,{type:"chips",values:[4,3]});
 assert.equal(total(g.players[0]),0);
 g.phase="standings";
 g=act(g,{type:"advance"});
 assert.equal(g.round,1);
 assert.deepEqual(tvView(g).players.map(p=>p.chips),[4,3]);
 g=act(g,{type:"reset"});
 assert.deepEqual(tvView(g).players.map(p=>p.chips),[0,0]);
 const html=renderScreen("host","testnonce");
 assert(html.includes('id="chips"'));
 assert(html.includes('song-answer-sheet.pdf'));
});


test("reset can clear participants while keeping question banks and timers",()=>{
 let g=act(initialGame(),{type:"setup",names:["Elves","Reindeer"]});
 g=act(g,{type:"chips",values:[5,3]});
 g=act(g,{type:"settings",duration:43,finalDuration:81});
 g.players[0].rounds[0]=100;
 const reset=act(g,{type:"reset",clearTeams:true});
 assert.deepEqual(reset.players,[]);
 assert.deepEqual(reset.categories,g.categories);
 assert.deepEqual(reset.final,g.final);
 assert.equal(reset.duration,43);assert.equal(reset.finalDuration,81);
 assert.deepEqual(reset.played,[[],[]]);assert.equal(reset.round,0);assert.equal(reset.phase,"board");
 assert(renderScreen("host","testnonce").includes('data-action="resetTeams"'));
});


test("final is worth 1000 points even for a zero-score team, never subtracts points",()=>{
 let g=act(initialGame(),{type:"setup",names:["A","B"]});
 g.players[1].rounds[0]=500;g.players[1].wager=500;g.round=1;g.phase="standings";
 g=act(g,{type:"advance"});g=act(g,{type:"finalQuestion"});g=act(g,{type:"finalAnswer"});
 g=act(g,{type:"finalScore",id:"1",correct:true});g=act(g,{type:"winner"});
 assert.deepEqual(tvView(g).players.map(p=>p.score),[1000,500]);
});
