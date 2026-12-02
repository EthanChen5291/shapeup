/// <reference types="vite/client" />
// @vitest-environment edge-runtime
// Fuzzing the generation money path: random interleavings of consumeGeneration (the charge +
// hold), the async build lifecycle (startBuild / completeBuild / failBuild, the edit-build
// twins, markEditImageReady), the sync-path settle (creditHolds.commit / release), the stale
// reaper and the clock (minutes, the reaper cutoff, whole months), across several users who
// also poke at each other's projects and jobs. After every step the database must equal a
// small reference model, and some model-free invariants must hold (no negative balances, a
// hold leaves "held" exactly once, the balance is explained by the hold rows, a user's state
// only changes through that user's own calls).
//
// Seeded: a failure names its seed; replay it with FUZZ_SEED=<seed>, look harder with
// FUZZ_RUNS=<n> (test/fuzz.ts). The bugs it found (fixed 2026-12-02) are tests at the bottom.

import { convexTest } from 'convex-test';
import { ConvexError } from 'convex/values';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { FREE_GEN_MONTHLY_CAP, currentMonthKey } from './lib/freeGen';
import { BUILD_STALE_AFTER_MS } from './projects';
import schema from './schema';
import { fuzzRuns, fuzzSeed, rng } from '../test/fuzz';

const modules = import.meta.glob('./**/*.ts');
const RUNS = fuzzRuns(12);
const STEPS = 45;

type T = ReturnType<typeof convexTest>;
const tokenOf = (name: string) => `https://clerk.test|${name}`;
const as = (t: T, name: string) =>
  t.withIdentity({ subject: name, tokenIdentifier: tokenOf(name), email: `${name}@example.com`, nickname: name });

type Path = 'paid' | 'free';
type Status = 'held' | 'committed' | 'released';
type Reason = 'completed' | 'failed' | 'superseded' | 'stale';
type MUser = { name: string; id: Id<'users'>; credits: number; monthKey?: string; used: number };
type MHold = { jobId: string; owner: string; path: Path; status: Status; reason?: Reason; createdAt: number };
type BuildState = { jobId?: string; status?: 'building' | 'ready' | 'failed'; startedAt?: number; stage?: 'editing' | 'building' };
type MProject = { id: Id<'projects'>; owner: string; build: BuildState; edit: BuildState; started: string[]; editStarted: string[] };
type Job = { jobId: string; owner: string; use: 'unused' | 'sync' | 'build' | 'edit' };

/** What the code under test is supposed to do, step by step. */
class Model {
  users = new Map<string, MUser>();
  holds = new Map<string, MHold>();
  projects: MProject[] = [];
  jobs: Job[] = [];

  settle(jobId: string, outcome: 'committed' | 'released', reason: Reason) {
    const hold = this.holds.get(jobId);
    if (!hold || hold.status !== 'held') return false;
    if (outcome === 'released') {
      const u = this.users.get(hold.owner)!;
      if (hold.path === 'paid') u.credits += 1;
      else {
        // Only back into the month it was taken from, and only while that is still the current month.
        const sameMonth = currentMonthKey(hold.createdAt) === currentMonthKey();
        if (u.monthKey === currentMonthKey() && u.used > 0 && sameMonth) u.used -= 1;
      }
    }
    hold.status = outcome;
    hold.reason = reason;
    return true;
  }
}

async function snapshot(t: T) {
  return t.run(async (ctx) => ({
    users: await ctx.db.query('users').collect(),
    holds: await ctx.db.query('creditHolds').collect(),
    projects: await ctx.db.query('projects').collect(),
  }));
}
type Snap = Awaited<ReturnType<typeof snapshot>>;

function checkAgainstModel(m: Model, s: Snap, where: string) {
  for (const u of m.users.values()) {
    const row = s.users.find((r) => r._id === u.id)!;
    expect(row.credits, `${where}: ${u.name} credits`).toBe(u.credits);
    expect(row.credits, `${where}: ${u.name} credits never negative`).toBeGreaterThanOrEqual(0);
    const used = row.freeGenMonthKey === currentMonthKey() ? (row.freeGenUsedInMonth ?? 0) : 0;
    const mUsed = u.monthKey === currentMonthKey() ? u.used : 0;
    expect(used, `${where}: ${u.name} free used this month`).toBe(mUsed);
    expect(used, `${where}: ${u.name} free used within cap`).toBeLessThanOrEqual(FREE_GEN_MONTHLY_CAP);
    expect(used, `${where}: ${u.name} free used never negative`).toBeGreaterThanOrEqual(0);
  }
  expect(s.holds.length, `${where}: hold count`).toBe(m.holds.size);
  for (const row of s.holds) {
    const h = m.holds.get(row.jobId);
    expect(h, `${where}: unexpected hold ${row.jobId}`).toBeDefined();
    expect(row.userId, `${where}: hold ${row.jobId} owner`).toBe(m.users.get(h!.owner)!.id);
    expect({ path: row.path, status: row.status, reason: row.settleReason }, `${where}: hold ${row.jobId}`)
      .toEqual({ path: h!.path, status: h!.status, reason: h!.reason });
    expect(row.status === 'held' ? row.settledAt === undefined : typeof row.settledAt === 'number',
      `${where}: hold ${row.jobId} settledAt iff settled`).toBe(true);
  }
  for (const p of m.projects) {
    const row = s.projects.find((r) => r._id === p.id)!;
    expect({ jobId: row.buildJobId, status: row.buildStatus }, `${where}: project build`).toEqual({ jobId: p.build.jobId, status: p.build.status });
    expect({ jobId: row.editBuildJobId, status: row.editBuildStatus, stage: row.editBuildStage }, `${where}: project edit`)
      .toEqual({ jobId: p.edit.jobId, status: p.edit.status, stage: p.edit.stage });
  }
}

/** Model-free: every credit a user is missing is a paid hold that was not given back. */
function checkConservation(m: Model, s: Snap, initial: Map<string, number>, unheldPaid: Map<string, number>, where: string) {
  for (const u of m.users.values()) {
    const row = s.users.find((r) => r._id === u.id)!;
    const spent = s.holds.filter((h) => h.userId === u.id && h.path === 'paid' && h.status !== 'released').length;
    expect(row.credits, `${where}: ${u.name} balance = start - kept paid holds - unheld charges`)
      .toBe(initial.get(u.name)! - spent - (unheldPaid.get(u.name) ?? 0));
  }
}

function checkMonotone(prev: Snap | null, s: Snap, where: string) {
  if (!prev) return;
  for (const before of prev.holds) {
    if (before.status === 'held') continue;
    const after = s.holds.find((h) => h._id === before._id)!;
    expect({ status: after.status, settledAt: after.settledAt }, `${where}: settled hold ${before.jobId} moved again`)
      .toEqual({ status: before.status, settledAt: before.settledAt });
  }
}

/** A user's row, holds and projects: what another user's call must never touch. */
const ownedState = (s: Snap, m: Model, name: string) => {
  const u = m.users.get(name)!;
  return JSON.stringify({
    user: s.users.find((r) => r._id === u.id),
    holds: s.holds.filter((h) => h.userId === u.id),
    projects: s.projects.filter((p) => p.tokenIdentifier === tokenOf(name)),
  });
};

const isConvexError = (e: unknown) => e instanceof ConvexError || (typeof e === 'object' && e !== null && 'data' in e);

async function runOnce(seed: number) {
  const r = rng(seed);
  const tag = `FUZZ_SEED=${seed}`;
  vi.setSystemTime(Date.UTC(2026, r.int(0, 11), r.int(1, 28), r.int(0, 23), r.int(0, 59)));
  const t = convexTest(schema, modules);
  const m = new Model();
  const names = ['alice', 'bob', 'carol'].slice(0, r.int(2, 3));
  const initial = new Map<string, number>();
  const unheldPaid = new Map<string, number>();
  for (const name of names) {
    const id = await as(t, name).mutation(api.users.getOrCreate, {});
    const credits = r.pick([0, 0, 1, 2, 5]);
    await t.run(async (ctx) => ctx.db.patch(id, { credits }));
    m.users.set(name, { name, id, credits, used: 0 });
    initial.set(name, credits);
    for (let i = r.int(1, 2); i > 0; i--) {
      const pid = await as(t, name).mutation(api.projects.create, { name: `p${i}` });
      m.projects.push({ id: pid, owner: name, build: {}, edit: {}, started: [], editStarted: [] });
    }
  }
  let jobSeq = 0;
  let ipSeq = 0;
  const trace: string[] = [];
  let prev: Snap | null = null;

  const ownProject = (name: string) => r.pick(m.projects.filter((p) => p.owner === name));
  const jobsOf = (name: string, use?: Job['use']) => m.jobs.filter((j) => j.owner === name && (!use || j.use === use));

  for (let step = 0; step < STEPS; step++) {
    const me = r.pick(names);
    const other = r.pick(names.filter((n) => n !== me));
    const caller = as(t, me);
    const before = await snapshot(t);
    const where = () => `${tag} step ${step} [${trace.slice(-6).join(' | ')}]`;
    // Which users' state this step may change (everything else must stay byte-identical).
    let mayChange: string[] = [me];
    const roll = r.next();

    if (roll < 0.22) {
      // Charge a generation (fresh job id; sometimes none, like an old route).
      const jobId = r.chance(0.9) ? `job${jobSeq++}` : undefined;
      const u = m.users.get(me)!;
      trace.push(`${me}.consume(${jobId ?? '-'})`);
      const res = await caller.mutation(api.freeGen.consumeGeneration, { ipHash: `ip${ipSeq++}`, jobId }).catch((e: unknown) => e);
      if (u.credits > 0) {
        expect(res, where()).toMatchObject({ path: 'paid', creditsRemaining: u.credits - 1 });
        u.credits -= 1;
        if (jobId) m.holds.set(jobId, { jobId, owner: me, path: 'paid', status: 'held', createdAt: Date.now() });
        else unheldPaid.set(me, (unheldPaid.get(me) ?? 0) + 1);
      } else {
        const used = u.monthKey === currentMonthKey() ? u.used : 0;
        if (used < FREE_GEN_MONTHLY_CAP) {
          expect(res, where()).toMatchObject({ path: 'free' });
          u.monthKey = currentMonthKey();
          u.used = used + 1;
          if (jobId) m.holds.set(jobId, { jobId, owner: me, path: 'free', status: 'held', createdAt: Date.now() });
        } else {
          expect(isConvexError(res), `${where()}: out of credits must be a ConvexError, got ${String(res)}`).toBe(true);
          expect((res as ConvexError<{ code: string }>).data.code, where()).toBe('out_of_credits');
          continue;
        }
      }
      if (jobId) m.jobs.push({ jobId, owner: me, use: 'unused' });
    } else if (roll < 0.36) {
      // Start a build or an edit build with one of my unused jobs (or a job with no hold).
      const job = r.chance(0.85) ? jobsOf(me, 'unused')[0] : undefined;
      const jobId = job?.jobId ?? `nohold${jobSeq++}`;
      const p = ownProject(me);
      const edit = r.chance(0.5);
      const stage = edit && r.chance(0.5) ? ('editing' as const) : undefined;
      trace.push(`${me}.start${edit ? 'Edit' : ''}Build(${jobId}${stage ? ',editing' : ''})`);
      const ref = edit ? api.projects.startEditBuild : api.projects.startBuild;
      const res = await caller.mutation(ref, { projectId: p.id, jobId, ...(stage ? { stage } : {}) });
      const b = edit ? p.edit : p.build;
      const superseded = b.status === 'building' && b.jobId && b.jobId !== jobId ? b.jobId : undefined;
      if (superseded) m.settle(superseded, 'released', 'superseded');
      expect(res, where()).toEqual({ applied: true, ...(superseded ? { supersededJobId: superseded } : {}) });
      Object.assign(b, { jobId, status: 'building', startedAt: Date.now(), ...(edit ? { stage } : {}) });
      (edit ? p.editStarted : p.started).push(jobId);
      if (job) job.use = edit ? 'edit' : 'build';
    } else if (roll < 0.56) {
      // A build reports back: the current job, or a late/retried one from earlier on this project.
      const p = ownProject(me);
      const edit = r.chance(0.5);
      const started = edit ? p.editStarted : p.started;
      if (started.length === 0) continue;
      const jobId = r.chance(0.6) ? started[started.length - 1] : r.pick(started);
      const b = edit ? p.edit : p.build;
      const kind = r.pick(['complete', 'fail', 'complete', 'fail', 'markImage'] as const);
      trace.push(`${me}.${kind}${edit ? 'Edit' : ''}(${jobId})`);
      let res: unknown;
      if (kind === 'markImage') {
        if (!edit) continue;
        res = await caller.mutation(api.projects.markEditImageReady, { projectId: p.id, jobId, lastEditImageS3Key: `edit-images/${jobId}.png` });
        const ok = b.jobId === jobId && b.status === 'building';
        expect(res, where()).toEqual({ applied: ok });
        if (ok) b.stage = 'building';
      } else {
        const complete = kind === 'complete';
        const args = { projectId: p.id, jobId };
        res = edit
          ? complete
            ? await caller.mutation(api.projects.completeEditBuild, { ...args, splatS3Key: `facelifts/${jobId}/output.splat` })
            : await caller.mutation(api.projects.failEditBuild, { ...args, error: 'busy' })
          : complete
            ? await caller.mutation(api.projects.completeBuild, { ...args, splatS3Key: `facelifts/${jobId}/output.splat` })
            : await caller.mutation(api.projects.failBuild, { ...args, error: 'busy' });
        // Only a build still running can finish: a report for one already finished, failed or
        // reaped (a retry, or a hand-made client call) changes nothing.
        const ok = b.jobId === jobId && b.status === 'building';
        expect(res, where()).toEqual({ applied: ok });
        if (ok) {
          b.status = complete ? 'ready' : 'failed';
          m.settle(jobId, complete ? 'committed' : 'released', complete ? 'completed' : 'failed');
        }
      }
    } else if (roll < 0.66) {
      // Sync path: settle one of my jobs that never went to a project; retries included.
      const pool = jobsOf(me).filter((j) => j.use === 'unused' || j.use === 'sync');
      if (pool.length === 0) continue;
      const job = r.pick(pool);
      job.use = 'sync';
      const commit = r.chance(0.5);
      trace.push(`${me}.${commit ? 'commit' : 'release'}(${job.jobId})`);
      const res = await caller.mutation(commit ? api.creditHolds.commit : api.creditHolds.release, { jobId: job.jobId });
      expect(res, where()).toEqual({ applied: m.settle(job.jobId, commit ? 'committed' : 'released', commit ? 'completed' : 'failed') });
    } else if (roll < 0.78) {
      // Someone else's turn to try: settle my jobs, or drive my project. Nothing of mine may move.
      const victim = me;
      const attacker = as(t, other);
      const p = ownProject(victim);
      const jobs = jobsOf(victim);
      const job = jobs.length ? r.pick(jobs).jobId : `job${jobSeq}`;
      const move = r.pick(['commit', 'release', 'start', 'complete', 'fail', 'startEdit', 'completeEdit', 'failEdit', 'markImage', 'get'] as const);
      trace.push(`${other}->${victim}.${move}(${job})`);
      mayChange = [other];
      if (move === 'commit' || move === 'release') {
        expect(await attacker.mutation(move === 'commit' ? api.creditHolds.commit : api.creditHolds.release, { jobId: job }), where()).toEqual({ applied: false });
      } else if (move === 'get') {
        expect(await attacker.query(api.projects.get, { projectId: p.id }), where()).toBeNull();
      } else {
        const args = { projectId: p.id, jobId: p.build.jobId ?? p.edit.jobId ?? job };
        const call = {
          start: () => attacker.mutation(api.projects.startBuild, args),
          startEdit: () => attacker.mutation(api.projects.startEditBuild, args),
          complete: () => attacker.mutation(api.projects.completeBuild, { ...args, splatS3Key: 'facelifts/x/output.splat' }),
          completeEdit: () => attacker.mutation(api.projects.completeEditBuild, { ...args, splatS3Key: 'facelifts/x/output.splat' }),
          fail: () => attacker.mutation(api.projects.failBuild, { ...args, error: 'x' }),
          failEdit: () => attacker.mutation(api.projects.failEditBuild, { ...args, error: 'x' }),
          markImage: () => attacker.mutation(api.projects.markEditImageReady, { ...args, lastEditImageS3Key: 'edit-images/x.png' }),
        }[move];
        await expect(call(), where()).rejects.toThrow(/Not found/);
      }
    } else if (roll < 0.83) {
      // Hand-made client calls the routes never make: releasing a hold its build is still running.
      // Refused: only the build itself settles it (completeBuild commits, failBuild releases).
      const p = ownProject(me);
      const b = r.chance(0.5) ? p.build : p.edit;
      if (b.status === 'building' && b.jobId) {
        trace.push(`${me}.release(${b.jobId}) mid-build`);
        expect(await caller.mutation(api.creditHolds.release, { jobId: b.jobId }), where()).toEqual({ applied: false });
      }
    } else if (roll < 0.93) {
      // Time passes: seconds to minutes, past the reaper's cutoff, or into another month.
      const jump = r.pick([r.int(1, 120) * 1000, r.int(1, 9) * 60_000, BUILD_STALE_AFTER_MS + r.int(1, 600_000), r.int(20, 40) * 86_400_000]);
      trace.push(`+${Math.round(jump / 1000)}s`);
      vi.setSystemTime(Date.now() + jump);
      mayChange = [];
    } else {
      // The cron's reaper.
      trace.push('reap');
      mayChange = names;
      const cutoff = Date.now() - BUILD_STALE_AFTER_MS;
      const res = await t.mutation(internal.projects.reapStaleBuilds, {});
      let reaped = 0;
      let reapedEdits = 0;
      for (const p of m.projects) {
        if (p.build.status === 'building' && p.build.startedAt! < cutoff) {
          reaped++;
          p.build.status = 'failed';
          if (p.build.jobId) m.settle(p.build.jobId, 'released', 'stale');
        }
        if (p.edit.status === 'building' && p.edit.startedAt! < cutoff) {
          reapedEdits++;
          p.edit.status = 'failed';
          if (p.edit.jobId) m.settle(p.edit.jobId, 'released', 'stale');
        }
      }
      expect(res, where()).toEqual({ reaped, reapedEdits });
    }

    const after = await snapshot(t);
    checkAgainstModel(m, after, where());
    checkConservation(m, after, initial, unheldPaid, where());
    checkMonotone(prev, after, where());
    for (const name of names) {
      if (mayChange.includes(name)) continue;
      expect(ownedState(after, m, name), `${where()}: ${name}'s state changed by someone else's call`).toBe(ownedState(before, m, name));
    }
    prev = after;
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'log').mockImplementation(() => {}); // hold.settled lines
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('creditHolds fuzz: charges, holds and the build lifecycle', () => {
  test(`random operation sequences match the reference model (${RUNS} runs)`, async () => {
    const seed = fuzzSeed();
    for (let run = 0; run < RUNS; run++) await runOnce(seed + run);
  }, 60_000);

  test('edge-value job ids pass through as opaque keys and never cross users', async () => {
    const seed = fuzzSeed();
    const r = rng(seed);
    const odd = ['', ' ', 'job', 'JOB', 'ジョブ🙂', 'a'.repeat(2000), 'facelifts/../x', '\u0000', 'null', String(r.int(0, 1e9))];
    vi.setSystemTime(Date.UTC(2026, 3, 10));
    const t = convexTest(schema, modules);
    const a = as(t, 'alice');
    const b = as(t, 'bob');
    const aId = await a.mutation(api.users.getOrCreate, {});
    await b.mutation(api.users.getOrCreate, {});
    await t.run(async (ctx) => ctx.db.patch(aId, { credits: odd.length }));
    for (const jobId of odd) {
      const tag = `FUZZ_SEED=${seed} jobId=${JSON.stringify(jobId.slice(0, 20))}`;
      await a.mutation(api.freeGen.consumeGeneration, { ipHash: jobId, fingerprintHash: jobId, jobId });
      expect(await b.mutation(api.creditHolds.release, { jobId }), tag).toEqual({ applied: false });
      // An empty job id charges without a hold (the optional-jobId path), so there is nothing to give back.
      expect(await a.mutation(api.creditHolds.release, { jobId }), tag).toEqual({ applied: jobId !== '' });
      expect(await a.mutation(api.creditHolds.release, { jobId }), tag).toEqual({ applied: false });
    }
    expect((await a.query(api.users.getMe, {}))!.credits, `FUZZ_SEED=${seed}`).toBe(odd.filter((j) => j === '').length === 0 ? odd.length : odd.length - 1);
  });
});

// Bugs this fuzzer found, fixed 2026-12-02 and kept as tests.
describe('creditHolds: bugs fuzzing found (fixed)', () => {
  async function setup() {
    vi.setSystemTime(Date.UTC(2026, 3, 10, 12));
    const t = convexTest(schema, modules);
    const alice = as(t, 'alice');
    await alice.mutation(api.users.getOrCreate, {});
    const projectId = await alice.mutation(api.projects.create, { name: 'p' });
    return { t, alice, projectId };
  }

  test('a client that releases its own hold mid-build is refused, so a head is never free', async () => {
    const { alice, projectId } = await setup();
    const before = (await alice.query(api.users.getMe, {}))!.credits;
    await alice.mutation(api.freeGen.consumeGeneration, { ipHash: 'ip', jobId: 'j1' });
    await alice.mutation(api.projects.startBuild, { projectId, jobId: 'j1' });
    // From the browser console: the job id is on the project doc (projects.get). Refused: the
    // build is running, and only the build itself settles its hold.
    expect(await alice.mutation(api.creditHolds.release, { jobId: 'j1' })).toEqual({ applied: false });
    // The worker finishes and the route reports it.
    expect(await alice.mutation(api.projects.completeBuild, { projectId, jobId: 'j1', splatS3Key: 'facelifts/j1/output.splat' })).toEqual({ applied: true });
    // Head delivered, so the charge should stand.
    expect((await alice.query(api.users.getMe, {}))!.credits).toBe(before - 1);
  });

  test('a retried consumeGeneration with the same jobId is refused, so it charges once and the build settles', async () => {
    const { alice, projectId } = await setup();
    const before = (await alice.query(api.users.getMe, {}))!.credits;
    await alice.mutation(api.freeGen.consumeGeneration, { ipHash: 'ip', jobId: 'dup' });
    await alice.mutation(api.freeGen.consumeGeneration, { ipHash: 'ip', jobId: 'dup' }).catch(() => {});
    await alice.mutation(api.projects.startBuild, { projectId, jobId: 'dup' });
    // creditHolds' by_job_id .unique() now sees two rows: this throws and rolls the completion back.
    await alice.mutation(api.projects.completeBuild, { projectId, jobId: 'dup', splatS3Key: 'facelifts/dup/output.splat' });
    expect((await alice.query(api.users.getMe, {}))!.credits).toBe(before - 1);
  });

  test("one user's repeated jobId cannot make the cron reaper throw: everybody's stuck builds are reaped", async () => {
    const { t, alice } = await setup();
    const bob = as(t, 'bob');
    await bob.mutation(api.users.getOrCreate, {});
    const bobs = await bob.mutation(api.projects.create, { name: 'b' });
    await bob.mutation(api.freeGen.consumeGeneration, { ipHash: 'ip', jobId: 'bob-job' });
    await bob.mutation(api.projects.startBuild, { projectId: bobs, jobId: 'bob-job' });
    const ap = await alice.mutation(api.projects.create, { name: 'a2' });
    await alice.mutation(api.freeGen.consumeGeneration, { ipHash: 'ip', jobId: 'dup' });
    await expect(alice.mutation(api.freeGen.consumeGeneration, { ipHash: 'ip', jobId: 'dup' })).rejects.toThrow();
    // (And holds already doubled up before that refusal existed are settled, not thrown on.)
    await t.run(async (ctx) => { const u = (await ctx.db.query('users').collect()).find((x) => x.tokenIdentifier.endsWith('|alice'))!; await ctx.db.insert('creditHolds', { userId: u._id, jobId: 'dup', path: 'paid', status: 'held', createdAt: Date.now() }); });
    await alice.mutation(api.projects.startBuild, { projectId: ap, jobId: 'dup' });
    vi.setSystemTime(Date.now() + BUILD_STALE_AFTER_MS + 60_000);
    await t.mutation(internal.projects.reapStaleBuilds, {}).catch(() => {});
    expect((await bob.query(api.projects.get, { projectId: bobs }))?.buildStatus).toBe('failed');
  });

  test("starting a build with another user's job id is refused: their hold and files are untouched", async () => {
    const { t, alice } = await setup();
    const mallory = as(t, 'mallory');
    await mallory.mutation(api.users.getOrCreate, {});
    const mp = await mallory.mutation(api.projects.create, { name: 'm' });
    const ap = await alice.mutation(api.projects.create, { name: 'a2' });
    await alice.mutation(api.freeGen.consumeGeneration, { ipHash: 'ip', jobId: 'alice-job' });
    await alice.mutation(api.projects.startBuild, { projectId: ap, jobId: 'alice-job' });
    // Mallory knows the id (e.g. from a facelifts/<jobId>/ key she has seen).
    await expect(mallory.mutation(api.projects.startBuild, { projectId: mp, jobId: 'alice-job' })).rejects.toThrow(/another user/);
    await mallory.mutation(api.projects.startBuild, { projectId: mp, jobId: 'mallory-job' });
    const after = await snapshot(t);
    expect(after.holds.find((h) => h.jobId === 'alice-job')?.status).toBe('held');
    expect(await t.run(async (ctx) => (await ctx.db.query('pendingDeletions').collect()).length)).toBe(0);
  });

  test('a free generation taken last month and released this month does not refund into this month', async () => {
    vi.setSystemTime(Date.UTC(2026, 0, 31, 23, 58));
    const t = convexTest(schema, modules);
    const alice = as(t, 'alice');
    const id = await alice.mutation(api.users.getOrCreate, {});
    await t.run(async (ctx) => ctx.db.patch(id, { credits: 0 }));
    await alice.mutation(api.freeGen.consumeGeneration, { ipHash: 'ip1', jobId: 'jan' });
    vi.setSystemTime(Date.UTC(2026, 1, 1, 0, 1));
    await alice.mutation(api.freeGen.consumeGeneration, { ipHash: 'ip2', jobId: 'feb' });
    await alice.mutation(api.creditHolds.release, { jobId: 'jan' });
    // creditHolds.ts: "A free generation only goes back into the month it was taken from".
    expect((await alice.query(api.users.getMe, {}))!.freeGenRemaining).toBe(FREE_GEN_MONTHLY_CAP - 1);
  });
});
