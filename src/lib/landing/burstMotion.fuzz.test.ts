// Fuzzing the finale's trim-path motion: snapOut runs from 0 to 1 and only rises, for any time and
// any sensible time constant and span; a line built from rising curves has its tail never past
// its front, every part only going forwards, and keyframes at ordered percentages from 0 to 100
// with nothing non-finite written into the CSS. Seeded: a failure names its seed; replay it with
// FUZZ_SEED=<seed>, look harder with FUZZ_RUNS=<n> (test/fuzz.ts).

import { describe, expect, it } from 'vitest';

import { snapOut, trimFrames, trimKeyframes, type Curves } from './burstMotion';
import { fuzzRuns, fuzzSeed, rng, type Rng } from '../../../test/fuzz';

/** Curves of the kind FinaleAccents builds: scaled, delayed snapOuts, all rising. */
function curves(r: Rng): Curves {
  const span = r.int(50, 2000), quick = r.range(5, span / 2);
  const front = r.range(0, 100), tail = r.range(0, front), gap = r.range(0, 30), delay = r.range(0, span / 2), slower = r.range(1, 3);
  return {
    duration: span,
    front: (ms) => front * snapOut(ms, quick, span),
    tail: (ms) => tail * snapOut(ms - delay, quick * slower, span - delay),
    gap: (ms) => gap * snapOut(ms, quick, span),
    dot: r.chance(0.2),
  };
}

describe('snapOut (fuzz)', () => {
  it('0 before it starts, 1 from its span on, only rising in between, for any time and tau within 1000x of the span', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(250); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const span = r.range(1, 5000), tau = span * 10 ** r.range(-3, 3);
      const times = Array.from({ length: 20 }, () => (r.chance(0.1) ? r.pick([-Infinity, Infinity, -0, 0, span, -1e300, 1e300]) : r.range(-span, 2 * span))).sort((a, b) => a - b);
      let last = -1;
      for (const ms of times) {
        const v = snapOut(ms, tau, span);
        const at = `${label}: snapOut(${ms}, ${tau}, ${span}) = ${v}`;
        expect(v >= 0 && v <= 1, at).toBe(true);
        expect(v, at).toBeGreaterThanOrEqual(last);
        if (ms <= 0) expect(v, at).toBe(0);
        if (ms >= span) expect(v, at).toBe(1);
        last = v;
      }
    }
  });

  // KNOWN GAP (reported, not fixed here): with tau many orders above the span, 1 - exp(-ms/tau)
  // rounds to 0 over 0 and the answer is NaN (it should approach the straight line ms/span).
  // Math.expm1 would keep it. No call site comes near: FinaleAccents uses tau < span.
  it.fails('KNOWN GAP: snapOut(500, 1e20, 1000) is NaN', () => {
    expect(snapOut(500, 1e20, 1000)).toBeCloseTo(0.5, 6);
  });
});

describe('trimFrames / trimKeyframes (fuzz)', () => {
  it('tail never past front; front, tail and dot only go forwards; keyframes ordered 0%…100% and finite', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(150); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const c = curves(r);
      const frames = trimFrames(c);
      expect(frames[0].ms, label).toBe(0);
      expect(frames[frames.length - 1].ms, label).toBe(Math.round(c.duration));
      for (const [i, f] of frames.entries()) {
        expect(f.tail, `${label}, frame ${i}`).toBeLessThanOrEqual(f.front);
        expect(f.dot, `${label}, frame ${i}`).toBeGreaterThanOrEqual(f.front);
        if (i === 0) continue;
        const p = frames[i - 1];
        expect(f.ms, `${label}, frame ${i}`).toBeGreaterThan(p.ms);
        for (const k of ['front', 'tail', 'dot'] as const) expect(f[k], `${label}, frame ${i} ${k}`).toBeGreaterThanOrEqual(p[k] - 1e-9);
      }
      const creep = r.chance(0.5) ? 0 : r.range(0, 20);
      const { keyframes, rest } = trimKeyframes(`line-${run}`, c, creep);
      expect(/NaN|Infinity|undefined/.test(keyframes + rest), `${label}: ${keyframes.slice(0, 200)}`).toBe(false);
      const pct = [...keyframes.matchAll(/([\d.]+)% \{/g)].map((m) => Number(m[1]));
      expect(pct[0], label).toBe(0);
      expect(pct[pct.length - 1], label).toBe(100);
      for (let i = 1; i < pct.length; i++) expect(pct[i], label).toBeGreaterThanOrEqual(pct[i - 1]);
      // Dash lengths are never negative (a negative dasharray is invalid CSS and drops the whole pattern).
      for (const m of (keyframes + rest).matchAll(/stroke-dasharray: ([^;]+);/g)) for (const x of m[1].split(' ').map(Number)) expect(x, label).toBeGreaterThanOrEqual(0);
    }
  });

  // KNOWN GAP (reported, not fixed here): a line of duration 0 divides 0 by 0 for its only
  // keyframe and writes "NaN%" into the stylesheet. No call site uses 0.
  it.fails('KNOWN GAP: trimKeyframes with duration 0 writes NaN% into the keyframes', () => {
    expect(trimKeyframes('x', { duration: 0, front: () => 0, tail: () => 0, gap: () => 0 }).keyframes).not.toContain('NaN');
  });
});
