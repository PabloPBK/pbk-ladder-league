export type PrizeBudget = { cashCents: number; creditCents: number; split: [number,number,number] };
export const defaultPrizeBudget: PrizeBudget = {cashCents:0,creditCents:0,split:[50,30,20]};
export function validPrizeBudget(value: unknown): value is PrizeBudget {
  if (!value || typeof value !== "object") return false;
  const b=value as PrizeBudget;
  return [b.cashCents,b.creditCents].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=100_000_000)
    && Array.isArray(b.split)&&b.split.length===3
    && b.split.every(n=>Number.isInteger(n)&&n>=0&&n<=100)
    && b.split.reduce((a,n)=>a+n,0)===100;
}
// Largest remainder in integer cents: the three prizes always sum to the exact pool.
function allocate(pool: number, split: PrizeBudget["split"]) {
  const amounts=split.map(percent=>Math.floor(pool*percent/100));
  const order=split.map((percent,i)=>({i,remainder:(pool*percent)%100})).sort((a,b)=>b.remainder-a.remainder||a.i-b.i);
  const remainder=pool-amounts.reduce((a,n)=>a+n,0);
  for(let i=0;i<remainder;i++)amounts[order[i].i]++;
  return amounts;
}
export function calculatePrizes(budget: PrizeBudget) {
  if(!validPrizeBudget(budget))throw new Error("Enter valid amounts and prize percentages totaling 100%.");
  const royalties=Math.round(budget.cashCents/10);
  const medals=Math.round(budget.cashCents/10);
  const cashRemaining=budget.cashCents-royalties-medals;
  const cashPool=Math.round(cashRemaining*4/10);
  const creditPool=budget.creditCents;
  const cash=allocate(cashPool,budget.split), credits=allocate(creditPool,budget.split);
  return {
    grossValue:budget.cashCents+budget.creditCents,
    royalties,medals,cashRemaining,cashPool,creditPool,
    totalPrizeValue:cashPool+creditPool,
    retainedCash:cashRemaining-cashPool,
    podium:cash.map((c,i)=>({place:i+1,cashCents:c,creditCents:credits[i],totalCents:c+credits[i],percent:budget.split[i]})),
  };
}
export function parseMoney(value:string): number | null {
  if(!/^\d{1,7}(?:\.\d{0,2})?$/.test(value.trim()))return null;
  const [whole,fraction=""]=value.trim().split(".");
  const cents=Number(whole)*100+Number(fraction.padEnd(2,"0"));
  return Number.isSafeInteger(cents)&&cents<=100_000_000?cents:null;
}
