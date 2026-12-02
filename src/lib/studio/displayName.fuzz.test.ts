// Fuzzing the display name: for any username, first name and email (blank, padded, no @, many @s)
// the answer is the first usable one in that order, never an empty string. Seeded: a failure names
// its seed; replay it with FUZZ_SEED=<seed>, look harder with FUZZ_RUNS=<n> (test/fuzz.ts).

import { describe, expect, it } from 'vitest';

import { displayName } from './displayName';
import { fuzzRuns, fuzzSeed, rng } from '../../../test/fuzz';

describe('displayName (fuzz)', () => {
  it('username, else first name (trimmed), else the email before its @; never ""', () => {
    const seed = fuzzSeed();
    const names = [undefined, null, '', ' ', '\t', 'ethan', ' ethan ', 'É', '😀'];
    const emails = [undefined, null, '', 'a@b.c', '@b.c', 'no-at', 'a@b@c', 'x.y+z@example.com'];
    for (let run = 0; run < fuzzRuns(1000); run++) {
      const r = rng(seed + run);
      const u = r.pick(names), f = r.pick(names), e = r.pick(emails);
      const out = displayName(u, f, e);
      const want = u?.trim() || f?.trim() || e?.split('@')[0] || undefined;
      expect(out, `FUZZ_SEED=${seed + run}: ${JSON.stringify([u, f, e])}`).toBe(want);
      expect(out === undefined || out.length > 0, `FUZZ_SEED=${seed + run}`).toBe(true);
    }
  });

  // KNOWN GAP (reported, not fixed here): the email part is not trimmed like the names are, so an
  // email whose local part is blank (" @example.com") gives a name of one space.
  it.fails('KNOWN GAP: displayName(null, null, " @example.com") is " ", a blank name', () => {
    expect(displayName(null, null, ' @example.com')?.trim()).toBeTruthy();
  });
});
