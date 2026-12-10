import {test} from 'node:test';
import assert from 'node:assert/strict';
import {STARTING_BALANCE,DAILY_BONUS,nextNoon,initializeWallet,creditDailyBonus} from '../wallet.js';
const at=s=>Date.parse(s);
test('new player receives exactly $10,000 without an immediate daily bonus',()=>{
  for(const time of ['2026-10-21T05:00:00Z','2026-10-21T07:00:00Z','2026-10-21T06:30:00Z']){
    const u={balance:STARTING_BALANCE};initializeWallet(u,at(time));assert.equal(creditDailyBonus(u,at(time)),0);assert.equal(u.balance,1_000_000);
  }
});
test('daily $1,000 posts at exactly noon IST, never before or twice',()=>{
  const u={balance:STARTING_BALANCE};initializeWallet(u,at('2026-10-21T05:00:00Z'));
  assert.equal(creditDailyBonus(u,at('2026-10-21T06:29:59.999Z')),0);
  assert.equal(creditDailyBonus(u,at('2026-10-21T06:30:00Z')),DAILY_BONUS);assert.equal(u.balance,1_100_000);
  assert.equal(creditDailyBonus(u,at('2026-10-21T06:30:00Z')),0);
  assert.equal(creditDailyBonus(u,at('2026-10-22T06:29:59.999Z')),0);
  assert.equal(creditDailyBonus(u,at('2026-10-22T06:30:00Z')),DAILY_BONUS);assert.equal(u.bonusCount,2);
});
test('missed days catch up on restart without affecting table chips',()=>{
  let u={balance:2500};initializeWallet(u,at('2026-10-21T07:00:00Z'));u=JSON.parse(JSON.stringify(u));
  assert.equal(creditDailyBonus(u,at('2026-10-25T08:00:00Z')),4*DAILY_BONUS);assert.equal(u.balance,402500);
  const restarted=JSON.parse(JSON.stringify(u));assert.equal(creditDailyBonus(restarted,at('2026-10-25T08:00:00Z')),0);
  assert.equal(nextNoon(restarted.lastBonusAt),at('2026-10-26T06:30:00Z'));
});
test('legacy players retain their balance and begin a fresh bonus schedule',()=>{
  const u={balance:12345};initializeWallet(u,at('2026-10-21T07:00:00Z'));assert.equal(u.balance,12345);assert.equal(nextNoon(u.lastBonusAt),at('2026-10-22T06:30:00Z'));
});
