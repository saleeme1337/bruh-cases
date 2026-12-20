import { db, EndpointError } from 'sdk';
import { eq, and } from 'sdk/db';
import { profiles, inventoryItems, contractAttempts } from '../schema.js';
import { requireTelegramUser, ensureProfile, publicProfile } from '../lib/profile.js';
import { findItem } from '../lib/catalog.js';
import { getContractNextRarity, pickBalancedContractDrop } from '../lib/contracts.js';
import { consumeRateLimit } from '../lib/limits.js';
import { ensureAuditTriggers } from '../lib/audit.js';

async function ensureContractTrigger() {
  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_contract_attempts_apply
    AFTER INSERT ON bruh_contract_attempts
    BEGIN
      DELETE FROM bruh_inventory WHERE id = NEW.source_inventory_id_1 AND user_id = NEW.user_id AND item_id = NEW.source_item_id_1;
      SELECT CASE WHEN changes() <> 1 THEN RAISE(ABORT, 'contract_source_not_owned') END;
      DELETE FROM bruh_inventory WHERE id = NEW.source_inventory_id_2 AND user_id = NEW.user_id AND item_id = NEW.source_item_id_2;
      SELECT CASE WHEN changes() <> 1 THEN RAISE(ABORT, 'contract_source_not_owned') END;
      DELETE FROM bruh_inventory WHERE id = NEW.source_inventory_id_3 AND user_id = NEW.user_id AND item_id = NEW.source_item_id_3;
      SELECT CASE WHEN changes() <> 1 THEN RAISE(ABORT, 'contract_source_not_owned') END;
      DELETE FROM bruh_inventory WHERE id = NEW.source_inventory_id_4 AND user_id = NEW.user_id AND item_id = NEW.source_item_id_4;
      SELECT CASE WHEN changes() <> 1 THEN RAISE(ABORT, 'contract_source_not_owned') END;
      DELETE FROM bruh_inventory WHERE id = NEW.source_inventory_id_5 AND user_id = NEW.user_id AND item_id = NEW.source_item_id_5;
      SELECT CASE WHEN changes() <> 1 THEN RAISE(ABORT, 'contract_source_not_owned') END;
      INSERT INTO bruh_inventory (user_id, item_id, opening_id, created_at)
      VALUES (NEW.user_id, NEW.result_item_id, -1000000000000 - NEW.id, NEW.created_at);
    END;`);
}

function replayMatches(row, ids) {
  const stored = [row.sourceInventoryId1, row.sourceInventoryId2, row.sourceInventoryId3, row.sourceInventoryId4, row.sourceInventoryId5];
  return stored.every((id, index) => id === ids[index]);
}

async function getResult(userId, attempt, duplicate) {
  const profile = await db.select().from(profiles).where(eq(profiles.userId, userId)).get();
  if (!profile) throw new Error('Player profile disappeared after contract');
  const reward = await db.select().from(inventoryItems)
    .where(and(eq(inventoryItems.userId, userId), eq(inventoryItems.openingId, -1000000000000 - attempt.id))).get();
  return {
    completed: true,
    duplicate,
    contractId: attempt.id,
    sourceRarity: attempt.sourceRarity,
    resultItemId: attempt.resultItemId,
    stake: attempt.stake,
    reward: reward ? { inventoryId: reward.id, itemId: reward.itemId } : null,
    profile: publicProfile(profile),
  };
}

export default async function (input, ctx) {
  const user = requireTelegramUser(ctx);
  await ensureProfile(user);

  if (!Array.isArray(input?.inventoryIds) || input.inventoryIds.length !== 5 ||
      input.inventoryIds.some(id => !Number.isSafeInteger(id) || id < 1)) {
    throw new EndpointError('Exactly five valid inventory IDs are required');
  }
  const inventoryIds = [...input.inventoryIds].sort((a, b) => a - b);
  if (new Set(inventoryIds).size !== 5) throw new EndpointError('Duplicate inventory IDs are not allowed');
  const requestId = typeof input?.requestId === 'string' ? input.requestId : '';
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(requestId)) throw new EndpointError('Invalid request ID');

  const previous = await db.select().from(contractAttempts)
    .where(and(eq(contractAttempts.userId, user.id), eq(contractAttempts.requestId, requestId))).get();
  if (previous) {
    if (!replayMatches(previous, inventoryIds)) throw new EndpointError('Request ID was already used for a different contract');
    return getResult(user.id, previous, true);
  }

  await consumeRateLimit(user.id, 'contract', 10);
  await ensureAuditTriggers();
  const sourceRows = [];
  for (const inventoryId of inventoryIds) {
    const row = await db.select().from(inventoryItems)
      .where(and(eq(inventoryItems.id, inventoryId), eq(inventoryItems.userId, user.id))).get();
    if (!row) return { completed: false, reason: 'source_not_owned', inventoryId };
    sourceRows.push(row);
  }

  const sourceItems = sourceRows.map(row => findItem(row.itemId));
  if (sourceItems.some(item => !item || item.seasonExclusive)) throw new EndpointError('Invalid or season-exclusive contract item');
  const rarity = sourceItems[0].rarity;
  if (!sourceItems.every(item => item.rarity === rarity)) throw new EndpointError('All five items must have the same rarity');
  const nextRarity = getContractNextRarity(rarity);
  if (!nextRarity) throw new EndpointError('This rarity cannot be upgraded by contract');

  const values = sourceItems.map(item => item.value);
  if (values.some(value => !Number.isSafeInteger(value) || value < 1)) throw new EndpointError('Invalid contract item value');
  const stake = values.reduce((sum, value) => sum + value, 0);
  if (!Number.isSafeInteger(stake) || stake < 1) throw new EndpointError('Contract stake is invalid');
  const cap = Math.floor(stake * 0.95);
  const pool = [];
  for (let itemId = 0; ; itemId++) {
    const item = findItem(itemId);
    if (!item) break;
    if (item.rarity === nextRarity && !item.seasonExclusive && item.value <= cap) pool.push({ id: itemId, value: item.value });
  }
  if (!pool.length) return { completed: false, reason: 'insufficient_contract_value', stake, maximumRewardValue: cap };

  const chosen = pickBalancedContractDrop(pool, stake);
  if (!chosen || !Number.isSafeInteger(chosen.id)) throw new Error('Could not calculate a valid contract result');
  await ensureContractTrigger();
  const sourceItemIds = sourceRows.map(row => row.itemId);
  const now = Math.floor(Date.now() / 1000);
  const inserted = await db.run(
    'INSERT INTO bruh_contract_attempts (user_id, request_id, source_inventory_id_1, source_inventory_id_2, source_inventory_id_3, source_inventory_id_4, source_inventory_id_5, source_item_id_1, source_item_id_2, source_item_id_3, source_item_id_4, source_item_id_5, source_rarity, result_item_id, stake, created_at) SELECT :user_id, :request_id, :inventory_id_1, :inventory_id_2, :inventory_id_3, :inventory_id_4, :inventory_id_5, :item_id_1, :item_id_2, :item_id_3, :item_id_4, :item_id_5, :rarity, :result_item_id, :stake, :created_at WHERE EXISTS (SELECT 1 FROM bruh_inventory WHERE id = :inventory_id_1 AND user_id = :user_id AND item_id = :item_id_1) AND EXISTS (SELECT 1 FROM bruh_inventory WHERE id = :inventory_id_2 AND user_id = :user_id AND item_id = :item_id_2) AND EXISTS (SELECT 1 FROM bruh_inventory WHERE id = :inventory_id_3 AND user_id = :user_id AND item_id = :item_id_3) AND EXISTS (SELECT 1 FROM bruh_inventory WHERE id = :inventory_id_4 AND user_id = :user_id AND item_id = :item_id_4) AND EXISTS (SELECT 1 FROM bruh_inventory WHERE id = :inventory_id_5 AND user_id = :user_id AND item_id = :item_id_5) ON CONFLICT(user_id, request_id) DO NOTHING RETURNING id',
    {
      ':user_id': user.id,
      ':request_id': requestId,
      ':inventory_id_1': inventoryIds[0], ':inventory_id_2': inventoryIds[1], ':inventory_id_3': inventoryIds[2], ':inventory_id_4': inventoryIds[3], ':inventory_id_5': inventoryIds[4],
      ':item_id_1': sourceItemIds[0], ':item_id_2': sourceItemIds[1], ':item_id_3': sourceItemIds[2], ':item_id_4': sourceItemIds[3], ':item_id_5': sourceItemIds[4],
      ':rarity': rarity, ':result_item_id': chosen.id, ':stake': stake, ':created_at': now,
    },
  );

  if (Number(inserted?.rowsAffected) === 1) {
    const created = await db.select().from(contractAttempts)
      .where(and(eq(contractAttempts.userId, user.id), eq(contractAttempts.requestId, requestId))).get();
    if (!created) throw new Error('Contract record missing after insert');
    return getResult(user.id, created, false);
  }

  const concurrentReplay = await db.select().from(contractAttempts)
    .where(and(eq(contractAttempts.userId, user.id), eq(contractAttempts.requestId, requestId))).get();
  if (concurrentReplay) {
    if (!replayMatches(concurrentReplay, inventoryIds)) throw new EndpointError('Request ID was already used for a different contract');
    return getResult(user.id, concurrentReplay, true);
  }
  return { completed: false, reason: 'source_not_owned_or_already_used' };
}
