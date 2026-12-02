// Fuzzing the problem story's pure timeline: across random times (and the edges: ±Infinity, -0,
// far outside the story) every motion stays finite and in its documented range, the eased ones
// only rise, the one-way switches never switch back, the cursor goes through its states in order,
// and the lane's walkers and words stay on the lane for any step, group size and round. Seeded:
// a failure names its seed; replay it with FUZZ_SEED=<seed>, look harder with FUZZ_RUNS=<n>
// (test/fuzz.ts).

import { describe, expect, it } from 'vitest';

import {
  CROSS_STEPS, CURSOR_GONE, FLOAT_BOW, SHINE_AT, STORY_BEATS, cursorAt, dragAt, factBringer, factWipes, followAt, gloomy, groupStart, handComing,
  liftAt, liftStretch, nudgeAt, secondPace, setsOut, shining, snipped, stepAside, storyStage, storyTime, thoughtFloat, thoughtGone, walkStep, walkerAt, wiperAt,
} from './doodleStory';
import { fuzzRuns, fuzzSeed, rng, type Rng } from '../../../test/fuzz';

/** Random story times, sorted: mostly in and around the story, sometimes far out or at an edge. */
function times(r: Rng, n: number): number[] {
  return Array.from({ length: n }, () => (r.chance(0.05) ? r.pick([-Infinity, Infinity, -0, 0, 1, -1, 1e9, -1e9]) : r.range(-1.2, 1.2))).sort((a, b) => a - b);
}
const inRange = (v: number, lo: number, hi: number) => Number.isFinite(v) && v >= lo - 1e-12 && v <= hi + 1e-12;

describe('storyTime and storyStage (fuzz)', () => {
  it('time in [-1, 1] and never rising as the story box moves down the window; stage an integer that only rises with time', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(500); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const viewport = r.range(300, 1400), pinTop = r.range(-400, viewport), extra = r.pick([0, r.range(1, 20000)]);
      const tops = Array.from({ length: 12 }, () => (r.chance(0.1) ? r.pick([Infinity, -Infinity, pinTop]) : r.range(-30000, 3000))).sort((a, b) => a - b);
      let last = Infinity;
      for (const top of tops) {
        const t = storyTime(top, pinTop, extra, viewport);
        const at = `${label}: storyTime(${top}, ${pinTop}, ${extra}, ${viewport}) = ${t}`;
        expect(inRange(t, -1, 1), at).toBe(true);
        expect(t, at).toBeLessThanOrEqual(last);
        last = t;
      }
      let stage = 0;
      for (const t of times(r, 20)) {
        const s = storyStage(t);
        expect(Number.isInteger(s) && s >= stage && s <= STORY_BEATS.length, `${label}: stage at ${t}`).toBe(true);
        stage = s;
      }
    }
  });
});

describe('the cut, over random times (fuzz)', () => {
  it('eased motions stay in range and only rise; the hand, nudge, step aside and drag stay finite and bounded', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(120); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const prev = { follow: 0, lift: 0, float: 0 };
      for (const t of times(r, 40)) {
        const at = `${label} at t=${t}`;
        const follow = followAt(t), lift = liftAt(t), float = thoughtFloat(t);
        for (const [k, v] of [['follow', follow], ['lift', lift], ['float', float.along]] as const) {
          expect(inRange(v, 0, 1), `${at}: ${k} ${v}`).toBe(true);
          expect(v, `${at}: ${k} went back`).toBeGreaterThanOrEqual(prev[k] - 1e-12);
          prev[k] = v;
        }
        expect(inRange(float.off, 0, FLOAT_BOW), `${at}: float.off ${float.off}`).toBe(true);
        expect(inRange(liftStretch(t), 0, 1), `${at}: stretch`).toBe(true);
        const hand = handComing(t), aside = stepAside(t), nudge = nudgeAt(t), drag = dragAt(t);
        expect(inRange(hand.along, -0.03, 1) && inRange(hand.off, -0.1, 0.1), `${at}: hand ${JSON.stringify(hand)}`).toBe(true);
        expect(inRange(aside.along, 0, 1.05) && inRange(aside.off, -0.12, 0.12), `${at}: aside ${JSON.stringify(aside)}`).toBe(true);
        expect(inRange(nudge.along, 0, 1.08) && inRange(nudge.off, -0.22, 0.22), `${at}: nudge ${JSON.stringify(nudge)}`).toBe(true);
        expect(inRange(drag.along, 0, 1.02) && inRange(drag.off, -0.16, 0.16) && inRange(drag.tilt, -11, 11), `${at}: drag ${JSON.stringify(drag)}`).toBe(true);
      }
    }
  });

  it('one-way switches never switch back; the shine is one window; the cursor runs none → hand → grab → hand → scissors → thumb', () => {
    const seed = fuzzSeed();
    const ORDER = ['none', 'hand', 'grab', 'hand', 'scissors', 'thumb'];
    for (let run = 0; run < fuzzRuns(150); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const seen = { gloomy: false, snipped: false, gone: false };
      let phase = 0;
      for (const t of times(r, 60)) {
        const now = { gloomy: gloomy(t), snipped: snipped(t), gone: thoughtGone(t) };
        for (const k of Object.keys(now) as Array<keyof typeof now>) {
          if (seen[k]) expect(now[k], `${label}: ${k} switched back at t=${t}`).toBe(true);
          seen[k] = now[k];
        }
        expect(shining(t), `${label}: shining at t=${t}`).toBe(t >= SHINE_AT && t < CURSOR_GONE);
        const cursor = cursorAt(t);
        if (cursor !== ORDER[phase]) {
          const next = ORDER.indexOf(cursor, phase + 1);
          expect(next, `${label}: cursor ${ORDER[phase]} → ${cursor} at t=${t}`).toBeGreaterThan(phase);
          phase = next;
        }
      }
    }
  });
});

describe('the lane, over random steps (fuzz)', () => {
  it('the walk only goes forwards; groups set out in order; the second group\'s pace is quicker, never slower', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(300); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const [a, b] = [r.range(-2, 50), r.range(-2, 50)].sort((p, q) => p - q);
      expect(Number.isInteger(walkStep(a)) && walkStep(a) >= 0 && walkStep(b) >= walkStep(a), `${label}: ${a}, ${b}`).toBe(true);
      const passive = r.chance(0.5);
      const g = r.int(0, 500);
      expect(groupStart(g + 1, passive), `${label}: group ${g}`).toBeGreaterThan(groupStart(g, passive));
      expect(setsOut(g, passive), label).toBeGreaterThanOrEqual(groupStart(g, passive));
      expect(groupStart(-r.int(1, 9), passive), label).toBe(groupStart(0, passive));
      expect(factBringer(g + 1, passive), label).toBeGreaterThan(factBringer(g, passive));
      expect(secondPace(r.int(1, 6)), label).toBeGreaterThan(1);
    }
  });

  it('a walker is on the lane (0..1) or not out (null), and moves forwards at most a step\'s worth (or starts a new round)', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(60); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      // (At least 3 groups: the passer behind group g is walked by the figure of group g + PASSER_AHEAD
      // (2) in the round, so with 1 or 2 groups that is a figure already on the lane, and it jumps
      // mid-lane, e.g. walkerAt(303349, 1, 0, 2, true): 1 at the step before, 0.65 here. The lane
      // has 6 (data/landingRunners LANE_GROUPS); an undocumented precondition, not a live bug.)
      const groups = r.int(3, 8), passive = r.chance(0.5);
      const sizes = Array.from({ length: groups }, () => r.int(1, 3));
      const group = r.int(0, groups - 1), member = r.int(0, sizes[group] - 1);
      const from = r.pick([0, r.int(0, 3000), r.int(0, 1e5)]);
      let last: number | null = null;
      for (let step = from; step < from + 400; step++) {
        const x = walkerAt(step, group, member, groups, passive, sizes[group]);
        const at = `${label}: step ${step}, group ${group}/${groups}, member ${member}, passive ${passive}`;
        if (x !== null) {
          expect(inRange(x, 0, 1), `${at}: ${x}`).toBe(true);
          if (last !== null && x < last) expect(x, `${at}: went back from ${last} to ${x}`).toBeLessThan(0.5);
          if (last !== null && x >= last) expect(x - last, `${at}: jumped from ${last} to ${x}`).toBeLessThanOrEqual((secondPace(sizes[group]) + 1e-9) / CROSS_STEPS);
        }
        last = x;
      }
    }
  });

  it('wiperAt only rises with the step; factWipes gives `count` entries, each edge strictly inside the lane or null', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(80); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const passive = r.chance(0.5);
      const sizes = Array.from({ length: r.int(1, 6) }, () => r.int(1, 3));
      const count = r.int(1, 6);
      const group = r.int(0, 50), size = r.int(1, 3);
      let lastWiper = -Infinity;
      const from = r.pick([0, r.int(0, 5000), r.int(0, 1e5)]);
      for (let step = from; step < from + 200; step += r.int(1, 5)) {
        const w = wiperAt(step, group, size, passive);
        expect(Number.isFinite(w) && w >= lastWiper, `${label}: wiper at step ${step}`).toBe(true);
        lastWiper = w;
        const wipes = factWipes(step, sizes, count, passive);
        expect(wipes.length, label).toBe(count);
        for (const [k, f] of wipes.entries()) {
          if (!f) continue;
          const at = `${label}: step ${step}, fact ${k}: ${JSON.stringify(f)}`;
          expect(f.to === null || (f.to > 0 && f.to < 1), at).toBe(true);
          expect(f.from === null || (f.from > 0 && f.from < 1), at).toBe(true);
          expect(f.toLag >= 0 && f.fromLag >= 0, at).toBe(true);
        }
      }
    }
  });
});
