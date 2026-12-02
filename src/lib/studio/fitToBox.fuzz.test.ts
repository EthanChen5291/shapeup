// Fuzzing the no-scroll textarea: for random box sizes, wrap widths and texts (newlines, long
// words, pastes far bigger than the box) the answer is the longest prefix of the text that fits,
// it fits, the element's value is left as it was, and the search always ends. Seeded: a failure
// names its seed; replay it with FUZZ_SEED=<seed>, look harder with FUZZ_RUNS=<n> (test/fuzz.ts).

import { describe, expect, it } from 'vitest';

import { fitToBox } from './fitToBox';
import { fuzzRuns, fuzzSeed, rng } from '../../../test/fuzz';

/** A textarea stand-in: `cols` characters a line (hard wrap), `line` px a line, `rows` lines high. */
function box(cols: number, rows: number, line: number, value = '') {
  let reads = 0;
  const lines = (s: string) => s.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / cols)), 0);
  return {
    value,
    get scrollHeight() { reads++; return lines(this.value) * line; },
    clientHeight: rows * line,
    get reads() { return reads; },
  };
}

describe('fitToBox (fuzz)', () => {
  it('the longest prefix that fits, leaving the value alone, in a bounded number of measurements', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(500); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const el = box(r.int(1, 40), r.int(1, 8), r.pick([16, 18.5, 20]), r.pick(['', 'already here', '\n\n']));
      const before = el.value;
      const text = Array.from({ length: r.pick([0, r.int(0, 50), r.int(0, 3000)]) }, () => r.pick(['a', 'b', ' ', '\n', 'é', 'W'])).join('');
      const fits = (s: string) => { el.value = s; const ok = el.scrollHeight <= el.clientHeight + 1; el.value = before; return ok; };
      const out = fitToBox(el, text);
      expect(el.reads, `${label}: measurements`).toBeLessThanOrEqual(2 + Math.ceil(Math.log2(text.length + 2)));
      expect(el.value, label).toBe(before);
      expect(text.startsWith(out), label).toBe(true);
      expect(fits(out) || out === '', `${label}: ${JSON.stringify(out)}`).toBe(true);
      if (out.length < text.length) expect(fits(text.slice(0, out.length + 1)), `${label}: one more character would still fit`).toBe(false);
    }
  });
});
