export type Card = { question: string; answer: string };
export type Category = { name: string; cards: Card[] };
export type Player = { id: string; name: string; rounds: [number, number]; wager: number; chips?: number; finalCorrect: boolean; grades?: [Record<number, boolean>, Record<number, boolean>] };
export type Game = {
  revision: number; mode: "teams" | "individuals"; players: Player[]; categories: [Category[], Category[]];
  final: { category: string; question: string; answer: string };
  round: 0 | 1; phase: "board" | "question" | "review" | "categoryStandings" | "standings" | "wager" | "finalQuestion" | "finalAnswer" | "winner";
  played: [number[], number[]]; reviewOrder?: number[]; current: number | null; revealed: number; duration: number; finalDuration: number; deadline: number | null;
};
const category = (name: string, pairs: [string,string][]): Category => ({name, cards: pairs.map(([question,answer])=>({question,answer}))});
export function initialGame(): Game {
  return {
    revision:0, mode:"teams", players:[], round:0, phase:"board", played:[[],[]], current:null, revealed:0, duration:30, finalDuration:60, deadline:null,
    categories:[
      [
        category("Christmas", [["What color is Rudolph's nose?","Red"],["Which plant is traditionally hung for a holiday kiss?","Mistletoe"],["In which city is the famous Rockefeller Center Christmas tree displayed?","New York City"],["What country is widely associated with the tradition of the decorated Christmas tree?","Germany"],["In A Christmas Carol, what is Scrooge's first name?","Ebenezer"]]),
        category("Around the World", [["Which country is home to the Eiffel Tower?","France"],["What is the capital of Canada?","Ottawa"],["Which ocean is the largest?","Pacific Ocean"],["What is the smallest independent country by area?","Vatican City"],["What is the capital of New Zealand?","Wellington"]]),
        category("Movies & TV", [["What is the name of the cowboy in Toy Story?","Woody"],["Which movie features a house lifted by balloons?","Up"],["What fictional town is home to the Simpsons?","Springfield"],["In The Lord of the Rings, what is the name of Gandalf's horse?","Shadowfax"],["Which actress portrays Mary Poppins in the 1964 movie?","Julie Andrews"]]),
        category("Food & Drink", [["What fruit is the main ingredient in guacamole?","Avocado"],["What country is associated with sushi?","Japan"],["What nut is used to make traditional marzipan?","Almond"],["Which spice gives many yellow curries their color?","Turmeric"],["What is the name of the Italian dessert made with coffee-soaked ladyfingers?","Tiramisu"]]),
        category("Science & Nature", [["How many legs does a spider have?","Eight"],["What planet is known as the Red Planet?","Mars"],["What gas do plants absorb during photosynthesis?","Carbon dioxide"],["What is the largest organ of the human body?","Skin"],["Which element has the chemical symbol W?","Tungsten"]])
      ],
      [
        category("Sports", [["How many players are on a basketball team on the court at once?","Five"],["What sport is played at Wimbledon?","Tennis"],["How many points is a touchdown worth before the extra point?","Six"],["Which country hosted the first modern Olympic Games in 1896?","Greece"],["What is the term for three consecutive strikes in bowling?","Turkey"]]),
        category("Pacific Northwest", [["Which city is home to the Space Needle?","Seattle"],["Which U.S. state borders Washington to the south?","Oregon"],["What mountain is the highest in Washington?","Mount Rainier"],["What river forms much of the Washington–Oregon border?","Columbia River"],["What is the capital of British Columbia?","Victoria"]]),
        category("Music", [["How many strings does a standard guitar have?","Six"],["Which instrument has black and white keys and pedals?","Piano"],["Which group recorded the album Abbey Road?","The Beatles"],["What is the name for a piece performed by two musicians?","Duet"],["Which composer wrote The Four Seasons?","Antonio Vivaldi"]]),
        category("History", [["Who was the first president of the United States?","George Washington"],["In which year did humans first land on the Moon?","1969"],["Which ancient civilization built Machu Picchu?","Inca"],["The Renaissance began in which modern-day country?","Italy"],["Which civilization developed cuneiform writing?","Sumerians"]]),
        category("Brain Teasers", [["What gets wetter as it dries?","A towel"],["How many months have at least 28 days?","All twelve"],["What has a neck but no head?","A bottle"],["If you overtake the person in second place in a race, what place are you in?","Second"],["What number comes next: 1, 1, 2, 3, 5, 8, 13?","21"]])
      ]
    ],
    final:{category:"World Geography",question:"Which country has the most time zones when its overseas territories are included?",answer:"France"}
  };
}
export const points = (round:number,id:number) => (Math.floor(id/5)+1)*100*(round+1);
export const getCard = (g:Game,id:number) => g.categories[g.round][id%5].cards[Math.floor(id/5)];
export const subtotal = (p:Player) => p.rounds[0]+p.rounds[1];
export const total = (p:Player,finished:boolean) => subtotal(p)+(finished?(p.finalCorrect?p.wager:-p.wager):0);
const int = (n:unknown,min:number,max:number) => {if(typeof n!=="number"||!Number.isInteger(n)||n<min||n>max) throw Error("Enter a valid number.");return n};
const line = (s:unknown,max=500) => {if(typeof s!=="string"||!s.trim()||s.trim().length>max)throw Error("Enter valid text.");return s.trim()};
const need = (v:unknown,msg:string) => {if(!v)throw Error(msg)};
// New rounds review one whole category at a time, in board order.
export const reviewOrder = (g:Game) => g.reviewOrder ?? g.played[g.round];
export const CATEGORY_STANDINGS_MS = 20_000;
function continueCategory(g:Game){
  const order=reviewOrder(g);
  g.deadline=null;
  if(g.revealed===order.length){g.phase="standings";g.current=null;}
  else{g.phase="review";g.current=order[g.revealed++];}
}
// A timed break expires on the server's clock, even if the TV or host is
// backgrounded. The next POST will persist this derived revision.
export function resolveTimedState(old:Game,now=Date.now()):Game{
  if(old.phase!=="categoryStandings"||old.deadline===null||now<old.deadline)return old;
  const g=structuredClone(old);
  continueCategory(g);g.revision++;
  return g;
}
export function categoryComplete(g:Game){
  const order=reviewOrder(g);
  return g.phase==="review"&&g.current!==null&&g.current===order[g.revealed-1]&&
    order.slice(0,g.revealed).filter(id=>id%5===g.current!%5).length===5;
}
export function act(old:Game, a:Record<string,unknown>, now=Date.now()):Game{
  const g=structuredClone(old); const played=g.played[g.round];
  switch(a.type){
    case "setup":{
      need(g.played.every(x=>!x.length)&&g.phase==="board"&&g.round===0,"Reset play before changing participants.");
      need(Array.isArray(a.names)&&a.names.length>=1&&a.names.length<=20,"Enter 1–20 names.");
      const names=(a.names as unknown[]).map(n=>line(n,50));
      need(new Set(names.map(n=>n.toLowerCase())).size===names.length,"Names must be unique.");
      g.players=names.map((name,i)=>({id:String(i+1),name,rounds:[0,0],chips:g.players.find(p=>p.name.toLowerCase()===name.toLowerCase())?.chips??0,wager:0,finalCorrect:false}));
      g.mode=a.mode==="individuals"?"individuals":"teams";break;
    }
    case "chips":{
      need(Array.isArray(a.values)&&a.values.length===g.players.length,"Enter chip balances for every participant.");
      g.players.forEach((p,i)=>{p.chips=int((a.values as unknown[])[i],0,100)});break;
    }
    case "settings": g.duration=int(a.duration,5,180);g.finalDuration=int(a.finalDuration,5,300);break;
    case "edit":{
      const r=int(a.round,0,1) as 0|1;const c=int(a.category,0,4);
      need(g.played[r].length===0,"The board is locked after a question has been played.");
      const name=line(a.name,42);
      need(Array.isArray(a.cards)&&a.cards.length===5,"Five questions are required.");
      g.categories[r][c]={name,cards:(a.cards as Card[]).map(q=>({question:line(q.question),answer:line(q.answer,300)}))};break;
    }
    case "editBoard":{
      const r=int(a.round,0,1) as 0|1;
      need(g.played[r].length===0,"The board is locked after a question has been played.");
      need(Array.isArray(a.categories)&&a.categories.length===5,"Five categories are required.");
      g.categories[r]=(a.categories as Category[]).map((c,i)=>{
        need(c&&Array.isArray(c.cards)&&c.cards.length===5,"Category "+(i+1)+" requires five questions.");
        return {name:line(c.name,42),cards:c.cards.map(q=>({question:line(q?.question),answer:line(q?.answer,300)}))};
      });break;
    }
    case "editFinal":need(!["wager","finalQuestion","finalAnswer","winner"].includes(g.phase),"Final is already in progress.");g.final={category:line(a.category,70),question:line(a.question),answer:line(a.answer,300)};break;
    case "select":{
      need(g.phase==="board"&&g.players.length>0,"Set up participants and return to the board.");
      const id=int(a.id,0,24);need(!played.includes(id),"That question has been played.");
      played.push(id);g.current=id;g.phase="question";g.deadline=now+g.duration*1000;break;
    }
    case "board":need(g.phase==="question","No question is open.");g.phase="board";g.current=null;g.deadline=null;break;
    case "restartTimer":need(g.phase==="question"||g.phase==="finalQuestion","No timed question is open.");g.deadline=now+(g.phase==="finalQuestion"?g.finalDuration:g.duration)*1000;break;
    case "stopTimer":need(g.phase==="question"||g.phase==="finalQuestion","No timed question is open.");g.deadline=null;break;
    case "review":need(g.phase==="board"&&played.length===25,"Finish all 25 questions first.");g.phase="review";g.revealed=0;g.current=null;g.reviewOrder=Array.from({length:25},(_,i)=>(i%5)*5+Math.floor(i/5));break;
    case "reveal":need(g.phase==="review"&&g.revealed<played.length,"No remaining answers.");g.current=reviewOrder(g)[g.revealed++];break;
    case "reviewCard":{
      need(g.phase==="review","Answer review is not open.");
      const index=int(a.index,0,g.revealed-1);
      g.current=reviewOrder(g)[index];break;
    }
    case "grade":{
      need(g.phase==="review"&&g.current!==null&&reviewOrder(g).slice(0,g.revealed).includes(g.current),"Reveal an answer before grading.");
      const card=int(a.card,0,24);
      need(card===g.current,"The displayed answer has changed.");
      need(typeof a.correct==="boolean","Choose correct or no points.");
      const p=g.players.find(p=>p.id===a.id);if(!p)throw Error("Unknown participant.");
      // Older saved games have no grades; initialize lazily without changing existing scores.
      const grades=(p.grades??=[{},{}])[g.round];
      const wasCorrect=grades[card]===true;
      const correct=a.correct===true;
      p.rounds[g.round]+=((correct?1:0)-(wasCorrect?1:0))*points(g.round,card);
      grades[card]=correct;break;
    }
    case "categoryStandings":{
      need(categoryComplete(g),"Finish reviewing all five answers in the category first.");
      g.phase="categoryStandings";g.deadline=now+CATEGORY_STANDINGS_MS;break;
    }
    case "continueCategory":{
      need(g.phase==="categoryStandings","No category standings break is active.");
      continueCategory(g);break;
    }
    case "standings":need(g.phase==="review"&&g.revealed===25,"Reveal every answer before scoring.");g.phase="standings";g.current=null;break;
    case "scores":{
      need(g.phase==="standings"&&Array.isArray(a.values)&&(a.values as unknown[]).length===g.players.length,"Enter all scores.");
      g.players.forEach((p,i)=>{p.rounds[g.round]=int((a.values as unknown[])[i],0,g.round===0?7500:15000)});break;
    }
    case "score":{
      need(g.phase==="standings","Scores can be entered after the round review.");
      const p=g.players.find(p=>p.id===a.id);if(!p)throw Error("Unknown participant.");
      p.rounds[g.round]=int(a.score,0,g.round===0?7500:15000);break;
    }
    case "advance":need(g.phase==="standings","Complete the standings first.");if(g.round===0){g.round=1;g.phase="board";g.current=null;g.revealed=0;delete g.reviewOrder;}else{g.phase="wager";}break;
    case "wagers":{
      need(g.phase==="wager"&&Array.isArray(a.values)&&(a.values as unknown[]).length===g.players.length,"Enter all wagers.");
      g.players.forEach((p,i)=>{p.wager=int((a.values as unknown[])[i],0,subtotal(p))});break;
    }
    case "wager":{
      need(g.phase==="wager","Wagers are closed.");const p=g.players.find(p=>p.id===a.id);if(!p)throw Error("Unknown participant.");
      p.wager=int(a.wager,0,subtotal(p));break;
    }
    case "finalQuestion":need(g.phase==="wager","Open the wager screen first.");g.phase="finalQuestion";g.deadline=now+g.finalDuration*1000;break;
    case "finalAnswer":need(g.phase==="finalQuestion","Present the final question first.");g.phase="finalAnswer";g.deadline=null;break;
    case "finalScore":{need(g.phase==="finalAnswer","Reveal the final answer first.");const p=g.players.find(p=>p.id===a.id);if(!p)throw Error("Unknown participant.");p.finalCorrect=a.correct===true;break;}
    case "winner":need(g.phase==="finalAnswer","Score the final answer first.");g.phase="winner";break;
    case "reset":{const next=initialGame();return {...next,revision:g.revision+1,categories:g.categories,final:g.final,duration:g.duration,finalDuration:g.finalDuration,mode:g.mode,players:a.clearTeams===true?[]:g.players.map(p=>({...p,rounds:[0,0],grades:[{},{}],chips:0,wager:0,finalCorrect:false}))};}
    default:throw Error("Unknown action.");
  }
  g.revision++;return g;
}
export function tvView(g:Game){
  const card=g.current===null||g.phase==="categoryStandings"?null:getCard(g,g.current);
  return {
    revision:g.revision, mode:g.mode, round:g.round, phase:g.phase, played:g.played[g.round], current:g.current, revealed:g.revealed, reviewIndex:g.phase==="review"&&g.current!==null?reviewOrder(g).indexOf(g.current)+1:null, deadline:g.deadline, breakCategory:g.phase==="categoryStandings"&&g.current!==null?g.categories[g.round][g.current%5].name:null,
    categories:g.categories[g.round].map(c=>c.name),
    card:card?{question:card.question,answer:g.phase==="review"?card.answer:null,points:points(g.round,g.current!),category:g.categories[g.round][g.current!%5].name}:null,
    final:{category:g.final.category,question:["finalQuestion","finalAnswer","winner"].includes(g.phase)?g.final.question:null,answer:["finalAnswer","winner"].includes(g.phase)?g.final.answer:null},
    players:g.players.map(p=>({name:p.name,score:total(p,g.phase==="winner"),chips:p.chips??0})).sort((a,b)=>b.score-a.score)
  };
}
