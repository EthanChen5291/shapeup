// Fuzzing the adaptive wipe resolution: over random runs of wipes (frame times, frame counts,
// screens) the learned level is always one of the steps, never above the screen's ratio or the
// quality's maximum, and a faster wipe never teaches a lower level than a slower one; the stored
// level survives garbage in storage and a storage that throws. Seeded: a failure names its seed;
// replay it with FUZZ_SEED=<seed>, look harder with FUZZ_RUNS=<n> (test/fuzz.ts).

import { describe, expect, it } from 'vitest';

import { WIPE_DPR_STEPS, WIPE_DPR_STORAGE_KEY, adaptWipeDpr, canvasDpr, loadWipeDpr, qualityMaxDpr, saveWipeDpr, type RenderQuality } from './wipeDpr';
import { fuzzRuns, fuzzSeed, rng, type Rng } from '../../../test/fuzz';

const STEPS = WIPE_DPR_STEPS as readonly number[];
const QUALITIES: RenderQuality[] = ['performance', 'balanced', 'high'];
const screen = (r: Rng) => r.pick([1, 1.25, 1.5, 2, 2.625, 3, 0.5, r.range(0.5, 4)]);
const frameMs = (r: Rng) => (r.chance(0.1) ? r.pick([NaN, Infinity, -Infinity, 0, -5, 1e9]) : r.range(4, 60));

describe('adaptWipeDpr over random wipes (fuzz)', () => {
  it('stays on a step, never above the screen, and the Canvas dpr it yields stays in [1, the quality max]', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(300); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const dpr = screen(r);
      const quality = r.pick(QUALITIES);
      let level = loadWipeDpr(null);
      for (let i = 0; i < 40; i++) {
        level = adaptWipeDpr(level, frameMs(r), r.int(0, 120), dpr);
        expect(STEPS.includes(level), `${label}, wipe ${i}: ${level}`).toBe(true);
        expect(level, `${label}, wipe ${i}`).toBeLessThanOrEqual(Math.max(1, dpr));
        const prop = canvasDpr(quality, level, dpr) as number;
        expect(prop >= 1 && prop <= qualityMaxDpr(quality), `${label}, wipe ${i}: ${prop}`).toBe(true);
      }
    }
  });

  it('a faster wipe never teaches a lower level than a slower one from the same start', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(1000); run++) {
      const r = rng(seed + run);
      const dpr = screen(r), current = r.pick(STEPS), frames = r.int(10, 200);
      const [fast, slow] = [r.range(1, 60), r.range(1, 60)].sort((a, b) => a - b);
      expect(adaptWipeDpr(current, fast, frames, dpr), `FUZZ_SEED=${seed + run}`).toBeGreaterThanOrEqual(adaptWipeDpr(current, slow, frames, dpr));
    }
  });

  it('canvasDpr without a wipe is the quality clamp, whatever the screen', () => {
    for (const q of QUALITIES) {
      const v = canvasDpr(q, undefined, 3);
      expect(Array.isArray(v) ? v[1] : v).toBe(qualityMaxDpr(q));
    }
  });
});

describe('stored level (fuzz)', () => {
  it('reads back a step, or 1 for anything else in storage or a storage that throws; a saved step round-trips', () => {
    const seed = fuzzSeed();
    const junk = ['', ' ', '1.5 ', '2.0', '0x2', '1e0', 'NaN', 'Infinity', '-1', '3', 'null', '{}', '[2]', 'true', '\u0000'];
    for (let run = 0; run < fuzzRuns(300); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const stored = r.chance(0.5) ? r.pick(junk) : r.chance(0.5) ? String(r.pick(STEPS)) : null;
      const store = { getItem: (k: string) => (k === WIPE_DPR_STORAGE_KEY ? stored : null), setItem() {} };
      const got = loadWipeDpr(store);
      expect(STEPS.includes(got), `${label}: ${JSON.stringify(stored)} → ${got}`).toBe(true);
      if (stored === null || !STEPS.includes(Number(stored))) expect(got, label).toBe(1);
      const throwing = { getItem: () => { throw new DOMException('denied', 'SecurityError'); }, setItem: () => { throw new DOMException('full', 'QuotaExceededError'); } };
      expect(loadWipeDpr(throwing), label).toBe(1);
      expect(() => saveWipeDpr(r.pick(STEPS), throwing), label).not.toThrow();
      const mem = new Map<string, string>();
      const step = r.pick(STEPS);
      saveWipeDpr(step, { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v) });
      expect(loadWipeDpr({ getItem: (k) => mem.get(k) ?? null, setItem() {} }), label).toBe(step);
    }
  });
});
