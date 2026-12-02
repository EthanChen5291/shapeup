/// <reference types="vite/client" />
// @vitest-environment edge-runtime
// Fuzzing the S3 deletion outbox: builds and edit builds started, superseded, finished, failed
// and reaped on several projects while the clock moves, interleaved with drain rounds that take
// dueRows and report each row deleted or failed (as s3Drain does). Checked after every step:
// the outbox holds exactly the files of abandoned jobs that have not been drained, each key at
// most once, with the right reason and a notBefore 20 minutes after it was queued; dueRows returns
// exactly the rows that are due and not exhausted; attempts only move by recordFailure; and no
// queued key is a file a project still points at (the drain deletes blindly).
//
// Seeded: a failure names its seed; replay with FUZZ_SEED=<seed>, look harder with FUZZ_RUNS=<n>.

import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { MAX_ATTEMPTS } from './pendingDeletions';
import { BUILD_STALE_AFTER_MS } from './projects';
import schema from './schema';
import { fuzzRuns, fuzzSeed, rng } from '../test/fuzz';

const modules = import.meta.glob('./**/*.ts');
const RUNS = fuzzRuns(12);
const STEPS = 45;
const DELAY = 20 * 60 * 1000;
const FILES = ['output.splat', 'output.ply', 'meta.json'];

type T = ReturnType<typeof convexTest>;
type Reason = 'superseded_build' | 'superseded_edit' | 'stale_build' | 'stale_edit';
type Slot = { jobId?: string; status?: 'building' | 'ready' | 'failed'; startedAt?: number };
type MProject = { id: Id<'projects'>; owner: string; build: Slot; edit: Slot };
type MRow = { s3Key: string; jobId: string; reason: Reason; notBefore: number; attempts: number };

const as = (t: T, name: string) => t.withIdentity({ subject: name, tokenIdentifier: `https://clerk.test|${name}`, email: `${name}@example.com` });

async function runOnce(seed: number) {
  const r = rng(seed);
  const tag = `FUZZ_SEED=${seed}`;
  vi.setSystemTime(Date.UTC(2026, r.int(0, 11), r.int(1, 28), r.int(0, 23)));
  const t = convexTest(schema, modules);
  const projects: MProject[] = [];
  for (const name of ['d1', 'd2'].slice(0, r.int(1, 2))) {
    await as(t, name).mutation(api.users.getOrCreate, {});
    for (let i = r.int(1, 2); i > 0; i--) projects.push({ id: await as(t, name).mutation(api.projects.create, { name: `p${i}` }), owner: name, build: {}, edit: {} });
  }
  // Rows ever queued, by key (the model of the table: rows drained are removed).
  const outbox = new Map<string, MRow>();
  const enqueue = (jobId: string, reason: Reason) => {
    for (const f of FILES) {
      const s3Key = `facelifts/${jobId}/${f}`;
      if (!outbox.has(s3Key)) outbox.set(s3Key, { s3Key, jobId, reason, notBefore: Date.now() + DELAY, attempts: 0 });
    }
  };
  let seq = 0;
  const trace: string[] = [];

  for (let step = 0; step < STEPS; step++) {
    const where = `${tag} step ${step} [${trace.slice(-5).join(' | ')}]`;
    const p = r.pick(projects);
    const me = as(t, p.owner);
    const edit = r.chance(0.5);
    const slot = edit ? p.edit : p.build;
    const roll = r.next();
    if (roll < 0.3) {
      const jobId = `job${seq++}`;
      trace.push(`start${edit ? 'Edit' : ''}(${jobId})`);
      await me.mutation(edit ? api.projects.startEditBuild : api.projects.startBuild, { projectId: p.id, jobId });
      if (slot.status === 'building' && slot.jobId) enqueue(slot.jobId, edit ? 'superseded_edit' : 'superseded_build');
      Object.assign(slot, { jobId, status: 'building', startedAt: Date.now() });
    } else if (roll < 0.45) {
      if (slot.status !== 'building' || !slot.jobId) continue;
      const ok = r.chance(0.6);
      const jobId = slot.jobId;
      trace.push(`${ok ? 'complete' : 'fail'}${edit ? 'Edit' : ''}(${jobId})`);
      const keys = { splatS3Key: `facelifts/${jobId}/output.splat`, metaS3Key: `facelifts/${jobId}/meta.json` };
      if (edit) {
        if (ok) await me.mutation(api.projects.completeEditBuild, { projectId: p.id, jobId, ...keys });
        else await me.mutation(api.projects.failEditBuild, { projectId: p.id, jobId, error: 'x' });
      } else if (ok) await me.mutation(api.projects.completeBuild, { projectId: p.id, jobId, ...keys });
      else await me.mutation(api.projects.failBuild, { projectId: p.id, jobId, error: 'x' });
      slot.status = ok ? 'ready' : 'failed';
    } else if (roll < 0.6) {
      const jump = r.pick([r.int(1, 9) * 60_000, BUILD_STALE_AFTER_MS + r.int(1, 300_000), DELAY + r.int(0, 600_000), r.int(1, 3) * 3_600_000]);
      vi.setSystemTime(Date.now() + jump);
      trace.push(`+${Math.round(jump / 60_000)}min`);
    } else if (roll < 0.7) {
      trace.push('reap');
      const cutoff = Date.now() - BUILD_STALE_AFTER_MS;
      await t.mutation(internal.projects.reapStaleBuilds, {});
      for (const q of projects) {
        for (const [s, reason] of [[q.build, 'stale_build'], [q.edit, 'stale_edit']] as const) {
          if (s.status === 'building' && s.startedAt! < cutoff) {
            s.status = 'failed';
            if (s.jobId) enqueue(s.jobId, reason);
          }
        }
      }
    } else {
      // A drain round: S3 deletes some keys and errors on others.
      const due = await t.query(internal.pendingDeletions.dueRows, {});
      const wantDue = [...outbox.values()].filter((x) => x.notBefore <= Date.now() && x.attempts < MAX_ATTEMPTS).map((x) => x.s3Key).sort();
      expect(due.map((x) => x.s3Key).sort(), `${where}: dueRows`).toEqual(wantDue);
      const deleted = due.filter(() => r.chance(0.6));
      const failed = due.filter((x) => !deleted.includes(x));
      trace.push(`drain(-${deleted.length}, !${failed.length})`);
      if (deleted.length) await t.mutation(internal.pendingDeletions.markDeleted, { ids: deleted.map((x) => x._id) });
      for (const x of deleted) outbox.delete(x.s3Key);
      for (const x of failed) {
        await t.mutation(internal.pendingDeletions.recordFailure, { id: x._id, lastError: r.pick(['AccessDenied', '', 'ü'.repeat(300)]) });
        outbox.get(x.s3Key)!.attempts += 1;
      }
      // A failure reported for a row another round already drained is a no-op.
      if (deleted.length) await t.mutation(internal.pendingDeletions.recordFailure, { id: deleted[0]._id, lastError: 'late' });
    }

    const db = await t.run(async (ctx) => ({ rows: await ctx.db.query('pendingDeletions').collect(), projects: await ctx.db.query('projects').collect() }));
    expect(new Set(db.rows.map((x) => x.s3Key)).size, `${where}: each key queued once`).toBe(db.rows.length);
    expect(db.rows.map(({ s3Key, jobId, reason, notBefore, attempts }) => ({ s3Key, jobId, reason, notBefore, attempts })).sort((a, b) => a.s3Key.localeCompare(b.s3Key)), `${where}: outbox`)
      .toEqual([...outbox.values()].sort((a, b) => a.s3Key.localeCompare(b.s3Key)));
    for (const x of db.rows) expect(x.notBefore - x.createdAt, `${where}: ${x.s3Key} delay`).toBe(DELAY);
    const live = new Set(db.projects.flatMap((q) => [q.splatS3Key, q.metaS3Key, q.tryOnBaseSplatS3Key, q.tryOnBaseMetaS3Key]).filter(Boolean));
    for (const x of db.rows) expect(live.has(x.s3Key), `${where}: queued ${x.s3Key} is still a project's file`).toBe(false);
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

describe('pendingDeletions fuzz', () => {
  test(`random builds, reaps and drain rounds keep the outbox exact and safe (${RUNS} runs)`, async () => {
    const seed = fuzzSeed();
    for (let run = 0; run < RUNS; run++) await runOnce(seed + run);
  }, 60_000);

  test('markDeleted with a row that is already gone fails as a whole (the round retries; S3 deletes are idempotent)', async () => {
    vi.setSystemTime(Date.UTC(2026, 2, 3));
    const t = convexTest(schema, modules);
    const ids = await t.run(async (ctx) => Promise.all(['a', 'b'].map((k) => ctx.db.insert('pendingDeletions', { s3Key: `facelifts/${k}/output.splat`, jobId: k, reason: 'stale_build', notBefore: 0, createdAt: 0, attempts: 0 }))));
    await t.mutation(internal.pendingDeletions.markDeleted, { ids: [ids[0]] });
    const second = await t.mutation(internal.pendingDeletions.markDeleted, { ids: [ids[0], ids[1]] }).then(() => 'ok', () => 'threw');
    const left = await t.run(async (ctx) => (await ctx.db.query('pendingDeletions').collect()).map((x) => x.jobId));
    // Either outcome is safe as long as it is all-or-nothing: never a half-applied batch.
    expect(left, `markDeleted ${second}`).toEqual(second === 'ok' ? [] : ['b']);
  });
});

// Pinned bugs found by this fuzzer. Each `test.fails` passes while the bug is there; when the
// source is fixed it turns red, and should then become a plain `test`.
describe('pendingDeletions: known bugs (fuzz findings)', () => {
  test.fails('500 exhausted rows due first hide every live row from dueRows (take(500) runs before the attempts filter)', async () => {
    vi.setSystemTime(Date.UTC(2026, 2, 3));
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      for (let i = 0; i < 500; i++) {
        await ctx.db.insert('pendingDeletions', { s3Key: `facelifts/dead${i}/output.splat`, jobId: `dead${i}`, reason: 'stale_build', notBefore: i, createdAt: 0, attempts: MAX_ATTEMPTS });
      }
      await ctx.db.insert('pendingDeletions', { s3Key: 'facelifts/live/output.splat', jobId: 'live', reason: 'stale_build', notBefore: 1000, createdAt: 0, attempts: 0 });
    });
    const due = await t.query(internal.pendingDeletions.dueRows, {});
    expect(due.map((x) => x.jobId)).toEqual(['live']);
  });
});
