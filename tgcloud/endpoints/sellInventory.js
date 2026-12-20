import { db, EndpointError } from 'sdk';
import { eq, and } from 'sdk/db';
import { profiles, inventoryItems, inventorySales } from '../schema.js';
import { requireTelegramUser, ensureProfile, publicProfile } from '../lib/profile.js';
import { findItem } from '../lib/catalog.js';
import { consumeRateLimit } from '../lib/limits.js';
import { ensureAuditTriggers } from '../lib/audit.js';

async function ensureInventorySaleTrigger() {
  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_inventory_sales_apply
    AFTER INSERT ON bruh_inventory_sales
    BEGIN
      DELETE FROM bruh_inventory WHERE id = NEW.inventory_id AND user_id = NEW.user_id AND item_id = NEW.item_id;
      SELECT CASE WHEN changes() <> 1 THEN RAISE(ABORT, 'sale_item_not_owned') END;
      UPDATE bruh_profiles SET balance = balance + NEW.payout, updated_at = NEW.created_at
      WHERE user_id = NEW.user_id AND balance <= 9007199254740991 - NEW.payout;
      SELECT CASE WHEN changes() <> 1 THEN RAISE(ABORT, 'sale_balance_overflow') END;
    END;`);
}

async function previousSale(userId, requestId) {
  return db.select().from(inventorySales)
    .where(and(eq(inventorySales.userId, userId), eq(inventorySales.requestId, requestId))).all();
}

function assertSameSale(rows, inventoryIds) {
  const ordered = [...rows].sort((a, b) => a.sequence - b.sequence);
  if (ordered.length !== inventoryIds.length || ordered.some((row, index) => row.inventoryId !== inventoryIds[index])) {
    throw new EndpointError('Request ID was already used for a different inventory sale');
  }
  return ordered;
}

async function saleResult(userId, rows, duplicate) {
  const profile = await db.select().from(profiles).where(eq(profiles.userId, userId)).get();
  if (!profile) throw new Error('Player profile missing after inventory sale');
  const payout = rows.reduce((sum, row) => sum + row.payout, 0);
  return {
    completed: true, duplicate, sold: rows.length, payout,
    items: rows.map(row => ({ inventoryId: row.inventoryId, itemId: row.itemId, payout: row.payout })),
    profile: publicProfile(profile),
  };
}

export default async function (input, ctx) {
  const user = requireTelegramUser(ctx);
  await ensureProfile(user);
  const requestId = typeof input?.requestId === 'string' ? input.requestId : '';
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(requestId)) throw new EndpointError('Invalid request ID');
  if (!Array.isArray(input?.inventoryIds) || input.inventoryIds.length < 1 || input.inventoryIds.length > 100 ||
      input.inventoryIds.some(id => !Number.isSafeInteger(id) || id < 1)) {
    throw new EndpointError('Provide between 1 and 100 valid inventory IDs');
  }
  const inventoryIds = [...input.inventoryIds].sort((a, b) => a - b);
  if (new Set(inventoryIds).size !== inventoryIds.length) throw new EndpointError('Duplicate inventory IDs are not allowed');

  const previous = await previousSale(user.id, requestId);
  if (previous.length) return saleResult(user.id, assertSameSale(previous, inventoryIds), true);

  await consumeRateLimit(user.id, 'inventory_sale', 30);
  await ensureAuditTriggers();
  const rows = [];
  for (const inventoryId of inventoryIds) {
    const owned = await db.select().from(inventoryItems)
      .where(and(eq(inventoryItems.id, inventoryId), eq(inventoryItems.userId, user.id))).get();
    if (!owned) return { completed: false, reason: 'source_not_owned', inventoryId };
    const item = findItem(owned.itemId);
    if (!item || item.seasonExclusive || !Number.isSafeInteger(item.value) || item.value < 1) {
      throw new EndpointError('Invalid or season-exclusive item cannot be sold');
    }
    rows.push({ inventoryId, itemId: owned.itemId, payout: item.value });
  }
  const totalPayout = rows.reduce((sum, row) => sum + row.payout, 0);
  if (!Number.isSafeInteger(totalPayout) || totalPayout < 1) throw new EndpointError('Sale payout exceeds safe limits');
  const profile = await db.select().from(profiles).where(eq(profiles.userId, user.id)).get();
  if (!profile || profile.balance > Number.MAX_SAFE_INTEGER - totalPayout) {
    return { completed: false, reason: 'balance_limit', balance: Number(profile?.balance) || 0, payout: totalPayout };
  }

  await ensureInventorySaleTrigger();
  const now = Math.floor(Date.now() / 1000);
  const values = [];
  const params = { ':user_id': user.id, ':request_id': requestId, ':created_at': now };
  rows.forEach((row, index) => {
    values.push('(:user_id, :request_id, ' + index + ', :inventory_' + index + ', :item_' + index + ', :payout_' + index + ', :created_at)');
    params[':inventory_' + index] = row.inventoryId;
    params[':item_' + index] = row.itemId;
    params[':payout_' + index] = row.payout;
  });
  const sql = 'INSERT INTO bruh_inventory_sales (user_id, request_id, sequence, inventory_id, item_id, payout, created_at) VALUES ' + values.join(', ');
  try {
    const inserted = await db.run(sql, params);
    if (Number(inserted?.rowsAffected) === rows.length) {
      const created = await previousSale(user.id, requestId);
      return saleResult(user.id, assertSameSale(created, inventoryIds), false);
    }
  } catch (error) {
    const replay = await previousSale(user.id, requestId);
    if (replay.length) return saleResult(user.id, assertSameSale(replay, inventoryIds), true);
    const freshProfile = await db.select().from(profiles).where(eq(profiles.userId, user.id)).get();
    if (freshProfile && freshProfile.balance > Number.MAX_SAFE_INTEGER - totalPayout) {
      return { completed: false, reason: 'balance_limit', balance: freshProfile.balance, payout: totalPayout };
    }
    for (const inventoryId of inventoryIds) {
      const stillOwned = await db.select().from(inventoryItems)
        .where(and(eq(inventoryItems.id, inventoryId), eq(inventoryItems.userId, user.id))).get();
      if (!stillOwned) return { completed: false, reason: 'source_not_owned', inventoryId };
    }
    throw error;
  }

  const replay = await previousSale(user.id, requestId);
  if (replay.length) return saleResult(user.id, assertSameSale(replay, inventoryIds), true);
  return { completed: false, reason: 'sale_not_completed' };
}
