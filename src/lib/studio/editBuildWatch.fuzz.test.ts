// Fuzzing the edit-build watch: for any project document and job id, the outcome is "other"
// exactly when the document names another job, "ready" only with a splat key, the photo key only
// once the job reached its build stage, and recovery after a refresh prefers the saved job and
// otherwise only picks a build that started (allowing for clock skew) after this edit did. Seeded:
// a failure names its seed; replay it with FUZZ_SEED=<seed>, look harder with FUZZ_RUNS=<n>
// (test/fuzz.ts).

import { describe, expect, it } from 'vitest';

import { RECOVERY_CLOCK_SLACK_MS, editBuildOutcome, editJobPhotoKey, recoverEditJobId, type EditBuildDoc } from './editBuildWatch';
import { fuzzRuns, fuzzSeed, rng, type Rng } from '../../../test/fuzz';

const JOBS = ['job_a', 'job_b', ''];
function doc(r: Rng): EditBuildDoc {
  return {
    editBuildStatus: r.pick([undefined, 'building', 'ready', 'failed'] as const),
    editBuildJobId: r.pick([undefined, ...JOBS]),
    editBuildStartedAt: r.pick([undefined, r.range(0, 1e12)]),
    editBuildError: r.pick([undefined, '', 'boom']),
    editBuildStage: r.pick([undefined, 'editing', 'building'] as const),
    lastEditImageS3Key: r.pick([undefined, 'edits/x.png']),
    splatS3Key: r.pick([undefined, '', 'facelifts/x.splat']),
  };
}

describe('edit build watch (fuzz)', () => {
  it('outcome, photo key and recovery follow their rules for any document', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(2000); run++) {
      const r = rng(seed + run);
      const d = doc(r), job = r.pick(JOBS);
      const label = `FUZZ_SEED=${seed + run}: ${JSON.stringify(d)} job ${job}`;
      const out = editBuildOutcome(d, job);
      expect(out.kind === 'other', label).toBe(d.editBuildJobId !== job);
      if (out.kind === 'ready') expect(out.splatS3Key, label).toBe(d.splatS3Key);
      if (out.kind === 'ready') expect(!!d.splatS3Key, label).toBe(true);
      if (out.kind === 'failed') expect(out.error, label).toBe(d.editBuildError ?? null);
      const photo = editJobPhotoKey(d, job);
      if (photo !== null) expect(d.editBuildJobId === job && d.editBuildStage === 'building' && photo === d.lastEditImageS3Key, label).toBe(true);
      const saved = { jobId: r.pick([undefined, '', 'job_saved']), startedAt: r.range(0, 1e12) };
      const rec = recoverEditJobId(d, saved);
      if (saved.jobId) expect(rec, label).toBe(saved.jobId);
      else if (rec !== null) {
        expect(rec, label).toBe(d.editBuildJobId);
        expect(d.editBuildStartedAt!, label).toBeGreaterThanOrEqual(saved.startedAt - RECOVERY_CLOCK_SLACK_MS);
      }
    }
  });
});
