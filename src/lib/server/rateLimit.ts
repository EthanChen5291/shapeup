import { createHash, createHmac } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';

type Bucket = {
  windowStart: number;
  count: number;
};

export type RateLimitRule = {
  key: string;
  limit: number;
  windowMs: number;
  label: string;
};

const buckets = new Map<string, Bucket>();

export const RATE_LIMITS = {
  // Gemini image edits cost real money per call, so besides the per-minute
  // burst limit there's a 24-hour cap per account and per IP (4 rules = the
  // durable limiter's per-call maximum).
  geminiEditUser: { limit: 10, windowMs: 60_000, label: 'gemini-edit:user' },
  geminiEditIp: { limit: 30, windowMs: 60_000, label: 'gemini-edit:ip' },
  geminiEditUserDay: { limit: 50, windowMs: 24 * 60 * 60_000, label: 'gemini-edit-day:user' },
  geminiEditIpDay: { limit: 150, windowMs: 24 * 60 * 60_000, label: 'gemini-edit-day:ip' },
  saveScanUser: { limit: 10, windowMs: 60 * 60_000, label: 'save-scan:user' },
  saveScanIp: { limit: 30, windowMs: 60 * 60_000, label: 'save-scan:ip' },
  faceliftUser: { limit: 5, windowMs: 10 * 60_000, label: 'facelift:user' },
  faceliftIp: { limit: 20, windowMs: 10 * 60_000, label: 'facelift:ip' },
  // A warmup fires once per edit attempt (including ones that never reach
  // facelift), so it must be looser than faceliftUser — but still bounded: a
  // wake costs a GPU cold start. Its own bucket so warmups never eat into the
  // real generation quota.
  faceliftWarmupUser: { limit: 40, windowMs: 10 * 60_000, label: 'facelift-warmup:user' },
  faceliftWarmupIp: { limit: 120, windowMs: 10 * 60_000, label: 'facelift-warmup:ip' },
} as const;

export function getClientIp(req: NextRequest | Request): string {
  const forwarded = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || req.headers.get('x-real-ip') || 'unknown';
}

export function hashIdentifier(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, 12);
}

/**
 * The key an IP's shared (durable) rate limit is kept under: an HMAC of the IP with a server
 * secret, so it cannot be worked out from an IP. (A plain hash could: anyone could then use up
 * another network's limit by calling the limiter with that network's key.) RATE_LIMIT_SECRET, or
 * else CLERK_SECRET_KEY, which every server environment already has; a plain hash only where
 * there is neither (tests).
 */
export function rateLimitKeyHash(value: string, secret = process.env.RATE_LIMIT_SECRET || process.env.CLERK_SECRET_KEY || ''): string {
  if (!secret) return hashIdentifier(value);
  return createHmac('sha256', secret).update(value).digest('hex').slice(0, 32);
}

export function checkRateLimit(rule: RateLimitRule, now = Date.now()) {
  const bucketKey = `${rule.label}:${rule.key}`;
  const current = buckets.get(bucketKey);
  if (!current || now - current.windowStart >= rule.windowMs) {
    buckets.set(bucketKey, { windowStart: now, count: 1 });
    return { limited: false, remaining: rule.limit - 1, retryAfterSeconds: 0 };
  }

  if (current.count >= rule.limit) {
    const retryAfterSeconds = Math.max(1, Math.ceil((rule.windowMs - (now - current.windowStart)) / 1000));
    return { limited: true, remaining: 0, retryAfterSeconds };
  }

  current.count += 1;
  return { limited: false, remaining: rule.limit - current.count, retryAfterSeconds: 0 };
}

export function rateLimitResponse(label: string, retryAfterSeconds: number) {
  return NextResponse.json(
    { error: 'Rate limit exceeded', code: 'rate_limited', limit: label, retryAfterSeconds },
    { status: 429, headers: { 'Retry-After': String(retryAfterSeconds) } },
  );
}

export function enforceRateLimits(rules: RateLimitRule[], logContext: Record<string, string>) {
  for (const rule of rules) {
    const result = checkRateLimit(rule);
    if (result.limited) {
      console.warn('[rate-limit]', {
        limit: rule.label,
        retryAfterSeconds: result.retryAfterSeconds,
        ...logContext,
      });
      return rateLimitResponse(rule.label, result.retryAfterSeconds);
    }
  }
  return null;
}

export function resetRateLimitBucketsForTests() {
  buckets.clear();
}
