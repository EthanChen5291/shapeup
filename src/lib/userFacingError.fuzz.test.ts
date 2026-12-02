// Fuzzing the error-to-user mapping: for any status and any server body, the user sees either the
// server's own message (only a non-blank string from a 4xx other than 401) or the caller's
// fallback, never anything else: not a 5xx body, not an object, not an empty string. Seeded: a
// failure names its seed; replay it with FUZZ_SEED=<seed>, look harder with FUZZ_RUNS=<n>
// (test/fuzz.ts).

import { describe, expect, it } from 'vitest';

import { userFacingError } from './userFacingError';
import { fuzzRuns, fuzzSeed, rng } from '../../test/fuzz';

describe('userFacingError (fuzz)', () => {
  it('shows the server message only for a non-blank string with a 4xx other than 401; else the fallback', () => {
    const seed = fuzzSeed();
    const messages = ['Bad photo', '', '   ', '\n\t', '<html>504</html>', 'https://internal.worker/run failed', null, undefined, 0, 42, {}, { error: 'x' }, ['a'], true];
    for (let run = 0; run < fuzzRuns(2000); run++) {
      const r = rng(seed + run);
      const status = r.chance(0.2) ? r.pick([null, NaN, Infinity, -Infinity, -0, 399.5, 400, 401, 499, 499.9, 500, 0, -400]) : r.int(100, 599);
      const message = r.pick(messages);
      const fallback = r.pick(['Something went wrong', 'Try again']);
      const out = userFacingError(status, message, fallback);
      const shown = status !== null && status >= 400 && status < 500 && status !== 401 && typeof message === 'string' && message.trim() !== '';
      expect(out, `FUZZ_SEED=${seed + run}: ${status} ${JSON.stringify(message)}`).toBe(shown ? message : fallback);
      if (status !== null && (status >= 500 || status < 400 || status === 401 || Number.isNaN(status))) expect(out, `FUZZ_SEED=${seed + run}`).toBe(fallback);
    }
  });
});
