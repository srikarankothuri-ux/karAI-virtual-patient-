import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { HttpError } from './errors.js';
import type { RateLimitRule } from './config.js';

/* ───────────────────────── Access code ───────────────────────── */

function digestEquals(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

/** Optional shared passcode that protects API credits on a public deployment. */
export function checkAccessCode(req: Request): void {
  const required = process.env.KARAI_ACCESS_CODE;
  if (!required) return;
  const provided = req.headers.get('x-karai-access') ?? '';
  if (!digestEquals(provided, required)) {
    throw new HttpError(401, 'access_code_required', 'A valid access code is required to use this deployment.');
  }
}

/* ───────────────────────── Rate limiting ───────────────────────── */

interface Bucket {
  tokens: number;
  updatedAt: number;
}

const MAX_BUCKETS = 5000;
const buckets = new Map<string, Bucket>();

/**
 * Token-bucket limiter. Per serverless instance (best effort) – the interface is
 * deliberately tiny so it can be swapped for Upstash/Redis without touching routes.
 */
export function enforceRateLimit(key: string, rule: RateLimitRule, now = Date.now()): void {
  if (process.env.KARAI_RATE_LIMIT === 'off') return;

  const existing = buckets.get(key);
  const bucket: Bucket = existing
    ? {
        tokens: Math.min(rule.capacity, existing.tokens + ((now - existing.updatedAt) / 60_000) * rule.refillPerMinute),
        updatedAt: now,
      }
    : { tokens: rule.capacity, updatedAt: now };

  buckets.delete(key);
  if (bucket.tokens < 1) {
    buckets.set(key, bucket);
    const retryAfter = Math.max(1, Math.ceil(((1 - bucket.tokens) / rule.refillPerMinute) * 60));
    throw new HttpError(429, 'rate_limited', `Too many requests. Please retry in ${retryAfter}s.`, {
      headers: { 'Retry-After': String(retryAfter) },
    });
  }

  bucket.tokens -= 1;
  buckets.set(key, bucket);
  if (buckets.size > MAX_BUCKETS) {
    const oldest = buckets.keys().next().value;
    if (oldest !== undefined) buckets.delete(oldest);
  }
}

export function resetRateLimits(): void {
  buckets.clear();
}

/* ───────────────────────── Signed tokens ───────────────────────── */

function sessionSecret(): string {
  const explicit = process.env.KARAI_SESSION_SECRET;
  if (explicit && explicit.length >= 16) return explicit;
  const apiKey = process.env.OPENAI_API_KEY;
  if (apiKey) return createHash('sha256').update(`karai-session:${apiKey}`).digest('hex');
  if (process.env.NODE_ENV === 'production') {
    throw new HttpError(500, 'server_misconfigured', 'KARAI_SESSION_SECRET is not configured on the server.');
  }
  return 'karai-local-development-secret';
}

function sign(body: string): string {
  return createHmac('sha256', sessionSecret()).update(body).digest('base64url');
}

/**
 * HMAC-signed, expiring token. Serverless functions are stateless, so the
 * consultation state travels with the client but cannot be forged or edited.
 */
export function signToken(payload: Record<string, unknown>, ttlSeconds: number): string {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSeconds })).toString('base64url');
  return `${body}.${sign(body)}`;
}

export function verifyToken<T>(token: string): T {
  const [body, signature] = token.split('.');
  if (!body || !signature) throw new HttpError(400, 'invalid_session', 'Session token is malformed.');

  const expected = Buffer.from(sign(body));
  const provided = Buffer.from(signature);
  if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
    throw new HttpError(400, 'invalid_session', 'Session token signature is invalid.');
  }

  let payload: T & { exp?: number };
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T & { exp?: number };
  } catch {
    throw new HttpError(400, 'invalid_session', 'Session token payload is invalid.');
  }
  if (typeof payload.exp !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) {
    throw new HttpError(401, 'session_expired', 'This consultation has expired. Please start a new one.');
  }
  return payload;
}

export function isSessionSecretConfigured(): boolean {
  const explicit = process.env.KARAI_SESSION_SECRET;
  return Boolean(explicit && explicit.length >= 16);
}
