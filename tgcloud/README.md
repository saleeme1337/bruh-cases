# BRUH CASES — Telegram Serverless backend

This directory contains the server-authoritative backend foundation for BRUH CASES.
The current GitHub Pages frontend is still a local/demo client. No endpoint in this directory is connected to the public UI yet.

## Endpoint inventory

| Endpoint | Purpose |
|---|---|
| getProfile | Authenticated profile and server inventory |
| archiveLegacySave | Store a sanitized, unverified legacy progress archive; never imports currency, items or entitlements |
| getLegacySaveStatus | Check whether a legacy archive exists without returning the full snapshot |
| getProgress | Server stats, XP, levels, daily/weekly/season progress and collection |
| claimProgressReward | Server-validated daily, weekly, season, collection, achievement, level and Battle Pass rewards |
| purchasePremiumPass | Buy Premium Pass for the fixed 50,000 ₽ price, once per season |
| claimDailyBonus | Server-date daily reward |
| openCase | Server-priced case opening and server RNG |
| upgradeItem | One server-side upgrade attempt |
| tradeUpContract | Five-item trade-up contract |
| getMarket | Market listings and bot stock |
| marketAction | List, cancel, buy bot listing, sell to bot |
| sellInventory | Single or bulk inventory sale |
| getJackpot | Active jackpot and history |
| setJackpotDifficulty | Set bot difficulty before a round |
| joinJackpot | Debit a stake and update server bot entries |
| settleJackpot | Server RNG, winner and payout |
| getAdminEvents | Recent audit log; server role required |

## Deployment prerequisites

1. Enable Serverless for @BruhCasesBot in BotFather.
2. Obtain the Telegram Serverless CLI access token. It is separate from the bot token. Keep it local; never commit it or send it in chat.
3. From a trusted local environment, authenticate the CLI and deploy this project using the current Telegram Serverless CLI workflow: npx tgcloud login, npx tgcloud push, then npx tgcloud migrate. Confirm command options against the installed CLI version.
4. Host the Mini App on the Telegram Serverless app host: https://app<app_id>.tgcloud.ai/. The documented endpoint call path is same-host; GitHub Pages is not the final host for this integration.
5. Test getProfile first. Then connect one economic action at a time and verify all response/error paths before enabling it for players.

## Important implementation notes

- Every endpoint derives the player from verified ctx.initData.user. Do not trust initDataUnsafe or a client-supplied Telegram user ID.
- Client input never supplies balances, item values, market ownership, case drops, upgrade outcomes, jackpot winners or payouts.
- Economic writes use idempotency keys and SQLite triggers to keep debit/ownership/grant changes atomic.
- Progress counters are updated only by successful server-side case, upgrade, sale and contract events. Reward claims use unique keys and atomic SQL triggers.
- Rate limits and audit triggers are installed idempotently by endpoint helpers. All schema migrations must be applied before invoking endpoints.
- The inventory opening_id column uses separate negative ID namespaces for contracts, upgrades, market cancellations and market purchases; case opening IDs remain positive.
- Admin roles are assigned only through trusted server-side database administration. There is intentionally no public role-grant endpoint.
- Telegram Serverless runtime compatibility for raw SQLite trigger DDL must still be verified in the actual app environment. Local SQLite tests do not replace that integration test.
- `archiveLegacySave` stores only a size-limited summary of old schema-v3 progress for reference. It is explicitly unverified and is never read by progression, reward or economy logic. Balance, inventory, market listings, jackpot, history and Premium entitlement are excluded.
- The original local save must remain untouched until the user confirms the new server profile works. No old balance or items are granted automatically.
- Do not switch the public UI from localStorage/CloudStorage to server state until migration, recovery and concurrency tests pass.

See SERVER_AUTHORITY.md for the rollout checklist and trust boundaries.