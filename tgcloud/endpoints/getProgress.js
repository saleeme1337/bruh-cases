import { db } from 'sdk';
import { eq } from 'sdk/db';
import { playerProgress, playerCollection, progressClaims } from '../schema.js';
import { requireTelegramUser, ensureProfile } from '../lib/profile.js';

export default async function (_input, ctx) {
  const user = requireTelegramUser(ctx);
  await ensureProfile(user);
  const [progress, collection, claims] = await Promise.all([
    db.select().from(playerProgress).where(eq(playerProgress.userId, user.id)).get(),
    db.select().from(playerCollection).where(eq(playerCollection.userId, user.id)).all(),
    db.select().from(progressClaims).where(eq(progressClaims.userId, user.id)).all(),
  ]);
  if (!progress) throw new Error('Player progression missing');
  const claimed = claims.map(row => ({ key: row.claimKey, type: row.claimType, itemId: row.itemId }));
  const totalItems = 172;
  const collectionCount = collection.length;
  return {
    stats: {
      cases: progress.cases, upgrades: progress.upgrades, wins: progress.wins,
      sales: progress.sales, mythicDrops: progress.mythicDrops,
    },
    battlePass: {
      xp: progress.passXp, premium: !!progress.premiumPass,
      level: Math.min(50, Math.floor(progress.passXp / 100)),
    },
    progression: {
      xp: progress.levelXp,
      level: Math.min(100, Math.floor(progress.levelXp / 500) + 1),
    },
    daily: {
      date: progress.dailyDate,
      opens: progress.dailyOpens, upgrades: progress.dailyUpgrades, sells: progress.dailySales,
    },
    weekly: {
      key: progress.weeklyKey,
      cases: progress.weeklyCases, upgrades: progress.weeklyUpgrades,
      sales: progress.weeklySales, passRewards: progress.weeklyPassRewards,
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
