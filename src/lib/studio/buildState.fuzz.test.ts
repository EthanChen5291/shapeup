// Fuzzing the build-state derivation: for any project document (missing fields, unknown statuses,
// odd timestamps) the state is one of the four, follows the documented rules in order, and a build
// older than BUILD_STALE_MS is never shown as still building. Seeded: a failure names its seed;
// replay it with FUZZ_SEED=<seed>, look harder with FUZZ_RUNS=<n> (test/fuzz.ts).

import { describe, expect, it } from 'vitest';

import { BUILD_STALE_MS, resolveBuildState } from './buildState';
import { fuzzRuns, fuzzSeed, rng } from '../../../test/fuzz';

describe('resolveBuildState (fuzz)', () => {
  it('one of the four states, by the documented rules, and a stale build is never "building"', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(2000); run++) {
      const r = rng(seed + run);
      const now = r.range(0, 2e12);
      const doc = r.chance(0.1) ? r.pick([null, undefined]) : {
        buildStatus: r.pick([undefined, '', 'building', 'ready', 'failed', 'queued', 'BUILDING']),
        buildStartedAt: r.pick([undefined, now, now - BUILD_STALE_MS, now - BUILD_STALE_MS - 1, now - r.range(0, 2 * BUILD_STALE_MS), now + 60_000, NaN]),
        splatS3Key: r.pick([undefined, '', 'facelifts/x/out.splat']),
      };
      const state = resolveBuildState(doc, now);
      const label = `FUZZ_SEED=${seed + run}: ${JSON.stringify(doc)} at ${now}`;
      let want: string;
      if (!doc) want = 'idle';
      else if (doc.splatS3Key) want = 'ready';
      else if (!doc.buildStatus) want = 'idle';
      else if (doc.buildStatus === 'failed') want = 'failed';
      else if (doc.buildStatus === 'ready') want = 'ready';
      else if (doc.buildStatus === 'building') want = doc.buildStartedAt !== undefined && now - doc.buildStartedAt > BUILD_STALE_MS ? 'failed' : 'building';
      else want = 'idle';
      expect(state, label).toBe(want);
      if (state === 'building' && doc?.buildStartedAt !== undefined && Number.isFinite(doc.buildStartedAt)) expect(now - doc.buildStartedAt, label).toBeLessThanOrEqual(BUILD_STALE_MS);
    }
  });
});
