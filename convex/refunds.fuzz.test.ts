/// <reference types="vite/client" />
// @vitest-environment edge-runtime
// Fuzzing refund requests: users asking for refunds on their own and other people's projects
// (double taps, long/blank/unicode reasons), an admin and non-admins resolving any request with
// odd token amounts (fractions, zero, negatives, NaN, Infinity, huge), resolving twice, and users
// disappearing before approval. Every answer must match a reference model, and over the history:
// a request leaves "pending" at most once, there is at most one pending request per user and
// project, refunds are positive whole numbers, only admins can list or resolve, and each user's
// credits are their start plus exactly what was approved for them.
//
// Seeded: a failure names its seed; replay with FUZZ_SEED=<seed>, look harder with FUZZ_RUNS=<n>.

import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { fuzzRuns, fuzzSeed, rng } from '../test/fuzz';

const modules = import.meta.glob('./**/*.ts');
const RUNS = fuzzRuns(20);
const STEPS = 35;
const ADMIN = 'admin_1';

type T = ReturnType<typeof convexTest>;
const token = (name: string) => `https://clerk.test|${name}`;
const as = (t: T, name: string) => t.withIdentity({ subject: name, tokenIdentifier: token(name), email: `${name}@example.com`, nickname: name });

type MUser = { name: string; id?: Id<'users'>; start: number; credits: number; projects: Id<'projects'>[] };
type MReq = { id: Id<'refundRequests'>; owner: string; project: string; status: 'pending' | 'approved' | 'denied'; tokens?: number; reason?: string };

const REASONS = [undefined, '', '   ', 'bad hair', '  padded  ', 'ü🙂 never again', 'x'.repeat(1500), '\n'.repeat(5)];
const AMOUNTS = [undefined, 1, 2, 0, 0.4, 0.6, 2.5, -1, -0.4, Number.NaN, Number.POSITIVE_INFINITY, 1e6];

async function runOnce(seed: number) {
  const r = rng(seed);
  const tag = `FUZZ_SEED=${seed}`;
  vi.setSystemTime(Date.UTC(2026, r.int(0, 11), r.int(1, 28)));
  const t = convexTest(schema, modules);
  const users: MUser[] = [];
  for (const name of ['ru1', 'ru2', 'ru3'].slice(0, r.int(2, 3))) {
    const id = await as(t, name).mutation(api.users.getOrCreate, {});
    const start = r.int(0, 3);
    await t.run(async (ctx) => ctx.db.patch(id, { credits: start }));
    const projects: Id<'projects'>[] = [];
    for (let i = r.int(1, 2); i > 0; i--) projects.push(await as(t, name).mutation(api.projects.create, { name: `p${i}` }));
    users.push({ name, id, start, credits: start, projects });
  }
  const reqs: MReq[] = [];
  const trace: string[] = [];

  for (let step = 0; step < STEPS; step++) {
    const where = `${tag} step ${step} [${trace.slice(-5).join(' | ')}]`;
    const roll = r.next();
    if (roll < 0.4) {
      const u = r.pick(users);
      const owner = r.chance(0.8) ? u : r.pick(users);
      const projectId = r.pick(owner.projects);
      const reason = r.pick(REASONS);
      trace.push(`${u.name}.submit(${owner.name}'s ${String(projectId).slice(-4)})`);
      const got = await as(t, u.name).mutation(api.refunds.submitRequest, { projectId, ...(reason !== undefined ? { reason } : {}) }).catch((e: unknown) => e);
      if (owner !== u || !u.id) {
        // Someone else's project, or mine after I deleted my account (its projects went with it).
        expect((got as Error).message, where).toMatch(/Project not found/);
      } else if (reqs.some((q) => q.owner === u.name && q.project === projectId && q.status === 'pending')) {
        expect(got, where).toEqual({ ok: true, deduped: true });
      } else {
        expect(got, where).toEqual({ ok: true, deduped: false });
        const row = await t.run(async (ctx) => (await ctx.db.query('refundRequests').order('desc').first())!);
        reqs.push({ id: row._id, owner: u.name, project: projectId, status: 'pending', reason: reason?.trim().slice(0, 1000) || undefined });
      }
    } else if (roll < 0.8 && reqs.length) {
      const q = r.pick(reqs);
      const admin = r.chance(0.8);
      const caller = admin ? ADMIN : r.pick(users).name;
      const action = r.chance(0.7) ? ('approve' as const) : ('deny' as const);
      const tokens = r.pick(AMOUNTS);
      trace.push(`${caller}.${action}(${String(q.id).slice(-4)}, ${String(tokens)})`);
      const got = await as(t, caller).mutation(api.refunds.resolve, { requestId: q.id, action, ...(tokens !== undefined ? { tokens } : {}) }).catch((e: unknown) => e);
      const owner = users.find((u) => u.name === q.owner)!;
      const amount = Math.round(tokens ?? 1);
      if (!admin) expect((got as Error).message, where).toMatch(/Forbidden/);
      else if (q.status !== 'pending') expect((got as Error).message, where).toMatch(/already resolved/);
      else if (action === 'deny') {
        expect(got, where).toEqual({ ok: true, status: 'denied' });
        q.status = 'denied';
      } else if (!Number.isFinite(amount) || amount <= 0) expect((got as Error).message, where).toMatch(/positive number/);
      else if (!owner.id) expect((got as Error).message, where).toMatch(/no longer exists/);
      else {
        expect(got, where).toEqual({ ok: true, status: 'approved', refundedTokens: amount, credits: owner.credits + amount });
        q.status = 'approved';
        q.tokens = amount;
        owner.credits += amount;
      }
    } else if (roll < 0.9) {
      const admin = r.chance(0.7);
      const limit = r.pick([undefined, 1, 3, 500, 10_000]);
      trace.push(`${admin ? 'admin' : 'user'}.listRecent(${String(limit)})`);
      const q = (admin ? as(t, ADMIN) : as(t, r.pick(users).name)).query(api.refunds.listRecent, limit === undefined ? {} : { limit });
      if (!admin) await expect(q, where).rejects.toThrow(/Forbidden/);
      else expect((await q).length, where).toBe(Math.min(reqs.length, limit ?? 100, 500));
    } else {
      // A user deletes their account (no data rows in this test, so one call finishes it).
      const u = r.pick(users);
      if (!u.id) continue;
      trace.push(`${u.name}.deleteAccount`);
      for (let i = 0; i < 5; i++) {
        const res = await as(t, u.name).mutation(api.users.deleteCurrentUserData, {});
        if (res.done) break;
      }
      u.id = undefined;
      // Their refund requests go with the account (they carry the person's email and reason).
      for (let i = reqs.length - 1; i >= 0; i--) if (reqs[i].owner === u.name) reqs.splice(i, 1);
    }

    const db = await t.run(async (ctx) => ({ users: await ctx.db.query('users').collect(), reqs: await ctx.db.query('refundRequests').collect() }));
    expect(db.reqs.length, `${where}: request rows`).toBe(reqs.length);
    for (const q of reqs) {
      const row = db.reqs.find((x) => x._id === q.id)!;
      expect({ status: row.status, refundedTokens: row.refundedTokens, reason: row.reason, owner: row.tokenIdentifier }, `${where}: request`)
        .toEqual({ status: q.status, refundedTokens: q.tokens, reason: q.reason, owner: token(q.owner) });
      if (row.refundedTokens !== undefined) expect(Number.isInteger(row.refundedTokens) && row.refundedTokens > 0, `${where}: whole positive refund`).toBe(true);
      expect(row.status === 'pending' ? row.resolvedAt === undefined : typeof row.resolvedAt === 'number', `${where}: resolvedAt iff resolved`).toBe(true);
    }
    const pendingKeys = db.reqs.filter((x) => x.status === 'pending').map((x) => `${x.tokenIdentifier}|${x.projectId}`);
    expect(new Set(pendingKeys).size, `${where}: one pending request per user and project`).toBe(pendingKeys.length);
    for (const u of users) {
      if (!u.id) continue;
      const row = db.users.find((x) => x._id === u.id)!;
      const approved = reqs.filter((q) => q.owner === u.name && q.status === 'approved').reduce((n, q) => n + q.tokens!, 0);
      expect(row.credits, `${where}: ${u.name} credits = start + approved refunds`).toBe(u.start + approved);
      expect(u.credits, `${where}: ${u.name} model`).toBe(u.start + approved);
    }
  }
}

const saved = process.env.ADMIN_CLERK_IDS;
beforeEach(() => {
  vi.useFakeTimers();
  process.env.ADMIN_CLERK_IDS = ` other_admin , ${ADMIN} `;
});
afterEach(() => {
  vi.useRealTimers();
  if (saved === undefined) delete process.env.ADMIN_CLERK_IDS;
  else process.env.ADMIN_CLERK_IDS = saved;
});

describe('refunds fuzz', () => {
  test(`random requests and resolutions match the reference model (${RUNS} runs)`, async () => {
    const seed = fuzzSeed();
    for (let run = 0; run < RUNS; run++) await runOnce(seed + run);
  }, 60_000);

  test('with no admin allowlist nobody can list or resolve', async () => {
    process.env.ADMIN_CLERK_IDS = '';
    const t = convexTest(schema, modules);
    await expect(as(t, ADMIN).query(api.refunds.listRecent, {})).rejects.toThrow(/Forbidden/);
    await expect(t.query(api.refunds.listRecent, {})).rejects.toThrow(/Unauthenticated/);
  });
});
