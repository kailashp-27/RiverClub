export const STARTING_BALANCE = 1_000_000;
export const DAILY_BONUS = 100_000;
const DAY = 86_400_000;
// Noon in Asia/Kolkata is 06:30 UTC. India has no daylight-saving shift.
export function nextNoon(after) {
  const d = new Date(after);
  const noon = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 6, 30);
  return noon > after ? noon : noon + DAY;
}
export function initializeWallet(user, now = Date.now()) {
  user.createdAt ??= now;
  user.lastBonusAt ??= user.createdAt;
  user.bonusCount ??= 0;
}
export function creditDailyBonus(user, now = Date.now()) {
  initializeWallet(user, now);
  const first = nextNoon(user.lastBonusAt);
  if (now < first) return 0;
  const count = Math.floor((now - first) / DAY) + 1;
  const amount = count * DAILY_BONUS;
  user.balance += amount;
  user.lastBonusAt = first + (count - 1) * DAY;
  user.bonusCount += count;
  return amount;
}
