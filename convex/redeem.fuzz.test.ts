/// <reference types="vite/client" />
// @vitest-environment edge-runtime
// Fuzzing redeem codes: random codes (token amounts, use caps, expiry, on/off) minted and re-minted
// through createRedeemCode, redeemed by several users with case/space/unicode variants, unknown and
// empty codes, retries, while the clock moves past expiries and rate-limit windows. Every call must
// match a reference model (credits, use counts, the per-user rate limit as written), every refusal
// a user can trigger must be a ConvexError, and the ledger must add up: a user's credits are their
// start plus the tokens on their redemption rows, a code's usedCount is its number of rows, and no
// user redeems a code twice.
//
// Seeded: a failure names its seed; replay with FUZZ_SEED=<seed>, look harder with FUZZ_RUNS=<n>.
// FUZZ_KNOWN_BUGS=1 models the rate limit as intended (failed guesses count), which goes red.

import { convexTest } from 'convex-test';
import { ConvexError } from 'convex/values';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { fuzzRuns, fuzzSeed, rng, type Rng } from '../test/fuzz';

const modules = import.meta.glob('./**/*.ts');
const KNOWN_BUGS = process.env.FUZZ_KNOWN_BUGS === '1';
const RUNS = fuzzRuns(15);
const STEPS = 50;
const LIMIT = 10;
const WINDOW = 60 * 60 * 1000;

type T = ReturnType<typeof convexTest>;
type MCode = { code: string; tokens: number; maxUses?: number; usedCount: number; expiresAt?: number; active: boolean };
type MUser = { name: string; id: Id<'users'>; start: number; credits: number; redeemed: Set<string>; window?: { start: number; count: number } };

const as = (t: T, name: string) =>
  t.withIdentity({ subject: name, tokenIdentifier: `https://clerk.test|${name}`, email: `${name}@example.com`, nickname: name });

/** Ways a person might type a code: the code itself, recased, padded, or something else entirely. */
function typed(r: Rng, codes: MCode[]): string {
  const known = codes.length ? r.pick(codes).code : 'NOPE';
  return r.pick([
    known,
    known.toLowerCase(),
    `  ${known}\t`,
    `\n${known.toLowerCase()} `,
    `${known}X`,
    known.slice(0, -1),
    '',
    '   ',
    'ß',
    '🙂CODE',
    'x'.repeat(r.int(100, 3000)),
  ]);
}

const randomCode = (r: Rng) => r.pick(['WELCOME', 'friends', ' spaced ', 'straße', 'ÉTÉ', 'A1', 'promo-2026', 'X']);

async function runOnce(seed: number) {
  const r = rng(seed);
  const tag = `FUZZ_SEED=${seed}`;
  vi.setSystemTime(Date.UTC(2026, r.int(0, 11), r.int(1, 28), r.int(0, 23)));
  const t = convexTest(schema, modules);
  const users: MUser[] = [];
  for (const name of ['ann', 'ben', 'cat'].slice(0, r.int(2, 3))) {
    const id = await as(t, name).mutation(api.users.getOrCreate, {});
    const credits = r.int(0, 3);
    await t.run(async (ctx) => ctx.db.patch(id, { credits }));
    users.push({ name, id, start: credits, credits, redeemed: new Set() });
  }
  const codes = new Map<string, MCode>();
  const trace: string[] = [];

  for (let step = 0; step < STEPS; step++) {
    const where = `${tag} step ${step} [${trace.slice(-5).join(' | ')}]`;
    const roll = r.next();
    if (roll < 0.2) {
      // Mint or re-mint a code (re-minting keeps usedCount and, unless given, the on/off flag).
      const raw = randomCode(r);
      const args = {
        code: raw,
        tokens: r.pick([1, 2, 5, 50]),
        ...(r.chance(0.6) ? { maxUses: r.int(0, 3) } : {}),
        ...(r.chance(0.5) ? { expiresAt: Date.now() + r.int(-2, 4) * 3_600_000 } : {}),
        ...(r.chance(0.5) ? { active: r.chance(0.8) } : {}),
      };
      trace.push(`mint(${JSON.stringify(args)})`);
      await t.mutation(internal.redeem.createRedeemCode, args);
      const code = raw.trim().toUpperCase();
      const prev = codes.get(code);
      codes.set(code, { code, tokens: args.tokens, maxUses: args.maxUses, expiresAt: args.expiresAt, usedCount: prev?.usedCount ?? 0, active: args.active ?? prev?.active ?? true });
    } else if (roll < 0.3) {
      const jump = r.pick([r.int(1, 59) * 60_000, r.int(1, 3) * WINDOW, r.int(1, 30) * 86_400_000]);
      vi.setSystemTime(Date.now() + jump);
      trace.push(`+${Math.round(jump / 60_000)}min`);
      continue;
    } else {
      const u = r.pick(users);
      const input = typed(r, [...codes.values()]);
      trace.push(`${u.name}.redeem(${JSON.stringify(input.slice(0, 24))})`);
      const now = Date.now();
      // The rate limit, as written: bumped first, but rolled back with the rest when the redeem throws.
      const fresh = !u.window || now - u.window.start >= WINDOW;
      const limited = !fresh && u.window!.count >= LIMIT;
      const nextWindow = fresh ? { start: now, count: 1 } : { start: u.window!.start, count: u.window!.count + 1 };
      const normalized = input.trim().toUpperCase();
      const c = codes.get(normalized);
      let want: string | { tokens: number };
      if (limited) want = 'Too many';
      else if (!normalized) want = 'Enter a code';
      else if (!c || !c.active) want = "isn't valid";
      else if (c.expiresAt && c.expiresAt < now) want = 'expired';
      else if (c.maxUses !== undefined && c.usedCount >= c.maxUses) want = 'fully redeemed';
      else if (u.redeemed.has(normalized)) want = 'already redeemed';
      else want = { tokens: c.tokens };

      const got = await as(t, u.name).mutation(api.redeem.redeem, { code: input }).catch((e: unknown) => e);
      if (typeof want === 'string') {
        const msg = got instanceof ConvexError ? String(got.data) : got instanceof Error ? got.message : String(got);
        expect(msg, where).toContain(want);
        if (want !== 'Too many') expect(got instanceof ConvexError, `${where}: user-facing refusal is a ConvexError`).toBe(true);
        if (KNOWN_BUGS && !limited) u.window = nextWindow;
      } else {
        expect(got, where).toEqual({ tokens: want.tokens, credits: u.credits + want.tokens });
        u.credits += want.tokens;
        u.redeemed.add(normalized);
        c!.usedCount += 1;
        u.window = nextWindow;
      }
    }

    // The ledger, from the database alone and against the model.
    const db = await t.run(async (ctx) => ({
      users: await ctx.db.query('users').collect(),
      codes: await ctx.db.query('redeemCodes').collect(),
      rows: await ctx.db.query('redeemRedemptions').collect(),
    }));
    expect(db.codes.length, `${where}: code rows`).toBe(codes.size);
    for (const row of db.codes) {
      const c = codes.get(row.code)!;
      expect({ usedCount: row.usedCount, active: row.active, tokens: row.tokens }, `${where}: code ${row.code}`)
        .toEqual({ usedCount: c.usedCount, active: c.active, tokens: c.tokens });
      expect(db.rows.filter((x) => x.code === row.code).length, `${where}: ${row.code} usedCount = its redemption rows`).toBe(row.usedCount);
    }
    const pairs = db.rows.map((x) => `${x.userId}|${x.code}`);
    expect(new Set(pairs).size, `${where}: a user redeems a code at most once`).toBe(pairs.length);
    for (const u of users) {
      const row = db.users.find((x) => x._id === u.id)!;
      expect(row.credits, `${where}: ${u.name} credits`).toBe(u.credits);
      const fromRows = db.rows.filter((x) => x.userId === u.id).reduce((n, x) => n + x.tokens, 0);
      expect(row.credits, `${where}: ${u.name} credits = start + tokens on their redemption rows`).toBe(u.start + fromRows);
    }
  }
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('redeem fuzz', () => {
  test(`random minting and redeeming matches the reference model (${RUNS} runs)`, async () => {
    const seed = fuzzSeed();
    for (let run = 0; run < RUNS; run++) await runOnce(seed + run);
  }, 60_000);

  test('createRedeemCode refuses empty codes and non-positive or non-finite token amounts', async () => {
    const seed = fuzzSeed();
    const t = convexTest(schema, modules);
    for (const [code, tokens] of [['', 1], ['   ', 1], ['OK', 0], ['OK', -1], ['OK', Number.NaN], ['OK', Number.POSITIVE_INFINITY]] as const) {
      await expect(t.mutation(internal.redeem.createRedeemCode, { code, tokens }), `FUZZ_SEED=${seed} ${code}/${tokens}`).rejects.toThrow();
    }
    expect(await t.run(async (ctx) => ctx.db.query('redeemCodes').collect()), `FUZZ_SEED=${seed}`).toEqual([]);
    await expect(t.mutation(api.redeem.redeem, { code: 'OK' })).rejects.toThrow(ConvexError);
  });
});

// Pinned bugs found by this fuzzer. Each `test.fails` passes while the bug is there; when the
// source is fixed it turns red, and should then become a plain `test`.
describe('redeem: known bugs (fuzz findings)', () => {
  test.fails('wrong guesses count toward the redeem rate limit (they are rolled back with the throw)', async () => {
    vi.setSystemTime(Date.UTC(2026, 3, 10));
    const t = convexTest(schema, modules);
    const guesser = as(t, 'guesser');
    await guesser.mutation(api.users.getOrCreate, {});
    for (let i = 0; i < LIMIT; i++) await guesser.mutation(api.redeem.redeem, { code: `GUESS${i}` }).catch(() => {});
    // The 11th guess inside the hour should be the rate limit, not "That code isn't valid."
    await expect(guesser.mutation(api.redeem.redeem, { code: 'GUESS-NEXT' })).rejects.toThrow(/Too many/);
  });
});
