import { db } from 'sdk';

export const JACKPOT_BOTS = ['BOT • Shadow', 'BOT • Ace', 'BOT • Ghost'];
export const JACKPOT_PROFILES = Object.freeze({
  calm: [[0.18, 0.28], [0.12, 0.20], [0.06, 0.12]],
  normal: [[0.45, 0.80], [0.25, 0.55], [0.10, 0.35]],
  aggressive: [[0.80, 1.20], [0.55, 0.90], [0.35, 0.65]],
});

export function createBotRatios(difficulty, random = Math.random) {
  const profile = JACKPOT_PROFILES[difficulty] || JACKPOT_PROFILES.normal;
  return profile.map(([min, max]) => min + random() * (max - min));
}

export async function ensureJackpotTriggers() {
  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_jackpot_entries_limit
    BEFORE INSERT ON bruh_jackpot_entries
    WHEN (SELECT COUNT(*) FROM bruh_jackpot_entries WHERE round_id = NEW.round_id) >= 20
    BEGIN SELECT RAISE(ABORT, 'jackpot_entry_limit'); END;`);
  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_jackpot_entries_apply
    AFTER INSERT ON bruh_jackpot_entries
    BEGIN
      UPDATE bruh_profiles SET balance = balance - NEW.amount, updated_at = NEW.created_at
      WHERE user_id = NEW.user_id AND balance >= NEW.amount;
      SELECT CASE WHEN changes() <> 1 THEN RAISE(ABORT, 'jackpot_insufficient_balance') END;
      UPDATE bruh_jackpot_rounds
      SET player_stake = player_stake + NEW.amount,
          bot_amount_1 = MAX(1, CAST(ROUND((player_stake + NEW.amount) * bot_ratio_1) AS INTEGER)),
          bot_amount_2 = MAX(1, CAST(ROUND((player_stake + NEW.amount) * bot_ratio_2) AS INTEGER)),
          bot_amount_3 = MAX(1, CAST(ROUND((player_stake + NEW.amount) * bot_ratio_3) AS INTEGER))
      WHERE id = NEW.round_id AND user_id = NEW.user_id AND status = 'active'
        AND player_stake <= 9007199254740991 - NEW.amount;
      SELECT CASE WHEN changes() <> 1 THEN RAISE(ABORT, 'jackpot_round_unavailable') END;
    END;`);
  await db.run(`CREATE TRIGGER IF NOT EXISTS bruh_jackpot_settlements_apply
    AFTER INSERT ON bruh_jackpot_settlements
    BEGIN
      UPDATE bruh_profiles SET balance = balance + NEW.payout, updated_at = NEW.created_at
      WHERE user_id = NEW.user_id AND balance <= 9007199254740991 - NEW.payout;
      SELECT CASE WHEN changes() <> 1 THEN RAISE(ABORT, 'jackpot_balance_overflow') END;
      UPDATE bruh_jackpot_rounds
      SET status = 'settled', active_key = NULL, winner = NEW.winner,
          total = NEW.total, payout = NEW.payout, settled_at = NEW.created_at
      WHERE id = NEW.round_id AND user_id = NEW.user_id AND status = 'active'
        AND player_stake = NEW.mine;
      SELECT CASE WHEN changes() <> 1 THEN RAISE(ABORT, 'jackpot_round_already_settled') END;
    END;`);
}
