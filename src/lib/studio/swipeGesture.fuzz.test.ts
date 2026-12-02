// Fuzzing the swipe classifier: for any start, end and threshold, a swipe one way read backwards is
// the other way, a tap stays a tap, and a move no bigger than the threshold is never a swipe.
// Seeded: a failure names its seed; replay it with FUZZ_SEED=<seed>, look harder with
// FUZZ_RUNS=<n> (test/fuzz.ts).

import { describe, expect, it } from 'vitest';

import { verticalSwipe } from './swipeGesture';
import { fuzzRuns, fuzzSeed, rng } from '../../../test/fuzz';

describe('verticalSwipe (fuzz)', () => {
  it('symmetric, and nothing within the threshold is a swipe', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(2000); run++) {
      const r = rng(seed + run);
      const a = r.range(-2000, 2000), b = r.chance(0.2) ? a + r.range(-60, 60) : r.range(-2000, 2000), t = r.pick([undefined, 0, r.range(0, 200)]);
      const label = `FUZZ_SEED=${seed + run}: ${a} → ${b} (threshold ${t})`;
      const there = verticalSwipe(a, b, t), back = verticalSwipe(b, a, t);
      expect(back, label).toBe(there === 'up' ? 'down' : there === 'down' ? 'up' : null);
      if (Math.abs(a - b) <= (t ?? 40)) expect(there, label).toBeNull();
      if (there === 'up') expect(b, label).toBeLessThan(a);
    }
  });
});
