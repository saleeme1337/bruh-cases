import { db } from 'sdk';
import { eq } from 'sdk/db';
import { profiles } from '../schema.js';
import { ensurePlayerProgress, ensureProgressTriggers } from './progression.js';

export function requireTelegramUser(ctx) {
  const user = ctx?.initData?.user;
  if (!user || !Number.isSafeInteger(Number(user.id)) || Number(user.id) <= 0) {
    throw new Error('Telegram user context is missing or invalid');
  }
  return {
    id: Number(user.id),
    username: typeof user.username === 'string' ? user.username.slice(0, 64) : null,
    firstName: typeof user.first_name === 'string' ? user.first_name.slice(0, 64) : '',
  };
}

export async function ensureProfile(user) {
  const now = Math.floor(Date.now() / 1000);
  await db.run(
    'INSERT OR IGNORE INTO bruh_profiles (user_id, username, first_name, balance, last_daily, created_at, updated_at) VALUES (:user_id, :username, :first_name, 500, NULL, :created_at, :updated_at)',
    {
      ':user_id': user.id,
      ':username': user.username,
      ':first_name': user.firstName,
      ':created_at': now,
      ':updated_at': now,
    },
  );

  const profile = await db.select().from(profiles)
    .where(eq(profiles.userId, user.id))
    .get();

  if (!profile) throw new Error('Could not initialize player profile');
  await ensurePlayerProgress(user.id, profile.createdAt);
  await ensureProgressTriggers();
  return profile;
}

export function publicProfile(profile) {
  return {
    userId: profile.userId,
    username: profile.username || '',
    firstName: profile.firstName || '',
    balance: Number(profile.balance) || 0,
    lastDaily: profile.lastDaily || '',
  };
}
