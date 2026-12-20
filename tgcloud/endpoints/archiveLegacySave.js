import { db, EndpointError } from 'sdk';
import { eq } from 'sdk/db';
import { legacySaveArchives } from '../schema.js';
import { CATALOG } from '../lib/catalog.js';
import { requireTelegramUser, ensureProfile } from '../lib/profile.js';
import { consumeRateLimit } from '../lib/limits.js';
import { ensureAuditTriggers } from '../lib/audit.js';

const ACHIEVEMENT_IDS = ['first_case', 'case_100', 'upgrade_25', 'wins_10', 'sales_25', 'pass_2500', 'mythic_drop'];
const COLLECTION_REWARDS = [25, 50, 75, 100];

function plainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function count(value, maximum = 1000000000) {
  return Number.isSafeInteger(value) && value >= 0 ? Math.min(value, maximum) : 0;
}
function uniqueIntegers(value, predicate, maximumLength) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter(item => Number.isSafeInteger(item) && predicate(item)))].slice(0, maximumLength);
}
function taskCounts(value, keys) {
  if (!plainObject(value)) return {};
  return Object.fromEntries(keys.map(key => [key, count(value[key], 1000000)]));
}

function buildLegacyArchive(snapshot) {
  if (!plainObject(snapshot) || snapshot.schemaVersion !== 3) {
    throw new EndpointError('Only BRUH CASES save schema version 3 can be archived');
  }
  const stats = plainObject(snapshot.stats) ? snapshot.stats : {};
  const progression = plainObject(snapshot.progression) ? snapshot.progression : {};
  const battlePass = plainObject(snapshot.battlePass) ? snapshot.battlePass : {};
  const achievements = plainObject(snapshot.achievements) ? snapshot.achievements : {};
  const season = plainObject(snapshot.seasonEvent) ? snapshot.seasonEvent : {};
  const daily = plainObject(snapshot.dailyTasks) ? snapshot.dailyTasks : {};
  const weekly = plainObject(snapshot.weeklyTasks) ? snapshot.weeklyTasks : {};

  return {
    policy: 'unverified_display_only',
    schemaVersion: 3,
    archivedAtClient: count(snapshot.syncUpdatedAt, 9007199254740991),
    stats: {
      cases: count(stats.cases), upgrades: count(stats.upgrades), wins: count(stats.wins),
      losses: count(stats.losses), sales: count(stats.sales), mythicDrops: count(stats.mythicDrops),
    },
    progressionXP: count(progression.xp, 49500),
    claimedLevels: uniqueIntegers(progression.claimedLevels, n => n >= 5 && n <= 100 && n % 5 === 0, 20),
    battlePass: {
      xp: count(battlePass.xp, 5000),
      claimedFree: uniqueIntegers(battlePass.claimedFree, n => n >= 0 && n < 50, 50),
      claimedPremium: uniqueIntegers(battlePass.claimedPremium, n => n >= 0 && n < 50, 50),
    },
    achievementIds: uniqueIntegers(
      Array.isArray(achievements.unlocked) ? achievements.unlocked.map(id => ACHIEVEMENT_IDS.indexOf(id)).filter(id => id >= 0) : [],
      n => n >= 0 && n < ACHIEVEMENT_IDS.length, ACHIEVEMENT_IDS.length,
    ).map(index => ACHIEVEMENT_IDS[index]),
    cosmetic: {
      title: typeof achievements.title === 'string' ? achievements.title.slice(0, 40) : '',
      frame: typeof achievements.frame === 'string' ? achievements.frame.slice(0, 40) : '',
    },
    collectionSeen: uniqueIntegers(snapshot.collectionSeen, n => n >= 0 && n < CATALOG.length, CATALOG.length),
    collectionRewards: uniqueIntegers(snapshot.collectionRewards, n => COLLECTION_REWARDS.includes(n), 4),
    season: {
      endsAt: count(season.endsAt, 9007199254740991),
      ...taskCounts(season, ['cases', 'upgrades', 'sales']),
      claimed: Array.isArray(season.claimed) ? [...new Set(season.claimed.filter(x => ['cases', 'upgrades', 'sales'].includes(x)))].slice(0, 3) : [],
      grandClaimed: season.grandClaimed === true,
    },
    daily: {
      date: typeof daily.date === 'string' ? daily.date.slice(0, 32) : '',
      ...taskCounts(daily, ['opens', 'upgrades', 'sells']),
    },
    weekly: {
      key: typeof weekly.week === 'string' ? weekly.week.slice(0, 32) : '',
      ...taskCounts(weekly, ['cases', 'upgrades', 'sales', 'passRewards']),
    },
    excluded: ['balance', 'inventory', 'market', 'jackpot', 'history', 'premiumPassEntitlement'],
  };
}

export default async function (input, ctx) {
  const user = requireTelegramUser(ctx);
  await ensureProfile(user);
  await consumeRateLimit(user.id, 'legacy_save_archive', 3);
  await ensureAuditTriggers();

  const snapshot = input?.snapshot;
  if (!plainObject(snapshot)) throw new EndpointError('Legacy save snapshot is required');
  let rawSize;
  try {
    rawSize = JSON.stringify(snapshot).length;
  } catch {
    throw new EndpointError('Legacy save snapshot is invalid');
  }
  if (rawSize > 65536) throw new EndpointError('Legacy save snapshot is too large');

  const archive = buildLegacyArchive(snapshot);
  const serialized = JSON.stringify(archive);
  if (serialized.length > 16000) throw new EndpointError('Sanitized legacy archive is too large');
  const now = Math.floor(Date.now() / 1000);

  const inserted = await db.run(
    'INSERT OR IGNORE INTO bruh_legacy_save_archives (user_id, schema_version, archive, archived_at) VALUES (:user_id, 3, :archive, :archived_at)',
    { ':user_id': user.id, ':archive': serialized, ':archived_at': now },
  );
  const stored = await db.select().from(legacySaveArchives)
    .where(eq(legacySaveArchives.userId, user.id)).get();
  if (!stored) throw new Error('Legacy archive was not persisted');

  const persistedArchive = JSON.parse(stored.archive);
  return {
    archived: true,
    duplicate: Number(inserted?.rowsAffected) !== 1,
    status: 'unverified_display_only',
    archivedAt: stored.archivedAt,
    summary: {
      stats: persistedArchive.stats,
      progressionXP: persistedArchive.progressionXP,
      battlePassXP: persistedArchive.battlePass.xp,
      collectionCount: persistedArchive.collectionSeen.length,
    },
    activeEconomyImported: false,
  };
}
