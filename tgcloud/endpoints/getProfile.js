import { requireTelegramUser, ensureProfile, publicProfile } from '../lib/profile.js';

export default async function (_input, ctx) {
  const user = requireTelegramUser(ctx);
  const profile = await ensureProfile(user);
  return publicProfile(profile);
}
