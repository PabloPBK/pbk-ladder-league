import { calculatePrizes, validPrizeBudget } from "./event-prizes";
import type { RoomState } from "./event-room";

export type MoneyBallTvData = {standingsOnly?:boolean;eventId:string;eventName:string;room:RoomState|null;podium:{place:number;cashCents:number;percent:number}[]};
export function publicMoneyBallData(eventId:string,eventName:string,state:RoomState|null,budget:unknown):MoneyBallTvData {
  const room=state ? {
    teams:state.teams.map(({id,name,rating})=>({id,name,rating})),
    rounds:state.rounds.map(({number,matches})=>({number,matches:matches.map(({court,a,b,scoreA,scoreB})=>({court,a,b,scoreA,scoreB}))})),
    planned:state.planned,finalized:state.finalized,rankingRule:state.rankingRule,
  } : null;
  // The TV never receives cash/credit revenue, royalties, expenses, or the budget.
  return {eventId,eventName,room,podium:validPrizeBudget(budget)?calculatePrizes(budget).podium:[]};
}
