import { db, EndpointError } from 'sdk';
import { eq, and } from 'sdk/db';
import { profiles, inventoryItems, marketListings, marketTransactions } from '../schema.js';
import { publicProfile } from './profile.js';
import { findItem, CATALOG } from './catalog.js';

const SELLERS = ['MarketBot', 'SkinDealer', 'TradeHub', 'BRUH Trader'];
const BOT_TARGET = 24;

export async function ensureMarketTriggers() {
  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_market_bot_stock_limit
    BEFORE INSERT ON bruh_market_listings
    WHEN NEW.owner_type = 'bot' AND (SELECT COUNT(*) FROM bruh_market_listings WHERE owner_type = 'bot') >= 24
    BEGIN SELECT RAISE(IGNORE); END;`);
  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_market_transactions_apply
    AFTER INSERT ON bruh_market_transactions
    BEGIN
      SELECT CASE WHEN NEW.action NOT IN ('list', 'cancel', 'buy', 'sell') THEN RAISE(ABORT, 'invalid_market_action') END;

      DELETE FROM bruh_inventory
      WHERE NEW.action = 'list' AND id = NEW.inventory_id AND user_id = NEW.user_id AND item_id = NEW.item_id;
      SELECT CASE WHEN NEW.action = 'list' AND changes() <> 1 THEN RAISE(ABORT, 'market_item_not_owned') END;
      SELECT CASE WHEN NEW.action = 'list' AND (SELECT COUNT(*) FROM bruh_market_listings) >= 500 THEN RAISE(ABORT, 'market_listing_limit') END;
      INSERT INTO bruh_market_listings (item_id, price, owner_type, owner_user_id, seller_label, bot_mistake, bot_key, created_at)
      SELECT NEW.item_id, NEW.price, 'player', NEW.user_id, 'Игрок', 0, NULL, NEW.created_at
      WHERE NEW.action = 'list';
      UPDATE bruh_market_transactions SET listing_id = last_insert_rowid()
      WHERE id = NEW.id AND NEW.action = 'list';

      DELETE FROM bruh_market_listings
      WHERE NEW.action = 'cancel' AND id = NEW.listing_id AND owner_type = 'player' AND owner_user_id = NEW.user_id AND item_id = NEW.item_id;
      SELECT CASE WHEN NEW.action = 'cancel' AND changes() <> 1 THEN RAISE(ABORT, 'market_listing_not_owned') END;
      INSERT INTO bruh_inventory (user_id, item_id, opening_id, created_at)
      SELECT NEW.user_id, NEW.item_id, -3000000000000 - NEW.id, NEW.created_at
      WHERE NEW.action = 'cancel';

      DELETE FROM bruh_market_listings
      WHERE NEW.action = 'buy' AND id = NEW.listing_id AND owner_type = 'bot' AND item_id = NEW.item_id AND price = NEW.price;
      SELECT CASE WHEN NEW.action = 'buy' AND changes() <> 1 THEN RAISE(ABORT, 'market_listing_unavailable') END;
      UPDATE bruh_profiles SET balance = balance - NEW.price, updated_at = NEW.created_at
      WHERE NEW.action = 'buy' AND user_id = NEW.user_id AND balance >= NEW.price;
      SELECT CASE WHEN NEW.action = 'buy' AND changes() <> 1 THEN RAISE(ABORT, 'market_insufficient_balance') END;
      INSERT INTO bruh_inventory (user_id, item_id, opening_id, created_at)
      SELECT NEW.user_id, NEW.item_id, -4000000000000 - NEW.id, NEW.created_at
      WHERE NEW.action = 'buy';

      DELETE FROM bruh_market_listings
      WHERE NEW.action = 'sell' AND id = NEW.listing_id AND owner_type = 'player' AND owner_user_id = NEW.user_id AND item_id = NEW.item_id AND price = NEW.price;
      SELECT CASE WHEN NEW.action = 'sell' AND changes() <> 1 THEN RAISE(ABORT, 'market_listing_not_owned') END;
      UPDATE bruh_profiles SET balance = balance + NEW.payout, updated_at = NEW.created_at
      WHERE NEW.action = 'sell' AND user_id = NEW.user_id AND balance <= 9007199254740991 - NEW.payout;
      SELECT CASE WHEN NEW.action = 'sell' AND changes() <> 1 THEN RAISE(ABORT, 'market_balance_overflow') END;
    END;`);
}

export async function getMarketAction(userId, requestId) {
  return db.select().from(marketTransactions)
    .where(and(eq(marketTransactions.userId, userId), eq(marketTransactions.requestId, requestId))).get();
}

export function assertReplay(action, row, expected) {
  if (!row || row.action !== action || (action !== 'list' && row.listingId !== expected.listingId) ||
      row.inventoryId !== (expected.inventoryId || 0) || row.itemId !== expected.itemId ||
      row.price !== expected.price || row.payout !== (expected.payout || 0)) {
    throw new EndpointError('Request ID was already used for a different market action');
  }
}

export async function marketResult(userId, tx, duplicate) {
  const profile = await db.select().from(profiles).where(eq(profiles.userId, userId)).get();
  if (!profile) throw new Error('Player profile disappeared after market action');
  const listing = tx.action === 'list' ? await db.select().from(marketListings).where(eq(marketListings.id, tx.listingId)).get() : null;
  const inventory = ['cancel', 'buy'].includes(tx.action) ? await db.select().from(inventoryItems)
    .where(and(eq(inventoryItems.userId, userId), eq(inventoryItems.openingId, (tx.action === 'cancel' ? -3000000000000 : -4000000000000) - tx.id))).get() : null;
  return {
    completed: true, duplicate, action: tx.action, transactionId: tx.id,
    listingId: tx.listingId,
    itemId: tx.itemId, price: tx.price, payout: tx.payout || 0,
    listing: listing ? { id: listing.id, itemId: listing.itemId, price: listing.price, owner: listing.ownerType, seller: listing.sellerLabel } : null,
    inventory: inventory ? { inventoryId: inventory.id, itemId: inventory.itemId } : null,
    profile: publicProfile(profile),
  };
}

export async function restockBotMarket() {
  const active = await db.select().from(marketListings).where(eq(marketListings.ownerType, 'bot')).all();
  const existing = new Set(active.map(row => row.itemId));
  const candidates = CATALOG.filter(item => item && item.marketEligible && !existing.has(item.id));
  const initialStockIds = [0,3,7,11,15,19,23,27,31,35,39,41,12,43,47,163,164,165,166,167,168,169,170,171];
  const initialStock = active.length === 0 ? initialStockIds.map(id => CATALOG[id]).filter(item => item && item.marketEligible) : [];
  const pool = initialStock.length ? initialStock : candidates;
  const missing = Math.max(0, BOT_TARGET - active.length);
  for (let count = 0; count < missing && pool.length; count++) {
    const index = initialStock.length ? 0 : Math.floor(Math.random() * pool.length);
    const [item] = pool.splice(index, 1);
    const botMistake = Math.random() < 0.0005;
    const price = botMistake ? Math.max(1, Math.floor(item.value * 0.05)) : item.value;
    const sellerLabel = SELLERS[Math.floor(Math.random() * SELLERS.length)];
    await db.run(
      'INSERT OR IGNORE INTO bruh_market_listings (item_id, price, owner_type, owner_user_id, seller_label, bot_mistake, bot_key, created_at) VALUES (:item_id, :price, \'bot\', NULL, :seller, :mistake, :bot_key, :created_at)',
      { ':item_id': item.id, ':price': price, ':seller': sellerLabel, ':mistake': botMistake ? 1 : 0, ':bot_key': 'bot-' + item.id, ':created_at': Math.floor(Date.now() / 1000) },
    );
  }
}

export function validateMarketItem(itemId) {
  if (!Number.isSafeInteger(itemId)) return null;
  const item = findItem(itemId);
  return item && !item.seasonExclusive ? item : null;
}
