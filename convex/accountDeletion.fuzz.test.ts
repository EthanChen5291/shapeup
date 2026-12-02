/// <reference types="vite/client" />
// @vitest-environment edge-runtime
// Fuzzing account deletion (users.accountDeletionBatch → deleteAccountRows → … →
// deleteCurrentUserData): users with random amounts of sessions, facelift rows and projects
// (sometimes past one batch), deleted step by step while they keep creating rows in another tab,
// other users keep working, an attacker replays the victim's row ids into deleteAccountRows, and
// stale batches are replayed. Checked after every step: nobody else's rows change, nothing of the
// user's is deleted without its files having been handed back first (files-first), every key
// handed back is the user's own, and once the last call says done the user has no users /
// sessions / facelifts / projects rows left and every file their rows ever named was handed back.
//
// Seeded: a failure names its seed; replay with FUZZ_SEED=<seed>, look harder with FUZZ_RUNS=<n>.
// It also lets a build finish on a project between the batch listing and the row delete: the files
// that build named are handed back by the row delete itself (fixed 2026-12-02).

import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { api } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import schema from './schema';
import { fuzzRuns, fuzzSeed, rng, type Rng } from '../test/fuzz';

const modules = import.meta.glob('./**/*.ts');
const RUNS = fuzzRuns(10);
const STEPS = 40;

type T = ReturnType<typeof convexTest>;
const token = (name: string) => `https://clerk.test|${name}`;
const as = (t: T, name: string) => t.withIdentity({ subject: name, tokenIdentifier: token(name), email: `${name}@example.com`, nickname: name });

let fileSeq = 0;
/** Keys named after their owner, so a key handed back to the wrong user is easy to spot. */
const own = (name: string) => ({
  scan: `pictures/${name}/scan${fileSeq++}.png`,
  edit: `edit-images/${name}-${fileSeq++}.png`,
  thumb: `thumbnails/${name}-${fileSeq++}.webp`,
  job: `facelifts/${name}-${fileSeq++}`,
});
const ownedBy = (key: string, name: string) => new RegExp(`^[a-z-]+/${name}(/|-)`).test(key);

async function seed(t: T, r: Rng, name: string, big: boolean) {
  await t.run(async (ctx) => {
    const k = own(name);
    await ctx.db.insert('users', {
      tokenIdentifier: token(name), clerkId: name, email: `${name}@example.com`, credits: r.int(0, 5),
      ...(r.chance(0.6) ? { defaultScan: { lastImageS3Key: k.scan, thumbnailS3Key: k.thumb, splatS3Key: `${k.job}/output.splat`, updatedAt: 1 } } : {}),
    });
    const n = (lo: number, hi: number) => (big && r.chance(0.5) ? r.int(90, 130) : r.int(lo, hi));
    for (let i = n(0, 3); i > 0; i--) await ctx.db.insert('sessions', { userId: token(name), sessionId: `${name}-s${fileSeq++}`, createdAt: 1, scanS3Key: own(name).scan });
    for (let i = n(0, 3); i > 0; i--) { const j = own(name).job; await ctx.db.insert('facelifts', { userId: token(name), jobId: j.slice(10), splatS3Key: `${j}/output.splat` }); }
    for (let i = n(0, 3); i > 0; i--) {
      const f = own(name);
      await ctx.db.insert('projects', {
        tokenIdentifier: token(name), name: `p${i}`, createdAt: 1, updatedAt: 1,
        lastImageS3Key: f.scan, lastEditImageS3Key: f.edit, thumbnailS3Key: f.thumb,
        splatS3Key: `${f.job}/output.splat`, metaS3Key: `${f.job}/meta.json`,
      });
    }
  });
}

async function snapshot(t: T) {
  return t.run(async (ctx) => ({
    users: await ctx.db.query('users').collect(),
    sessions: await ctx.db.query('sessions').collect(),
    facelifts: await ctx.db.query('facelifts').collect(),
    projects: await ctx.db.query('projects').collect(),
  }));
}
type Snap = Awaited<ReturnType<typeof snapshot>>;
const ownerOf = (row: { tokenIdentifier?: string; userId?: string }) => row.tokenIdentifier ?? row.userId;
const rowsOf = (s: Snap, name: string) => [
  ...s.users.filter((x) => x.tokenIdentifier === token(name)),
  ...s.sessions.filter((x) => ownerOf(x) === token(name)),
  ...s.facelifts.filter((x) => ownerOf(x) === token(name)),
  ...s.projects.filter((x) => ownerOf(x) === token(name)),
];
/** The files a row names (as stored; the deletion side may add sibling files of a facelift job). */
function keysOf(row: Doc<'users'> | Doc<'sessions'> | Doc<'facelifts'> | Doc<'projects'>): string[] {
  const r = row as Record<string, unknown>;
  const ds = (r.defaultScan ?? {}) as Record<string, unknown>;
  return [r.scanS3Key, r.lastImageS3Key, r.lastEditImageS3Key, r.thumbnailS3Key, r.splatS3Key, r.metaS3Key, ds.lastImageS3Key, ds.thumbnailS3Key, ds.splatS3Key]
    .filter((k): k is string => typeof k === 'string');
}

type Batch = { sessionIds: Id<'sessions'>[]; faceliftIds: Id<'facelifts'>[]; projectIds: Id<'projects'>[] };

async function runOnce(seedNo: number) {
  const r = rng(seedNo);
  const tag = `FUZZ_SEED=${seedNo}`;
  vi.setSystemTime(Date.UTC(2026, r.int(0, 11), r.int(1, 28)));
  const t = convexTest(schema, modules);
  const names = ['ua', 'ub', 'uc'].slice(0, r.int(2, 3));
  const leaving = r.pick(names);
  for (const n of names) await seed(t, r, n, n === leaving && r.chance(0.4));
  const others = names.filter((n) => n !== leaving);
  const me = as(t, leaving);
  const handedBack = new Set<string>();
  const everNamed = new Set<string>();
  let batch: Batch | null = null;
  const oldBatches: Batch[] = [];
  let done = false;
  const trace: string[] = [];
  let prev = await snapshot(t);
  for (const row of rowsOf(prev, leaving)) keysOf(row).forEach((k) => everNamed.add(k));

  for (let step = 0; step < STEPS && !done; step++) {
    const where = `${tag} step ${step} leaving=${leaving} [${trace.slice(-5).join(' | ')}]`;
    // Whose rows this step may legitimately change.
    let actor = leaving;
    const roll = r.next();
    if (roll < 0.45) {
      // The deletion route's next move.
      if (!batch) {
        const listed = await me.query(api.users.accountDeletionBatch, {});
        listed.s3Keys.forEach((k) => handedBack.add(k));
        trace.push(`list(${listed.sessionIds.length},${listed.faceliftIds.length},${listed.projectIds.length})`);
        batch = { sessionIds: listed.sessionIds, faceliftIds: listed.faceliftIds, projectIds: listed.projectIds };
        if (batch.sessionIds.length + batch.faceliftIds.length + batch.projectIds.length === 0) {
          const res = await me.mutation(api.users.deleteCurrentUserData, {});
          res.s3Keys.forEach((k) => handedBack.add(k));
          trace.push(`final(${res.done})`);
          done = res.done;
          batch = null;
        }
      } else {
        trace.push('deleteRows');
        // (What it hands back, files its rows named after the batch was listed, the route deletes too.)
        (await me.mutation(api.users.deleteAccountRows, batch))?.s3Keys.forEach((k) => handedBack.add(k));
        oldBatches.push(batch);
        batch = null;
      }
    } else if (roll < 0.6) {
      // The user, in another tab, makes more rows mid-deletion.
      const f = own(leaving);
      if (r.chance(0.5)) {
        trace.push('newSession');
        await me.mutation(api.sessions.create, { sessionId: `late-${fileSeq++}`, scanS3Key: f.scan });
      } else {
        trace.push('newProject');
        await me.mutation(api.projects.create, { name: 'late' }).catch(() => {}); // the 5-project cap may refuse
      }
    } else if (roll < 0.68 && batch?.projectIds.length) {
      // A build lands on a listed project before its row is deleted.
      const pid = r.pick(batch.projectIds);
      const j = own(leaving).job;
      trace.push(`buildLands(${j})`);
      // (As the route does it: the job's facelift row first (recordResult), then the project. A later
      // build on the same project replaces its key; the earlier head is still named by its own row.)
      await t.run(async (ctx) => {
        if (!(await ctx.db.get(pid))) return;
        await ctx.db.insert('facelifts', { userId: token(leaving), jobId: j.replace(/^facelifts\//, ''), splatS3Key: `${j}/output.splat` });
        await ctx.db.patch(pid, { splatS3Key: `${j}/output.splat` });
      });
    } else if (roll < 0.8) {
      // Someone else replays ids into deleteAccountRows (this user's, or their own leftovers).
      actor = r.pick(others);
      const ids = r.pick([batch, ...oldBatches].filter((b): b is Batch => b !== null)) ?? { sessionIds: [], faceliftIds: [], projectIds: [] };
      trace.push(`${actor}.deleteRows(stolen)`);
      await as(t, actor).mutation(api.users.deleteAccountRows, ids);
      actor = '-';
    } else if (roll < 0.9) {
      // Other users keep working.
      actor = r.pick(others);
      trace.push(`${actor}.work`);
      await as(t, actor).mutation(api.sessions.create, { sessionId: `o-${fileSeq++}`, scanS3Key: own(actor).scan });
    } else {
      // A stale batch is replayed by the user (a retried request): a no-op for rows already gone.
      if (!oldBatches.length) continue;
      trace.push('replayOld');
      (await me.mutation(api.users.deleteAccountRows, r.pick(oldBatches)))?.s3Keys.forEach((k) => handedBack.add(k));
    }

    const now = await snapshot(t);
    for (const row of rowsOf(now, leaving)) keysOf(row).forEach((k) => everNamed.add(k));
    for (const n of names) {
      if (n === actor) continue;
      expect(JSON.stringify(rowsOf(now, n)), `${where}: ${n}'s rows changed`).toBe(JSON.stringify(rowsOf(prev, n)));
    }
    for (const k of handedBack) expect(ownedBy(k, leaving), `${where}: handed back ${k}, not ${leaving}'s`).toBe(true);
    // Files first: a row of the user's that disappeared must have had its files handed back already.
    const stillThere = new Set(rowsOf(now, leaving).map((x) => x._id));
    for (const gone of rowsOf(prev, leaving).filter((x) => !stillThere.has(x._id))) {
      for (const k of keysOf(gone)) expect(handedBack.has(k), `${where}: row ${gone._id} deleted before its file ${k} was handed back`).toBe(true);
    }
    prev = now;
  }
  // Finish the protocol if the step budget ran out, the way the route loops.
  for (let i = 0; !done && i < 50; i++) {
    const listed = await me.query(api.users.accountDeletionBatch, {});
    listed.s3Keys.forEach((k) => handedBack.add(k));
    if (listed.sessionIds.length + listed.faceliftIds.length + listed.projectIds.length) {
      (await me.mutation(api.users.deleteAccountRows, { sessionIds: listed.sessionIds, faceliftIds: listed.faceliftIds, projectIds: listed.projectIds }))?.s3Keys.forEach((k) => handedBack.add(k));
    } else {
      const res = await me.mutation(api.users.deleteCurrentUserData, {});
      res.s3Keys.forEach((k) => handedBack.add(k));
      done = res.done;
    }
  }
  const end = await snapshot(t);
  expect(done, `${tag}: deletion finished`).toBe(true);
  expect(rowsOf(end, leaving), `${tag}: ${leaving} left rows behind`).toEqual([]);
  for (const k of everNamed) expect(handedBack.has(k), `${tag}: ${k} was never handed back for deletion [${trace.join(' | ')}]`).toBe(true);
  for (const k of handedBack) expect(ownedBy(k, leaving), `${tag}: handed back ${k}, not ${leaving}'s`).toBe(true);
  await expect(me.mutation(api.users.deleteCurrentUserData, {}), tag).rejects.toThrow(/User not found/);
  expect(await me.query(api.users.accountDeletionBatch, {}), tag).toEqual({ s3Keys: [], sessionIds: [], faceliftIds: [], projectIds: [] });
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('account deletion fuzz', () => {
  test(`random deletions interleaved with other activity are complete, files-first and contained (${RUNS} runs)`, async () => {
    const s = fuzzSeed();
    for (let run = 0; run < RUNS; run++) await runOnce(s + run);
  }, 60_000);

  test('deleteAccountRows refuses oversized batches and unauthenticated callers, changing nothing', async () => {
    const t = convexTest(schema, modules);
    await seed(t, rng(1), 'ua', false);
    const id = await as(t, 'ua').mutation(api.sessions.create, { sessionId: 'one' });
    const before = await snapshot(t);
    await expect(as(t, 'ua').mutation(api.users.deleteAccountRows, { sessionIds: Array(301).fill(id), faceliftIds: [], projectIds: [] })).rejects.toThrow(/Too many rows/);
    await expect(t.mutation(api.users.deleteAccountRows, { sessionIds: [], faceliftIds: [], projectIds: [] })).rejects.toThrow(/Unauthenticated/);
    expect(await snapshot(t)).toEqual(before);
  });
});

// Bugs this fuzzer found, fixed 2026-12-02 and kept as tests.
describe('account deletion: bugs fuzzing found (fixed)', () => {
  test('deleting the account deletes the records tied to the person, and leaves everyone else\'s', async () => {
    const t = convexTest(schema, modules);
    const ids: Record<string, Id<'users'>> = {};
    for (const who of ['ua', 'ub']) ids[who] = await as(t, who).mutation(api.users.getOrCreate, {});
    await t.run(async (ctx) => {
      for (const who of ['ua', 'ub']) {
        await ctx.db.insert('refundRequests', { tokenIdentifier: token(who), email: `${who}@example.com`, reason: 'it was wrong', status: 'pending', createdAt: 1 });
        await ctx.db.insert('feedback', { tokenIdentifier: token(who), rating: 4, comment: 'hi', email: `${who}@example.com`, createdAt: 1 });
        await ctx.db.insert('redeemRedemptions', { userId: ids[who], code: 'X', tokens: 1, redeemedAt: 1 });
        await ctx.db.insert('creditHolds', { userId: ids[who], jobId: `${who}-j`, path: 'paid', status: 'committed', createdAt: 1 });
      }
      await ctx.db.insert('referrals', { referrerUserId: ids.ua, referredUserId: ids.ub, referrerCode: 'UA', status: 'rewarded', createdAt: 1 });
      await ctx.db.insert('referrals', { referrerUserId: ids.ub, referredUserId: ids.ua, referrerCode: 'UB', status: 'pending', createdAt: 1 });
    });
    const res = await as(t, 'ua').mutation(api.users.deleteCurrentUserData, {});
    expect(res.done).toBe(true);
    const left = await t.run(async (ctx) => ({
      refunds: (await ctx.db.query('refundRequests').collect()).map((r) => r.tokenIdentifier),
      feedback: (await ctx.db.query('feedback').collect()).map((r) => r.tokenIdentifier),
      redemptions: (await ctx.db.query('redeemRedemptions').collect()).map((r) => r.userId),
      holds: (await ctx.db.query('creditHolds').collect()).map((r) => r.userId),
      referrals: (await ctx.db.query('referrals').collect()).length,
    }));
    expect(left).toEqual({ refunds: [token('ub')], feedback: [token('ub')], redemptions: [ids.ub], holds: [ids.ub], referrals: 0 });
  });

  test('a build that lands between the batch listing and the row delete still has its file handed back', async () => {
    const t = convexTest(schema, modules);
    await seed(t, rng(2), 'ua', false);
    const me = as(t, 'ua');
    const pid = await me.mutation(api.projects.create, { name: 'p' });
    await me.mutation(api.projects.startBuild, { projectId: pid, jobId: 'ua-late' });
    const listed = await me.query(api.users.accountDeletionBatch, {});
    // The worker reports back while the route is deleting the listed files from S3.
    await me.mutation(api.projects.completeBuild, { projectId: pid, jobId: 'ua-late', splatS3Key: 'facelifts/ua-late/output.splat' });
    const handed = new Set(listed.s3Keys);
    (await me.mutation(api.users.deleteAccountRows, { sessionIds: listed.sessionIds, faceliftIds: listed.faceliftIds, projectIds: listed.projectIds, s3Keys: listed.s3Keys })).s3Keys.forEach((k) => handed.add(k));
    for (let i = 0; i < 10; i++) {
      const res = await me.mutation(api.users.deleteCurrentUserData, {});
      res.s3Keys.forEach((k) => handed.add(k));
      if (res.done) break;
    }
    expect(handed.has('facelifts/ua-late/output.splat')).toBe(true);
  });

  test("pointing your default scan at another user's facelift job is refused, and deletion never hands back their files", async () => {
    const t = convexTest(schema, modules);
    await seed(t, rng(3), 'victim', false);
    await t.run(async (ctx) => ctx.db.insert('facelifts', { userId: token('victim'), jobId: 'victim-job', splatS3Key: 'facelifts/victim-job/output.splat' }));
    const mallory = as(t, 'mallory');
    await mallory.mutation(api.users.getOrCreate, {});
    // Public mutations that take any key (completeBuild on an own project does the same).
    await expect(mallory.mutation(api.users.setDefaultScan, { splatS3Key: 'facelifts/victim-job/output.splat' })).rejects.toThrow(/another user/);
    // (Rows written before that check existed: deletion still leaves their files alone.)
    await t.run(async (ctx) => { const u = (await ctx.db.query('users').collect()).find((x) => x.tokenIdentifier === token('mallory'))!; await ctx.db.patch(u._id, { defaultScan: { splatS3Key: 'facelifts/victim-job/output.splat', updatedAt: 0 } }); });
    expect(await mallory.query(api.users.ownsSplatKey, { key: 'facelifts/victim-job/output.splat' })).toBe(false);
    const res = await mallory.mutation(api.users.deleteCurrentUserData, {});
    expect(res.s3Keys.filter((k) => k.startsWith('facelifts/victim-job/'))).toEqual([]);
  });
});
