/// <reference types="vite/client" />
// @vitest-environment edge-runtime
// Fuzzing the phone-verification bonus: several accounts claiming with right, wrong, empty and
// near-miss secrets, shared and fresh phone hashes (including hashes that also appear as device or
// network signals from free generations), retries and double submits, with the server secret
// sometimes unset. Every answer must match a reference model; every refusal a caller can cause must
// be a ConvexError (except no identity); and over the whole history each account is credited at
// most once, each phone number pays out at most once, and balances never go negative.
//
// Seeded: a failure names its seed; replay with FUZZ_SEED=<seed>, look harder with FUZZ_RUNS=<n>.

import { convexTest } from 'convex-test';
import { ConvexError } from 'convex/values';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { PHONE_BONUS_CREDITS } from './users';
import schema from './schema';
import { fuzzRuns, fuzzSeed, rng } from '../test/fuzz';

const modules = import.meta.glob('./**/*.ts');
const RUNS = fuzzRuns(20);
const STEPS = 30;
const SECRET = 'fuzz-phone-secret';

type T = ReturnType<typeof convexTest>;
type MUser = { name: string; id: Id<'users'>; credits: number; claimed: boolean };
const as = (t: T, name: string) =>
  t.withIdentity({ subject: name, tokenIdentifier: `https://clerk.test|${name}`, email: `${name}@example.com`, nickname: name });

async function runOnce(seed: number) {
  const r = rng(seed);
  const tag = `FUZZ_SEED=${seed}`;
  const configured = r.chance(0.85);
  if (configured) process.env.PHONE_BONUS_SECRET = SECRET;
  else delete process.env.PHONE_BONUS_SECRET;
  vi.setSystemTime(Date.UTC(2026, r.int(0, 11), r.int(1, 28)));
  const t = convexTest(schema, modules);
  const users: MUser[] = [];
  for (const name of ['p1', 'p2', 'p3', 'p4'].slice(0, r.int(2, 4))) {
    const id = await as(t, name).mutation(api.users.getOrCreate, {});
    const credits = r.int(0, 2);
    await t.run(async (ctx) => ctx.db.patch(id, { credits }));
    users.push({ name, id, credits, claimed: false });
  }
  const phones = ['ph-1', 'ph-2', 'ph-3', '', '☎️', 'ph-1 '];
  const usedPhones = new Set<string>();
  const trace: string[] = [];

  for (let step = 0; step < STEPS; step++) {
    const where = `${tag} step ${step} (secret ${configured ? 'set' : 'unset'}) [${trace.slice(-5).join(' | ')}]`;
    const u = r.pick(users);
    if (r.chance(0.15)) {
      // A free generation whose device/network hash collides with a phone hash: a different signal type.
      const h = r.pick(phones);
      trace.push(`${u.name}.consume(${h})`);
      const res = await as(t, u.name).mutation(api.freeGen.consumeGeneration, { ipHash: h, fingerprintHash: h || undefined }).catch((e: unknown) => e);
      if (u.credits > 0) {
        expect(res, where).toMatchObject({ path: 'paid' });
        u.credits -= 1;
      }
      continue;
    }
    const secret = r.pick([SECRET, SECRET, SECRET, 'wrong', '', `${SECRET} `, SECRET.toUpperCase()]);
    const phoneHash = r.pick(phones);
    const anonymous = r.chance(0.05);
    trace.push(`${anonymous ? 'anon' : u.name}.claim(${secret === SECRET ? 'ok' : JSON.stringify(secret)}, ${JSON.stringify(phoneHash)})`);
    const args = { secret, phoneHash };
    const got = await (anonymous ? t.mutation(api.phoneBonus.claimPhoneBonus, args) : as(t, u.name).mutation(api.phoneBonus.claimPhoneBonus, args))
      .catch((e: unknown) => e);
    const code = (got as ConvexError<{ code: string }>)?.data?.code;
    if (!configured || secret !== SECRET) {
      expect(got instanceof ConvexError && code, where).toBe('forbidden');
    } else if (anonymous) {
      expect((got as Error).message, where).toMatch(/Unauthenticated/);
    } else if (u.claimed) {
      expect(got, where).toEqual({ granted: false, alreadyClaimed: true, credits: u.credits });
    } else if (usedPhones.has(phoneHash)) {
      expect(got instanceof ConvexError && code, where).toBe('phone_used');
    } else {
      expect(got, where).toEqual({ granted: true, alreadyClaimed: false, credits: u.credits + PHONE_BONUS_CREDITS, awarded: PHONE_BONUS_CREDITS });
      u.credits += PHONE_BONUS_CREDITS;
      u.claimed = true;
      usedPhones.add(phoneHash);
    }

    const db = await t.run(async (ctx) => ({ users: await ctx.db.query('users').collect(), grants: await ctx.db.query('freeGenGrants').collect() }));
    const phoneRows = db.grants.filter((g) => g.signalType === 'phone');
    expect(new Set(phoneRows.map((g) => g.signalHash)).size, `${where}: one payout per phone`).toBe(phoneRows.length);
    expect(new Set(phoneRows.map((g) => g.userId)).size, `${where}: one payout per account`).toBe(phoneRows.length);
    expect(phoneRows.map((g) => g.signalHash).sort(), `${where}: phone rows`).toEqual([...usedPhones].sort());
    for (const m of users) {
      const row = db.users.find((x) => x._id === m.id)!;
      expect(row.credits, `${where}: ${m.name} credits`).toBe(m.credits);
      expect(row.credits, `${where}: ${m.name} credits never negative`).toBeGreaterThanOrEqual(0);
      expect(Boolean(row.phoneBonusGrantedAt), `${where}: ${m.name} claimed flag`).toBe(m.claimed);
    }
  }
}

const saved = process.env.PHONE_BONUS_SECRET;
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  if (saved === undefined) delete process.env.PHONE_BONUS_SECRET;
  else process.env.PHONE_BONUS_SECRET = saved;
});

describe('phoneBonus fuzz', () => {
  test(`random claims match the reference model; one payout per account and per phone (${RUNS} runs)`, async () => {
    const seed = fuzzSeed();
    for (let run = 0; run < RUNS; run++) await runOnce(seed + run);
  }, 60_000);
});
