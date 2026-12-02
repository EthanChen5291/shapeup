/// <reference types="vite/client" />
// @vitest-environment edge-runtime
// Fuzzing the free-generation gates in consumeGeneration: several accounts (real, disposable,
// unverified, no email) sharing a few devices and networks, spending at random while the clock
// moves by minutes, hours, days and months. Each call's outcome (paid / free / which refusal)
// must match a reference model of the gates in order, every refusal must be a ConvexError with
// its code, and the caps must hold over the whole history (an account and a device each at most
// FREE_GEN_MONTHLY_CAP a calendar month, a network at most 5 in any 24 hours).
//
// Seeded: a failure names its seed; replay with FUZZ_SEED=<seed>, look harder with FUZZ_RUNS=<n>.

import { convexTest } from 'convex-test';
import { ConvexError } from 'convex/values';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { isDisposableEmailDomain } from './lib/disposableEmail';
import { FREE_GEN_MONTHLY_CAP, currentMonthKey } from './lib/freeGen';
import schema from './schema';
import { fuzzRuns, fuzzSeed, rng } from '../test/fuzz';

const modules = import.meta.glob('./**/*.ts');
const RUNS = fuzzRuns(20);
const STEPS = 50;
const IP_CAP = 5;
const DAY = 86_400_000;

type T = ReturnType<typeof convexTest>;
type Account = { name: string; email?: string; verified?: boolean | string; id: Id<'users'>; credits: number; monthKey?: string; used: number };
type Grant = { kind: 'ip' | 'fingerprint'; hash: string; at: number };

// Distinct per account: two accounts with one verified email would be merged by getOrCreate.
const EMAILS: Array<(n: string) => string | undefined> = [
  (n) => `${n}@example.com`, (n) => `${n.toUpperCase()}.Mixed@Example.COM`, (n) => ` ${n}@example.com `, (n) => `${n}ü@exämple.com`,
  (n) => `${n}@mailinator.com`, (n) => `${n.toUpperCase()}@YOPMAIL.COM`, (n) => `${n}-no-at-sign`, () => undefined,
];
const VERIFIED: Array<boolean | string | undefined> = [true, true, undefined, false, 'false'];

const identityFor = (t: T, a: Pick<Account, 'name' | 'email' | 'verified'>) =>
  t.withIdentity({
    subject: a.name,
    tokenIdentifier: `https://clerk.test|${a.name}`,
    nickname: a.name,
    ...(a.email !== undefined ? { email: a.email } : {}),
    ...(a.verified !== undefined ? { emailVerified: a.verified as boolean } : {}),
  });

/** The gates in consumeGeneration, in order. */
function expected(a: Account, grants: Grant[], ip: string, fp: string | undefined, now: number) {
  if (a.credits > 0) return { path: 'paid' as const };
  const used = a.monthKey === currentMonthKey(now) ? a.used : 0;
  if (used >= FREE_GEN_MONTHLY_CAP) return { code: 'out_of_credits' };
  if (a.verified === false || a.verified === 'false') return { code: 'email_unverified' };
  const email = (a.email ?? '').toLowerCase().trim();
  if (!email || isDisposableEmailDomain(email)) return { code: 'email_required' };
  const monthStart = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), 1);
  if (fp && grants.filter((g) => g.kind === 'fingerprint' && g.hash === fp && g.at >= monthStart).length >= FREE_GEN_MONTHLY_CAP) {
    return { code: 'free_gen_used' };
  }
  if (grants.filter((g) => g.kind === 'ip' && g.hash === ip && g.at >= now - DAY).length >= IP_CAP) return { code: 'network_limited' };
  return { path: 'free' as const };
}

async function runOnce(seed: number) {
  const r = rng(seed);
  const tag = `FUZZ_SEED=${seed}`;
  vi.setSystemTime(Date.UTC(2026, r.int(0, 11), r.int(1, 28), r.int(0, 23)));
  const t = convexTest(schema, modules);
  const accounts: Account[] = [];
  for (let i = r.int(3, 7); i > 0; i--) {
    // Mostly accounts that pass the email gates, so the device and network caps get reached.
    const good = r.chance(0.65);
    const a = { name: `u${i}`, email: (good ? EMAILS[r.int(0, 3)] : r.pick(EMAILS))(`u${i}`), verified: good ? r.pick([true, undefined]) : r.pick(VERIFIED) };
    const id = await identityFor(t, a).mutation(api.users.getOrCreate, {});
    const credits = r.chance(0.3) ? r.int(1, 2) : 0;
    await t.run(async (ctx) => ctx.db.patch(id, { credits }));
    accounts.push({ ...a, id, credits, used: 0 });
  }
  const ips = ['ipA', 'ipB', 'ipC'].slice(0, r.int(1, 2));
  const devices = ['devA', 'devB', 'devC'].slice(0, r.int(1, 3));
  const grants: Grant[] = [];
  const trace: string[] = [];

  for (let step = 0; step < STEPS; step++) {
    const where = `${tag} step ${step} [${trace.slice(-5).join(' | ')}]`;
    if (r.chance(0.12)) {
      const jump = r.pick([r.int(1, 59) * 60_000, r.int(1, 23) * 3_600_000, r.int(1, 3) * DAY, r.int(25, 35) * DAY]);
      vi.setSystemTime(Date.now() + jump);
      trace.push(`+${Math.round(jump / 60_000)}min`);
      continue;
    }
    const a = r.pick(accounts);
    const ip = r.pick(ips);
    const fp = r.chance(0.6) ? r.pick(devices) : undefined;
    const now = Date.now();
    const want = expected(a, grants, ip, fp, now);
    trace.push(`${a.name}(${a.email ?? '-'},${String(a.verified)})@${ip}/${fp ?? '-'}`);
    const got = await identityFor(t, a)
      .mutation(api.freeGen.consumeGeneration, { ipHash: ip, ...(fp ? { fingerprintHash: fp } : {}) })
      .catch((e: unknown) => e);
    if ('code' in want) {
      expect(got instanceof ConvexError, `${where}: refusal is a ConvexError (got ${String(got)})`).toBe(true);
      expect((got as ConvexError<{ code: string }>).data.code, where).toBe(want.code);
    } else {
      expect(got, where).toMatchObject({ path: want.path });
      if (want.path === 'paid') a.credits -= 1;
      else {
        const used = a.monthKey === currentMonthKey(now) ? a.used : 0;
        a.monthKey = currentMonthKey(now);
        a.used = used + 1;
        grants.push({ kind: 'ip', hash: ip, at: now });
        if (fp) grants.push({ kind: 'fingerprint', hash: fp, at: now });
      }
    }

    // The database agrees with the model, and the caps hold over all of history.
    const db = await t.run(async (ctx) => ({ users: await ctx.db.query('users').collect(), grants: await ctx.db.query('freeGenGrants').collect() }));
    for (const acc of accounts) {
      const row = db.users.find((u) => u._id === acc.id)!;
      expect(row.credits, `${where}: ${acc.name} credits`).toBe(acc.credits);
      expect(row.credits, `${where}: ${acc.name} credits never negative`).toBeGreaterThanOrEqual(0);
      expect(row.freeGenUsedInMonth ?? 0, `${where}: ${acc.name} used`).toBe(acc.used);
    }
    expect(db.grants.length, `${where}: grant rows`).toBe(grants.length);
    const perMonth = new Map<string, number>();
    for (const g of db.grants) {
      if (g.signalType !== 'fingerprint') continue;
      const k = `${g.signalHash}|${currentMonthKey(g.grantedAt)}`;
      perMonth.set(k, (perMonth.get(k) ?? 0) + 1);
    }
    for (const [k, n] of perMonth) expect(n, `${where}: device-month ${k}`).toBeLessThanOrEqual(FREE_GEN_MONTHLY_CAP);
    const userMonth = new Map<string, number>();
    for (const g of db.grants) {
      if (g.signalType !== 'ip') continue;
      const k = `${g.userId}|${currentMonthKey(g.grantedAt)}`;
      userMonth.set(k, (userMonth.get(k) ?? 0) + 1);
      const window = db.grants.filter((h) => h.signalType === 'ip' && h.signalHash === g.signalHash && h.grantedAt > g.grantedAt - DAY && h.grantedAt <= g.grantedAt);
      expect(window.length, `${where}: network ${g.signalHash} in the 24 h up to ${g.grantedAt}`).toBeLessThanOrEqual(IP_CAP);
    }
    for (const [k, n] of userMonth) expect(n, `${where}: account-month ${k}`).toBeLessThanOrEqual(FREE_GEN_MONTHLY_CAP);
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('freeGen fuzz: the free-generation gates', () => {
  test(`random spending across shared devices and networks matches the gate model (${RUNS} runs)`, async () => {
    const seed = fuzzSeed();
    for (let run = 0; run < RUNS; run++) await runOnce(seed + run);
  }, 60_000);

  test('callers without an identity or an account are refused without writing anything', async () => {
    const seed = fuzzSeed();
    const r = rng(seed);
    vi.setSystemTime(Date.UTC(2026, 5, 10));
    const t = convexTest(schema, modules);
    const odd = ['', 'ip', '🙂'.repeat(r.int(1, 50)), 'x'.repeat(r.int(1, 5000))];
    for (const ipHash of odd) {
      await expect(t.mutation(api.freeGen.consumeGeneration, { ipHash, jobId: ipHash }), `FUZZ_SEED=${seed}`).rejects.toThrow(/Unauthenticated/);
      const ghost = t.withIdentity({ subject: 'ghost', tokenIdentifier: 'https://clerk.test|ghost', email: 'g@example.com' });
      const err = await ghost.mutation(api.freeGen.consumeGeneration, { ipHash, fingerprintHash: ipHash, jobId: ipHash }).catch((e: unknown) => e);
      expect((err as ConvexError<{ code: string }>).data?.code, `FUZZ_SEED=${seed}`).toBe('account_missing');
    }
    const rows = await t.run(async (ctx) => [
      ...(await ctx.db.query('users').collect()),
      ...(await ctx.db.query('freeGenGrants').collect()),
      ...(await ctx.db.query('creditHolds').collect()),
    ]);
    expect(rows, `FUZZ_SEED=${seed}`).toEqual([]);
  });
});
