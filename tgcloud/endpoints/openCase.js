import { db, EndpointError } from 'sdk';
import { eq, and } from 'sdk/db';
import { profiles, caseOpenings } from '../schema.js';
import { requireTelegramUser, ensureProfile, publicProfile } from '../lib/profile.js';
import { findCase, rollCaseDrop } from '../lib/cases.js';
import { consumeRateLimit } from '../lib/limits.js';
import { ensureAuditTriggers } from '../lib/audit.js';

// The trigger keeps debit + inventory grant inside the same SQLite statement.
// It is installed idempotently because the SDK does not document a transaction API.
async function ensureCaseOpeningTrigger() {
  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_case_openings_apply
    AFTER INSERT ON bruh_case_openings
    BEGIN
      UPDATE bruh_profiles
      SET balance = balance - NEW.price, updated_at = NEW.created_at
      WHERE user_id = NEW.user_id AND balance >= NEW.price;
      SELECT CASE WHEN changes() <> 1 THEN RAISE(ABORT, 'insufficient_balance') END;
      INSERT INTO bruh_inventory (user_id, item_id, opening_id, created_at)
      VALUES (NEW.user_id, NEW.item_id, NEW.id, NEW.created_at);
    END;`);
}

async function getResult(userId, opening, duplicate) {
  const profile = await db.select().from(profiles).where(eq(profiles.userId, userId)).get();
  if (!profile) throw new Error('Player profile disappeared after case opening');
  return {
    opened: true,
    duplicate,
    openingId: opening.id,
    caseId: opening.caseId,
    itemId: opening.itemId,
    price: opening.price,
    profile: publicProfile(profile),
  };
}

export default async function (input, ctx) {
  const user = requireTelegramUser(ctx);
  await ensureProfile(user);

  const caseId = input?.caseId;
  const requestId = typeof input?.requestId === 'string' ? input.requestId : '';
  if (!Number.isSafeInteger(caseId) || !findCase(caseId)) {
    throw new EndpointError('Unknown case');
  }
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(requestId)) {
    throw new EndpointError('Invalid request ID');
  }

  const replay = await db.select().from(caseOpenings)
    .where(and(eq(caseOpenings.userId, user.id), eq(caseOpenings.requestId, requestId)))
    .get();
  if (replay) {
    if (replay.caseId !== caseId) throw new EndpointError('Request ID was already used for another case');
    return getResult(user.id, replay, true);
  }

  await consumeRateLimit(user.id, 'case_open', 30);
  await ensureAuditTriggers();
  const box = findCase(caseId);
  const itemId = rollCaseDrop(box);
  const now = Math.floor(Date.now() / 1000);
  await ensureCaseOpeningTrigger();

  // INSERT ... SELECT checks funds at write time. The unique (user, request)
  // index makes retries/concurrent duplicates return the original opening.
  const inserted = await db.run(
    'INSERT INTO bruh_case_openings (user_id, request_id, case_id, item_id, price, created_at) SELECT :user_id, :request_id, :case_id, :item_id, :price, :created_at WHERE EXISTS (SELECT 1 FROM bruh_profiles WHERE user_id = :user_id AND balance >= :price) ON CONFLICT(user_id, request_id) DO NOTHING RETURNING id',
    { ':user_id': user.id, ':request_id': requestId, ':case_id': box.id, ':item_id': itemId, ':price': box.price, ':created_at': now },
  );

  if (Number(inserted?.rowsAffected) === 1) {
    const created = await db.select().from(caseOpenings)
      .where(and(eq(caseOpenings.userId, user.id), eq(caseOpenings.requestId, requestId))).get();
    if (!created) throw new Error('Case opening record missing after insert');
    return getResult(user.id, created, false);
  }

  // A concurrent request may have won the unique key while this call waited.
  const concurrentReplay = await db.select().from(caseOpenings)
    .where(and(eq(caseOpenings.userId, user.id), eq(caseOpenings.requestId, requestId))).get();
  if (concurrentReplay) {
    if (concurrentReplay.caseId !== caseId) throw new EndpointError('Request ID was already used for another case');
    return getResult(user.id, concurrentReplay, true);
  }

  const profile = await db.select().from(profiles).where(eq(profiles.userId, user.id)).get();
  return { opened: false, reason: 'insufficient_balance', balance: Number(profile?.balance) || 0, required: box.price };
}
