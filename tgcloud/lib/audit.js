import { db } from 'sdk';

export async function ensureAuditTriggers() {
  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_audit_admin_role
    AFTER INSERT ON bruh_admin_roles
    BEGIN INSERT INTO bruh_server_events (user_id, action, entity_id, details, created_at)
      VALUES (NEW.assigned_by, 'admin_role_granted', NEW.user_id, 'role=' || NEW.role, NEW.created_at); END;`);
  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_audit_daily_bonus
    AFTER UPDATE ON bruh_profiles
    WHEN NEW.last_daily IS NOT OLD.last_daily AND NEW.last_daily IS NOT NULL
    BEGIN INSERT INTO bruh_server_events (user_id, action, entity_id, details, created_at)
      VALUES (NEW.user_id, 'daily_bonus', NEW.user_id, NEW.last_daily, NEW.updated_at); END;`);
  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_audit_case_opening
    AFTER INSERT ON bruh_case_openings
    BEGIN INSERT INTO bruh_server_events (user_id, action, entity_id, details, created_at)
      VALUES (NEW.user_id, 'case_opened', NEW.id, 'case=' || NEW.case_id || ';item=' || NEW.item_id || ';price=' || NEW.price, NEW.created_at); END;`);
  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_audit_upgrade
    AFTER INSERT ON bruh_upgrade_attempts
    BEGIN INSERT INTO bruh_server_events (user_id, action, entity_id, details, created_at)
      VALUES (NEW.user_id, 'upgrade', NEW.id, 'source=' || NEW.source_item_id || ';target=' || NEW.target_item_id || ';result=' || NEW.result || ';fee=' || NEW.insurance_fee, NEW.created_at); END;`);
  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_audit_contract
    AFTER INSERT ON bruh_contract_attempts
    BEGIN INSERT INTO bruh_server_events (user_id, action, entity_id, details, created_at)
      VALUES (NEW.user_id, 'contract', NEW.id, 'rarity=' || NEW.source_rarity || ';result=' || NEW.result_item_id || ';stake=' || NEW.stake, NEW.created_at); END;`);
  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_audit_inventory_sale
    AFTER INSERT ON bruh_inventory_sales
    BEGIN INSERT INTO bruh_server_events (user_id, action, entity_id, details, created_at)
      VALUES (NEW.user_id, 'inventory_sale', NEW.id, 'item=' || NEW.item_id || ';payout=' || NEW.payout, NEW.created_at); END;`);
  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_audit_legacy_archive
    AFTER INSERT ON bruh_legacy_save_archives
    BEGIN INSERT INTO bruh_server_events (user_id, action, entity_id, details, created_at)
      VALUES (NEW.user_id, 'legacy_save_archived', NEW.user_id, 'schema=' || NEW.schema_version || ';bytes=' || length(NEW.archive), NEW.archived_at); END;`);
  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_audit_premium_pass
    AFTER INSERT ON bruh_premium_pass_purchases
    BEGIN INSERT INTO bruh_server_events (user_id, action, entity_id, details, created_at)
      VALUES (NEW.user_id, 'premium_pass_purchase', NEW.id, 'season=' || NEW.season_key || ';price=' || NEW.price, NEW.created_at); END;`);
  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_audit_progress_claim
    AFTER INSERT ON bruh_progress_claims
    BEGIN INSERT INTO bruh_server_events (user_id, action, entity_id, details, created_at)
      VALUES (NEW.user_id, 'progress_' || NEW.claim_type, NEW.id, 'key=' || NEW.claim_key || ';reward=' || NEW.reward || ';xp=' || NEW.xp || ';item=' || NEW.item_id, NEW.created_at); END;`);
  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_audit_market
    AFTER INSERT ON bruh_market_transactions
    BEGIN INSERT INTO bruh_server_events (user_id, action, entity_id, details, created_at)
      VALUES (NEW.user_id, 'market_' || NEW.action, NEW.id, 'listing=' || NEW.listing_id || ';item=' || NEW.item_id || ';price=' || NEW.price || ';payout=' || NEW.payout, NEW.created_at); END;`);
  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_audit_jackpot_bet
    AFTER INSERT ON bruh_jackpot_entries
    BEGIN INSERT INTO bruh_server_events (user_id, action, entity_id, details, created_at)
      VALUES (NEW.user_id, 'jackpot_bet', NEW.id, 'round=' || NEW.round_id || ';amount=' || NEW.amount, NEW.created_at); END;`);
  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_audit_jackpot_settlement
    AFTER INSERT ON bruh_jackpot_settlements
    BEGIN INSERT INTO bruh_server_events (user_id, action, entity_id, details, created_at)
      VALUES (NEW.user_id, 'jackpot_settled', NEW.id, 'round=' || NEW.round_id || ';winner=' || NEW.winner || ';total=' || NEW.total || ';payout=' || NEW.payout, NEW.created_at); END;`);
}
