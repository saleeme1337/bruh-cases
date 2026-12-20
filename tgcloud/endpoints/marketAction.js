import { db, EndpointError } from 'sdk';
import { eq, and } from 'sdk/db';
import { profiles, inventoryItems, marketListings, marketTransactions } from '../schema.js';
import { findItem } from '../lib/catalog.js';
import { requireTelegramUser, ensureProfile } from '../lib/profile.js';
import { ensureMarketTriggers, getMarketAction, assertReplay, marketResult, restockBotMarket, validateMarketItem } from '../lib/market.js';
import { consumeRateLimit } from '../lib/limits.js';
import { ensureAuditTriggers } from '../lib/audit.js';

export default async function (input, ctx) {
  const user = requireTelegramUser(ctx);
  await ensureProfile(user);
  const action = input?.action;
  if (!['list', 'cancel', 'buy', 'sell'].includes(action)) throw new EndpointError('Invalid market action');
  const requestId = typeof input?.requestId === 'string' ? input.requestId : '';
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(requestId)) throw new EndpointError('Invalid request ID');

  const previous = await getMarketAction(user.id, requestId);
  if (previous) {
    const sameRequest = previous.action === action &&
      (action === 'list' ? previous.inventoryId === input?.inventoryId && previous.price === input?.price : previous.listingId === input?.listingId);
    if (!sameRequest) throw new EndpointError('Request ID was already used for a different market action');
    return marketResult(user.id, previous, true);
  }

  await consumeRateLimit(user.id, 'market_action', 60);
  await ensureAuditTriggers();
  const inventoryId = action === 'list' ? input?.inventoryId : 0;
  const listingId = action === 'list' ? 0 : input?.listingId;
  if (action === 'list' && (!Number.isSafeInteger(inventoryId) || inventoryId < 1)) throw new EndpointError('Invalid inventory ID');
  if (action !== 'list' && (!Number.isSafeInteger(listingId) || listingId < 1)) throw new EndpointError('Invalid listing ID');

  let itemId, price, payout = 0;
  if (action === 'list') {
    const source = await db.select().from(inventoryItems)
      .where(and(eq(inventoryItems.id, inventoryId), eq(inventoryItems.userId, user.id))).get();
    if (!source) return { completed: false, reason: 'source_not_owned' };
    itemId = source.itemId;
    const item = validateMarketItem(itemId);
    price = input?.price;
    if (!item) throw new EndpointError('Invalid or season-exclusive market item');
    if (!Number.isSafeInteger(price) || price < 1 || price > Math.floor(item.value * 1.2)) throw new EndpointError('Listing price must be an integer between 1 and 120% of item value');
  } else {
    const listing = await db.select().from(marketListings).where(eq(marketListings.id, listingId)).get();
    if (!listing) return { completed: false, reason: 'listing_unavailable' };
    itemId = listing.itemId;
    const item = action === 'cancel' ? findItem(itemId) : validateMarketItem(itemId);
    if (!item) throw new EndpointError('Invalid market item');
    if (action === 'buy' && listing.ownerType !== 'bot') throw new EndpointError('Only bot listings can be purchased in this market');
    if (action === 'cancel' && (listing.ownerType !== 'player' || listing.ownerUserId !== user.id)) throw new EndpointError('You do not own this listing');
    if (action === 'sell' && (listing.ownerType !== 'player' || listing.ownerUserId !== user.id)) throw new EndpointError('You do not own this listing');
    if (action !== 'cancel' && (!Number.isSafeInteger(listing.price) || listing.price < 1 || listing.price > Math.floor(item.value * 1.2))) throw new EndpointError('Market listing price is invalid');
    price = listing.price;
    if (action === 'sell') payout = Math.min(price, item.value);
    if (action === 'buy') {
      const profile = await db.select().from(profiles).where(eq(profiles.userId, user.id)).get();
      if (!profile || profile.balance < price) return { completed: false, reason: 'insufficient_balance', required: price, balance: Number(profile?.balance) || 0 };
    }
  }

  const expected = { listingId, inventoryId, itemId, price, payout };
  await ensureMarketTriggers();
  const now = Math.floor(Date.now() / 1000);
  const inserted = await db.run(
    'INSERT INTO bruh_market_transactions (user_id, request_id, action, listing_id, inventory_id, item_id, price, payout, seller_label, created_at) SELECT :user_id, :request_id, :action, :listing_id, :inventory_id, :item_id, :price, :payout, :seller, :created_at WHERE (:action != \'list\' OR EXISTS (SELECT 1 FROM bruh_inventory WHERE id = :inventory_id AND user_id = :user_id AND item_id = :item_id)) AND (:action NOT IN (\'cancel\', \'sell\') OR EXISTS (SELECT 1 FROM bruh_market_listings WHERE id = :listing_id AND owner_type = \'player\' AND owner_user_id = :user_id AND item_id = :item_id AND price = :price)) AND (:action != \'buy\' OR (EXISTS (SELECT 1 FROM bruh_market_listings WHERE id = :listing_id AND owner_type = \'bot\' AND item_id = :item_id AND price = :price) AND EXISTS (SELECT 1 FROM bruh_profiles WHERE user_id = :user_id AND balance >= :price))) AND (:action != \'sell\' OR EXISTS (SELECT 1 FROM bruh_profiles WHERE user_id = :user_id AND balance <= 9007199254740991 - :payout)) ON CONFLICT(user_id, request_id) DO NOTHING RETURNING id',
    { ':user_id': user.id, ':request_id': requestId, ':action': action, ':listing_id': listingId, ':inventory_id': inventoryId || 0, ':item_id': itemId, ':price': price, ':payout': payout, ':seller': 'Игрок', ':created_at': now },
  );

  if (Number(inserted?.rowsAffected) === 1) {
    const created = await db.select().from(marketTransactions)
      .where(and(eq(marketTransactions.userId, user.id), eq(marketTransactions.requestId, requestId))).get();
    if (!created) throw new Error('Market transaction missing after insert');
    if (action === 'buy') await restockBotMarket();
    return marketResult(user.id, created, false);
  }

  const concurrentReplay = await getMarketAction(user.id, requestId);
  if (concurrentReplay) { assertReplay(action, concurrentReplay, expected); return marketResult(user.id, concurrentReplay, true); }
  if (action === 'buy') return { completed: false, reason: 'listing_unavailable_or_insufficient_balance' };
  return { completed: false, reason: 'listing_or_inventory_unavailable' };
}
