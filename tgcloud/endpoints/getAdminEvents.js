import { db } from 'sdk';
import { serverEvents } from '../schema.js';
import { requireAdmin } from '../lib/admin.js';

export default async function (_input, ctx) {
  await requireAdmin(ctx, ['owner', 'admin', 'moderator']);
  const events = await db.select().from(serverEvents).all();
  events.sort((a, b) => b.createdAt - a.createdAt || b.id - a.id);
  return { events: events.slice(0, 100).map(event => ({
    id: event.id, userId: event.userId, action: event.action,
    entityId: event.entityId, details: event.details, createdAt: event.createdAt,
  })) };
}
