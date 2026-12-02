// Fuzzing the in-memory rate limiter with random request timelines (bursts, trickles, long gaps,
// several keys and rules interleaved): it never grants more than `limit` in one window (so never
// more than twice the limit in any stretch of windowMs, the fixed-window bound), it never refuses
// someone who has had fewer than `limit` in the last windowMs, its counters stay in range, and
// coming back after retryAfterSeconds works. Seeded: a failure names its seed; replay it with
// FUZZ_SEED=<seed>, look harder with FUZZ_RUNS=<n> (test/fuzz.ts).

import { beforeEach, describe, expect, it } from 'vitest';

import { checkRateLimit, getClientIp, hashIdentifier, resetRateLimitBucketsForTests, type RateLimitRule } from './rateLimit';
import { fuzzRuns, fuzzSeed, rng, type Rng } from '../../../test/fuzz';

beforeEach(() => { resetRateLimitBucketsForTests(); });

function rules(r: Rng): RateLimitRule[] {
  return Array.from({ length: r.int(1, 3) }, (_, i) => ({
    key: r.pick(['user_a', 'user_b', '1.2.3.4', 'unknown']),
    limit: r.pick([1, 2, 5, r.int(1, 40)]),
    windowMs: r.pick([1000, 60_000, r.int(1, 120_000)]),
    label: `rule-${i}`,
  }));
}

describe('checkRateLimit over random timelines (fuzz)', () => {
  it('never more than the limit per window, never refuses under it, counters in range, retry-after honoured', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(80); run++) {
      resetRateLimitBucketsForTests();
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const all = rules(r);
      const granted = new Map<string, number[]>(); // bucket → times allowed
      let now = r.int(0, 1e12); // whole ms, as Date.now() gives
      for (let i = 0; i < 300; i++) {
        now += r.pick([0, 0, 1, r.int(0, 50), r.int(0, 2000), r.int(0, 200_000)]);
        const rule = r.pick(all);
        const bucket = `${rule.label}:${rule.key}`;
        const times = granted.get(bucket) ?? [];
        const recent = times.filter((t) => t > now - rule.windowMs).length;
        const res = checkRateLimit(rule, now);
        const at = `${label}, request ${i} at ${now} on ${bucket} (limit ${rule.limit}/${rule.windowMs}ms, ${recent} recent)`;
        if (res.limited) {
          expect(recent, `${at}: refused under the limit`).toBeGreaterThanOrEqual(rule.limit);
          expect(res.remaining, at).toBe(0);
          expect(res.retryAfterSeconds, at).toBeGreaterThanOrEqual(1);
          expect(res.retryAfterSeconds, at).toBeLessThanOrEqual(Math.max(1, Math.ceil(rule.windowMs / 1000)));
          if (r.chance(0.3)) { // come back exactly when told to: let in
            now += res.retryAfterSeconds * 1000;
            expect(checkRateLimit(rule, now).limited, `${at}: retried after ${res.retryAfterSeconds}s`).toBe(false);
            times.push(now);
          }
        } else {
          expect(res.remaining, at).toBeGreaterThanOrEqual(0);
          expect(res.remaining, at).toBeLessThanOrEqual(rule.limit - 1);
          expect(res.retryAfterSeconds, at).toBe(0);
          times.push(now);
          expect(times.filter((t) => t > now - rule.windowMs).length, `${at}: granted over twice the limit in a window`).toBeLessThanOrEqual(2 * rule.limit);
        }
        granted.set(bucket, times);
      }
    }
  });

  it('a burst at one instant is let in exactly `limit` times, per bucket, whatever else is going on', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(150); run++) {
      resetRateLimitBucketsForTests();
      const r = rng(seed + run);
      const [rule, other] = rules(r).concat(rules(r));
      const now = r.int(0, 1e12);
      const results = Array.from({ length: rule.limit + r.int(0, 20) }, () => {
        if (r.chance(0.3)) checkRateLimit({ ...other, label: `${other.label}-other` }, now);
        return checkRateLimit(rule, now).limited;
      });
      expect(results.filter((limited) => !limited).length, `FUZZ_SEED=${seed + run}`).toBe(rule.limit);
      expect(results.slice(0, rule.limit).every((limited) => !limited), `FUZZ_SEED=${seed + run}`).toBe(true);
    }
  });
});

describe('client identity (fuzz)', () => {
  it('getClientIp: the first forwarded address, else x-real-ip, else "unknown"; never empty, never a list', () => {
    const seed = fuzzSeed();
    const parts = ['1.2.3.4', ' 5.6.7.8 ', '', ' ', '::1', 'unknown', 'a'.repeat(300), '[2001:db8::1]:443'];
    for (let run = 0; run < fuzzRuns(500); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const headers = new Headers();
      const xff = r.chance(0.7) ? Array.from({ length: r.int(1, 4) }, () => r.pick(parts)).join(r.pick([',', ', '])) : null;
      const real = r.chance(0.5) ? r.pick(parts) : null;
      if (xff !== null) headers.set('x-forwarded-for', xff);
      if (real !== null) headers.set('x-real-ip', real);
      const ip = getClientIp(new Request('https://x.test/', { headers }));
      const first = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
      expect(ip, `${label}: ${JSON.stringify({ xff, real })}`).toBe(first || headers.get('x-real-ip') || 'unknown');
      expect(ip.length, label).toBeGreaterThan(0);
      expect(ip.includes(','), label).toBe(false);
    }
  });

  it('hashIdentifier: 12 lowercase hex characters, the same for the same input', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(300); run++) {
      const r = rng(seed + run);
      const s = Array.from({ length: r.int(0, 50) }, () => String.fromCharCode(r.int(0, 0xffff))).join('');
      const h = hashIdentifier(s);
      expect(h, `FUZZ_SEED=${seed + run}`).toMatch(/^[0-9a-f]{12}$/);
      expect(hashIdentifier(s), `FUZZ_SEED=${seed + run}`).toBe(h);
    }
  });
});
