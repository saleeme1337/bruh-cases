import { db, EndpointError } from 'sdk';
import { eq, and } from 'sdk/db';
import { profiles, jackpotRounds, jackpotEntries, jackpotSettlements } from '../schema.js';
import { requireTelegramUser, ensureProfile, publicProfile } from '../lib/profile.js';
import { JACKPOT_BOTS, ensureJackpotTriggers } from '../lib/jackpot.js';
import { consumeRateLimit } from '../lib/limits.js';
import { ensureAuditTriggers } from '../lib/audit.js';

async function settlementResult(userId, settlement, duplicate, overflowRefund = false) {
  const profile = await db.select().from(profiles).where(eq(profiles.userId, userId)).get();
  if (!profile) throw new Error('Player profile missing after jackpot settlement');
  const round = await db.select().from(jackpotRounds).where(eq(jackpotRounds.id, settlement.roundId)).get();
  const entries = await db.select().from(jackpotEntries).where(eq(jackpotEntries.roundId, settlement.roundId)).all();
  const pool = [
    ...entries.map(entry => ({ name: 'Ты', amount: entry.amount })),
    { name: JACKPOT_BOTS[0], amount: round.botAmount1 },
    { name: JACKPOT_BOTS[1], amount: round.botAmount2 },
    { name: JACKPOT_BOTS[2], amount: round.botAmount3 },
  ];
  const winnerIndex = settlement.winner === 'Ты' ? 0 : pool.findIndex(entry => entry.name === settlement.winner);
  const before = pool.slice(0, Math.max(0, winnerIndex)).reduce((sum, entry) => sum + entry.amount, 0);
  const center = winnerIndex >= 0 ? (before + pool[winnerIndex].amount / 2) / settlement.total * 360 : 0;
  return {
    completed: true, duplicate, roundId: settlement.roundId,
    winner: settlement.winner, total: settlement.total, mine: settlement.mine,
    payout: settlement.payout, fee: settlement.winner === 'Ты' && !overflowRefund ? settlement.total - settlement.payout : 0,
    overflowRefund, pool, center, profile: publicProfile(profile),
  };
}

export default async function (input, ctx) {
  const user = requireTelegramUser(ctx);
  const profile = await ensureProfile(user);
  const roundId = input?.roundId;
  const requestId = typeof input?.requestId === 'string' ? input.requestId : '';
  if (!Number.isSafeInteger(roundId) || roundId < 1) throw new EndpointError('Invalid jackpot round ID');
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(requestId)) throw new EndpointError('Invalid request ID');

  const previous = await db.select().from(jackpotSettlements)
    .where(and(eq(jackpotSettlements.userId, user.id), eq(jackpotSettlements.requestId, requestId))).get();
  if (previous) {
    if (previous.roundId !== roundId) throw new EndpointError('Request ID was already used for a different jackpot round');
    return settlementResult(user.id, previous, true, previous.winner === 'Ты' && previous.payout === previous.mine);
  }

  await consumeRateLimit(user.id, 'jackpot_settle', 5);
  await ensureAuditTriggers();
  const round = await db.select().from(jackpotRounds)
    .where(and(eq(jackpotRounds.id, roundId), eq(jackpotRounds.userId, user.id))).get();
  if (!round) return { completed: false, reason: 'round_not_found' };
  if (round.status !== 'active') {
    const settled = await db.select().from(jackpotSettlements).where(eq(jackpotSettlements.roundId, roundId)).get();
    if (settled) {
      if (settled.requestId !== requestId) throw new EndpointError('Jackpot round has already been settled');
      return settlementResult(user.id, settled, true, settled.winner === 'Ты' && settled.payout === settled.mine);
    }
    return { completed: false, reason: 'round_already_closed' };
  }

  const entries = await db.select().from(jackpotEntries).where(eq(jackpotEntries.roundId, round.id)).all();
  const mine = entries.reduce((sum, entry) => sum + entry.amount, 0);
  const pool = [
    ...entries.map(entry => ({ name: 'Ты', amount: entry.amount })),
    { name: JACKPOT_BOTS[0], amount: round.botAmount1 },
    { name: JACKPOT_BOTS[1], amount: round.botAmount2 },
    { name: JACKPOT_BOTS[2], amount: round.botAmount3 },
  ];
  if (!entries.length || entries.length > 20 || mine !== round.playerStake || pool.some(entry => !Number.isSafeInteger(entry.amount) || entry.amount < 1)) {
    throw new EndpointError('Jackpot pool failed server validation');
  }
  const total = pool.reduce((sum, entry) => sum + entry.amount, 0);
  if (!Number.isSafeInteger(total) || total < 1) throw new EndpointError('Jackpot total is invalid');
  let roll = Math.random() * total, winner = pool[pool.length - 1], winnerIndex = pool.length - 1;
  for (let index = 0; index < pool.length; index++) {
    roll -= pool[index].amount;
    if (roll < 0) { winner = pool[index]; winnerIndex = index; break; }
  }

  let payout = winner.name === 'Ты' ? Math.floor(total * 0.95) : 0;
  let overflowRefund = false;
  if (winner.name === 'Ты' && (!Number.isSafeInteger(payout) || profile.balance > Number.MAX_SAFE_INTEGER - payout)) {
    payout = mine;
    overflowRefund = true;
  }
  const now = Math.floor(Date.now() / 1000);
  await ensureJackpotTriggers();
  const inserted = await db.run(
    'INSERT INTO bruh_jackpot_settlements (round_id, user_id, request_id, winner, total, mine, payout, created_at) SELECT :round_id, :user_id, :request_id, :winner, :total, :mine, :payout, :created_at WHERE EXISTS (SELECT 1 FROM bruh_jackpot_rounds WHERE id = :round_id AND user_id = :user_id AND status = \'active\' AND player_stake = :mine) AND EXISTS (SELECT 1 FROM bruh_profiles WHERE user_id = :user_id AND balance <= 9007199254740991 - :payout) ON CONFLICT DO NOTHING RETURNING id',
    { ':round_id': round.id, ':user_id': user.id, ':request_id': requestId, ':winner': winner.name, ':total': total, ':mine': mine, ':payout': payout, ':created_at': now },
  );
  if (Number(inserted?.rowsAffected) === 1) {
    const created = await db.select().from(jackpotSettlements)
      .where(and(eq(jackpotSettlements.userId, user.id), eq(jackpotSettlements.requestId, requestId))).get();
    return settlementResult(user.id, created, false, overflowRefund);
  }
  if (winner.name === 'Ты' && payout !== mine) {
    const freshProfile = await db.select().from(profiles).where(eq(profiles.userId, user.id)).get();
    if (freshProfile && freshProfile.balance <= Number.MAX_SAFE_INTEGER - mine) {
      const fallbackInsert = await db.run(
        'INSERT INTO bruh_jackpot_settlements (round_id, user_id, request_id, winner, total, mine, payout, created_at) SELECT :round_id, :user_id, :request_id, :winner, :total, :mine, :payout, :created_at WHERE EXISTS (SELECT 1 FROM bruh_jackpot_rounds WHERE id = :round_id AND user_id = :user_id AND status = \'active\' AND player_stake = :mine) AND EXISTS (SELECT 1 FROM bruh_profiles WHERE user_id = :user_id AND balance <= 9007199254740991 - :payout) ON CONFLICT DO NOTHING RETURNING id',
        { ':round_id': round.id, ':user_id': user.id, ':request_id': requestId, ':winner': winner.name, ':total': total, ':mine': mine, ':payout': mine, ':created_at': now },
      );
      if (Number(fallbackInsert?.rowsAffected) === 1) {
        const refunded = await db.select().from(jackpotSettlements)
          .where(and(eq(jackpotSettlements.userId, user.id), eq(jackpotSettlements.requestId, requestId))).get();
        return settlementResult(user.id, refunded, false, true);
      }
    }
  }
  const concurrent = await db.select().from(jackpotSettlements).where(eq(jackpotSettlements.roundId, round.id)).get();
  if (concurrent) {
    if (concurrent.requestId !== requestId) throw new EndpointError('Jackpot round has already been settled');
    return settlementResult(user.id, concurrent, true, concurrent.winner === 'Ты' && concurrent.payout === concurrent.mine);
  }
  return { completed: false, reason: 'round_changed_or_balance_limit' };
}
