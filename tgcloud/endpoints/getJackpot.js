import { db } from 'sdk';
import { eq, and } from 'sdk/db';
import { profiles, jackpotRounds, jackpotEntries, jackpotSettlements } from '../schema.js';
import { requireTelegramUser, ensureProfile } from '../lib/profile.js';
import { JACKPOT_BOTS } from '../lib/jackpot.js';
import { consumeRateLimit } from '../lib/limits.js';

export default async function (_input, ctx) {
  const user = requireTelegramUser(ctx);
  const profile = await ensureProfile(user);
  await consumeRateLimit(user.id, 'jackpot_read', 60);
  const active = await db.select().from(jackpotRounds)
    .where(and(eq(jackpotRounds.userId, user.id), eq(jackpotRounds.status, 'active'))).get();
  let current = null;
  if (active) {
    const entries = await db.select().from(jackpotEntries).where(eq(jackpotEntries.roundId, active.id)).all();
    const pool = [
      ...entries.map(entry => ({ name: 'Ты', amount: entry.amount })),
      { name: JACKPOT_BOTS[0], amount: active.botAmount1 },
      { name: JACKPOT_BOTS[1], amount: active.botAmount2 },
      { name: JACKPOT_BOTS[2], amount: active.botAmount3 },
    ].filter(entry => entry.amount > 0);
    const total = pool.reduce((sum, entry) => sum + entry.amount, 0);
    current = { roundId: active.id, difficulty: active.difficulty, playerStake: active.playerStake, total, chance: total ? active.playerStake / total * 100 : 0, pool, entryCount: entries.length };
  }
  const history = await db.select().from(jackpotSettlements).where(eq(jackpotSettlements.userId, user.id)).all();
  history.sort((a, b) => b.createdAt - a.createdAt);
  return {
    difficulty: current?.difficulty || profile.jackpotDifficulty || 'normal',
    active: current,
    history: history.slice(0, 10).map(entry => ({ winner: entry.winner, pot: entry.total, mine: entry.mine, payout: entry.payout, createdAt: entry.createdAt })),
  };
}
