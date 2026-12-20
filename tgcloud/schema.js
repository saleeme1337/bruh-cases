import { table, integer, text } from 'sdk/db';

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
