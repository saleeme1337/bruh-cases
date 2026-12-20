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
  jackpotDifficulty: text('jackpot_difficulty').notNull().default('normal'),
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


// One atomic five-item trade-up contract per idempotency key.
export const contractAttempts = table('bruh_contract_attempts', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  requestId: text('request_id').notNull(),
  sourceInventoryId1: integer('source_inventory_id_1').notNull(),
  sourceInventoryId2: integer('source_inventory_id_2').notNull(),
  sourceInventoryId3: integer('source_inventory_id_3').notNull(),
  sourceInventoryId4: integer('source_inventory_id_4').notNull(),
  sourceInventoryId5: integer('source_inventory_id_5').notNull(),
  sourceItemId1: integer('source_item_id_1').notNull(),
  sourceItemId2: integer('source_item_id_2').notNull(),
  sourceItemId3: integer('source_item_id_3').notNull(),
  sourceItemId4: integer('source_item_id_4').notNull(),
  sourceItemId5: integer('source_item_id_5').notNull(),
  sourceRarity: text('source_rarity').notNull(),
  resultItemId: integer('result_item_id').notNull(),
  stake: integer('stake').notNull(),
  createdAt: integer('created_at').notNull(),
}, (t) => ({
  requestOnce: uniqueIndex('bruh_contract_attempts_user_request_uq').on(t.userId, t.requestId),
  byPlayer: index('bruh_contract_attempts_user_created_idx').on(t.userId, t.createdAt),
}));


// Active player and bot market listings. botKey is nullable and unique per bot item.
export const marketListings = table('bruh_market_listings', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  itemId: integer('item_id').notNull(),
  price: integer('price').notNull(),
  ownerType: text('owner_type').notNull(),
  ownerUserId: integer('owner_user_id'),
  sellerLabel: text('seller_label').notNull(),
  botMistake: integer('bot_mistake').notNull().default(0),
  botKey: text('bot_key').unique(),
  createdAt: integer('created_at').notNull(),
}, (t) => ({
  byOwner: index('bruh_market_owner_idx').on(t.ownerType, t.ownerUserId),
  byItem: index('bruh_market_item_idx').on(t.itemId),
}));

// Each market action has one immutable request key and is applied by a SQLite trigger.
export const marketTransactions = table('bruh_market_transactions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  requestId: text('request_id').notNull(),
  action: text('action').notNull(),
  listingId: integer('listing_id').notNull(),
  inventoryId: integer('inventory_id').notNull().default(0),
  itemId: integer('item_id').notNull(),
  price: integer('price').notNull(),
  payout: integer('payout').notNull().default(0),
  sellerLabel: text('seller_label').notNull().default(''),
  createdAt: integer('created_at').notNull(),
}, (t) => ({
  requestOnce: uniqueIndex('bruh_market_transactions_user_request_uq').on(t.userId, t.requestId),
  byPlayer: index('bruh_market_transactions_user_created_idx').on(t.userId, t.createdAt),
}));


// Server-owned jackpot rounds against three configured bots.
export const jackpotRounds = table('bruh_jackpot_rounds', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  activeKey: text('active_key').unique(),
  difficulty: text('difficulty').notNull(),
  botRatio1: real('bot_ratio_1').notNull(),
  botRatio2: real('bot_ratio_2').notNull(),
  botRatio3: real('bot_ratio_3').notNull(),
  playerStake: integer('player_stake').notNull().default(0),
  botAmount1: integer('bot_amount_1').notNull().default(0),
  botAmount2: integer('bot_amount_2').notNull().default(0),
  botAmount3: integer('bot_amount_3').notNull().default(0),
  status: text('status').notNull().default('active'),
  winner: text('winner'),
  total: integer('total').notNull().default(0),
  payout: integer('payout').notNull().default(0),
  createdAt: integer('created_at').notNull(),
  settledAt: integer('settled_at'),
}, (t) => ({
  byPlayer: index('bruh_jackpot_player_status_idx').on(t.userId, t.status),
}));

export const jackpotEntries = table('bruh_jackpot_entries', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  roundId: integer('round_id').notNull(),
  userId: integer('user_id').notNull(),
  requestId: text('request_id').notNull(),
  amount: integer('amount').notNull(),
  createdAt: integer('created_at').notNull(),
}, (t) => ({
  requestOnce: uniqueIndex('bruh_jackpot_entries_user_request_uq').on(t.userId, t.requestId),
  byRound: index('bruh_jackpot_entries_round_idx').on(t.roundId, t.createdAt),
}));

export const jackpotSettlements = table('bruh_jackpot_settlements', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  roundId: integer('round_id').notNull().unique(),
  userId: integer('user_id').notNull(),
  requestId: text('request_id').notNull(),
  winner: text('winner').notNull(),
  total: integer('total').notNull(),
  mine: integer('mine').notNull(),
  payout: integer('payout').notNull(),
  createdAt: integer('created_at').notNull(),
}, (t) => ({
  requestOnce: uniqueIndex('bruh_jackpot_settlements_user_request_uq').on(t.userId, t.requestId),
}));


// Append-only audit trail for economically meaningful server actions.
export const serverEvents = table('bruh_server_events', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  action: text('action').notNull(),
  entityId: integer('entity_id').notNull(),
  details: text('details').notNull().default(''),
  createdAt: integer('created_at').notNull(),
}, (t) => ({
  byPlayer: index('bruh_server_events_user_created_idx').on(t.userId, t.createdAt),
  byAction: index('bruh_server_events_action_created_idx').on(t.action, t.createdAt),
}));

// Atomic per-user/per-action fixed-window rate counters.
export const rateLimits = table('bruh_rate_limits', {
  userId: integer('user_id').notNull(),
  action: text('action').notNull(),
  windowStart: integer('window_start').notNull(),
  requestCount: integer('request_count').notNull(),
}, (t) => ({
  playerAction: uniqueIndex('bruh_rate_limits_player_action_uq').on(t.userId, t.action),
}));

// Roles are assigned only by trusted server-side administration, never by Mini App input.
export const adminRoles = table('bruh_admin_roles', {
  userId: integer('user_id').primaryKey(),
  role: text('role').notNull(),
  assignedBy: integer('assigned_by').notNull(),
  createdAt: integer('created_at').notNull(),
});


// One atomic sale statement may contain multiple item rows under one request key.
export const inventorySales = table('bruh_inventory_sales', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  requestId: text('request_id').notNull(),
  sequence: integer('sequence').notNull(),
  inventoryId: integer('inventory_id').notNull(),
  itemId: integer('item_id').notNull(),
  payout: integer('payout').notNull(),
  createdAt: integer('created_at').notNull(),
}, (t) => ({
  requestSequence: uniqueIndex('bruh_inventory_sales_request_sequence_uq').on(t.userId, t.requestId, t.sequence),
  uniqueItem: uniqueIndex('bruh_inventory_sales_request_inventory_uq').on(t.userId, t.requestId, t.inventoryId),
  byPlayer: index('bruh_inventory_sales_user_created_idx').on(t.userId, t.createdAt),
}));


// Server-authoritative progression counters and rolling task windows.
export const playerProgress = table('bruh_player_progress', {
  userId: integer('user_id').primaryKey(),
  cases: integer('cases').notNull().default(0),
  upgrades: integer('upgrades').notNull().default(0),
  wins: integer('wins').notNull().default(0),
  sales: integer('sales').notNull().default(0),
  mythicDrops: integer('mythic_drops').notNull().default(0),
  passXp: integer('pass_xp').notNull().default(0),
  levelXp: integer('level_xp').notNull().default(0),
  premiumPass: integer('premium_pass').notNull().default(0),
  dailyDate: text('daily_date').notNull().default(''),
  dailyOpens: integer('daily_opens').notNull().default(0),
  dailyUpgrades: integer('daily_upgrades').notNull().default(0),
  dailySales: integer('daily_sales').notNull().default(0),
  weeklyKey: text('weekly_key').notNull().default(''),
  weeklyCases: integer('weekly_cases').notNull().default(0),
  weeklyUpgrades: integer('weekly_upgrades').notNull().default(0),
  weeklySales: integer('weekly_sales').notNull().default(0),
  weeklyPassRewards: integer('weekly_pass_rewards').notNull().default(0),
  seasonEndsAt: integer('season_ends_at').notNull(),
  seasonCases: integer('season_cases').notNull().default(0),
  seasonUpgrades: integer('season_upgrades').notNull().default(0),
  seasonSales: integer('season_sales').notNull().default(0),
  updatedAt: integer('updated_at').notNull(),
});

export const playerCollection = table('bruh_player_collection', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  itemId: integer('item_id').notNull(),
  firstSeenAt: integer('first_seen_at').notNull(),
}, (t) => ({
  uniqueItem: uniqueIndex('bruh_player_collection_user_item_uq').on(t.userId, t.itemId),
  byPlayer: index('bruh_player_collection_user_idx').on(t.userId, t.firstSeenAt),
}));

export const progressClaims = table('bruh_progress_claims', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  claimKey: text('claim_key').notNull(),
  claimType: text('claim_type').notNull(),
  reward: integer('reward').notNull().default(0),
  xp: integer('xp').notNull().default(0),
  itemId: integer('item_id').notNull().default(-1),
  createdAt: integer('created_at').notNull(),
}, (t) => ({
  once: uniqueIndex('bruh_progress_claims_user_key_uq').on(t.userId, t.claimKey),
  byPlayer: index('bruh_progress_claims_user_created_idx').on(t.userId, t.createdAt),
}));


// One premium Battle Pass purchase per player and season.
export const premiumPassPurchases = table('bruh_premium_pass_purchases', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  seasonKey: text('season_key').notNull(),
  price: integer('price').notNull(),
  createdAt: integer('created_at').notNull(),
}, (t) => ({
  once: uniqueIndex('bruh_premium_pass_user_season_uq').on(t.userId, t.seasonKey),
}));


// Read-only archive of legacy local progress. It never grants currency or items.
export const legacySaveArchives = table('bruh_legacy_save_archives', {
  userId: integer('user_id').primaryKey(),
  schemaVersion: integer('schema_version').notNull(),
  archive: text('archive').notNull(),
  archivedAt: integer('archived_at').notNull(),
}, (t) => ({
  byArchivedAt: index('bruh_legacy_archives_created_idx').on(t.archivedAt),
}));
