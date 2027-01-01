import {test} from "node:test";
import assert from "node:assert/strict";
import {calculatePrizes,parseMoney,validPrizeBudget} from "../lib/data/event-prizes";

test("cash deductions and 40% net cash prize; credits reported but never paid as prizes",()=>{
  const c=calculatePrizes({cashCents:100000,creditCents:10000,split:[50,30,20]});
  assert.equal(c.grossValue,110000);
  assert.equal(c.royalties,10000);
  assert.equal(c.medals,10000);
  assert.equal(c.cashRemaining,80000);
  assert.equal(c.cashPool,32000);
  assert.equal(c.creditRevenue,10000);
  assert.equal(c.totalPrizeValue,32000);
  assert.equal(c.retainedCash,48000);
  assert.equal(c.remainingReportedValue,58000);
  assert.deepEqual(c.podium.map(p=>p.cashCents),[16000,9600,6400]);
  assert.deepEqual(c.podium,calculatePrizes({cashCents:100000,creditCents:0,split:[50,30,20]}).podium);
});
test("split editable and penny rounding conserves every cent",()=>{
  for(let cash=0;cash<100;cash++)for(const split of [[50,30,20],[60,25,15],[50,50,0],[0,0,100]] as [number,number,number][]){
    const c=calculatePrizes({cashCents:cash,creditCents:cash+1,split});
    assert.equal(c.podium.reduce((a,p)=>a+p.cashCents,0),c.cashPool);
    assert.equal(c.creditRevenue,cash+1);
    assert.equal(c.totalPrizeValue,c.cashPool);
    assert.equal(c.royalties+c.medals+c.cashPool+c.retainedCash,cash);
    assert.ok(c.podium.every(p=>p.cashCents>=0));
  }
});
test("invalid inputs are rejected",()=>{
  assert.equal(parseMoney("1000.01"),100001);
  assert.equal(parseMoney("10.5"),1050);
  assert.equal(parseMoney("1.001"),null);
  assert.equal(parseMoney("-10"),null);
  assert.equal(validPrizeBudget({cashCents:100,creditCents:0,split:[50,30,10]}),false);
  assert.throws(()=>calculatePrizes({cashCents:-100,creditCents:0,split:[50,30,20]}));
});

test("credits alone produce zero cash prizes",()=>{
 const c=calculatePrizes({cashCents:0,creditCents:50000,split:[50,30,20]});
 assert.equal(c.totalPrizeValue,0);
 assert.equal(c.royalties,0);
 assert.equal(c.medals,0);
 assert.equal(c.grossValue,50000);
});


test("manual payouts override the recommended pool and derive exact shares",()=>{
 const c=calculatePrizes({cashCents:100000,creditCents:10000,split:[50,30,20],payoutCents:[20000,10000,5000]});
 assert.equal(c.recommendedCashPool,32000);
 assert.equal(c.cashPool,35000);
 assert.equal(c.prizeVariance,3000);
 assert.equal(c.percentOfRemainingCash,43.75);
 assert.equal(c.retainedCash,45000);
 assert.deepEqual(c.podium.map(p=>p.cashCents),[20000,10000,5000]);
 assert.deepEqual(c.podium.map(p=>p.percent),[57.14,28.57,14.29]);
 const thirds=calculatePrizes({cashCents:100,creditCents:0,split:[50,30,20],payoutCents:[1,1,1]});
 assert.deepEqual(thirds.podium.map(p=>p.percent),[33.34,33.33,33.33]);
 const zero=calculatePrizes({cashCents:10000,creditCents:0,split:[50,30,20],payoutCents:[0,0,0]});
 assert.deepEqual(zero.podium.map(p=>p.percent),[0,0,0]);
 assert.equal(validPrizeBudget({cashCents:100,creditCents:0,split:[50,30,20],payoutCents:[1,-1,1]}),false);
});

