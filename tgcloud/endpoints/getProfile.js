import { db } from 'sdk';
import { eq } from 'sdk/db';
import { inventoryItems } from '../schema.js';
import { requireTelegramUser, ensureProfile, publicProfile } from '../lib/profile.js';

export default async function (_input, ctx) {
  const user = requireTelegramUser(ctx);
  const profile = await ensureProfile(user);
  const inventory = await db.select().from(inventoryItems)
    .where(eq(inventoryItems.userId, user.id))
    .all();
  return {
    ...publicProfile(profile),
    inventory: inventory.map(item => ({
      inventoryId: item.id,
      itemId: item.itemId,
      acquiredAt: item.createdAt,
    })),
  };
}
