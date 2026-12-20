import { db, EndpointError } from 'sdk';
import { eq, and } from 'sdk/db';
import { profiles, jackpotRounds, jackpotEntries } from '../schema.js';
import { requireTelegramUser, ensureProfile, publicProfile } from '../lib/profile.js';
import { JACKPOT_PROFILES, createBotRatios, ensureJackpotTriggers, JACKPOT_BOTS } from '../lib/jackpot.js';
import { consumeRateLimit } from '../lib/limits.js';
import { ensureAuditTriggers } from '../lib/audit.js';

function makePool(round, entries) {
  return [
    ...entries.map(entry => ({ name: 'Ты', amount: entry.amount })),
    { name: JACKPOT_BOTS[0], amount: round.botAmount1 },
    { name: JACKPOT_BOTS[1], amount: round.botAmount2 },
    { name: JACKPOT_BOTS[2], amount: round.botAmount3 },
  ].filter(entry => Number.isSafeInteger(entry.amount) && entry.amount > 0);
}

async function response(userId, round, entry, duplicate) {
  const [profile, entries] = await Promise.all([
    db.select().from(profiles).where(eq(profiles.userId, userId)).get(),
    db.select().from(jackpotEntries).where(eq(jackpotEntries.roundId, round.id)).all(),
  ]);
  const pool = makePool(round, entries);
  const total = pool.reduce((sum, participant) => sum + participant.amount, 0);
  return {
    completed: true, duplicate, roundId: round.id, entryId: entry.id,
    difficulty: round.difficulty, playerStake: round.playerStake,
    total, chance: total ? round.playerStake / total * 100 : 0,
    pool, profile: publicProfile(profile),
  };
}

export default async function (input, ctx) {
  const user = requireTelegramUser(ctx);
  const profile = await ensureProfile(user);
  const amount = input?.amount;
  const requestId = typeof input?.requestId === 'string' ? input.requestId : '';
  if (!Number.isSafeInteger(amount) || amount < 1) throw new EndpointError('Bet must be a positive safe integer');
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(requestId)) throw new EndpointError('Invalid request ID');

  const previous = await db.select().from(jackpotEntries)
    .where(and(eq(jackpotEntries.userId, user.id), eq(jackpotEntries.requestId, requestId))).get();
  if (previous) {
    if (previous.amount !== amount) throw new EndpointError('Request ID was already used for a different bet');
    const oldRound = await db.select().from(jackpotRounds).where(eq(jackpotRounds.id, previous.roundId)).get();
    if (!oldRound) throw new Error('Jackpot round missing for previous bet');
    return response(user.id, oldRound, previous, true);
  }

  if (profile.balance < amount) return { completed: false, reason: 'insufficient_balance', balance: profile.balance, required: amount };
  if (!Number.isSafeInteger(Math.ceil(amount * 4.75))) throw new EndpointError('Jackpot total exceeds safe limits');

  await consumeRateLimit(user.id, 'jackpot_join', 20);
  await ensureAuditTriggers();
  let round = await db.select().from(jackpotRounds)
    .where(and(eq(jackpotRounds.userId, user.id), eq(jackpotRounds.status, 'active'))).get();
  if (!round) {
    const difficulty = JACKPOT_PROFILES[input?.difficulty] ? input.difficulty : JACKPOT_PROFILES[profile.jackpotDifficulty] ? profile.jackpotDifficulty : 'normal';
    const ratios = createBotRatios(difficulty);
    await db.run(
      'INSERT OR IGNORE INTO bruh_jackpot_rounds (user_id, active_key, difficulty, bot_ratio_1, bot_ratio_2, bot_ratio_3, player_stake, bot_amount_1, bot_amount_2, bot_amount_3, status, total, payout, created_at) VALUES (:user_id, :active_key, :difficulty, :ratio_1, :ratio_2, :ratio_3, 0, 0, 0, 0, \'active\', 0, 0, :created_at)',
      { ':user_id': user.id, ':active_key': 'jackpot-' + user.id, ':difficulty': difficulty, ':ratio_1': ratios[0], ':ratio_2': ratios[1], ':ratio_3': ratios[2], ':created_at': Math.floor(Date.now() / 1000) },
    );
    round = await db.select().from(jackpotRounds)
      .where(and(eq(jackpotRounds.userId, user.id), eq(jackpotRounds.status, 'active'))).get();
  }
  if (!round) throw new Error('Could not initialize jackpot round');

  const entries = await db.select().from(jackpotEntries).where(eq(jackpotEntries.roundId, round.id)).all();
  if (entries.length >= 20) return { completed: false, reason: 'entry_limit' };
  const projectedMine = round.playerStake + amount;
  const projectedTotal = Math.ceil(projectedMine * 4.75);
  if (!Number.isSafeInteger(projectedMine) || !Number.isSafeInteger(projectedTotal)) throw new EndpointError('Jackpot total exceeds safe limits');
  await ensureJackpotTriggers();
  const now = Math.floor(Date.now() / 1000);
  const inserted = await db.run(
    'INSERT INTO bruh_jackpot_entries (round_id, user_id, request_id, amount, created_at) SELECT :round_id, :user_id, :request_id, :amount, :created_at WHERE EXISTS (SELECT 1 FROM bruh_jackpot_rounds WHERE id = :round_id AND user_id = :user_id AND status = \'active\') AND EXISTS (SELECT 1 FROM bruh_profiles WHERE user_id = :user_id AND balance >= :amount) ON CONFLICT(user_id, request_id) DO NOTHING RETURNING id',
    { ':round_id': round.id, ':user_id': user.id, ':request_id': requestId, ':amount': amount, ':created_at': now },
  );
  if (Number(inserted?.rowsAffected) === 1) {
    const createdEntry = await db.select().from(jackpotEntries)
      .where(and(eq(jackpotEntries.userId, user.id), eq(jackpotEntries.requestId, requestId))).get();
    const updatedRound = await db.select().from(jackpotRounds).where(eq(jackpotRounds.id, round.id)).get();
    return response(user.id, updatedRound, createdEntry, false);
  }
  const replay = await db.select().from(jackpotEntries)
    .where(and(eq(jackpotEntries.userId, user.id), eq(jackpotEntries.requestId, requestId))).get();
  if (replay) {
    if (replay.amount !== amount) throw new EndpointError('Request ID was already used for a different bet');
    const replayRound = await db.select().from(jackpotRounds).where(eq(jackpotRounds.id, replay.roundId)).get();
    return response(user.id, replayRound, replay, true);
  }
  await db.run('UPDATE bruh_jackpot_rounds SET status = \'abandoned\', active_key = NULL WHERE id = :round_id AND status = \'active\' AND player_stake = 0 AND NOT EXISTS (SELECT 1 FROM bruh_jackpot_entries WHERE round_id = :round_id)', { ':round_id': round.id });
  return { completed: false, reason: 'round_unavailable_or_insufficient_balance' };
}
