// Capacity planner. Pool team numbers and playoff stages are reservations,
// not a seeded bracket or an individual-player schedule.
export const categories = ["gender_doubles", "mixed_doubles", "singles"] as const;
export type Category = typeof categories[number];
export const categoryLabels: Record<Category, string> = { gender_doubles: "Gender Doubles", mixed_doubles: "Mixed Doubles", singles: "Singles" };
export type Division = {
  id: string; name: string; category: Category; dayId: string; teams: number; waitlist: number;
  pools: number; cycles: number; playoff: "none" | "single" | "double"; advance: number; bronze: boolean;
  fixedStart: string;
};
export type Day = { id: string; date: string; start: string; end: string; courts: number; minutes: number; rest: number; guarantee: number; maxOverbook: number };
export type Plan = { name: string; tournamentId: string; days: Day[]; divisions: Division[] };
export type Game = { id: string; divisionId: string; stage: number; label: string };
export type Placement = Game & { slot: number; court: number };
export type Summary = { division: Division; poolSizes: number[]; rrRounds: number; rrGames: number; playoffRounds: number; playoffGames: number; guaranteed: number; first: number | null; last: number | null; allocated: number; total: number };
export type Schedule = { dayId: string; placements: Placement[]; summaries: Summary[]; rows: number; warnings: string[]; errors: string[] };
export type Draft = { version: 2; plan: Plan; schedules: Schedule[] };
const integer = (n: unknown, lo: number, hi: number): n is number => typeof n === "number" && Number.isInteger(n) && n >= lo && n <= hi;
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const bounded = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;
const nonempty = (v: unknown, max: number): v is string => bounded(v, max) && !!v.trim();
export function clockMinutes(value: string): number {
  if (!/^\d{2}:\d{2}$/.test(value)) return NaN;
  const [h, m] = value.split(":").map(Number);
  return h <= 23 && m <= 59 ? h * 60 + m : NaN;
}
export function timeLabel(day: Day, slot: number) {
  const m = clockMinutes(day.start) + day.minutes * slot;
  return `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, "0")} ${m % 1440 < 720 ? "AM" : "PM"}`;
}
export function slotCount(day: Day) { return Math.floor((clockMinutes(day.end) - clockMinutes(day.start)) / day.minutes); }
export const defaultDay = (id: string, date = ""): Day => ({ id, date, start: "09:30", end: "21:00", courts: 12, minutes: 20, rest: 0, guarantee: 5, maxOverbook: 2 });
export const defaultDivision = (id: string, dayId: string): Division => ({ id, name: "New division", category: "gender_doubles", dayId, teams: 6, waitlist: 0, pools: 1, cycles: 1, playoff: "single", advance: 4, bronze: true, fixedStart: "" });
export function emptyPlan(): Plan { return { name: "New tournament", tournamentId: "", days: [defaultDay("day-1")], divisions: [] }; }
export function mixedExample(): Plan {
  const plan = emptyPlan();
  return { ...plan, name: "Winter Winnerland - Mixed Doubles", divisions: [
    { ...defaultDivision("mixed30", "day-1"), name: "Mixed 3.0 Any", category: "mixed_doubles", teams: 15, pools: 3, advance: 15 },
    { ...defaultDivision("mixed35", "day-1"), name: "Mixed 3.5", category: "mixed_doubles", teams: 12, pools: 3, advance: 12, playoff: "double" },
    { ...defaultDivision("mixed40", "day-1"), name: "Mixed 4.0", category: "mixed_doubles" },
  ] };
}
export function validatePlan(value: unknown): string[] {
  if (!object(value) || !nonempty(value.name, 160) || !bounded(value.tournamentId, 100) ||
      !Array.isArray(value.days) || !value.days.length || value.days.length > 14 ||
      !Array.isArray(value.divisions) || value.divisions.length > 80) return ["Invalid tournament (1-14 days; up to 80 divisions)."];
  const errors: string[] = []; const dayIds = new Set<string>(); const dates = new Set<string>();
  for (const d of value.days) {
    if (!object(d) || !nonempty(d.id, 100) || !bounded(d.date, 10) || (d.date !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(d.date)) ||
        !bounded(d.start, 5) || !bounded(d.end, 5) || !Number.isFinite(clockMinutes(d.start)) || !Number.isFinite(clockMinutes(d.end)) ||
        !integer(d.courts, 1, 32) || !integer(d.minutes, 5, 120) || !integer(d.rest, 0, 6) ||
        !integer(d.guarantee, 0, 20) || !integer(d.maxOverbook, 0, 2) || clockMinutes(d.end) - clockMinutes(d.start) < d.minutes) {
      errors.push("Invalid day settings."); continue;
    }
    if (dayIds.has(d.id)) errors.push("Duplicate day ID.");
    if (d.date && dates.has(d.date)) errors.push("Each calendar date must have one shared court schedule.");
    dayIds.add(d.id); if (d.date) dates.add(d.date);
  }
  const ids = new Set<string>();
  for (const d of value.divisions) {
    if (!object(d) || !nonempty(d.id, 100) || !nonempty(d.name, 160) || !bounded(d.dayId, 100) ||
        !dayIds.has(d.dayId) || !categories.includes(d.category as Category) ||
        !integer(d.teams, 1, 64) || !integer(d.waitlist, 0, 200) || !integer(d.pools, 1, d.teams) ||
        !integer(d.cycles, 1, 4) || !["none", "single", "double"].includes(String(d.playoff)) ||
        !integer(d.advance, d.playoff === "none" ? 0 : 2, d.teams) || typeof d.bronze !== "boolean" || !bounded(d.fixedStart, 5) ||
        (d.fixedStart !== "" && !Number.isFinite(clockMinutes(d.fixedStart)))) { errors.push("Invalid division settings."); continue; }
    if (ids.has(d.id)) errors.push("Duplicate division ID."); ids.add(d.id);
    const day = value.days.find(x => object(x) && x.id === d.dayId) as Day | undefined;
    if (day && d.fixedStart) {
      const offset = clockMinutes(d.fixedStart) - clockMinutes(day.start);
      if (offset < 0 || offset % day.minutes || offset / day.minutes >= slotCount(day)) errors.push(`${d.name}: fixed start must match a slot within the selected day.`);
    }
  }
  return [...new Set(errors)];
}
export function poolSizes(teams: number, pools: number) {
  return Array.from({ length: pools }, (_, i) => Math.floor(teams / pools) + Number(i < teams % pools));
}
export function poolRounds(teams: number, pool: number): string[][] {
  const a = Array.from({ length: teams + teams % 2 }, (_, i) => i < teams ? i + 1 : 0);
  const rounds: string[][] = [];
  for (let r = 0; r < a.length - 1; r++) {
    const games: string[] = [];
    for (let i = 0; i < a.length / 2; i++) {
      const x = a[i], y = a[a.length - 1 - i];
      if (x && y) games.push(`P${pool} · R${r + 1} · ${x}-${y}`);
    }
    if (games.length) rounds.push(games);
    a.splice(1, 0, a.pop()!);
  }
  return rounds;
}
function playoffStages(entrants: number, mode: Division["playoff"], bronze: boolean): string[][] {
  if (mode === "none" || entrants < 2) return [];
  const stages: string[][] = []; let upper = entrants, lower = 0, wb = 0, lb = 0;
  const append = (count: number, label: string) => { if (count) stages.push(Array.from({length:count}, (_, i) => `${label} · ${i+1}`)); };
  const reduceLower = (target: number) => {
    while (lower > target) {
      const count = Math.min(Math.floor(lower / 2), lower - target);
      if (!count) break;
      append(count, `LB R${++lb}`); lower -= count;
    }
  };
  while (upper > 1) {
    const power = 2 ** Math.floor(Math.log2(upper)); const count = upper === power ? upper / 2 : upper - power;
    if (mode === "single") {
      if (upper === 2) stages.push(bronze && entrants >= 4 ? ["Gold championship", "Bronze championship"] : ["Gold championship"]);
      else append(count, upper === 4 ? "Semifinal" : upper === 8 ? "Quarterfinal" : upper === 16 ? "Round of 16" : upper !== power ? "Play-in" : `Round of ${upper}`);
    } else append(count, `WB R${++wb}`);
    upper -= count;
    if (mode === "double") { lower += count; reduceLower(Math.max(1, Math.floor(upper / 2))); }
  }
  if (mode === "double") { reduceLower(1); append(1, "Grand final"); append(1, "If-needed reset"); }
  return stages;
}
export function divisionGames(d: Division) {
  const sizes = poolSizes(d.teams,d.pools);
  const pools = sizes.map((n, i) => poolRounds(n, i+1));
  const once = Array.from({ length: Math.max(0,...pools.map(p=>p.length)) }, (_, r) => pools.flatMap(p=>p[r]??[]));
  const rr = Array.from({length:d.cycles},(_, l)=>once.map(round=>round.map(g=>d.cycles>1?`L${l+1} · ${g}`:g))).flat();
  const playoffs=playoffStages(d.advance,d.playoff,d.bronze);
  const stages=[...rr,...playoffs].filter(s=>s.length).map((games,stage)=>games.map((label,i)=>({id:`${d.id}:${stage}:${i}`,divisionId:d.id,stage,label})));
  const guaranteed=(Math.min(...sizes)-1)*d.cycles+(d.advance===d.teams&&d.teams>1?(d.playoff==="double"?2:d.playoff==="single"?1:0):0);
  return { stages, poolSizes:sizes, rrRounds:rr.length, rrGames:rr.flat().length, playoffRounds:playoffs.length, playoffGames:playoffs.flat().length, guaranteed };
}
type State={division:Division; stages:Game[][]; next:number; index:number; ready:number; started:boolean; fixed:number|null; missed:boolean};
function trial(day:Day, divisions:Division[], order:"longest"|"wide"|"shortest", allowance:number):Placement[] {
  const states:State[]=divisions.map(division=>({ division, stages:divisionGames(division).stages, next:0,index:0,ready:0,started:false,
    fixed:division.fixedStart?(clockMinutes(division.fixedStart)-clockMinutes(day.start))/day.minutes:null,missed:false }));
  const result:Placement[]=[];let previousOver=false;
  const remains=(s:State)=>s.stages[s.next].length-s.index;
  for(let slot=0;slot<slotCount(day)&&states.some(s=>!s.missed&&s.next<s.stages.length);slot++){
    const active=states.filter(s=>!s.missed&&s.next<s.stages.length);
    const ready=active.filter(s=>s.ready<=slot);
    const fixed=ready.filter(s=>!s.started&&s.fixed===slot);
    const started=ready.filter(s=>s.started).sort((a,b)=>a.ready-b.ready||(b.stages.length-b.next)-(a.stages.length-a.next));
    const newStates=ready.filter(s=>!s.started&&s.fixed===null).sort((a,b)=>
      (order==="wide"?b.stages[0].length-a.stages[0].length:order==="shortest"?a.stages.length-b.stages.length:b.stages.length-a.stages.length)||b.stages[0].length-a.stages[0].length);
    let left=day.courts;const allocations:{state:State; remaining:number; count:number}[]=[];
    // Reserve all fixed opening rounds first, then active rounds. A fixed
    // opening that cannot fit on real courts is flagged, never moved silently.
    for(const s of fixed){const n=remains(s);if(n>left){s.missed=true;continue;}allocations.push({state:s,remaining:n,count:n});left-=n;}
    for(const s of started){const n=remains(s);const c=Math.min(1,left,n);allocations.push({state:s,remaining:n,count:c});left-=c;}
    for(const a of allocations.filter(a=>a.remaining>a.count).sort((a,b)=>(a.remaining-a.count)-(b.remaining-b.count))){
      const c=Math.min(left,a.remaining-a.count);a.count+=c;left-=c;if(!left)break;
    }
    const nextNeed=()=>active.filter(s=>!s.missed).reduce((sum,s)=>{
      const a=allocations.find(a=>a.state===s);
      if(a)return sum+(a.count<a.remaining?a.remaining-a.count:day.rest===0?s.stages[s.next+1]?.length??0:0);
      if(s.started&&s.ready<=slot+1||s.fixed===slot+1)return sum+remains(s);
      return sum;
    },0);
    for(const s of newStates){
      const n=remains(s);if(left<=0)break;
      if(n<=left){allocations.push({state:s,remaining:n,count:n});left-=n;}
      else if(n-left<=allowance&&!previousOver&&slot+1<slotCount(day)&&nextNeed()+(day.rest===0?s.stages[1]?.length??0:0)<=day.courts){
        allocations.push({state:s,remaining:n,count:n});left-=n;break;
      }
    }
    let court=0;
    for(const a of allocations){const s=a.state;if(a.count)s.started=true;
      for(let i=0;i<a.count;i++)result.push({...s.stages[s.next][s.index++],slot,court:court++});
      if(s.index===s.stages[s.next].length){s.next++;s.index=0;s.ready=slot+1+day.rest;}
    }
    previousOver=court>day.courts;
  }
  return result;
}
export function summarize(day:Day, divisions:Division[], placements:Placement[], rows?:number):Schedule {
  const warnings:string[]=[];
  const summaries=divisions.map(division=>{
    const {stages,...details}=divisionGames(division);
    const games=placements.filter(g=>g.divisionId===division.id);
    const first=games.length?Math.min(...games.map(g=>g.slot)):null;
    const last=games.length?Math.max(...games.map(g=>g.slot)):null;
    const total=stages.flat().length;
    if(details.guaranteed<day.guarantee)warnings.push(`${division.name}: only ${details.guaranteed} games guaranteed (target ${day.guarantee}).`);
    if(division.fixedStart&&(first===null||timeLabel(day,first)!==timeLabel({...day,start:division.fixedStart},0)))warnings.push(`${division.name}: fixed start cannot be met; adjust court availability or start time.`);
    if(games.length<total)warnings.push(`${division.name}: ${total-games.length} of ${total} reservations could not fit within the day.`);
    return {division,...details,first,last,allocated:games.length,total};
  });
  const extra=new Map<number,number>();
  for(const g of placements)if(g.court>=day.courts)extra.set(g.slot,(extra.get(g.slot)??0)+1);
  for(const [slot,count] of extra)warnings.unshift(`${timeLabel(day,slot)}: ${count} extra court demand${count===1?"":"s"}; resolve before play (not physical courts).`);
  return {dayId:day.id,placements,summaries,rows:Math.max(rows??0,...placements.map(g=>g.slot+1),0),warnings,errors:[]};
}
export function generateDay(plan:Plan, day:Day):Schedule {
  const errors=validatePlan(plan);
  if(errors.length)return {dayId:day.id,placements:[],summaries:[],rows:0,warnings:[],errors};
  const divisions=plan.divisions.filter(d=>d.dayId===day.id);
  let best:Placement[]|null=null;let bestScore:number[]=[];
  for(const order of ["longest","wide","shortest"] as const)for(const cap of [...new Set([day.maxOverbook,0])]){
    const matches=trial(day,divisions,order,cap);
    const range=new Map<string,{first:number;last:number}>();
    for(const g of matches){const r=range.get(g.divisionId);if(r)r.last=g.slot;else range.set(g.divisionId,{first:g.slot,last:g.slot});}
    const last=matches.at(-1)?.slot??-1;
    const score=[-matches.length,last,matches.filter(g=>g.court>=day.courts).length,[...range.values()].reduce((x,r)=>x+r.last-r.first+1,0),[...range.values()].reduce((x,r)=>x+r.first,0)];
    if(!best||score.some((v,i)=>v<bestScore[i]&&score.slice(0,i).every((x,j)=>x===bestScore[j]))){best=matches;bestScore=score;}
  }
  return summarize(day,divisions,best??[]);
}
export function moveGame(plan:Plan, schedule:Schedule, id:string, slot:number, court:number):Schedule|string {
  const day=plan.days.find(d=>d.id===schedule.dayId); const game=schedule.placements.find(g=>g.id===id);
  if(!day||!game||!integer(slot,0,slotCount(day)-1)||!integer(court,0,day.courts-1))return "Choose a valid physical court and time.";
  if(schedule.placements.some(g=>g.id!==id&&g.slot===slot&&g.court===court))return "That court is occupied.";
  const d=plan.divisions.find(d=>d.id===game.divisionId)!;
  const own=schedule.placements.filter(g=>g.id!==id&&g.divisionId===game.divisionId);
  if(own.some(g=>(g.stage<game.stage&&g.slot+1+day.rest>slot)||(g.stage>game.stage&&slot+1+day.rest>g.slot)))return "That move violates round order or rest time.";
  // Same-stage reservations can move only within a single round's slots;
  // opening rounds and fixed starts must remain simultaneous.
  if(game.stage===0&&own.some(g=>g.stage===0&&g.slot!==slot))return "Keep the full opening round in the same time slot.";
  if(d.fixedStart&&game.stage===0&&slot!==(clockMinutes(d.fixedStart)-clockMinutes(day.start))/day.minutes)return "This division's start is locked.";
  const placements=schedule.placements.map(g=>g.id===id?{...g,slot,court}:{...g});
  for(const affected of new Set([slot,game.slot])){
    const occupied=new Set(placements.filter(g=>g.slot===affected&&g.court<day.courts).map(g=>g.court));
    for(const g of placements.filter(g=>g.slot===affected&&g.court>=day.courts)){
      const free=Array.from({length:day.courts},(_,i)=>i).find(i=>!occupied.has(i));
      if(free===undefined)break;g.court=free;occupied.add(free);
    }
  }
  return summarize(day,plan.divisions.filter(d=>d.dayId===day.id),placements,Math.max(schedule.rows,slot+1));
}
// Portable drafts from the standalone scheduler and the integrated module.
export function importDraft(input:unknown):Draft {
  if(!object(input)||!object(input.plan))throw new Error("Invalid scheduler draft.");
  let plan:Plan;
  if(input.version===2){plan=input.plan as unknown as Plan;}
  else {
    const old=input.plan;
    if(!Array.isArray(old.divisions))throw new Error("Invalid legacy draft.");
    const day={...defaultDay("day-1",String(old.date??"")),start:String(old.start??"09:30"),courts:Number(old.courts),minutes:Number(old.minutes),rest:Number(old.rest??0),guarantee:Number(old.guarantee??5),maxOverbook:Number(old.maxOverbook??2),end:"23:59"};
    plan={name:String(old.name??"Imported tournament"),tournamentId:"",days:[day],divisions:old.divisions.map(v=>{
      if(!object(v))throw new Error("Invalid division.");
      const name=String(v.name??"");
      return {id:String(v.id),name,category:/mixed/i.test(name)?"mixed_doubles":/single/i.test(name)?"singles":"gender_doubles",dayId:day.id,teams:Number(v.teams),waitlist:Number(v.waitlist??0),pools:Number(v.pools),cycles:Number(v.cycles??1),playoff:v.playoff as Division["playoff"],advance:Number(v.advance??0),bronze:v.bronze!==false,fixedStart:""};
    })};
  }
  const errors=validatePlan(plan);if(errors.length)throw new Error(errors.join(" "));
  // A stored grid is only accepted if it contains valid unique reservations
  // and all opening/precedence/capacity constraints remain satisfied.
  const saved=input.version===2&&Array.isArray(input.schedules)?input.schedules:[];
  if(input.version!==2&&Array.isArray(input.placements))saved.push({dayId:plan.days[0].id,placements:input.placements.map(v=>object(v)?{...v,divisionId:v.division}:v),rows:input.rows});
  const schedules=plan.days.map(day=>{
    const previous=saved.find(v=>object(v)&&v.dayId===day.id);
    if(!object(previous)||!Array.isArray(previous.placements))return generateDay(plan,day);
    const own=plan.divisions.filter(d=>d.dayId===day.id);const expected=new Map(own.flatMap(d=>divisionGames(d).stages.flat()).map(g=>[g.id,g]));
    const picked:Placement[]=[];const ids=new Set<string>();const cells=new Set<string>();
    for(const p of previous.placements){
      if(!object(p)||typeof p.id!=="string"||ids.has(p.id)||!integer(p.slot,0,slotCount(day)-1)||!integer(p.court,0,day.courts+day.maxOverbook-1)||cells.has(`${p.slot}:${p.court}`))throw new Error("Invalid or conflicting saved court reservations.");
      const g=expected.get(p.id);if(!g)throw new Error("Saved reservation does not belong to this day.");
      picked.push({...g,slot:p.slot,court:p.court});ids.add(p.id);cells.add(`${p.slot}:${p.court}`);
    }
    for(const d of own){
      const stages=divisionGames(d).stages;
      let last=-1-day.rest;
      for(const [i,stage] of stages.entries()){
        const matches=picked.filter(g=>g.divisionId===d.id&&g.stage===i);
        if(matches.length&&matches.length!==stage.length&&picked.some(g=>g.divisionId===d.id&&g.stage>i))throw new Error("Saved round is incomplete before a later round.");
        if(!matches.length){if(picked.some(g=>g.divisionId===d.id&&g.stage>i))throw new Error("Saved grid skips a prerequisite round.");break;}
        const first=Math.min(...matches.map(g=>g.slot));
        if(first<=last+day.rest||(i===0&&matches.some(g=>g.slot!==first))||(i===0&&d.fixedStart&&clockMinutes(day.start)+first*day.minutes!==clockMinutes(d.fixedStart)))throw new Error("Saved grid violates round order or fixed start.");
        last=Math.max(...matches.map(g=>g.slot));
      }
    }
    for(let slot=0;slot<slotCount(day);slot++){
      const count=picked.filter(g=>g.slot===slot).length;
      if(count>day.courts&&picked.filter(g=>g.slot===slot+1).length>day.courts)throw new Error("Consecutive over-capacity slots.");
    }
    return summarize(day,own,picked,integer(previous.rows,0,slotCount(day))?previous.rows:undefined);
  });
  return {version:2,plan,schedules};
}
