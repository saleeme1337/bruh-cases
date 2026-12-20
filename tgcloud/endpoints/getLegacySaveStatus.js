import { db } from 'sdk';
import { eq } from 'sdk/db';
import { legacySaveArchives } from '../schema.js';
import { requireTelegramUser, ensureProfile } from '../lib/profile.js';
import { consumeRateLimit } from '../lib/limits.js';

export default async function (_input, ctx) {
  const user = requireTelegramUser(ctx);
  await ensureProfile(user);
  await consumeRateLimit(user.id, 'legacy_save_status', 30);
  const stored = await db.select().from(legacySaveArchives)
    .where(eq(legacySaveArchives.userId, user.id)).get();
  if (!stored) {
    return { archived: false, status: 'not_archived', activeEconomyImported: false };
  }

  const archive = JSON.parse(stored.archive);
  return {
    archived: true,
    status: 'unverified_display_only',
    schemaVersion: stored.schemaVersion,
    archivedAt: stored.archivedAt,
    summary: {
      stats: archive.stats,
      progressionXP: archive.progressionXP,
      battlePassXP: archive.battlePass.xp,
      collectionCount: archive.collectionSeen.length,
    },
    activeEconomyImported: false,
  };
}
