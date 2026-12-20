import { db } from 'sdk';
import { eq } from 'sdk/db';
import { profiles } from '../schema.js';
import { requireTelegramUser, ensureProfile, publicProfile } from '../lib/profile.js';
import { consumeRateLimit } from '../lib/limits.js';
import { ensureAuditTriggers } from '../lib/audit.js';

export default async function (_input, ctx) {
  const user = requireTelegramUser(ctx);
  await ensureProfile(user);
  await consumeRateLimit(user.id, 'daily_bonus', 5);
  await ensureAuditTriggers();

  // UTC date is calculated on the server, never accepted from the client.
  const day = new Date().toISOString().slice(0, 10);
  const now = Math.floor(Date.now() / 1000);

  // A single conditional UPDATE makes concurrent/replayed claims safe.
  const result = await db.run(
    'UPDATE bruh_profiles SET balance = balance + 50, last_daily = :day, updated_at = :now WHERE user_id = :user_id AND balance <= 9007199254740991 - 50 AND (last_daily IS NULL OR last_daily <> :day)',
    { ':day': day, ':now': now, ':user_id': user.id },
  );

  const profile = await db.select().from(profiles)
    .where(eq(profiles.userId, user.id))
    .get();

  if (!profile) throw new Error('Player profile disappeared during daily claim');

  return {
    claimed: Number(result?.rowsAffected) === 1,
    reward: Number(result?.rowsAffected) === 1 ? 50 : 0,
    profile: publicProfile(profile),
  };
}
