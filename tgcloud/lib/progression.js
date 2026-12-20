import { db } from 'sdk';
import { playerProgress } from '../schema.js';

const MYTHIC_IDS = [11,12,34,35,36,37,38,39,42,43,44,45,46,47,48,49,50,51,52,53,54,55,61,62,83,84,85,86,87,88,89,102,163,164,165,166,167,168,169,170,171];

export async function ensurePlayerProgress(userId, profileCreatedAt) {
  const now = Math.floor(Date.now() / 1000);
  const created = Number.isSafeInteger(Number(profileCreatedAt)) ? Number(profileCreatedAt) : now;
  await db.run(
    'INSERT OR IGNORE INTO bruh_player_progress (user_id, season_ends_at, updated_at) VALUES (:user_id, :season_end, :now)',
    { ':user_id': userId, ':season_end': created + 1209600, ':now': now },
  );
}

export async function ensureProgressTriggers() {
  const mythic = MYTHIC_IDS.join(',');
  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_progress_case_opened
    AFTER INSERT ON bruh_case_openings
    BEGIN
      UPDATE bruh_player_progress SET
        cases = cases + 1,
        mythic_drops = mythic_drops + CASE WHEN NEW.item_id IN (${mythic}) THEN 1 ELSE 0 END,
        pass_xp = MIN(5000, pass_xp + 35),
        level_xp = MIN(49500, level_xp + 35),
        daily_opens = CASE WHEN daily_date = date('now') THEN daily_opens + 1 ELSE 1 END,
        daily_upgrades = CASE WHEN daily_date = date('now') THEN daily_upgrades ELSE 0 END,
        daily_sales = CASE WHEN daily_date = date('now') THEN daily_sales ELSE 0 END,
        daily_date = date('now'),
        weekly_cases = CASE WHEN weekly_key = date('now','-' || ((cast(strftime('%w','now') as integer)+6)%7) || ' days') THEN weekly_cases + 1 ELSE 1 END,
        weekly_upgrades = CASE WHEN weekly_key = date('now','-' || ((cast(strftime('%w','now') as integer)+6)%7) || ' days') THEN weekly_upgrades ELSE 0 END,
        weekly_sales = CASE WHEN weekly_key = date('now','-' || ((cast(strftime('%w','now') as integer)+6)%7) || ' days') THEN weekly_sales ELSE 0 END,
        weekly_pass_rewards = CASE WHEN weekly_key = date('now','-' || ((cast(strftime('%w','now') as integer)+6)%7) || ' days') THEN weekly_pass_rewards ELSE 0 END,
        weekly_key = date('now','-' || ((cast(strftime('%w','now') as integer)+6)%7) || ' days'),
        season_cases = CASE WHEN unixepoch('now') < season_ends_at THEN season_cases + 1 ELSE season_cases END,
        updated_at = unixepoch('now')
      WHERE user_id = NEW.user_id;
      INSERT OR IGNORE INTO bruh_player_collection (user_id, item_id, first_seen_at)
      VALUES (NEW.user_id, NEW.item_id, NEW.created_at);
    END;`);

  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_progress_upgrade
    AFTER INSERT ON bruh_upgrade_attempts
    BEGIN
      UPDATE bruh_player_progress SET
        upgrades = upgrades + 1,
        wins = wins + CASE WHEN NEW.result = 'win' THEN 1 ELSE 0 END,
        pass_xp = MIN(5000, pass_xp + 25),
        level_xp = MIN(49500, level_xp + 25),
        daily_upgrades = CASE WHEN daily_date = date('now') THEN daily_upgrades + 1 ELSE 1 END,
        daily_opens = CASE WHEN daily_date = date('now') THEN daily_opens ELSE 0 END,
        daily_sales = CASE WHEN daily_date = date('now') THEN daily_sales ELSE 0 END,
        daily_date = date('now'),
        weekly_upgrades = CASE WHEN weekly_key = date('now','-' || ((cast(strftime('%w','now') as integer)+6)%7) || ' days') THEN weekly_upgrades + 1 ELSE 1 END,
        weekly_cases = CASE WHEN weekly_key = date('now','-' || ((cast(strftime('%w','now') as integer)+6)%7) || ' days') THEN weekly_cases ELSE 0 END,
        weekly_sales = CASE WHEN weekly_key = date('now','-' || ((cast(strftime('%w','now') as integer)+6)%7) || ' days') THEN weekly_sales ELSE 0 END,
        weekly_pass_rewards = CASE WHEN weekly_key = date('now','-' || ((cast(strftime('%w','now') as integer)+6)%7) || ' days') THEN weekly_pass_rewards ELSE 0 END,
        weekly_key = date('now','-' || ((cast(strftime('%w','now') as integer)+6)%7) || ' days'),
        season_upgrades = CASE WHEN unixepoch('now') < season_ends_at THEN season_upgrades + 1 ELSE season_upgrades END,
        updated_at = unixepoch('now')
      WHERE user_id = NEW.user_id;
      INSERT OR IGNORE INTO bruh_player_collection (user_id, item_id, first_seen_at)
      SELECT NEW.user_id, NEW.target_item_id, NEW.created_at WHERE NEW.result = 'win';
    END;`);

  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_progress_contract
    AFTER INSERT ON bruh_contract_attempts
    BEGIN
      INSERT OR IGNORE INTO bruh_player_collection (user_id, item_id, first_seen_at)
      VALUES (NEW.user_id, NEW.result_item_id, NEW.created_at);
    END;`);

  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_progress_inventory_sale
    AFTER INSERT ON bruh_inventory_sales
    BEGIN
      UPDATE bruh_player_progress SET
        sales = sales + 1,
        pass_xp = MIN(5000, pass_xp + 10),
        level_xp = MIN(49500, level_xp + 10),
        daily_sales = CASE WHEN daily_date = date('now') THEN daily_sales + 1 ELSE 1 END,
        daily_opens = CASE WHEN daily_date = date('now') THEN daily_opens ELSE 0 END,
        daily_upgrades = CASE WHEN daily_date = date('now') THEN daily_upgrades ELSE 0 END,
        daily_date = date('now'),
        weekly_sales = CASE WHEN weekly_key = date('now','-' || ((cast(strftime('%w','now') as integer)+6)%7) || ' days') THEN weekly_sales + 1 ELSE 1 END,
        weekly_cases = CASE WHEN weekly_key = date('now','-' || ((cast(strftime('%w','now') as integer)+6)%7) || ' days') THEN weekly_cases ELSE 0 END,
        weekly_upgrades = CASE WHEN weekly_key = date('now','-' || ((cast(strftime('%w','now') as integer)+6)%7) || ' days') THEN weekly_upgrades ELSE 0 END,
        weekly_pass_rewards = CASE WHEN weekly_key = date('now','-' || ((cast(strftime('%w','now') as integer)+6)%7) || ' days') THEN weekly_pass_rewards ELSE 0 END,
        weekly_key = date('now','-' || ((cast(strftime('%w','now') as integer)+6)%7) || ' days'),
        season_sales = CASE WHEN unixepoch('now') < season_ends_at THEN season_sales + 1 ELSE season_sales END,
        updated_at = unixepoch('now')
      WHERE user_id = NEW.user_id;
    END;`);

  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_progress_market_buy
    AFTER INSERT ON bruh_market_transactions WHEN NEW.action = 'buy'
    BEGIN
      INSERT OR IGNORE INTO bruh_player_collection (user_id, item_id, first_seen_at)
      VALUES (NEW.user_id, NEW.item_id, NEW.created_at);
    END;`);

  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_progress_market_sale
    AFTER INSERT ON bruh_market_transactions WHEN NEW.action = 'sell'
    BEGIN
      UPDATE bruh_player_progress SET
        sales = sales + 1,
        pass_xp = MIN(5000, pass_xp + 10),
        level_xp = MIN(49500, level_xp + 10),
        daily_sales = CASE WHEN daily_date = date('now') THEN daily_sales + 1 ELSE 1 END,
        daily_opens = CASE WHEN daily_date = date('now') THEN daily_opens ELSE 0 END,
        daily_upgrades = CASE WHEN daily_date = date('now') THEN daily_upgrades ELSE 0 END,
        daily_date = date('now'),
        weekly_sales = CASE WHEN weekly_key = date('now','-' || ((cast(strftime('%w','now') as integer)+6)%7) || ' days') THEN weekly_sales + 1 ELSE 1 END,
        weekly_cases = CASE WHEN weekly_key = date('now','-' || ((cast(strftime('%w','now') as integer)+6)%7) || ' days') THEN weekly_cases ELSE 0 END,
        weekly_upgrades = CASE WHEN weekly_key = date('now','-' || ((cast(strftime('%w','now') as integer)+6)%7) || ' days') THEN weekly_upgrades ELSE 0 END,
        weekly_pass_rewards = CASE WHEN weekly_key = date('now','-' || ((cast(strftime('%w','now') as integer)+6)%7) || ' days') THEN weekly_pass_rewards ELSE 0 END,
        weekly_key = date('now','-' || ((cast(strftime('%w','now') as integer)+6)%7) || ' days'),
        season_sales = CASE WHEN unixepoch('now') < season_ends_at THEN season_sales + 1 ELSE season_sales END,
        updated_at = unixepoch('now')
      WHERE user_id = NEW.user_id;
    END;`);
}


export async function ensurePremiumPassTriggers() {
  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_premium_pass_validate
    BEFORE INSERT ON bruh_premium_pass_purchases
    BEGIN
      SELECT CASE WHEN NOT EXISTS (
        SELECT 1 FROM bruh_profiles p JOIN bruh_player_progress g ON g.user_id = p.user_id
        WHERE p.user_id = NEW.user_id AND p.balance >= NEW.price AND g.premium_pass = 0
      ) THEN RAISE(ABORT, 'premium_pass_unavailable') END;
    END;`);
  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_premium_pass_apply
    AFTER INSERT ON bruh_premium_pass_purchases
    BEGIN
      UPDATE bruh_profiles SET balance = balance - NEW.price, updated_at = NEW.created_at
      WHERE user_id = NEW.user_id AND balance >= NEW.price;
      SELECT CASE WHEN changes() <> 1 THEN RAISE(ABORT, 'premium_pass_balance_changed') END;
      UPDATE bruh_player_progress SET premium_pass = 1, updated_at = NEW.created_at
      WHERE user_id = NEW.user_id AND premium_pass = 0;
      SELECT CASE WHEN changes() <> 1 THEN RAISE(ABORT, 'premium_pass_already_active') END;
    END;`);
}

export async function ensureProgressClaimTriggers() {
  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_progress_claim_validate
    BEFORE INSERT ON bruh_progress_claims
    BEGIN
      SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM bruh_profiles WHERE user_id = NEW.user_id)
        THEN RAISE(ABORT, 'progress_profile_missing') END;
      SELECT CASE WHEN (SELECT balance FROM bruh_profiles WHERE user_id = NEW.user_id) > 9007199254740991 - NEW.reward
        THEN RAISE(ABORT, 'progress_balance_overflow') END;
    END;`);
  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_progress_claim_apply
    AFTER INSERT ON bruh_progress_claims
    BEGIN
      UPDATE bruh_profiles SET balance = balance + NEW.reward, updated_at = NEW.created_at
      WHERE user_id = NEW.user_id;
      UPDATE bruh_player_progress SET
        pass_xp = MIN(5000, pass_xp + NEW.xp),
        level_xp = MIN(49500, level_xp + NEW.xp),
        weekly_cases = CASE WHEN NEW.claim_type = 'battlepass' AND weekly_key <> date('now','-' || ((cast(strftime('%w','now') as integer)+6)%7) || ' days') THEN 0 ELSE weekly_cases END,
        weekly_upgrades = CASE WHEN NEW.claim_type = 'battlepass' AND weekly_key <> date('now','-' || ((cast(strftime('%w','now') as integer)+6)%7) || ' days') THEN 0 ELSE weekly_upgrades END,
        weekly_sales = CASE WHEN NEW.claim_type = 'battlepass' AND weekly_key <> date('now','-' || ((cast(strftime('%w','now') as integer)+6)%7) || ' days') THEN 0 ELSE weekly_sales END,
        weekly_pass_rewards = CASE WHEN NEW.claim_type = 'battlepass' AND weekly_key = date('now','-' || ((cast(strftime('%w','now') as integer)+6)%7) || ' days') THEN weekly_pass_rewards + 1
          WHEN NEW.claim_type = 'battlepass' THEN 1 ELSE weekly_pass_rewards END,
        weekly_key = CASE WHEN NEW.claim_type = 'battlepass' THEN date('now','-' || ((cast(strftime('%w','now') as integer)+6)%7) || ' days') ELSE weekly_key END,
        updated_at = NEW.created_at
      WHERE user_id = NEW.user_id;
      INSERT INTO bruh_inventory (user_id, item_id, opening_id, created_at)
      SELECT NEW.user_id, NEW.item_id, -2000000000 - NEW.id, NEW.created_at
      WHERE NEW.item_id >= 0;
      INSERT OR IGNORE INTO bruh_player_collection (user_id, item_id, first_seen_at)
      SELECT NEW.user_id, NEW.item_id, NEW.created_at WHERE NEW.item_id >= 0;
    END;`);
}
