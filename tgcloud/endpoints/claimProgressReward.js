import { db, EndpointError } from 'sdk';
import { eq, and } from 'sdk/db';
import { profiles, playerProgress, playerCollection, progressClaims } from '../schema.js';
import { requireTelegramUser, ensureProfile, publicProfile } from '../lib/profile.js';
import { consumeRateLimit } from '../lib/limits.js';
import { ensureAuditTriggers } from '../lib/audit.js';
import { ensureProgressClaimTriggers } from '../lib/progression.js';

const ACHIEVEMENTS = {
  first_case: { stat: 'cases', goal: 1, reward: 100 },
  case_100: { stat: 'cases', goal: 100, reward: 1500 },
  upgrade_25: { stat: 'upgrades', goal: 25, reward: 800 },
  wins_10: { stat: 'wins', goal: 10, reward: 1200 },
  sales_25: { stat: 'sales', goal: 25, reward: 700 },
  pass_2500: { stat: 'passXp', goal: 2500, reward: 1000 },
  mythic_drop: { stat: 'mythicDrops', goal: 1, reward: 2500 },
};
const DAILY = {
  opens: { goal: 2, reward: 50, xp: 50 },
  upgrades: { goal: 1, reward: 75, xp: 75 },
  sells: { goal: 1, reward: 50, xp: 25 },
};
const WEEKLY = {
  cases: { goal: 20, reward: 300, xp: 150 },
  upgrades: { goal: 10, reward: 400, xp: 200 },
  sales: { goal: 10, reward: 250, xp: 100 },
  passRewards: { goal: 3, reward: 250, xp: 150 },
};
const SEASON = {
  cases: { goal: 15, reward: 250, xp: 150 },
  upgrades: { goal: 8, reward: 300, xp: 125 },
  sales: { goal: 8, reward: 250, xp: 100 },
};
const FREE_REWARDS = [75,150,0,250,375,0,450,0,600,1000,...Array.from({length:40},(_,i)=>Math.round((300+Math.floor(i/5)*100+(i%5)*50)*.55))];
const PREMIUM_REWARDS = [150,300,0,450,750,0,900,0,1250,0,...Array.from({length:40},(_,i)=>Math.round((600+Math.floor(i/5)*200+(i%5)*100)*.6))];
const PASS_ITEMS = { free: { 2:56, 5:57, 7:58 }, premium: { 2:59, 5:60, 7:61, 9:62 } };
const COLLECTION_REWARDS = {
  25: { reward: 250, xp: 100 }, 50: { reward: 500, xp: 200 },
  75: { reward: 1000, xp: 300 }, 100: { reward: 2000, xp: 500 },
};

function utcDay() { return new Date().toISOString().slice(0, 10); }
function utcWeekStart() {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
function milestoneLevel(value) {
  return Number.isSafeInteger(value) && value >= 5 && value <= 100 && value % 5 === 0;
}
async function loadClaim(userId, key) {
  return db.select().from(progressClaims)
    .where(and(eq(progressClaims.userId, userId), eq(progressClaims.claimKey, key))).get();
}
async function resultFor(userId, claim, duplicate) {
  const [profile, progress] = await Promise.all([
    db.select().from(profiles).where(eq(profiles.userId, userId)).get(),
    db.select().from(playerProgress).where(eq(playerProgress.userId, userId)).get(),
  ]);
  if (!profile || !progress) throw new Error('Progress claim result is incomplete');
  return {
    claimed: true, duplicate, type: claim.claimType, key: claim.claimKey,
    reward: claim.reward, xp: claim.xp, itemId: claim.itemId >= 0 ? claim.itemId : null,
    profile: publicProfile(profile),
    battlePass: { xp: progress.passXp, premium: !!progress.premiumPass },
    progression: { xp: progress.levelXp, level: Math.min(100, Math.floor(progress.levelXp / 500) + 1) },
  };
}

export default async function (input, ctx) {
  const user = requireTelegramUser(ctx);
  await ensureProfile(user);
  await consumeRateLimit(user.id, 'progress_claim', 40);
  await ensureAuditTriggers();
  await ensureProgressClaimTriggers();

  const type = input?.type;
  const id = input?.id;
  if (typeof type !== 'string' || typeof id !== 'string' && !Number.isSafeInteger(id)) {
    throw new EndpointError('Invalid progress claim');
  }
  const [progress, profile] = await Promise.all([
    db.select().from(playerProgress).where(eq(playerProgress.userId, user.id)).get(),
    db.select().from(profiles).where(eq(profiles.userId, user.id)).get(),
  ]);
  if (!progress || !profile) throw new Error('Player progression missing');

  const day = utcDay();
  const week = utcWeekStart();
  const now = Math.floor(Date.now() / 1000);
  let claimKey = '', claimType = type, reward = 0, xp = 0, itemId = -1;
  const dailyCurrent = progress.dailyDate === day;
  const weeklyCurrent = progress.weeklyKey === week;
  const seasonActive = now < progress.seasonEndsAt;

  if (type === 'daily') {
    const task = DAILY[id];
    const current = id === 'opens' ? progress.dailyOpens : id === 'upgrades' ? progress.dailyUpgrades : progress.dailySales;
    if (!task || !dailyCurrent || current < task.goal) return { claimed: false, reason: 'task_not_ready' };
    claimKey = 'daily:' + day + ':' + id; reward = task.reward; xp = task.xp;
  } else if (type === 'daily_grand') {
    if (!dailyCurrent || Object.keys(DAILY).some(key => {
      const current = key === 'opens' ? progress.dailyOpens : key === 'upgrades' ? progress.dailyUpgrades : progress.dailySales;
      return current < DAILY[key].goal;
    })) return { claimed: false, reason: 'tasks_not_ready' };
    claimKey = 'daily:' + day + ':grand'; reward = 150; xp = 100;
  } else if (type === 'weekly') {
    const task = WEEKLY[id];
    const current = id === 'cases' ? progress.weeklyCases : id === 'upgrades' ? progress.weeklyUpgrades :
      id === 'sales' ? progress.weeklySales : progress.weeklyPassRewards;
    if (!task || !weeklyCurrent || current < task.goal) return { claimed: false, reason: 'task_not_ready' };
    claimKey = 'weekly:' + week + ':' + id; reward = task.reward; xp = task.xp;
  } else if (type === 'weekly_grand') {
    if (!weeklyCurrent || Object.keys(WEEKLY).some(key => {
      const current = key === 'cases' ? progress.weeklyCases : key === 'upgrades' ? progress.weeklyUpgrades :
        key === 'sales' ? progress.weeklySales : progress.weeklyPassRewards;
      return current < WEEKLY[key].goal;
    })) return { claimed: false, reason: 'tasks_not_ready' };
    claimKey = 'weekly:' + week + ':grand'; reward = 500; xp = 400;
  } else if (type === 'season') {
    const task = SEASON[id];
    const current = id === 'cases' ? progress.seasonCases : id === 'upgrades' ? progress.seasonUpgrades : progress.seasonSales;
    if (!task || !seasonActive || current < task.goal) return { claimed: false, reason: 'task_not_ready_or_expired' };
    claimKey = 'season:' + progress.seasonEndsAt + ':' + id; reward = task.reward; xp = task.xp;
  } else if (type === 'season_grand') {
    if (!seasonActive || Object.keys(SEASON).some(key => {
      const current = key === 'cases' ? progress.seasonCases : key === 'upgrades' ? progress.seasonUpgrades : progress.seasonSales;
      return current < SEASON[key].goal;
    })) return { claimed: false, reason: 'tasks_not_ready_or_expired' };
    claimKey = 'season:' + progress.seasonEndsAt + ':grand'; reward = 300; xp = 300;
  } else if (type === 'collection') {
    const threshold = Number(id), config = COLLECTION_REWARDS[threshold];
    const collection = await db.select().from(playerCollection).where(eq(playerCollection.userId, user.id)).all();
    const percent = Math.floor(collection.length / 172 * 100);
    if (!config || percent < threshold) return { claimed: false, reason: 'collection_not_ready', percent };
    claimKey = 'collection:' + threshold; reward = config.reward; xp = config.xp;
  } else if (type === 'achievement') {
    const achievement = ACHIEVEMENTS[id];
    if (!achievement || Number(progress[achievement.stat]) < achievement.goal) return { claimed: false, reason: 'achievement_not_unlocked' };
    claimKey = 'achievement:' + id; reward = achievement.reward;
  } else if (type === 'level') {
    const level = Number(id);
    const currentLevel = Math.min(100, Math.floor(progress.levelXp / 500) + 1);
    if (!milestoneLevel(level) || currentLevel < level) return { claimed: false, reason: 'level_not_reached' };
    claimKey = 'level:' + level; reward = level * 20;
  } else if (type === 'battlepass') {
    const track = input?.track, index = input?.index;
    if (!['free', 'premium'].includes(track) || !Number.isSafeInteger(index) || index < 0 || index > 49 ||
        progress.passXp < (index + 1) * 100) throw new EndpointError('Battle Pass reward is not available');
    if (track === 'premium' && !progress.premiumPass) throw new EndpointError('Premium Battle Pass is not active');
    const values = track === 'free' ? FREE_REWARDS : PREMIUM_REWARDS;
    reward = values[index];
    itemId = reward === 0 ? (PASS_ITEMS[track][index] ?? -1) : -1;
    if (reward === 0 && itemId < 0) throw new EndpointError('No reward configured for this Battle Pass tier');
    claimKey = 'battlepass:' + track + ':' + index;
  } else {
    throw new EndpointError('Unsupported progress claim type');
  }

  if (!claimKey || !Number.isSafeInteger(reward) || reward < 0 || !Number.isSafeInteger(xp) || xp < 0) {
    throw new EndpointError('Invalid server reward configuration');
  }
  const previous = await loadClaim(user.id, claimKey);
  if (previous) return resultFor(user.id, previous, true);
  if (profile.balance > Number.MAX_SAFE_INTEGER - reward) return { claimed: false, reason: 'balance_limit' };

  try {
    const inserted = await db.run(
      'INSERT INTO bruh_progress_claims (user_id, claim_key, claim_type, reward, xp, item_id, created_at) VALUES (:user_id, :claim_key, :claim_type, :reward, :xp, :item_id, :created_at)',
      { ':user_id': user.id, ':claim_key': claimKey, ':claim_type': claimType, ':reward': reward, ':xp': xp, ':item_id': itemId, ':created_at': now },
    );
    if (Number(inserted?.rowsAffected) !== 1) throw new Error('Progress claim was not applied');
  } catch (error) {
    const replay = await loadClaim(user.id, claimKey);
    if (replay) return resultFor(user.id, replay, true);
    throw error;
  }
  const claim = await loadClaim(user.id, claimKey);
  if (!claim) throw new Error('Progress claim record missing after commit');
  return resultFor(user.id, claim, false);
}
