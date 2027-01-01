export type RoomTeam = { id: string; name: string; rating: number | null };
export type RoomMatch = { court: number; a: string; b: string; scoreA: number | null; scoreB: number | null };
export type RoomRound = { number: number; matches: RoomMatch[] };
export type RoomState = { teams: RoomTeam[]; rounds: RoomRound[]; planned: number; finalized: boolean; rankingRule?: "wins-losses-differential" };
export type RoomAction =
  | { type: "start"; planned: number }
  | { type: "round"; matches: { court: number; a: string; b: string }[] }
  | { type: "score"; round: number; court: number; scoreA: number | null; scoreB: number | null }
  | { type: "finalize" };

export function roundComplete(round: RoomRound) {
  return round.matches.length > 0 && round.matches.every(m => m.scoreA !== null && m.scoreB !== null);
}
export function isReadyToFinish(room: RoomState) {
  return room.rounds.length === room.planned && room.rounds.every(roundComplete);
}
// Preserve the results of events already finalized under the previous wins-only rule.
export function usesDifferential(room: RoomState) {
  return !room.finalized || room.rankingRule === "wins-losses-differential";
}
export function roomStandings(room: RoomState) {
  const rows = room.teams.map(t => ({ ...t, played: 0, wins: 0, losses: 0, pointsFor: 0, pointsAgainst: 0 }));
  const byId = new Map(rows.map(t => [t.id, t]));
  for (const round of room.rounds) for (const match of round.matches) {
    if (match.scoreA === null || match.scoreB === null) continue;
    const a = byId.get(match.a), b = byId.get(match.b);
    if (!a || !b) continue;
    a.played++; b.played++;
    a.pointsFor += match.scoreA; b.pointsFor += match.scoreB;
    a.pointsAgainst += match.scoreB; b.pointsAgainst += match.scoreA;
    if (match.scoreA > match.scoreB) { a.wins++; b.losses++; }
    else { b.wins++; a.losses++; }
  }
  const ranked=rows.map(row=>({...row,differential:row.pointsFor-row.pointsAgainst}));
  const differential=usesDifferential(room);
  type Row=typeof ranked[number];
  const compare=(a:Row,b:Row)=>b.wins-a.wins || (differential ? a.losses-b.losses || b.differential-a.differential : 0);
  ranked.sort((a,b)=>compare(a,b)||a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
  // Display alphabetical order for an exact tie, but never award a different rank.
  return ranked.map((row,i)=>({...row,rank:ranked.findIndex(t=>compare(t,row)===0)+1,order:i+1}));
}
export function startRoom(teams: RoomTeam[], planned: number): RoomState {
  if (!Number.isInteger(planned) || planned < 1 || planned > 12) throw new Error("Choose 1–12 rounds.");
  if (teams.length < 2 || teams.length > 24 || teams.length % 2) throw new Error("Create an even number of teams, from 2 to 24.");
  if (teams.some(t => t.rating === null || !Number.isFinite(t.rating) || t.rating <= 0)) throw new Error("Complete both players’ doubles DUPR ratings before starting.");
  if (new Set(teams.map(t => t.id)).size !== teams.length) throw new Error("Duplicate teams.");
  const ranked = [...teams].sort((a,b) => b.rating! - a.rating! || a.id.localeCompare(b.id));
  const matches: RoomMatch[] = [];
  for (let i=0;i<ranked.length;i+=2) matches.push({court: i/2+1,a:ranked[i].id,b:ranked[i+1].id,scoreA:null,scoreB:null});
  return {teams: ranked, rounds:[{number:1,matches}],planned,finalized:false,rankingRule:"wins-losses-differential"};
}
function validScore(n: unknown): n is number {
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 99;
}
export function applyRoomAction(room: RoomState, action: RoomAction): RoomState {
  if (room.finalized) throw new Error("The final results are locked.");
  if (action.type === "round") {
    if (!roundComplete(room.rounds[room.rounds.length-1]) || room.rounds.length >= room.planned) throw new Error("Complete the current round before opening the next one.");
    if (!Array.isArray(action.matches) || action.matches.length !== room.teams.length/2) throw new Error("Assign every team exactly once.");
    const ids = new Set(room.teams.map(t=>t.id)), used = new Set<string>(), courts = new Set<number>();
    for (const m of action.matches) {
      if (!m || !Number.isInteger(m.court) || m.court < 1 || m.court > 12 || courts.has(m.court) ||
          !ids.has(m.a) || !ids.has(m.b) || m.a === m.b || used.has(m.a) || used.has(m.b)) throw new Error("Each court and team must be used exactly once.");
      courts.add(m.court); used.add(m.a); used.add(m.b);
    }
    const matches = action.matches.map(m => ({court:m.court,a:m.a,b:m.b,scoreA:null,scoreB:null})).sort((a,b)=>a.court-b.court);
    return {...room,rounds:[...room.rounds,{number:room.rounds.length+1,matches}]};
  }
  if (action.type === "score") {
    if (!Number.isInteger(action.round) || !Number.isInteger(action.court) || !room.rounds.some(r=>r.number===action.round && r.matches.some(m=>m.court===action.court))) throw new Error("Match not found.");
    if (!validScore(action.scoreA) || !validScore(action.scoreB) || action.scoreA===action.scoreB) throw new Error("Enter two different whole-number scores (0–99).");
    return {...room,rounds:room.rounds.map(r=>r.number!==action.round?r:{...r,matches:r.matches.map(m=>m.court!==action.court?m:{...m,scoreA:action.scoreA,scoreB:action.scoreB})})};
  }
  if (action.type === "finalize") {
    if (!isReadyToFinish(room)) throw new Error("All planned games must be scored first.");
    return {...room,finalized:true,rankingRule:"wins-losses-differential"};
  }
  throw new Error("Unknown event room action.");
}

// The display follows the current published round, never an operator's historical selection.
export const roomDisplaySlides = ["teams","standings","podium","courts","rules"] as const;
export type RoomDisplaySlide = typeof roomDisplaySlides[number];
export const roomDisplayDurationMs = 20_000;
export const roomRulesDurationMs = 30_000;
export function nextRoomDisplaySlide(slide: RoomDisplaySlide): RoomDisplaySlide {
  return roomDisplaySlides[(roomDisplaySlides.indexOf(slide)+1)%roomDisplaySlides.length];
}
export function roomTeamCourts(room: RoomState) {
  const current=room.rounds[room.rounds.length-1];
  const courts=new Map<string,number>();
  for(const match of current?.matches??[]) { courts.set(match.a,match.court); courts.set(match.b,match.court); }
  // Keep the original combined DUPR seed order even when teams change courts.
  return [...room.teams].sort((a,b)=>(b.rating??-Infinity)-(a.rating??-Infinity)||a.id.localeCompare(b.id))
    .map(team=>({...team,court:courts.get(team.id)??null}));
}

export function moneyBallRules(room:RoomState) {
  return [
    {title:"Anyone can win",items:["Every team has a chance to win, regardless of starting court or skill level.","Play at your own level. Every game is a competition.",usesDifferential(room)?"Standings: wins and losses first; point differential breaks ties.":"Historical standings: wins only; tied teams share a place."]},
    {title:"Before & during play",items:["Roll the die. The winning team chooses to serve, receive, or select its starting side.","Games to 11 points, win by 2.","Switch ends at 6 points."]},
    {title:"Report your score",items:["After every game, complete the paper score sheet.","The winning team brings the completed sheet to the director's desk."]},
    {title:"Move to your next court",items:["Winners move up. Losers move down.","Court 1 is the top court; Court 12 is the bottom court. Follow the court numbers in order."]},
  ];
}
