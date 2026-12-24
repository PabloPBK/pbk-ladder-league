const css = `
.chip-row{display:grid;grid-template-columns:minmax(0,1fr) 65px;gap:6px;align-items:center;padding:10px 0;border-bottom:1px solid var(--border)}.chip-row input{padding:7px}.chip-row .row{grid-column:1/-1;gap:6px}.chip-row button{font-size:.82rem;padding:6px 9px}.chip-label{color:var(--gold);font-size:.73em;font-weight:650;white-space:nowrap}.side-name .chip-label{display:inline-block;margin-left:.35em}.scoreLine .chip-label{margin-left:.5em}.chip-help{margin-bottom:8px;font-size:.85rem}
:root{color-scheme:dark;--bg:#101f27;--panel:#19343a;--light:#f8f1de;--gold:#f6c76d;--teal:#65d0b8;--muted:#a8c0bf;--border:#35565a}*{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at top,#24474a,#101f27 70%);color:var(--light);font:16px/1.4 system-ui,sans-serif;min-height:100vh}button,input,textarea,select{font:inherit}button,a.btn{background:#255653;border:1px solid #528780;color:var(--light);border-radius:9px;padding:10px 15px;cursor:pointer;text-decoration:none;font-weight:700}button:hover,a.btn:hover{background:#387c73}button:disabled{opacity:.35;cursor:not-allowed}button.primary{background:var(--gold);color:#192828;border-color:var(--gold)}button.danger{background:#643c3d}input,textarea,select{width:100%;background:#0e252b;border:1px solid var(--border);color:var(--light);border-radius:8px;padding:10px}textarea{min-height:90px;resize:vertical}label{display:block;color:var(--muted);font-size:.88rem;margin-bottom:6px}h1,h2,h3,p{margin:0}header{display:flex;justify-content:space-between;align-items:center;gap:14px;padding:20px 28px;border-bottom:1px solid var(--border);flex-wrap:wrap}header h1{font-size:1.25rem;letter-spacing:.035em}small,.muted{color:var(--muted)}.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.spread{justify-content:space-between}.shell{max-width:1450px;margin:auto;padding:24px;display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:20px}.panel{background:#162e33;border:1px solid var(--border);border-radius:16px;padding:20px;margin-bottom:16px}.panel h2{font-size:1.15rem;margin-bottom:14px}.gap{display:grid;gap:12px}.board{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;margin:18px 0}.cat{min-height:65px;display:grid;place-items:center;text-align:center;font-weight:800;color:var(--teal);padding:8px;background:#173d40;border-radius:10px;font-size:clamp(.72rem,1.5vw,1.1rem);overflow-wrap:anywhere}.tile{font-size:clamp(1rem,2.2vw,2rem);color:var(--gold);background:linear-gradient(150deg,#306760,#25464b);padding:15px 3px;min-height:55px;border-radius:10px;text-align:center;font-weight:850}.tile.used{color:#55716e;background:#182b31;opacity:.5}.clue{min-height:290px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:18px;padding:32px 12px}.clue h2{font-size:clamp(1.6rem,4vw,4rem);max-width:1050px;line-height:1.15;text-wrap:balance}.tag{font-size:1rem;text-transform:uppercase;letter-spacing:.14em;color:var(--gold);font-weight:800}.timer{color:var(--gold);font-size:2.3rem;font-weight:800;font-variant-numeric:tabular-nums}.answer{color:var(--teal);font-size:clamp(1.4rem,3.5vw,3.5rem);font-weight:800}.scoreRow{display:grid;grid-template-columns:1fr auto;gap:10px;align-items:center;padding:12px 0;border-bottom:1px solid var(--border)}.scoreRow b{color:var(--gold);font-variant-numeric:tabular-nums}.scoreRow input{max-width:100px}.scoreList{display:grid;gap:6px}.scoreLine{display:flex;align-items:center;justify-content:space-between;gap:20px;padding:12px 18px;border-radius:10px;background:#244349}.scoreLine:first-child{background:#385b54}.scoreLine strong{color:var(--gold);font-size:1.3em}.alert{color:#ffd0c2;padding:12px 20px;background:#5c3536;border-radius:10px;margin:10px 24px;display:none}.tv{padding:3vh 4vw;min-height:100vh;display:flex;flex-direction:column;gap:2vh;max-width:1900px;margin:auto}.tv header{padding:0 0 1.5vh;border-bottom:1px solid var(--border)}.tv h1{font-size:clamp(1.3rem,3vw,2.8rem);color:var(--gold)}.tv #content{flex:1;display:flex;flex-direction:column}.tv .board{gap:1vw;flex:1;margin:1vh 0;grid-auto-rows:1fr}.tv .cat{font-size:clamp(1rem,2.1vw,2.2rem);min-height:10vh}.tv .tile{display:grid;place-items:center;font-size:clamp(1.6rem,4vw,4.8rem);min-height:9vh}.tv .clue{flex:1;min-height:58vh}.tv .clue h2{font-size:clamp(2rem,5.4vw,6rem)}.tv .timer{font-size:clamp(2rem,5vw,5rem)}.tv .scoresCompact{display:flex;justify-content:center;gap:12px;flex-wrap:wrap}.tv .scoresCompact div{background:#19383e;padding:10px 20px;border-radius:12px;font-size:clamp(1rem,1.8vw,2rem)}.tv .scoresCompact strong{color:var(--gold);margin-left:12px}.tv .scoreLine{font-size:clamp(1.3rem,3.2vw,3.5rem);padding:1.5vh 3vw}.tv .winner{color:var(--gold);font-size:clamp(2rem,6vw,6rem);animation:shine 1.5s ease-in-out infinite alternate;text-align:center}.tv .winnerSpark{color:var(--teal);font-size:2rem;text-align:center;letter-spacing:1rem}@keyframes shine{from{text-shadow:0 0 0 #f6c76d}to{text-shadow:0 0 26px #e7b65488}}.login{width:min(440px,92vw);margin:12vh auto;text-align:center}.login h1{font-size:2rem;color:var(--gold)}.login form{margin-top:25px;text-align:left}.login button{width:100%;margin-top:16px}.print{display:none}.editCard{display:grid;gap:6px;padding:12px;border:1px solid var(--border);border-radius:8px}.editCard textarea{min-height:55px}
.shell.editor-mode{grid-template-columns:minmax(0,1fr)}.shell.editor-mode aside,.shell.editor-mode #game{display:none}body.editing header [data-action="print"],body.editing header [data-action="downloadPdf"],body.editing header [data-action="reset"],body.editing header [data-action="openEditor"]{display:none}.editor-toolbar{position:sticky;top:0;z-index:10;background:#162e33;border-bottom:1px solid var(--border);padding:12px 0 16px;display:grid;gap:12px}.editor-toolbar h2{margin:0;font-size:1.4rem}.editor-toolbar .row{gap:8px}.editor-category{border:1px solid var(--border);border-radius:12px;margin-top:20px;padding:16px;display:grid;gap:12px;min-width:0}.editor-category h3{color:var(--teal)}.editor-category legend{color:var(--teal);font-weight:800;padding:0 8px}.editor-category .category-name{max-width:540px}.editor-question{display:grid;grid-template-columns:100px minmax(0,2fr) minmax(0,1fr);gap:12px;align-items:start;padding:12px 0;border-top:1px solid var(--border)}.editor-question .value{color:var(--gold);font-weight:800;padding-top:26px}.editor-question textarea{min-height:76px;max-width:100%;display:block}.editor-status{min-height:1.4em}.editor-status.dirty{color:var(--gold)}.editor-status.saved{color:var(--teal)}.editor-status.failed{color:#ffd0c2}.editor-category input:disabled,.editor-category textarea:disabled{opacity:.7}.editor-final{max-width:900px}.editor-final textarea{min-height:100px}@media(max-width:650px){.editor-question{grid-template-columns:1fr;gap:5px}.editor-question .value{padding-top:0}.editor-category{padding:12px}.editor-toolbar{position:static}}
.tv-layout{display:flex;flex:1;min-width:0;gap:clamp(10px,1.6vw,28px);align-items:stretch}.tv-layout #content{min-width:0;flex:1}.tv-side[hidden]{display:none!important}.tv-side{flex:0 0 clamp(160px,16vw,270px);align-self:flex-start;min-width:0;border:1px solid var(--border);background:#162e33;border-radius:14px;padding:clamp(9px,1vw,18px);max-height:78vh;overflow:auto}.tv-side h2{font-size:clamp(.88rem,1.35vw,1.45rem);color:var(--teal);margin:0 0 10px;line-height:1.2}.tv-side .side-list{display:grid;gap:5px}.tv-side .side-row{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:8px;padding:8px 5px;border-bottom:1px solid var(--border);font-size:clamp(.8rem,1.2vw,1.3rem);line-height:1.2}.tv-side .side-row:last-child{border-bottom:0}.tv-side .side-rank{color:var(--muted);font-size:.8em;min-width:1.4em}.tv-side .side-name{overflow-wrap:anywhere}.tv-side .side-score{font-weight:800;color:var(--gold);font-variant-numeric:tabular-nums;white-space:nowrap}.tv-side .side-list.dense{gap:2px}.tv-side .dense .side-row{font-size:clamp(.7rem,.95vw,1rem);padding:4px 3px;gap:5px}.tv-layout.with-side .clue h2{font-size:clamp(1.8rem,4.6vw,5rem)}.tv-layout.with-side .cat{font-size:clamp(.82rem,1.65vw,1.8rem)}.tv-layout.with-side .tile{font-size:clamp(1.3rem,3.2vw,4rem)}
@media(max-width:650px){.tv-layout{flex-direction:column}.tv-side{width:100%;flex:none;max-height:28vh}.tv-side .side-list{grid-template-columns:repeat(2,minmax(0,1fr));column-gap:10px}.tv-side .side-row{padding:6px 3px}.tv-layout.with-side .clue{min-height:45vh}}
@media(max-width:850px){.shell{grid-template-columns:1fr;padding:10px}.panel{padding:14px}header{padding:14px}.board{gap:4px}.cat{padding:4px}.tile{min-height:45px}.clue{min-height:230px}}
@media(prefers-reduced-motion:reduce){*{animation:none!important}}@media print{body{background:white;color:black}header,.shell,.alert,.tv{display:none!important}.print{display:block;color:black;font:11pt/1.2 Arial,sans-serif}.print .sheet{break-after:page;padding:0}.print .sheet:last-child{break-after:auto}.print h1{font-size:21pt;text-align:center;margin:0 0 10pt}.print table{width:100%;border-collapse:collapse;table-layout:fixed;margin:10pt 0}.print th,.print td{border:1px solid #444;padding:6pt;text-align:center;overflow-wrap:anywhere}.print th:first-child,.print td:first-child{width:12%}.print td{height:51pt;vertical-align:bottom}.print .line{border-bottom:1px solid black;margin:15pt 0}.print .note{font-size:9pt}.print h2{margin:12pt 0;font-size:15pt}@page{size:letter portrait;margin:.5in}}
`;
const client = String.raw`
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=v=>Number(v).toLocaleString('en-US');
const isTV=document.body.dataset.role==='tv';
let g=null,working=false,loading=false,editRound=0,editorOpen=false,boardDrafts=null,finalDraft=null;

const roundName=r=>r===0?'Round 1 • Classic':'Round 2 • Double Points';
function button(label,action,cls='',disabled=false){return '<button data-action="'+esc(action)+'" class="'+cls+'" '+(disabled?'disabled':'')+'>'+esc(label)+'</button>'}
function fail(e){const x=$('error');x.textContent=e.message||e;x.style.display='block'}
function clearError(){ $('error').style.display='none'; }
async function request(url,options){const r=await fetch(url,{cache:'no-store',...options});if(r.status===401){location.reload();throw Error('Session expired.')}const d=await r.json();if(!r.ok)throw Error(d.error||'Request failed');return d}
async function load(){if(working||loading)return;loading=true;try{const next=await request('/family-game/state?view='+(isTV?'tv':'host'));if(working)return;if(!g||next.revision>g.revision){g=next;paint()}clearError();$('connection').textContent='Connected'}catch(e){fail(e);$('connection').textContent='Reconnecting…'}finally{loading=false}}
async function send(action){if(working)return false;working=true;clearError();try{g=await request('/family-game/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...action,revision:g.revision})});paint();return true}catch(e){fail(e);return false}finally{working=false}}
function board(cats,used,round,interactive,locked=false){let h='<div class="board">';for(const c of cats)h+='<div class="cat">'+esc(c)+'</div>';for(let id=0;id<25;id++){const val=(Math.floor(id/5)+1)*100*(round+1),done=used.includes(id);h+=interactive?'<button data-action="select:'+id+'" class="tile '+(done?'used':'')+'" '+((done||locked)?'disabled':'')+'>'+ (done?'—':fmt(val))+'</button>':'<div class="tile '+(done?'used':'')+'">'+(done?'—':fmt(val))+'</div>'}return h+'</div>'}
function sorted(players){return [...players].sort((a,b)=>score(b)-score(a))}
function score(p){return p.score??(p.rounds[0]+p.rounds[1]+(g.phase==='winner'?(p.finalCorrect?p.wager:-p.wager):0))}
function chipLabel(p){const n=p.chips??0;return g.phase==='winner'?'':' <small class="chip-label">'+n+' '+(n===1?'chip':'chips')+'</small>'}
function scoreList(players){let prior=null,rank=0;return '<div class="scoreList">'+sorted(players).map((p,i)=>{const s=score(p);if(prior!==s)rank=i+1;prior=s;return '<div class="scoreLine"><span>'+rank+'. '+esc(p.name)+chipLabel(p)+'</span><strong>'+fmt(s)+'</strong></div>'}).join('')+'</div>'}
function compact(){
 let prior=null,rank=0;
 const players=sorted(g.players);
 return '<h2>Live standings</h2>'+(players.length?'<div class="side-list'+(players.length>10?' dense':'')+'">'+players.map((p,i)=>{
  const s=score(p);if(prior!==s)rank=i+1;prior=s;
  return '<div class="side-row"><span class="side-rank">'+rank+'.</span><span class="side-name"><span>'+esc(p.name)+'</span>'+chipLabel(p)+'</span><strong class="side-score">'+fmt(s)+'</strong></div>';
 }).join('')+'</div>':'<small>No participants yet</small>');
}
function timed(){return '<div class="timer" id="timer"></div>'}
function question(title,subtitle,answer,timer=false){return '<section class="clue"><div class="tag">'+esc(subtitle)+'</div><h2>'+esc(title)+'</h2>'+(timer?timed():'')+(answer?'<div class="answer">'+esc(answer)+'</div>':'')+'</section>'}
function tvPaint(){
  $('roundLabel').textContent=roundName(g.round);
  let h='';
  switch(g.phase){
    case 'board':h=board(g.categories,g.played,g.round,false);break;
    case 'question':h=question(g.card.question,g.card.category+' · '+fmt(g.card.points)+' POINTS',null,true);h+='<p class="muted" style="text-align:center">Write your answer on your sheet</p>';break;
    case 'review':h=g.card?question(g.card.question,'Answer '+(g.reviewIndex??g.revealed)+' / 25 · '+g.card.category+' · '+fmt(g.card.points)+' points',g.card.answer):question('Time to grade your sheets.','Answer review');break;
    case 'categoryStandings':h='<h2 class="tag">Category complete · '+esc(g.breakCategory)+'</h2><h2 style="text-align:center;margin:10px 0 18px">Updated standings</h2>'+scoreList(g.players)+'<div style="text-align:center;margin-top:18px"><p class="muted">'+(g.revealed===25?'Round totals in':'Next category in')+'</p>'+timed()+'</div>';break;
    case 'standings':h='<h2 class="tag">Cumulative standings</h2>'+scoreList(g.players);break;
    case 'wager':h=question(g.final.category,'Final question · Write your wager');break;
    case 'finalQuestion':h=question(g.final.question,'Final question · '+g.final.category,null,true);break;
    case 'finalAnswer':h=question(g.final.question,'Final answer',g.final.answer);break;
    case 'winner':{let top=sorted(g.players);let winners=top.filter(p=>score(p)===score(top[0]));h='<div class="winnerSpark">✦ ✦ ✦</div><div class="winner">'+esc(winners.map(p=>p.name).join(' & '))+'</div><h2 style="text-align:center">Family Game Night '+(winners.length===1?'Champion':'Champions')+'</h2>'+scoreList(top);break}
  }
  $('content').innerHTML=h;
  const fullStandings=['categoryStandings','standings','winner'].includes(g.phase);
  $('tvLayout').className='tv-layout'+(fullStandings?'':' with-side');
  $('compact').hidden=fullStandings;
  $('compact').innerHTML=fullStandings?'':compact();
  tick();
}
function gradePanel(id,points){
 const rows=g.players.map(p=>{
   const mark=p.grades?.[g.round]?.[id];
   return '<div class="scoreRow"><div><strong>'+esc(p.name)+'</strong><br><small>Round: '+fmt(p.rounds[g.round])+' · '+(mark===true?'+'+fmt(points)+' awarded':mark===false?'No points':'Not marked')+'</small></div><div class="row">'+button('Correct +'+fmt(points),'grade:'+p.id+':1',mark===true?'primary':'')+button('No points','grade:'+p.id+':0',mark===false?'danger':'')+'</div></div>';
 }).join('');
 return '<div class="panel"><h2>Grade this answer</h2><p class="muted">Have teams swap sheets and report who answered correctly. Mark correct to award points. Unmarked or incorrect answers earn zero.</p>'+rows+'</div>';
}
function hostPaint(){
  $('roundLabel').textContent=roundName(g.round);
  const p=g.phase,played=g.played[g.round],cat=g.categories[g.round],id=g.current,c=id===null?null:cat[id%5].cards[Math.floor(id/5)];
  let h='',controls='';
  if(p==='board'){h='<div class="row spread"><h2>Game board</h2><small>'+played.length+'/25 played</small></div>'+(!g.players.length?'<p class="muted">Save your teams in Participants to unlock the questions.</p>':'')+board(cat.map(c=>c.name),played,g.round,true,!g.players.length);controls=button('Begin answer review','review','primary',played.length!==25)}
  if(p==='question'){h=question(c.question,cat[id%5].name+' · '+fmt((Math.floor(id/5)+1)*100*(g.round+1))+' points',null,true);controls=button('Back to board','board','primary')+button('Restart timer','restartTimer')+button('Stop timer','stopTimer')}
  if(p==='review'){
    if(c){
      const order=g.reviewOrder??played,index=order.indexOf(id),val=(Math.floor(id/5)+1)*100*(g.round+1);
      h=question(c.question,'Answer '+(index+1)+' of 25 · '+cat[id%5].name+' · '+fmt(val)+' points',c.answer)+gradePanel(id,val);
      controls=button('Previous answer','reviewCard:'+(index-1),'',index===0);
      if(index+1<g.revealed)controls+=button('Next answer','reviewCard:'+(index+1),'primary');
      else if(order.slice(0,g.revealed).filter(card=>card%5===id%5).length===5)controls+=button('Finish category · Show standings','categoryStandings','primary');
      else if(g.revealed<25)controls+=button('Reveal next answer','reveal','primary');
      else controls+=button('Review round totals','standings','primary');
    }else{
      h=question('Swap answer sheets with another team','Review five answers per category');
      controls=button('Reveal first answer','reveal','primary');
    }
  }
  if(p==='categoryStandings'){
    const next=(g.reviewOrder??played)[g.revealed];
    h='<h2>Category complete: '+esc(cat[id%5].name)+'</h2><p class="muted">Updated cumulative standings are on the TV for 20 seconds.</p>'+scoreList(g.players)+'<div class="clue" style="min-height:120px;padding:12px"><p class="muted">'+(next===undefined?'Round totals in':'Next: '+esc(cat[next%5].name))+'</p>'+timed()+'</div>';
    controls=button('Continue now','continueCategory','primary');
  }
  if(p==='standings'){h='<h2>Round totals</h2><p class="muted">Points from marked answers are already included. Adjust totals here only if a correction is needed. Overall standings update on the TV.</p>'+g.players.map(p=>'<div class="scoreRow"><span>'+esc(p.name)+' · cumulative '+fmt(score(p))+'</span><div class="row"><input type="number" min="0" max="'+(g.round===0?7500:15000)+'" id="s'+esc(p.id)+'" value="'+p.rounds[g.round]+'" aria-label="Round score"></div></div>').join('');controls=button('Save score adjustments','scores','primary')+button(g.round===0?'Start Double Points':'Start final round','advance')}
  if(p==='wager'){h='<h2>Final category: '+esc(g.final.category)+'</h2><p class="muted">Collect written wagers and enter them below before revealing the question.</p>'+g.players.map(p=>'<div class="scoreRow"><span>'+esc(p.name)+' · max '+fmt(score(p))+'</span><div class="row"><input type="number" min="0" max="'+score(p)+'" id="w'+esc(p.id)+'" value="'+p.wager+'" aria-label="Wager"></div></div>').join('');controls=button('Save all wagers','wagers','primary')+button('Present final question','finalQuestion')}
  if(p==='finalQuestion'){h=question(g.final.question,g.final.category,null,true);controls=button('Reveal final answer','finalAnswer','primary')+button('Restart timer','restartTimer')+button('Stop timer','stopTimer')}
  if(p==='finalAnswer'){h=question(g.final.question,'Final answer',g.final.answer)+g.players.map(p=>'<div class="scoreRow"><span>'+esc(p.name)+' · wager '+fmt(p.wager)+'</span><div class="row">'+button('Correct','finalScore:'+p.id+':1',p.finalCorrect?'primary':'')+button('Incorrect','finalScore:'+p.id+':0',!p.finalCorrect?'danger':'')+'</div></div>').join('');controls=button('Celebrate winners','winner','primary')}
  if(p==='winner'){h='<h2>Final standings</h2>'+scoreList(g.players);controls=button('Reset game','reset','danger')}
  $('game').innerHTML=h+'<div class="row">'+controls+'</div>';
  $('standings').innerHTML=scoreList(g.players)||'<p>Add participants to begin.</p>';
  if(!editorOpen){setupPaint();chipsPaint();}
  printPaint();tick();
}
function chipsPaint(){
  $('chips').innerHTML='<h2>Guess the Song · Chips</h2><p class="muted chip-help">1 correct song = 1 chip. Redeem a chip to choose up to 3 questions. Chips do not change points.</p><a class="btn" style="display:inline-block;margin-bottom:8px;font-size:.85rem" href="/family-game/song-answer-sheet.pdf">Song answer sheet PDF</a>'+(g.players.length?g.players.map(p=>'<div class="chip-row"><label for="chip'+esc(p.id)+'">'+esc(p.name)+'</label><input type="number" min="0" max="100" step="1" id="chip'+esc(p.id)+'" value="'+(p.chips??0)+'" aria-label="Chip balance for '+esc(p.name)+'"><div class="row">'+button('Award +1','chip:'+p.id+':1')+button('Redeem 1','chip:'+p.id+':-1')+'</div></div>').join('')+'<div style="margin-top:12px">'+button('Save chip balances','chips','primary')+'</div>':'<p class="muted">Save participants to award chips.</p>');
}
function setupPaint(){
  const locked=g.played.some(p=>p.length)||g.phase!=='board';
  $('setup').innerHTML='<h2>Participants</h2><label for="mode">Play as</label><select id="mode" '+(locked?'disabled':'')+'><option value="teams" '+(g.mode==='teams'?'selected':'')+'>Teams</option><option value="individuals" '+(g.mode==='individuals'?'selected':'')+'>Individuals</option></select><label for="names" style="margin-top:12px">One name per line</label><textarea id="names" '+(locked?'disabled':'')+'>'+esc(g.players.map(p=>p.name).join('\n'))+'</textarea><div class="row" style="margin-top:10px">'+button('Save participants','setup','primary',locked)+'</div><p id="participantStatus" class="editor-status '+(g.players.length?'saved':'dirty')+'" role="status" aria-live="polite" style="margin-top:10px">'+(g.players.length?g.players.length+' saved '+(g.mode==='teams'?'teams':'players')+'.':'No participants saved yet.')+'</p>';
  $('settings').innerHTML='<h2>Timers (seconds)</h2><div class="gap"><div><label for="duration">Regular question</label><input id="duration" type="number" min="5" max="180" value="'+g.duration+'"></div><div><label for="finalDuration">Final question</label><input id="finalDuration" type="number" min="5" max="300" value="'+g.finalDuration+'"></div>'+button('Save timers','settings')+'</div>';
}
function participantStatus(message,kind){
 const status=$('participantStatus');if(status){status.textContent=message;status.className='editor-status '+kind}
}
async function saveParticipants(b){
 if(working){participantStatus('Another update is in progress. Please wait.','dirty');return}
 const mode=$('mode').value,names=$('names').value.split(/\n/).map(s=>s.trim()).filter(Boolean);
 if(!names.length||names.length>20||names.some(n=>n.length>50)){participantStatus('Enter 1–20 names, one per line (50 characters max).','failed');return}
 if(new Set(names.map(n=>n.toLowerCase())).size!==names.length){participantStatus('Team or player names must be unique.','failed');return}
 participantStatus('Saving '+names.length+' '+(mode==='teams'?'teams':'players')+'…','dirty');
 b.disabled=true;$('names').disabled=true;$('mode').disabled=true;
 try{
   const saved=await send({type:'setup',mode,names});
   if(saved){participantStatus('Saved '+g.players.length+' '+(g.mode==='teams'?'teams':'players')+'! Questions are unlocked.','saved')}
   else{participantStatus($('error').textContent||'Save failed. Please try again.','failed')}
 }finally{
   b.disabled=false;
   if(g.phase==='board'&&!g.played.some(x=>x.length)){$('names').disabled=false;$('mode').disabled=false}
 }
}
function editorLocked(){return editRound===2?['wager','finalQuestion','finalAnswer','winner'].includes(g.phase):g.played[editRound].length>0}
function captureDraft(){
 if(!editorOpen||!boardDrafts||!$('editorStatus'))return;
 if(editRound===2){finalDraft={category:$('finalCat').value,question:$('finalQ').value,answer:$('finalA').value};return}
 boardDrafts[editRound]=[0,1,2,3,4].map(c=>({name:$('catName'+c).value,cards:[0,1,2,3,4].map(i=>({question:$('q'+c+'-'+i).value,answer:$('a'+c+'-'+i).value}))}));
}
function dirty(r){return r===2?JSON.stringify(finalDraft)!==JSON.stringify(g.final):JSON.stringify(boardDrafts[r])!==JSON.stringify(g.categories[r])}
function markEditor(message,kind='dirty'){const el=$('editorStatus');if(el){el.textContent=message;el.className='editor-status '+kind}}
function editorPaint(){
 const locked=editorLocked(),disabled=locked?' disabled':'';
 const labels=['Round 1 · Jeopardy','Round 2 · Double Jeopardy','Final Jeopardy'];
 let h='<div class="editor-toolbar"><div class="row spread"><h2>Question editor</h2><div class="row">'+button('Download both sheets','downloadPdf')+(editRound!==2?button('Download this round','downloadRound:'+(editRound+1)):'')+button('Close editor','closeEditor')+'</div></div><div class="row spread"><div class="row">'+labels.map((label,r)=>button(label,'openRound:'+r,editRound===r?'primary':'')).join('')+'</div>'+button(editRound===2?'Save final question':'Save all 25 questions','saveBoard','primary',locked)+'</div><p class="editor-status muted" id="editorStatus" role="status" aria-live="polite"></p></div>';
 if(editRound===2){
  h+='<section class="editor-category editor-final"><h3>Final Jeopardy</h3><label for="finalCat">Category</label><input id="finalCat" maxlength="70" value="'+esc(finalDraft.category)+'"'+disabled+'><label for="finalQ">Question</label><textarea id="finalQ" maxlength="500"'+disabled+'>'+esc(finalDraft.question)+'</textarea><label for="finalA">Answer</label><textarea id="finalA" maxlength="300"'+disabled+'>'+esc(finalDraft.answer)+'</textarea></section>';
 }else{
  h+=boardDrafts[editRound].map((cat,c)=>'<fieldset class="editor-category"'+disabled+'><legend>Category '+(c+1)+'</legend><div class="category-name"><label for="catName'+c+'">Category name</label><input id="catName'+c+'" maxlength="42" value="'+esc(cat.name)+'"></div>'+cat.cards.map((card,i)=>'<div class="editor-question"><div class="value">'+fmt((i+1)*100*(editRound+1))+' points</div><div><label for="q'+c+'-'+i+'">Question</label><textarea id="q'+c+'-'+i+'" maxlength="500">'+esc(card.question)+'</textarea></div><div><label for="a'+c+'-'+i+'">Answer</label><textarea id="a'+c+'-'+i+'" maxlength="300">'+esc(card.answer)+'</textarea></div></div>').join('')+'</fieldset>').join('');
 }
 $('editor').innerHTML=h;$('editor').style.display='block';
 if(locked)markEditor('This board is read-only because play has started.','muted');
 else if(dirty(editRound))markEditor('Unsaved changes');
 else markEditor(editRound===2?'Edit the final category, question and answer.':'All 25 questions · 5 categories. Save the whole round when you finish.','muted');
}
function openEditor(){if(editorOpen)return;editorOpen=true;editRound=g.round;boardDrafts=structuredClone(g.categories);finalDraft=structuredClone(g.final);document.body.classList.add('editing');document.querySelector('.shell').classList.add('editor-mode');editorPaint();window.scrollTo(0,0)}
function closeEditor(){captureDraft();if([0,1,2].some(dirty)&&!confirm('You have unsaved question changes. Close without saving?'))return;editorOpen=false;$('editor').style.display='none';document.body.classList.remove('editing');document.querySelector('.shell').classList.remove('editor-mode');setupPaint();window.scrollTo(0,0)}
async function saveBoard(){
 if(editorLocked()||working)return;captureDraft();const target=editRound;
 const payload=target===2?{type:'editFinal',...finalDraft}:{type:'editBoard',round:target,categories:boardDrafts[target]};
 markEditor('Saving…','muted');$('editor').inert=true;
 const ok=await send(payload);$('editor').inert=false;
 if(ok){if(target===2)finalDraft=structuredClone(g.final);else boardDrafts[target]=structuredClone(g.categories[target]);editorPaint();const others=[0,1,2].filter(r=>r!==target).some(dirty);markEditor((target===2?'Final question saved.':'All 25 questions saved.')+(others?' Other boards have unsaved changes.':''),'saved')}
 else markEditor('Save failed. Your edits have been kept; check the error above and try again.','failed');
}
async function downloadPdf(round){
 if(working)return;
 if(editorOpen){captureDraft();if([0,1,2].some(dirty)&&!confirm('The PDF uses saved category names. Download using the last saved version?'))return}
 clearError();
 try{
  const response=await fetch('/family-game/answer-sheets.pdf?round='+encodeURIComponent(round),{cache:'no-store'});
  if(!response.ok||!response.headers.get('content-type')?.includes('application/pdf')){
   if(response.redirected||response.status===401){location.reload();return}
   const data=await response.json();throw Error(data.error||'Could not download the PDF.');
  }
  const url=URL.createObjectURL(await response.blob());
  const link=document.createElement('a');link.href=url;link.download=round==='all'?'Family_Game_Night_Answer_Sheets.pdf':'Family_Game_Night_Round_'+round+'.pdf';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
 }catch(e){fail(e);if(editorOpen)markEditor(e.message||'PDF download failed.','failed')}
}
function printPaint(){
 $('print').innerHTML=[0,1].map(r=>'<section class="sheet"><h1>Family Game Night — '+esc(roundName(r))+'</h1><p>Name / Team: _________________________________________</p><p class="note">Write each answer in the matching category and point-value cell. Leave blanks if unsure. Grade after the host reveals the answers.</p><table><thead><tr><th>Points</th>'+g.categories[r].map(c=>'<th>'+esc(c.name)+'</th>').join('')+'</tr></thead><tbody>'+[1,2,3,4,5].map(n=>'<tr><th>'+fmt(n*100*(r+1))+'</th>'+'<td>________________</td>'.repeat(5)+'</tr>').join('')+'<tr><th>Subtotal</th>'+'<td></td>'.repeat(5)+'</tr></tbody></table><p>Round total: ____________________</p>'+(r===1?'<h2>Final question</h2><p>Wager: _____________________</p><div class="line"></div><div class="line"></div><p>Final score: _____________________</p>':'')+'</section>').join('');
}
function paint(){if(isTV)tvPaint();else hostPaint()}
function tick(){const el=$('timer');if(!el)return;if(!g.deadline){el.textContent='Timer stopped';return}const seconds=Math.max(0,Math.ceil((g.deadline-Date.now())/1000));el.textContent=seconds===0?(g.phase==='categoryStandings'?'Continuing…':'Time’s up!'):Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')}
document.addEventListener('input',e=>{if(e.target.id==='names'||e.target.id==='mode')participantStatus('Unsaved changes — click Save participants.','dirty');if(editorOpen&&e.target.closest('#editor')&&!editorLocked()){captureDraft();markEditor(dirty(editRound)?'Unsaved changes':'No unsaved changes.','dirty')}});
window.addEventListener('beforeunload',e=>{if(editorOpen&&[0,1,2].some(dirty)){e.preventDefault();e.returnValue=''}});
document.addEventListener('click',async e=>{const b=e.target.closest('button[data-action]');if(!b||b.disabled||!g)return;const [type,id,value]=b.dataset.action.split(':');if(type==='downloadPdf'){await downloadPdf('all');return}if(type==='downloadRound'){await downloadPdf(id);return}if(type==='print'){printPaint();window.print();return}if(type==='setup'){await saveParticipants(b);return}if(working)return;if(type==='openEditor'){openEditor();return}if(type==='closeEditor'){closeEditor();return}if(type==='openRound'){captureDraft();editRound=Number(id);editorPaint();window.scrollTo(0,0);return}if(type==='saveBoard'){await saveBoard();return}if(type==='fullscreen'){if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen?.();return}
 let a={type};
 if(type==='chips'||type==='chip'){
   const values=g.players.map(p=>{const v=$('chip'+p.id).value;return v.trim()===''?NaN:Number(v)});
   if(type==='chip'){const i=g.players.findIndex(p=>p.id===id);if(i<0)return;values[i]+=Number(value)}
   if(values.some(v=>!Number.isInteger(v)||v<0||v>100)){fail(Error('Chip balances must be whole numbers from 0 to 100.'));return}
   a={type:'chips',values};
 }
 if(type==='settings')a={type,duration:Number($('duration').value),finalDuration:Number($('finalDuration').value)};
 if(type==='select')a={type,id:Number(id)};
 if(type==='reviewCard')a={type,index:Number(id)};
 if(type==='grade'){
   a={type,id,card:g.current,correct:value==='1'};
   // Prevent rapid clicks from being ignored or applying to a different card.
   const buttons=Array.from(document.querySelectorAll('#game button[data-action]')).filter(b=>!b.disabled);
   buttons.forEach(b=>b.disabled=true);
   try{await send(a)}finally{buttons.forEach(b=>b.disabled=false)}
   return;
 }
 if(type==='scores')a={type,values:g.players.map(p=>Number($('s'+p.id).value))};
 if(type==='wagers')a={type,values:g.players.map(p=>Number($('w'+p.id).value))};
 if(type==='score')a={type,id,score:Number($('s'+id).value)};
 if(type==='wager')a={type,id,wager:Number($('w'+id).value)};
 if(type==='finalScore')a={type,id,correct:value==='1'};
 if(type==='reset'&&!confirm('Reset all scores, chips and played questions? Your question edits and participants will be retained.'))return;
 if(type==='resetTeams'){if(!confirm('Reset the game and remove all participants? Your questions and timers will be retained.'))return;a={type:'reset',clearTeams:true}}
 if(type==='advance'&&!confirm('Continue to the next round? Check that all scores have been saved.'))return;
 if(type==='finalQuestion'&&!confirm('Start Final? Make sure all wagers are saved.'))return;
 if(type==='winner'&&!confirm('Show the winners? Check all final answers are graded.'))return;
 await send(a);
});
load();setInterval(tick,200);setInterval(()=>{if(isTV||g?.phase==='categoryStandings')load()},1500);
`;
export function renderScreen(role:"host"|"tv",nonce:string){
 const inner=role==="tv"
 ?'<main class="tv"><header><h1>Family Game Night</h1><div class="row"><span id="roundLabel" class="tag"></span><small id="connection">Connecting…</small><button data-action="fullscreen">Full screen</button></div></header><div class="tv-layout with-side" id="tvLayout"><div id="content"></div><aside class="tv-side" id="compact" aria-label="Live standings"></aside></div></main>'
 :'<header><div><h1>Family Game Night <small> / Host</small></h1><small id="roundLabel"></small></div><div class="row"><small id="connection">Connecting…</small><a class="btn" href="/family-game/tv" target="_blank" rel="noopener">Open TV</a><button data-action="downloadPdf">Download answer sheets PDF</button><button data-action="print">Print sheets</button><button data-action="openEditor">Edit questions</button><button data-action="reset" class="danger">Reset game</button><button data-action="resetTeams" class="danger">Reset &amp; clear teams</button><a class="btn" href="/family-game/logout">Sign out</a></div></header><main class="shell"><div><section class="panel" id="game"><p>Loading game…</p></section><section class="panel" id="editor" style="display:none"></section></div><aside><section class="panel"><h2>Live standings</h2><div id="standings"></div></section><section class="panel" id="chips"></section><section class="panel" id="setup"></section><section class="panel" id="settings"></section><section class="panel"><small>Everyone answers on paper. Review all 25 answers at the end of each round. Swap paper sheets to grade each answer. Mark correct answers on the host screen to add points automatically.</small></section></aside></main><div class="print" id="print"></div>';
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow,noarchive"><title>Family Game Night</title><style>'+css+'</style></head><body data-role="'+role+'"><div id="error" class="alert" role="alert"></div>'+inner+'<script nonce="'+nonce+'">'+client+'</script></body></html>';
}
export function renderLogin(role:"host"|"tv",invalid=false){
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow,noarchive"><title>Family Game Night</title><style>'+css+'</style></head><body><main class="panel login"><div class="tag">Private family event</div><h1>Family Game Night</h1><p class="muted">'+(role==="host"?"Host control panel":"TV display")+'</p>'+(invalid?'<p style="color:#ffd0c2;margin-top:12px">Incorrect password. Try again.</p>':'')+'<form method="POST" action="/family-game/'+role+'"><label for="password">Access password</label><input id="password" type="password" name="password" required autofocus autocomplete="current-password"><button class="primary">Enter game</button></form><p style="margin-top:20px"><a class="btn" href="/family-game/'+(role==="host"?"tv":"host")+'">'+(role==="host"?"TV display":"Host panel")+'</a></p></main></body></html>';
}
