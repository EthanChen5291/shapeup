// Fuzzing the meta.json sidecar parser: it reads an untrusted JSON body, so on any value (random
// JSON, near-miss sidecars, adversarial numbers) it never throws, returns null unless the value
// is a recognisable sidecar, and when it does return one every field has its documented type and
// every number is finite. Seeded: a failure names its seed; replay it with FUZZ_SEED=<seed>, look
// harder with FUZZ_RUNS=<n> (test/fuzz.ts).

import { describe, expect, it } from 'vitest';

import { DEFAULT_VIEWER_TRANSFORM, parseSplatMeta, splatSizeMatches, viewerTransform, type SplatMeta } from './splatMeta';
import { fuzzRuns, fuzzSeed, rng, type Rng } from '../../../test/fuzz';

const WEIRD_NUMBERS = [NaN, Infinity, -Infinity, -0, 0, 1, -1, 1e308, -1e308, 5e-324, 2 ** 53, 0.1];
const WEIRD_STRINGS = ['', ' ', 'facelift', '\u0000', '\ud800', '💇', 'a'.repeat(5000), '__proto__', 'constructor', '0'.repeat(64), 'f'.repeat(64), 'F'.repeat(64), 'g'.repeat(64)];

/** Any JSON-ish value, a few levels deep, with the sidecar's own keys showing up often. */
function value(r: Rng, depth = 0): unknown {
  const kind = r.int(0, depth > 3 ? 4 : 7);
  if (kind === 0) return null;
  if (kind === 1) return r.chance(0.5);
  if (kind === 2) return r.chance(0.5) ? r.pick(WEIRD_NUMBERS) : r.range(-10, 10);
  if (kind === 3) return r.pick(WEIRD_STRINGS);
  if (kind === 4) return undefined;
  if (kind === 5) return Array.from({ length: r.pick([0, 1, 2, 3, 3, 4]) }, () => value(r, depth + 1));
  const keys = ['schema_version', 'job_id', 'created_at', 'model', 'gpu', 'output', 'viewer', 'name', 'commit', 'seed', 'gaussian_count',
    'splat_s3_key', 'splat_bytes', 'sha256', 'rotation_euler_xyz', 'scale', 'position', '__proto__', 'constructor', 'toString'];
  const out: Record<string, unknown> = {};
  for (let i = r.int(0, 6); i > 0; i--) out[r.pick(keys)] = value(r, depth + 1);
  return out;
}

/** A sidecar that is right except where the fuzzer has bent it. */
function nearSidecar(r: Rng): Record<string, unknown> {
  const pick = <T>(good: T) => (r.chance(0.7) ? good : value(r, 2));
  return {
    schema_version: r.chance(0.8) ? 1 : value(r, 2),
    job_id: r.chance(0.8) ? `job_${r.int(0, 1e6)}` : value(r, 2),
    created_at: pick('2026-11-04T00:00:00Z'),
    model: pick({ name: pick('facelift'), commit: pick('abc123'), seed: pick(r.int(0, 100)) }),
    gpu: pick({ name: pick('L40S') }),
    output: pick({ gaussian_count: pick(r.int(0, 5e5)), splat_s3_key: pick('facelifts/x/out.splat'), splat_bytes: pick(r.int(0, 1e8)), sha256: pick('ab'.repeat(32)) }),
    viewer: pick({ rotation_euler_xyz: pick([r.range(-4, 4), r.range(-4, 4), r.range(-4, 4)]), scale: pick(r.range(0.1, 5)), position: pick([0, r.range(-1, 1), 0.5]) }),
  };
}

const isVec3 = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x));
const strOrNull = (v: unknown) => v === null || (typeof v === 'string' && v.length > 0);
const numOrNull = (v: unknown) => v === null || (typeof v === 'number' && Number.isFinite(v));

function expectWellTyped(meta: SplatMeta, label: string) {
  expect(meta.schemaVersion, label).toBe(1);
  expect(typeof meta.jobId === 'string' && meta.jobId.length > 0, label).toBe(true);
  expect(strOrNull(meta.createdAt), label).toBe(true);
  expect(typeof meta.model.name === 'string' && meta.model.name.length > 0, label).toBe(true);
  expect(typeof meta.model.commit === 'string' && meta.model.commit.length > 0, label).toBe(true);
  expect(numOrNull(meta.model.seed), label).toBe(true);
  expect(strOrNull(meta.gpu.name), label).toBe(true);
  expect(numOrNull(meta.output.gaussianCount) && numOrNull(meta.output.splatBytes), label).toBe(true);
  expect(strOrNull(meta.output.splatS3Key), label).toBe(true);
  expect(meta.output.sha256 === null || /^[0-9a-f]{64}$/.test(meta.output.sha256), label).toBe(true);
  expect(isVec3(meta.viewer.rotation) && isVec3(meta.viewer.position), label).toBe(true);
  expect(Number.isFinite(meta.viewer.scale), label).toBe(true);
}

describe('parseSplatMeta on untrusted JSON (fuzz)', () => {
  it('never throws; null unless schema_version is 1 and job_id a non-empty string; otherwise every field well typed and finite', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(500); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const input = r.chance(0.5) ? nearSidecar(r) : value(r);
      // Through JSON as the fetch body would come (drops undefined, turns NaN into null), and raw.
      for (const v of [input, JSON.parse(JSON.stringify(input ?? null))]) {
        const meta = parseSplatMeta(v);
        const o = v as Record<string, unknown> | null;
        const recognisable = !!o && typeof o === 'object' && o.schema_version === 1 && typeof o.job_id === 'string' && o.job_id.length > 0;
        expect(meta !== null, `${label}: ${JSON.stringify(v)?.slice(0, 300)}`).toBe(recognisable);
        if (!meta) continue;
        expectWellTyped(meta, label);
        // The viewer transform is the sidecar's, finite, whatever else was wrong with it.
        const t = viewerTransform(meta);
        expect([...t.rotation, t.scale, ...t.position].every(Number.isFinite), label).toBe(true);
      }
    }
  });

  it('is stable: a parsed sidecar written back out parses to the same thing', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(300); run++) {
      const r = rng(seed + run);
      const meta = parseSplatMeta(nearSidecar(r));
      if (!meta) continue;
      const back = {
        schema_version: meta.schemaVersion, job_id: meta.jobId, created_at: meta.createdAt,
        model: { name: meta.model.name, commit: meta.model.commit, seed: meta.model.seed },
        gpu: { name: meta.gpu.name },
        output: { gaussian_count: meta.output.gaussianCount, splat_s3_key: meta.output.splatS3Key, splat_bytes: meta.output.splatBytes, sha256: meta.output.sha256 },
        viewer: { rotation_euler_xyz: meta.viewer.rotation, scale: meta.viewer.scale, position: meta.viewer.position },
      };
      // (Compared through JSON too: JSON has no -0.)
      expect(parseSplatMeta(JSON.parse(JSON.stringify(back))), `FUZZ_SEED=${seed + run}`).toEqual(JSON.parse(JSON.stringify(meta)));
    }
  });

  it('splatSizeMatches: passes when the size is unknown, else only the exact byte count', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(300); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const meta = r.chance(0.2) ? r.pick([null, undefined]) : parseSplatMeta(nearSidecar(r));
      const size = r.chance(0.5) ? (meta?.output.splatBytes ?? r.int(0, 100)) : r.pick([0, r.int(0, 1e8), -1, NaN]);
      const expected = meta?.output.splatBytes;
      expect(splatSizeMatches(meta, size), label).toBe(expected == null || expected === size);
    }
    expect(viewerTransform(null)).toBe(DEFAULT_VIEWER_TRANSFORM);
  });
});
