// Fuzzing the tracing wrapper: for any attributes it hands Sentry exactly the defined ones, and it
// returns the work's result or passes its failure through untouched (the same value, not a copy).
// Seeded: a failure names its seed; replay it with FUZZ_SEED=<seed>, look harder with
// FUZZ_RUNS=<n> (test/fuzz.ts).

import { describe, expect, it, vi } from 'vitest';

const sentry = vi.hoisted(() => ({ startSpan: vi.fn((_opts: unknown, fn: () => unknown) => fn()) }));
vi.mock('@sentry/nextjs', () => sentry);

import { traced } from './trace';
import { fuzzRuns, fuzzSeed, rng } from '../../../test/fuzz';

describe('traced (fuzz)', () => {
  it('passes only the defined attributes, and the work\'s result or rejection unchanged', async () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(200); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const attrs: Record<string, string | number | boolean | undefined> = {};
      for (let i = r.int(0, 6); i > 0; i--) attrs[r.pick(['jobId', 'mode', 'ms', 'ok', '', 'a.b', 'constructor'])] = r.pick(['x', '', 0, -0, NaN, 1.5, true, false, undefined]);
      const name = r.pick(['facelift.build', '', 'x'.repeat(200)]);
      const outcome = r.pick([42, undefined, null, 'done', new Error('boom'), 'string rejection', { code: 1 }]);
      const fails = r.chance(0.4);
      sentry.startSpan.mockClear();
      const p = traced(name, attrs, async () => { if (fails) throw outcome; return outcome; });
      if (fails) await expect(p, label).rejects.toBe(outcome);
      else await expect(p, label).resolves.toBe(outcome);
      const [opts] = sentry.startSpan.mock.calls[0] as unknown as [{ name: string; attributes: Record<string, unknown> }];
      expect(opts.name, label).toBe(name);
      expect(opts.attributes, label).toEqual(Object.fromEntries(Object.entries(attrs).filter(([, v]) => v !== undefined)));
    }
  });
});
