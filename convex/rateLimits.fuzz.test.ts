/// <reference types="vite/client" />
// @vitest-environment edge-runtime
// Fuzzing the durable rate limiter (rateLimits.consume): several users sending batches of up to
// four rules (the route rule set: a fixed limit and window per label, user- and ip-scoped, with
// repeats in one batch) while the clock moves by seconds to days. Every answer must match a
// reference fixed-window model, and over the whole history no key lets through more than its
// limit inside one window, or more than twice its limit in any sliding window of that length
// (the fixed-window bound). Malformed rules (labels, limits, windows, ip keys, too many rules,
// unicode, huge numbers) must throw and leave the table exactly as it was.
//
// Seeded: a failure names its seed; replay with FUZZ_SEED=<seed>, look harder with FUZZ_RUNS=<n>.

import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { api } from './_generated/api';
import schema from './schema';
import { fuzzRuns, fuzzSeed, rng, type Rng } from '../test/fuzz';

const modules = import.meta.glob('./**/*.ts');
const RUNS = fuzzRuns(15);
const STEPS = 60;

type T = ReturnType<typeof convexTest>;
type Rule =
  | { scope: 'user'; label: string; limit: number; windowMs: number }
  | { scope: 'ip'; label: string; keyHash: string; limit: number; windowMs: number };

const token = (name: string) => `https://clerk.test|${name}`;
const as = (t: T, name: string) => t.withIdentity({ subject: name, tokenIdentifier: token(name) });

// Shaped like src/lib/server/rateLimit.ts: one limit and window per label, small enough to hit.
const CATALOG = [
  { label: 'facelift:user', scope: 'user', limit: 3, windowMs: 10 * 60_000 },
  { label: 'facelift:ip', scope: 'ip', limit: 5, windowMs: 10 * 60_000 },
  { label: 'gemini-edit:user', scope: 'user', limit: 2, windowMs: 60_000 },
  { label: 'gemini-edit-day:ip', scope: 'ip', limit: 4, windowMs: 24 * 60 * 60_000 },
] as const;
const IPS = ['a1b2c3d4e5f6', '0123456789abcdef0123', 'ffffffffffff'];

function batch(r: Rng): Rule[] {
  const out: Rule[] = [];
  for (let i = r.int(1, 4); i > 0; i--) {
    const c = r.pick(CATALOG);
    out.push(c.scope === 'user'
      ? { scope: 'user', label: c.label, limit: c.limit, windowMs: c.windowMs }
      : { scope: 'ip', label: c.label, keyHash: r.pick(IPS), limit: c.limit, windowMs: c.windowMs });
  }
  return out;
}

async function rows(t: T) {
  return t.run(async (ctx) => (await ctx.db.query('rateLimits').collect()).map(({ key, windowStart, count }) => ({ key, windowStart, count })).sort((a, b) => a.key.localeCompare(b.key)));
}

async function runOnce(seed: number) {
  const r = rng(seed);
  const tag = `FUZZ_SEED=${seed}`;
  vi.setSystemTime(Date.UTC(2026, r.int(0, 11), r.int(1, 28)));
  const t = convexTest(schema, modules);
  const names = ['ana', 'bo', 'cy'].slice(0, r.int(1, 3));
  const model = new Map<string, { start: number; count: number }>();
  // Per key, the times a call carrying it was let through (all its rules passed).
  const passed = new Map<string, number[]>();
  const windowOf = new Map<string, number>();
  const limitOf = new Map<string, number>();
  const trace: string[] = [];

  for (let step = 0; step < STEPS; step++) {
    const where = `${tag} step ${step} [${trace.slice(-4).join(' | ')}]`;
    if (r.chance(0.25)) {
      const jump = r.pick([r.int(1, 30) * 1000, r.int(1, 12) * 60_000, r.int(1, 30) * 3_600_000]);
      vi.setSystemTime(Date.now() + jump);
      trace.push(`+${jump / 1000}s`);
      continue;
    }
    const who = r.pick(names);
    const rules = batch(r);
    trace.push(`${who}:${rules.map((x) => `${x.label}${x.scope === 'ip' ? `@${x.keyHash.slice(0, 4)}` : ''}`).join(',')}`);
    const now = Date.now();
    let want = { limited: false, label: null as string | null, retryAfterSeconds: 0 };
    const keys: string[] = [];
    for (const rule of rules) {
      const key = `${rule.label}:${rule.scope === 'user' ? token(who) : rule.keyHash}`;
      keys.push(key);
      windowOf.set(key, rule.windowMs);
      limitOf.set(key, rule.limit);
      const cur = model.get(key);
      if (!cur || now - cur.start >= rule.windowMs) {
        model.set(key, { start: now, count: 1 });
        continue;
      }
      if (cur.count >= rule.limit) {
        want = { limited: true, label: rule.label, retryAfterSeconds: Math.max(1, Math.ceil((rule.windowMs - (now - cur.start)) / 1000)) };
        break;
      }
      cur.count += 1;
    }
    const got = await as(t, who).mutation(api.rateLimits.consume, { rules });
    expect(got, where).toEqual(want);
    if (!want.limited) for (const key of new Set(keys)) passed.set(key, [...(passed.get(key) ?? []), ...keys.filter((k) => k === key).map(() => now)]);

    expect(await rows(t), `${where}: table`).toEqual([...model].map(([key, v]) => ({ key, windowStart: v.start, count: v.count })).sort((a, b) => a.key.localeCompare(b.key)));
    for (const [key, times] of passed) {
      const w = windowOf.get(key)!;
      const limit = limitOf.get(key)!;
      for (const at of times) {
        const inSlide = times.filter((x) => x > at - w && x <= at).length;
        expect(inSlide, `${where}: ${key} let through ${inSlide} in the ${w} ms up to ${at}`).toBeLessThanOrEqual(2 * limit);
      }
      const row = model.get(key)!;
      expect(times.filter((x) => x >= row.start).length, `${where}: ${key} within its current window`).toBeLessThanOrEqual(limit);
    }
  }
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('rateLimits fuzz', () => {
  test(`random rule batches match the fixed-window model and never exceed the limit (${RUNS} runs)`, async () => {
    const seed = fuzzSeed();
    for (let run = 0; run < RUNS; run++) await runOnce(seed + run);
  }, 60_000);

  test('malformed rules throw and change nothing', async () => {
    const seed = fuzzSeed();
    const r = rng(seed);
    vi.setSystemTime(Date.UTC(2026, 6, 1));
    const t = convexTest(schema, modules);
    const ana = as(t, 'ana');
    // Some state to protect.
    await ana.mutation(api.rateLimits.consume, { rules: [{ scope: 'user', label: 'ok', limit: 5, windowMs: 60_000 }] });
    const good: Rule = { scope: 'user', label: 'ok', limit: 5, windowMs: 60_000 };
    const bad: Rule[] = [
      { ...good, label: '' }, { ...good, label: 'UPPER' }, { ...good, label: 'ünï' }, { ...good, label: 'a'.repeat(65) },
      { ...good, label: 'has space' }, { ...good, label: 'emoji🙂' }, { ...good, label: 'dot.ted' },
      { ...good, limit: 0 }, { ...good, limit: -1 }, { ...good, limit: 1.5 }, { ...good, limit: 10_001 },
      { ...good, limit: Number.NaN }, { ...good, limit: Number.POSITIVE_INFINITY }, { ...good, limit: Number.MAX_SAFE_INTEGER },
      { ...good, windowMs: 999 }, { ...good, windowMs: 24 * 60 * 60_000 + 1 }, { ...good, windowMs: 1000.5 }, { ...good, windowMs: -1 },
      { scope: 'ip', label: 'ok', keyHash: 'abc', limit: 5, windowMs: 60_000 },
      { scope: 'ip', label: 'ok', keyHash: 'ABCDEF123456', limit: 5, windowMs: 60_000 },
      { scope: 'ip', label: 'ok', keyHash: 'g'.repeat(12), limit: 5, windowMs: 60_000 },
      { scope: 'ip', label: 'ok', keyHash: 'a'.repeat(65), limit: 5, windowMs: 60_000 },
      { scope: 'ip', label: 'ok', keyHash: '', limit: 5, windowMs: 60_000 },
    ];
    const before = await rows(t);
    for (let i = 0; i < 40; i++) {
      // A bad rule anywhere in the batch, after good ones that would otherwise have counted.
      const rules = [...Array.from({ length: r.int(0, 3) }, () => good), r.pick(bad)];
      await expect(ana.mutation(api.rateLimits.consume, { rules }), `FUZZ_SEED=${seed} ${JSON.stringify(rules.at(-1))}`).rejects.toThrow(/Invalid rate limit/);
    }
    await expect(ana.mutation(api.rateLimits.consume, { rules: [good, good, good, good, good] }), `FUZZ_SEED=${seed}`).rejects.toThrow(/Too many rate limit rules/);
    await expect(t.mutation(api.rateLimits.consume, { rules: [good] }), `FUZZ_SEED=${seed}`).rejects.toThrow(/Unauthenticated/);
    expect(await rows(t), `FUZZ_SEED=${seed}`).toEqual(before);
    // An empty batch is a no-op pass.
    expect(await ana.mutation(api.rateLimits.consume, { rules: [] })).toEqual({ limited: false, label: null, retryAfterSeconds: 0 });
    expect(await rows(t), `FUZZ_SEED=${seed}`).toEqual(before);
  });
});

// Pinned bugs found by this fuzzer. Each `test.fails` passes while the bug is there; when the
// source is fixed it turns red, and should then become a plain `test`.
describe('rateLimits: known bugs (fuzz findings)', () => {
  const FACELIFT_USER = { scope: 'user', label: 'facelift:user', limit: 5, windowMs: 10 * 60_000 } as const;

  test.fails('a client can reset its own limit by calling consume with a 1 s window', async () => {
    vi.setSystemTime(Date.UTC(2026, 6, 1));
    const t = convexTest(schema, modules);
    const me = as(t, 'me');
    for (let i = 0; i < 5; i++) await me.mutation(api.rateLimits.consume, { rules: [FACELIFT_USER] });
    expect(await me.mutation(api.rateLimits.consume, { rules: [FACELIFT_USER] })).toMatchObject({ limited: true });
    // From the browser: the same label, a window of its own choosing (the key ignores the window).
    vi.setSystemTime(Date.now() + 1000);
    await me.mutation(api.rateLimits.consume, { rules: [{ ...FACELIFT_USER, limit: 10_000, windowMs: 1000 }] });
    expect(await me.mutation(api.rateLimits.consume, { rules: [FACELIFT_USER] })).toMatchObject({ limited: true });
  });

  test.fails("any signed-in user can use up another network's ip limit (the key hash is public)", async () => {
    vi.setSystemTime(Date.UTC(2026, 6, 1));
    const t = convexTest(schema, modules);
    const victimIp = 'a1b2c3d4e5f6'; // sha256(ip).slice(0, 12): anyone can compute it
    const rule = { scope: 'ip', label: 'facelift:ip', keyHash: victimIp, limit: 20, windowMs: 10 * 60_000 } as const;
    for (let i = 0; i < 20; i++) await as(t, 'mallory').mutation(api.rateLimits.consume, { rules: [rule] });
    expect(await as(t, 'victim').mutation(api.rateLimits.consume, { rules: [rule] })).toMatchObject({ limited: false });
  });
});
