import { db, EndpointError } from 'sdk';
import { requireTelegramUser, ensureProfile, publicProfile } from '../lib/profile.js';
import { JACKPOT_PROFILES } from '../lib/jackpot.js';
import { consumeRateLimit } from '../lib/limits.js';

export default async function (input, ctx) {
  const user = requireTelegramUser(ctx);
  await ensureProfile(user);
  await consumeRateLimit(user.id, 'jackpot_difficulty', 10);
  const difficulty = input?.difficulty;
  if (!JACKPOT_PROFILES[difficulty]) throw new EndpointError('Invalid jackpot difficulty');
  const now = Math.floor(Date.now() / 1000);
  const result = await db.run(
    'UPDATE bruh_profiles SET jackpot_difficulty = :difficulty, updated_at = :now WHERE user_id = :user_id AND NOT EXISTS (SELECT 1 FROM bruh_jackpot_rounds WHERE user_id = :user_id AND status = \'active\')',
    { ':difficulty': difficulty, ':now': now, ':user_id': user.id },
  );
  if (Number(result?.rowsAffected) !== 1) return { updated: false, reason: 'round_already_active' };
  const profile = await ensureProfile(user);
  return { updated: true, difficulty, profile: publicProfile(profile) };
}
