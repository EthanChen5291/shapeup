// Fuzzing the progress-ring outline: for any finite size, inset and radius (including insets
// bigger than the box and negative values) the path is closed, starts and ends at top centre,
// never writes NaN or Infinity, and no corner radius is negative. Seeded: a failure names its
// seed; replay it with FUZZ_SEED=<seed>, look harder with FUZZ_RUNS=<n> (test/fuzz.ts).

import { describe, expect, it } from 'vitest';

import { pillOutlinePath } from './outlinePath';
import { fuzzRuns, fuzzSeed, rng } from '../../../test/fuzz';

describe('pillOutlinePath (fuzz)', () => {
  it('closed at top centre, finite numbers only, radii never negative', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(1000); run++) {
      const r = rng(seed + run);
      const w = r.pick([0, r.range(0, 400), -10]), h = r.pick([0, r.range(0, 200)]), inset = r.pick([0, r.range(0, 30), 500, -2]);
      const radius = r.chance(0.3) ? undefined : r.pick([0, r.range(0, 100), -5, Infinity]);
      const d = pillOutlinePath(w, h, inset, radius);
      const label = `FUZZ_SEED=${seed + run}: ${w} ${h} ${inset} ${radius} → ${d}`;
      expect(/NaN|Infinity/.test(d), label).toBe(false);
      const start = `M ${w / 2} ${inset}`;
      expect(d.startsWith(start), label).toBe(true);
      expect(d.endsWith(`L ${w / 2} ${inset}`), label).toBe(true);
      for (const m of d.matchAll(/A (\S+) (\S+)/g)) expect(Number(m[1]) >= 0 && Number(m[2]) >= 0, label).toBe(true);
    }
  });
});
