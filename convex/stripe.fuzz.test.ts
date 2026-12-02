/// <reference types="vite/client" />
// @vitest-environment edge-runtime
// Fuzzing Stripe crediting (stripe.handleWebhook verifies the signature, then everything that
// touches the database is users.addCreditsForStripeEvent): purchases for people who have and
// haven't signed up yet, Stripe's retries of the same event id (in any order, interleaved),
// bad amounts (0, negative, NaN, Infinity), plan tiers in any order, sign-ups that adopt a
// pending paid account, and spending. Checked after every step: each event id is credited at most
// once, and a refused event leaves no trace (so a corrected retry still credits); every credit is
// accounted for (all balances = welcome bundles + distinct event amounts - spends); balances never
// go negative; topPlan is the best plan bought; one users row per Clerk id.
//
// Seeded: a failure names its seed; replay with FUZZ_SEED=<seed>, look harder with FUZZ_RUNS=<n>.

import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { api, internal } from './_generated/api';
import { WELCOME_BUNDLE_CREDITS } from './users';
import schema from './schema';
import { fuzzRuns, fuzzSeed, rng } from '../test/fuzz';

const modules = import.meta.glob('./**/*.ts');
const RUNS = fuzzRuns(20);
const STEPS = 40;
const PLANS = [undefined, 'starter', 'popular', 'pro'] as const;
type Plan = (typeof PLANS)[number];
const rank = (p: Plan) => PLANS.indexOf(p);

type T = ReturnType<typeof convexTest>;
const as = (t: T, clerkId: string) =>
  t.withIdentity({ subject: clerkId, tokenIdentifier: `https://clerk.test|${clerkId}`, email: `${clerkId}@example.com`, emailVerified: true, nickname: clerkId });

async function runOnce(seed: number) {
  const r = rng(seed);
  const tag = `FUZZ_SEED=${seed}`;
  vi.setSystemTime(Date.UTC(2026, r.int(0, 11), r.int(1, 28)));
  const t = convexTest(schema, modules);
  const people = ['cus_a', 'cus_b', 'cus_c', 'cus_d'].slice(0, r.int(2, 4));
  const signedUp = new Set<string>();
  for (const p of people) if (r.chance(0.5)) { await as(t, p).mutation(api.users.getOrCreate, {}); signedUp.add(p); }
  // Stripe's view: each event id has one payload, delivered any number of times.
  const events = new Map<string, { clerkId: string; amount: number; plan: Plan }>();
  const credited = new Set<string>();
  const best = new Map<string, Plan>();
  let spent = 0;
  const trace: string[] = [];

  for (let step = 0; step < STEPS; step++) {
    const where = `${tag} step ${step} [${trace.slice(-5).join(' | ')}]`;
    const roll = r.next();
    if (roll < 0.55) {
      // A delivery: a new event, or a retry of one already sent.
      let eventId: string;
      if (events.size && r.chance(0.4)) eventId = r.pick([...events.keys()]);
      else {
        eventId = `evt_${events.size}`;
        events.set(eventId, { clerkId: r.pick(people), amount: r.pick([1, 5, 12, 40, 0, -3, Number.NaN, Number.POSITIVE_INFINITY]), plan: r.pick(PLANS) });
      }
      const e = events.get(eventId)!;
      trace.push(`${eventId}(${e.clerkId},${e.amount},${e.plan ?? '-'})`);
      const got = await t.mutation(internal.users.addCreditsForStripeEvent, { eventId, clerkId: e.clerkId, amount: e.amount, ...(e.plan ? { plan: e.plan } : {}) }).catch((err: Error) => err);
      if (!Number.isFinite(e.amount) || e.amount <= 0) {
        expect((got as Error).message, where).toMatch(/Invalid credit amount/);
      } else if (credited.has(eventId)) {
        expect(got, where).toEqual({ status: 'duplicate' });
      } else {
        expect(got, where).toEqual({ status: 'credited' });
        credited.add(eventId);
        if (rank(e.plan) > rank(best.get(e.clerkId))) best.set(e.clerkId, e.plan);
      }
    } else if (roll < 0.75) {
      // Someone signs in (adopting a pending paid row if there is one) or reloads.
      const p = r.pick(people);
      trace.push(`${p}.signIn`);
      await as(t, p).mutation(api.users.getOrCreate, {});
      signedUp.add(p);
    } else {
      const p = r.pick([...signedUp].length ? [...signedUp] : people);
      trace.push(`${p}.spend`);
      const res = await as(t, p).mutation(api.users.deductCredit, {}).catch(() => null);
      if (typeof res === 'number') spent += 1;
    }

    const db = await t.run(async (ctx) => ({ users: await ctx.db.query('users').collect(), events: await ctx.db.query('stripeEvents').collect() }));
    expect(db.events.map((e) => e.eventId).sort(), `${where}: processed events`).toEqual([...credited].sort());
    const welcomes = db.users.filter((u) => u.welcomeGrantedAt).length;
    const bought = [...credited].reduce((n, id) => n + events.get(id)!.amount, 0);
    expect(db.users.reduce((n, u) => n + u.credits, 0), `${where}: all credits accounted for`).toBe(welcomes * WELCOME_BUNDLE_CREDITS + bought - spent);
    for (const u of db.users) {
      expect(u.credits, `${where}: ${u.clerkId} never negative`).toBeGreaterThanOrEqual(0);
      expect(u.topPlan, `${where}: ${u.clerkId} topPlan`).toBe(best.get(u.clerkId));
    }
    const ids = db.users.map((u) => u.clerkId);
    expect(new Set(ids).size, `${where}: one row per Clerk id`).toBe(ids.length);
    for (const p of people) {
      const row = db.users.find((u) => u.clerkId === p);
      const paid = [...credited].filter((id) => events.get(id)!.clerkId === p);
      if (!signedUp.has(p)) {
        // Not signed up yet: a pending row exactly when something was bought.
        expect(Boolean(row), `${where}: ${p} pending row`).toBe(paid.length > 0);
        if (row) expect(row.tokenIdentifier, where).toBe(`pending|${p}`);
      } else {
        expect(row?.tokenIdentifier, `${where}: ${p} adopted`).toBe(`https://clerk.test|${p}`);
      }
    }
  }
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('stripe crediting fuzz', () => {
  test(`random deliveries, retries and sign-ups credit each event exactly once (${RUNS} runs)`, async () => {
    const seed = fuzzSeed();
    for (let run = 0; run < RUNS; run++) await runOnce(seed + run);
  }, 60_000);
});

// Bugs this fuzzer found, fixed 2026-12-02 and kept as tests.
describe('stripe crediting: bugs fuzzing found (fixed)', () => {
  test('a fractional credit amount is refused (leaving no trace), so no balance can be spent below zero', async () => {
    const t = convexTest(schema, modules);
    // The webhook passes Number(session.metadata.credits) straight through.
    await expect(t.mutation(internal.users.addCreditsForStripeEvent, { eventId: 'evt_frac', clerkId: 'cus_x', amount: 0.5 })).rejects.toThrow(/Invalid credit amount/);
    // (Refused before anything is written: the event can still be credited once corrected.)
    expect(await t.run(async (ctx) => ctx.db.query('stripeEvents').collect())).toEqual([]);
    const user = t.withIdentity({ subject: 'cus_x', tokenIdentifier: 'https://clerk.test|cus_x', email: 'x@mailinator.com' });
    await user.mutation(api.users.getOrCreate, {});
    await user.mutation(api.users.deductCredit, {}).catch(() => {});
    expect((await user.query(api.users.getMe, {}))!.credits).toBeGreaterThanOrEqual(0);
  });

  test('one person with two sign-in methods: a purchase under the method their account has moved off still lands on that one account', async () => {
    const t = convexTest(schema, modules);
    const viaA = t.withIdentity({ subject: 'user_A', tokenIdentifier: 'https://clerk.test|user_A', email: 'h@example.com', emailVerified: true });
    const viaB = t.withIdentity({ subject: 'user_B', tokenIdentifier: 'https://clerk.test|user_B', email: 'h@example.com', emailVerified: true });
    await viaA.mutation(api.users.getOrCreate, {});
    await viaB.mutation(api.users.getOrCreate, {}); // getOrCreate moves the row onto user_B (same verified email)
    // A checkout started as user_A is delivered now (or retried by Stripe later).
    await t.mutation(internal.users.addCreditsForStripeEvent, { eventId: 'evt_1', clerkId: 'user_A', amount: 10 });
    await viaA.mutation(api.users.getOrCreate, {}); // adopts the pending row: a second account
    const rows = await t.run(async (ctx) => ctx.db.query('users').collect());
    expect(rows).toHaveLength(1);
    expect(rows[0].credits).toBe(WELCOME_BUNDLE_CREDITS + 10);
  });
});
