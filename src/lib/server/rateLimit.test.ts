import { describe, expect, it, test } from 'vitest';
import { checkRateLimit, hashIdentifier, rateLimitKeyHash, resetRateLimitBucketsForTests } from './rateLimit';

describe('rate limiter', () => {
  test('limits requests inside a window and recovers after reset', () => {
    resetRateLimitBucketsForTests();
    const rule = { key: 'user_123', limit: 2, windowMs: 1000, label: 'test:user' };

    expect(checkRateLimit(rule, 0).limited).toBe(false);
    expect(checkRateLimit(rule, 100).limited).toBe(false);
    expect(checkRateLimit(rule, 200)).toMatchObject({ limited: true, retryAfterSeconds: 1 });
    expect(checkRateLimit(rule, 1100).limited).toBe(false);
  });
});

describe('rateLimitKeyHash: the key the shared limit of an IP is kept under', () => {
  it('cannot be worked out from the IP without the server secret (an HMAC, not a plain hash), and is stable for one secret', () => {
    const ip = '203.0.113.7';
    const keyed = rateLimitKeyHash(ip, 'server-secret');
    expect(keyed).toMatch(/^[a-f0-9]{32}$/); // (what convex/rateLimits accepts: 12 to 64 hex)
    expect(keyed).not.toContain(hashIdentifier(ip));
    expect(rateLimitKeyHash(ip, 'server-secret')).toBe(keyed);
    expect(rateLimitKeyHash(ip, 'another-secret')).not.toBe(keyed);
    expect(rateLimitKeyHash('203.0.113.8', 'server-secret')).not.toBe(keyed);
    // With no secret at all (tests, a bare dev box) it is the plain hash, as before.
    expect(rateLimitKeyHash(ip, '')).toBe(hashIdentifier(ip));
  });
});
