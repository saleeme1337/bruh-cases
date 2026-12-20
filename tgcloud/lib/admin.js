import { db, EndpointError } from 'sdk';
import { eq } from 'sdk/db';
import { adminRoles } from '../schema.js';
import { requireTelegramUser } from './profile.js';

export async function requireAdmin(ctx, allowedRoles = ['owner', 'admin']) {
  const user = requireTelegramUser(ctx);
  const record = await db.select().from(adminRoles).where(eq(adminRoles.userId, user.id)).get();
  if (!record || !allowedRoles.includes(record.role)) throw new EndpointError('Administrator access required');
  return { user, role: record.role };
}
