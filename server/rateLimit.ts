import type { RateLimitRule } from './config.js';
import { HttpError } from './errors.js';
import { enforceRateLimit } from './security.js';

export function isRedisRateLimitConfigured(): boolean {
  return Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
}

/**
 * Distributed fixed-window rate limiter backed by Upstash Redis REST API.
 * Falls back transparently to the per-instance token-bucket limiter when
 * Upstash is not configured or temporarily unreachable (fail-open).
 */
export async function enforceDistributedRateLimit(key: string, rule: RateLimitRule): Promise<void> {
  if (process.env.KARAI_RATE_LIMIT === 'off') return;

  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    enforceRateLimit(key, rule);
    return;
  }

  const windowSec = 60;
  const bucket = Math.floor(Date.now() / (windowSec * 1000));
  const redisKey = `karai:rl:${key}:${bucket}`;

  let count: number | null = null;
  try {
    const response = await fetch(`${url.replace(/\/+$/, '')}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([
        ['INCR', redisKey],
        ['EXPIRE', redisKey, windowSec, 'NX'],
      ]),
      signal: AbortSignal.timeout(800),
    });

    if (response.ok) {
      const payload = (await response.json()) as Array<{ result?: number }>;
      const val = payload?.[0]?.result;
      if (typeof val === 'number') count = val;
    }
  } catch {
    // Redis unavailable -> fail-open to local in-memory limiter
  }

  if (count === null) {
    enforceRateLimit(key, rule);
    return;
  }

  if (count > rule.capacity) {
    const nowSec = Math.floor(Date.now() / 1000);
    const retryAfter = Math.max(1, (bucket + 1) * windowSec - nowSec);
    throw new HttpError(429, 'rate_limited', `Too many requests. Please retry in ${retryAfter}s.`, {
      headers: { 'Retry-After': String(retryAfter) },
    });
  }
}
