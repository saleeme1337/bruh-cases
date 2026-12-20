import { db } from 'sdk';
import { eq } from 'sdk/db';
import { marketListings } from '../schema.js';
import { requireTelegramUser, ensureProfile } from '../lib/profile.js';
import { ensureMarketTriggers, restockBotMarket } from '../lib/market.js';
import { consumeRateLimit } from '../lib/limits.js';

export default async function (_input, ctx) {
  const user = requireTelegramUser(ctx);
  await ensureProfile(user);
  await consumeRateLimit(user.id, 'market_read', 60);
  await ensureMarketTriggers();
  await restockBotMarket();
  const listings = await db.select().from(marketListings).all();
  return {
    listings: listings.map(listing => ({
      id: listing.id,
      itemId: listing.itemId,
      price: listing.price,
      owner: listing.ownerType,
      seller: listing.sellerLabel,
      botMistake: Boolean(listing.botMistake),
      mine: listing.ownerType === 'player' && listing.ownerUserId === user.id,
      createdAt: listing.createdAt,
    })),
  };
}
