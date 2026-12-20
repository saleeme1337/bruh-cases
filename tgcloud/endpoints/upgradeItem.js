import { db, EndpointError } from 'sdk';
import { eq, and } from 'sdk/db';
import { profiles, inventoryItems, upgradeAttempts } from '../schema.js';
import { requireTelegramUser, ensureProfile, publicProfile } from '../lib/profile.js';
import { findItem, getUpgradeChance, getInsuranceFee } from '../lib/catalog.js';
import { consumeRateLimit } from '../lib/limits.js';
import { ensureAuditTriggers } from '../lib/audit.js';

// A single SQLite statement consumes the source, charges insurance, and
// grants the resulting item (if any). Any failed guard aborts the whole write.
async function ensureUpgradeTrigger() {
  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_upgrade_attempts_apply
    AFTER INSERT ON bruh_upgrade_attempts
    BEGIN
      DELETE FROM bruh_inventory
      WHERE id = NEW.source_inventory_id AND user_id = NEW.user_id AND item_id = NEW.source_item_id;
      SELECT CASE WHEN changes() <> 1 THEN RAISE(ABORT, 'source_item_not_owned') END;
      UPDATE bruh_profiles
      SET balance = balance - NEW.insurance_fee, updated_at = NEW.created_at
      WHERE user_id = NEW.user_id AND balance >= NEW.insurance_fee;
      SELECT CASE WHEN changes() <> 1 THEN RAISE(ABORT, 'insufficient_insurance_balance') END;
      INSERT INTO bruh_inventory (user_id, item_id, opening_id, created_at)
      SELECT NEW.user_id,
        CASE WHEN NEW.result = 'win' THEN NEW.target_item_id ELSE NEW.source_item_id END,
        -2000000000000 - NEW.id,
        NEW.created_at
      WHERE NEW.result IN ('win', 'saved');
    END;`);
}

async function getResult(userId, attempt, duplicate) {
  const profile = await db.select().from(profiles).where(eq(profiles.userId, userId)).get();
  if (!profile) throw new Error('Player profile disappeared after upgrade');
  const granted = attempt.result === 'win' ? attempt.targetItemId : attempt.result === 'saved' ? attempt.sourceItemId : null;
  const inventory = granted === null ? null : await db.select().from(inventoryItems)
    .where(and(eq(inventoryItems.userId, userId), eq(inventoryItems.openingId, -2000000000000 - attempt.id))).get();
  return {
    completed: true,
    duplicate,
    attemptId: attempt.id,
    sourceItemId: attempt.sourceItemId,
    targetItemId: attempt.targetItemId,
    chance: attempt.chance,
    result: attempt.result,
    insuranceFee: attempt.insuranceFee,
    grantedItem: inventory ? { inventoryId: inventory.id, itemId: inventory.itemId } : null,
    profile: publicProfile(profile),
  };
}

export default async function (input, ctx) {
  const user = requireTelegramUser(ctx);
  await ensureProfile(user);

  const sourceInventoryId = input?.sourceInventoryId;
  const targetItemId = input?.targetItemId;
  const multiplier = input?.multiplier;
  const insured = input?.insured;
  const requestId = typeof input?.requestId === 'string' ? input.requestId : '';

  if (!Number.isSafeInteger(sourceInventoryId) || sourceInventoryId < 1) throw new EndpointError('Invalid source inventory ID');
  if (!Number.isSafeInteger(targetItemId) || !findItem(targetItemId)) throw new EndpointError('Invalid target item');
  if (!Number.isSafeInteger(multiplier) || multiplier < 1 || multiplier > 100) throw new EndpointError('Invalid upgrade multiplier');
  if (typeof insured !== 'boolean') throw new EndpointError('Insurance flag must be boolean');
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(requestId)) throw new EndpointError('Invalid request ID');

  const previous = await db.select().from(upgradeAttempts)
    .where(and(eq(upgradeAttempts.userId, user.id), eq(upgradeAttempts.requestId, requestId))).get();
  if (previous) {
    if (previous.sourceInventoryId !== sourceInventoryId || previous.targetItemId !== targetItemId ||
        previous.multiplier !== multiplier || Boolean(previous.insured) !== insured) {
      throw new EndpointError('Request ID was already used for a different upgrade');
    }
    return getResult(user.id, previous, true);
  }

  await consumeRateLimit(user.id, 'upgrade', 30);
  await ensureAuditTriggers();
  const sourceRow = await db.select().from(inventoryItems)
    .where(and(eq(inventoryItems.id, sourceInventoryId), eq(inventoryItems.userId, user.id))).get();
  if (!sourceRow) return { completed: false, reason: 'source_not_owned' };

  const source = findItem(sourceRow.itemId);
  const target = findItem(targetItemId);
  if (!source || !target || source.seasonExclusive || target.seasonExclusive) {
    throw new EndpointError('Season-exclusive or invalid items cannot be upgraded');
  }
  if (target.value < source.value * multiplier) {
    throw new EndpointError('Target does not meet the selected multiplier');
  }

  const chance = getUpgradeChance(source, target);
  if (chance === null) throw new EndpointError('Could not calculate upgrade chance');
  const insuranceFee = insured ? getInsuranceFee(source.value, chance) : 0;
  const won = Math.random() * 100 < chance;
  const result = won ? 'win' : insured && Math.random() < 0.15 ? 'saved' : 'loss';
  const now = Math.floor(Date.now() / 1000);
  await ensureUpgradeTrigger();

  const inserted = await db.run(
    'INSERT INTO bruh_upgrade_attempts (user_id, request_id, source_inventory_id, source_item_id, target_item_id, multiplier, insured, chance, result, insurance_fee, created_at) SELECT :user_id, :request_id, :source_inventory_id, :source_item_id, :target_item_id, :multiplier, :insured, :chance, :result, :insurance_fee, :created_at WHERE EXISTS (SELECT 1 FROM bruh_inventory WHERE id = :source_inventory_id AND user_id = :user_id AND item_id = :source_item_id) AND EXISTS (SELECT 1 FROM bruh_profiles WHERE user_id = :user_id AND balance >= :insurance_fee) ON CONFLICT(user_id, request_id) DO NOTHING RETURNING id',
    {
      ':user_id': user.id,
      ':request_id': requestId,
      ':source_inventory_id': sourceInventoryId,
      ':source_item_id': source.id,
      ':target_item_id': target.id,
      ':multiplier': multiplier,
      ':insured': insured ? 1 : 0,
      ':chance': chance,
      ':result': result,
      ':insurance_fee': insuranceFee,
      ':created_at': now,
    },
  );

  if (Number(inserted?.rowsAffected) === 1) {
    const created = await db.select().from(upgradeAttempts)
      .where(and(eq(upgradeAttempts.userId, user.id), eq(upgradeAttempts.requestId, requestId))).get();
    if (!created) throw new Error('Upgrade attempt record missing after insert');
    return getResult(user.id, created, false);
  }

  const concurrentReplay = await db.select().from(upgradeAttempts)
    .where(and(eq(upgradeAttempts.userId, user.id), eq(upgradeAttempts.requestId, requestId))).get();
  if (concurrentReplay) {
    if (concurrentReplay.sourceInventoryId !== sourceInventoryId || concurrentReplay.targetItemId !== targetItemId ||
        concurrentReplay.multiplier !== multiplier || Boolean(concurrentReplay.insured) !== insured) {
      throw new EndpointError('Request ID was already used for a different upgrade');
    }
    return getResult(user.id, concurrentReplay, true);
  }

  const stillOwned = await db.select().from(inventoryItems)
    .where(and(eq(inventoryItems.id, sourceInventoryId), eq(inventoryItems.userId, user.id))).get();
  if (!stillOwned) return { completed: false, reason: 'source_not_owned' };
  const profile = await db.select().from(profiles).where(eq(profiles.userId, user.id)).get();
  return { completed: false, reason: 'insufficient_insurance_balance', balance: Number(profile?.balance) || 0, required: insuranceFee };
}
