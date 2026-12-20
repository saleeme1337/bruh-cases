import { db, EndpointError } from 'sdk';

export async function consumeRateLimit(userId, action, limit, windowSeconds = 60) {
  if (!Number.isSafeInteger(userId) || userId < 1 || typeof action !== 'string' ||
      !Number.isSafeInteger(limit) || limit < 1 || !Number.isSafeInteger(windowSeconds) || windowSeconds < 1) {
    throw new Error('Invalid rate limit configuration');
  }
  const now = Math.floor(Date.now() / 1000);
  const windowStart = Math.floor(now / windowSeconds) * windowSeconds;
  const result = await db.run(
    'INSERT INTO bruh_rate_limits (user_id, action, window_start, request_count) VALUES (:user_id, :action, :window_start, 1) ON CONFLICT(user_id, action) DO UPDATE SET window_start = excluded.window_start, request_count = CASE WHEN bruh_rate_limits.window_start = excluded.window_start THEN bruh_rate_limits.request_count + 1 ELSE 1 END WHERE bruh_rate_limits.window_start <> excluded.window_start OR bruh_rate_limits.request_count < :limit RETURNING request_count',
    { ':user_id': userId, ':action': action, ':window_start': windowStart, ':limit': limit },
  );
  if (Number(result?.rowsAffected) !== 1) throw new EndpointError('Too many requests. Please wait before trying again.');
  return { remaining: Math.max(0, limit - Number(result.rows?.[0]?.request_count || 1)), resetsAt: windowStart + windowSeconds };
}
