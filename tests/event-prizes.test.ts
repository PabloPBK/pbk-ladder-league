import {test} from "node:test";
import assert from "node:assert/strict";
import {calculatePrizes,parseMoney,validPrizeBudget} from "../lib/data/event-prizes";

test("cash deductions and 40% net cash prize; credits allocated in full",()=>{
  const c=calculatePrizes({cashCents:100000,creditCents:10000,split:[50,30,20]});
  assert.equal(c.grossValue,110000);
  assert.equal(c.royalties,10000);
  assert.equal(c.medals,10000);
  assert.equal(c.cashRemaining,80000);
  assert.equal(c.cashPool,32000);
  assert.equal(c.creditPool,10000);
  assert.equal(c.totalPrizeValue,42000);
  assert.equal(c.retainedCash,48000);
  assert.deepEqual(c.podium.map(p=>[p.cashCents,p.creditCents,p.totalCents]),[[16000,5000,21000],[9600,3000,12600],[6400,2000,8400]]);
});
test("split editable and penny rounding conserves every cent",()=>{
  for(let cash=0;cash<100;cash++)for(const split of [[50,30,20],[60,25,15],[50,50,0],[0,0,100]] as [number,number,number][]){
    const c=calculatePrizes({cashCents:cash,creditCents:cash+1,split});
    assert.equal(c.podium.reduce((a,p)=>a+p.cashCents,0),c.cashPool);
    assert.equal(c.podium.reduce((a,p)=>a+p.creditCents,0),c.creditPool);
    assert.equal(c.royalties+c.medals+c.cashPool+c.retainedCash,cash);
    assert.ok(c.podium.every(p=>p.cashCents>=0&&p.creditCents>=0));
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
