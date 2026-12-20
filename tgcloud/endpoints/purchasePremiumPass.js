import { db } from 'sdk';
import { eq, and } from 'sdk/db';
import { profiles, playerProgress, premiumPassPurchases } from '../schema.js';
import { requireTelegramUser, ensureProfile, publicProfile } from '../lib/profile.js';
import { consumeRateLimit } from '../lib/limits.js';
import { ensureAuditTriggers } from '../lib/audit.js';
import { ensurePremiumPassTriggers } from '../lib/progression.js';

const PREMIUM_PASS_PRICE = 50000;
const SEASON_KEY = 'S01';

export default async function (_input, ctx) {
  const user = requireTelegramUser(ctx);
  await ensureProfile(user);
  await consumeRateLimit(user.id, 'premium_pass_purchase', 5);
  await ensureAuditTriggers();
  await ensurePremiumPassTriggers();

  const previous = await db.select().from(premiumPassPurchases)
    .where(and(eq(premiumPassPurchases.userId, user.id), eq(premiumPassPurchases.seasonKey, SEASON_KEY))).get();
  const [profile, progress] = await Promise.all([
    db.select().from(profiles).where(eq(profiles.userId, user.id)).get(),
    db.select().from(playerProgress).where(eq(playerProgress.userId, user.id)).get(),
  ]);
  if (!profile || !progress) throw new Error('Player profile missing');
  if (previous || progress.premiumPass) {
    return { purchased: !!previous, duplicate: !!previous, alreadyActive: true, price: previous?.price || 0, profile: publicProfile(profile) };
  }
  if (profile.balance < PREMIUM_PASS_PRICE) {
    return { purchased: false, reason: 'insufficient_balance', required: PREMIUM_PASS_PRICE, balance: profile.balance };
  }

  const now = Math.floor(Date.now() / 1000);
  let duplicate = false;
  try {
    await db.run(
      'INSERT INTO bruh_premium_pass_purchases (user_id, season_key, price, created_at) VALUES (:user_id, :season_key, :price, :created_at)',
      { ':user_id': user.id, ':season_key': SEASON_KEY, ':price': PREMIUM_PASS_PRICE, ':created_at': now },
    );
  } catch (error) {
    const replay = await db.select().from(premiumPassPurchases)
      .where(and(eq(premiumPassPurchases.userId, user.id), eq(premiumPassPurchases.seasonKey, SEASON_KEY))).get();
    if (!replay) throw error;
    duplicate = true;
  }

  const [freshProfile, freshProgress, purchase] = await Promise.all([
    db.select().from(profiles).where(eq(profiles.userId, user.id)).get(),
    db.select().from(playerProgress).where(eq(playerProgress.userId, user.id)).get(),
    db.select().from(premiumPassPurchases)
      .where(and(eq(premiumPassPurchases.userId, user.id), eq(premiumPassPurchases.seasonKey, SEASON_KEY))).get(),
  ]);
  if (!freshProfile || !freshProgress || !purchase || !freshProgress.premiumPass) {
    throw new Error('Premium Pass purchase did not complete');
  }
  return {
    purchased: true, duplicate, price: purchase.price,
    profile: publicProfile(freshProfile),
    battlePass: { xp: freshProgress.passXp, premium: true },
  };
}
