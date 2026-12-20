import { table, integer, real, text, uniqueIndex, index } from 'sdk/db';

/*
 * BRUH CASES — server-owned player profiles.
 * Never accept balance, inventory, roles or ownership from the Mini App client.
 * Telegram Serverless supplies a verified ctx.initData.user to every endpoint.
 */
export const profiles = table('bruh_profiles', {
  userId: integer('user_id').primaryKey(),
  username: text('username'),
  firstName: text('first_name'),
  balance: integer('balance').notNull().default(500),
  lastDaily: text('last_daily'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});


// Idempotent server-side record for each case opening.
export const caseOpenings = table('bruh_case_openings', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  requestId: text('request_id').notNull(),
  caseId: integer('case_id').notNull(),
  itemId: integer('item_id').notNull(),
  price: integer('price').notNull(),
  createdAt: integer('created_at').notNull(),
}, (t) => ({
  requestOnce: uniqueIndex('bruh_case_openings_user_request_uq').on(t.userId, t.requestId),
}));

// Every inventory row points to exactly one successful opening.
export const inventoryItems = table('bruh_inventory', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  itemId: integer('item_id').notNull(),
  openingId: integer('opening_id').notNull().unique(),
  createdAt: integer('created_at').notNull(),
}, (t) => ({
  byPlayer: index('bruh_inventory_user_created_idx').on(t.userId, t.createdAt),
}));


// One server-authoritative record per upgrade attempt.
export const upgradeAttempts = table('bruh_upgrade_attempts', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  requestId: text('request_id').notNull(),
  sourceInventoryId: integer('source_inventory_id').notNull(),
  sourceItemId: integer('source_item_id').notNull(),
  targetItemId: integer('target_item_id').notNull(),
  multiplier: integer('multiplier').notNull(),
  insured: integer('insured').notNull().default(0),
  chance: real('chance').notNull(),
  result: text('result').notNull(),
  insuranceFee: integer('insurance_fee').notNull().default(0),
  createdAt: integer('created_at').notNull(),
}, (t) => ({
  requestOnce: uniqueIndex('bruh_upgrade_attempts_user_request_uq').on(t.userId, t.requestId),
  byPlayer: index('bruh_upgrade_attempts_user_created_idx').on(t.userId, t.createdAt),
}));
