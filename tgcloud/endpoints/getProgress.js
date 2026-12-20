import { db } from 'sdk';
import { eq } from 'sdk/db';
import { playerProgress, playerCollection, progressClaims } from '../schema.js';
import { CATALOG } from '../lib/catalog.js';
import { requireTelegramUser, ensureProfile } from '../lib/profile.js';
import { consumeRateLimit } from '../lib/limits.js';

export default async function (_input, ctx) {
  const user = requireTelegramUser(ctx);
  await ensureProfile(user);
  await consumeRateLimit(user.id, 'progress_read', 60);
  const [progress, collection, claims] = await Promise.all([
    db.select().from(playerProgress).where(eq(playerProgress.userId, user.id)).get(),
    db.select().from(playerCollection).where(eq(playerCollection.userId, user.id)).all(),
    db.select().from(progressClaims).where(eq(progressClaims.userId, user.id)).all(),
  ]);
  if (!progress) throw new Error('Player progression missing');
  const claimed = claims.map(row => ({ key: row.claimKey, type: row.claimType, itemId: row.itemId }));
  const today = new Date().toISOString().slice(0, 10);
  const now = new Date(); now.setUTCHours(0, 0, 0, 0); now.setUTCDate(now.getUTCDate() - ((now.getUTCDay() + 6) % 7));
  const week = now.toISOString().slice(0, 10);
  const dailyCurrent = progress.dailyDate === today, weeklyCurrent = progress.weeklyKey === week;
  const totalItems = CATALOG.length;
  const collectionCount = collection.length;
  return {
    stats: {
      cases: progress.cases, upgrades: progress.upgrades, wins: progress.wins,
      sales: progress.sales, mythicDrops: progress.mythicDrops,
    },
    battlePass: {
      xp: progress.passXp, premium: !!progress.premiumPass, premiumPrice: 50000,
      level: Math.min(50, Math.floor(progress.passXp / 100)),
    },
    progression: {
      xp: progress.levelXp,
      level: Math.min(100, Math.floor(progress.levelXp / 500) + 1),
    },
    daily: {
      date: progress.dailyDate,
      opens: dailyCurrent ? progress.dailyOpens : 0,
      upgrades: dailyCurrent ? progress.dailyUpgrades : 0,
      sells: dailyCurrent ? progress.dailySales : 0,
    },
    weekly: {
      key: progress.weeklyKey,
      cases: weeklyCurrent ? progress.weeklyCases : 0,
      upgrades: weeklyCurrent ? progress.weeklyUpgrades : 0,
      sales: weeklyCurrent ? progress.weeklySales : 0,
      passRewards: weeklyCurrent ? progress.weeklyPassRewards : 0,
    },
    season: {
      endsAt: progress.seasonEndsAt,
      cases: progress.seasonCases, upgrades: progress.seasonUpgrades, sales: progress.seasonSales,
      active: Math.floor(Date.now() / 1000) < progress.seasonEndsAt,
    },
    collection: { seen: collection.map(item => item.itemId), count: collectionCount, total: totalItems, percent: Math.floor(collectionCount / totalItems * 100) },
    claimed,
  };
}
