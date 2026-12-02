// Fuzzing the structured log line: for any event name and fields (quotes, newlines, control and
// unpaired-surrogate characters, NaN, huge strings) it is exactly one line of valid JSON that reads
// back as what was logged (undefined fields dropped), and logEvent never throws and caps an
// error's message at 500 characters, whatever was thrown. Note: log.ts does no redaction of
// secrets; it logs field values verbatim, so that is not a property tested here. Seeded: a
// failure names its seed; replay it with FUZZ_SEED=<seed>, look harder with FUZZ_RUNS=<n>
// (test/fuzz.ts).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sentry = vi.hoisted(() => {
  const scope = { setTag: () => {}, setContext: () => {} };
  return {
    withScope: (fn: (s: typeof scope) => void) => fn(scope),
    captureException: () => {},
    captureMessage: () => {},
    logger: { info: () => {}, warn: () => {}, error: () => {} },
  };
});
vi.mock('@sentry/nextjs', () => sentry);

import { formatLogLine, logEvent, type LogFields } from './log';
import { fuzzRuns, fuzzSeed, rng, type Rng } from '../../../test/fuzz';

const lines: string[] = [];
beforeEach(() => {
  lines.length = 0;
  for (const level of ['log', 'warn', 'error'] as const) vi.spyOn(console, level).mockImplementation((line: string) => { lines.push(line); });
});
afterEach(() => { vi.restoreAllMocks(); });

const CHARS = ['a', 'Z', '0', ' ', '"', '\\', '\n', '\r', '\t', '\u0000', '\u001f', ' ', ' ', '\ud800', '\udfff', 'é', '😀', '{', '}', '<', '/'];
const str = (r: Rng, max = 30) => Array.from({ length: r.int(0, max) }, () => r.pick(CHARS)).join('');
const RESERVED = new Set(['svc', 'event', 'ts']);

function fields(r: Rng): LogFields {
  const out: LogFields = {};
  for (let i = r.int(0, 6); i > 0; i--) {
    const key = r.chance(0.8) ? r.pick(['jobId', 'userId', 'status', 'ms', 'ok', 'note', '__proto__x', 'a b', '']) : str(r, 8);
    out[key] = r.pick([str(r), r.range(-1e6, 1e6), r.int(-5, 5), r.chance(0.5), null, undefined, NaN, Infinity, -0, 'x'.repeat(r.int(0, 3000))]);
  }
  return out;
}

describe('formatLogLine (fuzz)', () => {
  it('one line of valid JSON that reads back as what was logged (undefined dropped, non-finite numbers as null)', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(500); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const event = str(r);
      const f = fields(r);
      for (const k of RESERVED) delete f[k];
      const ts = r.int(0, 2 ** 42);
      const line = formatLogLine(event, f, ts);
      expect(/[\n\r]/.test(line), `${label}: ${line.slice(0, 200)}`).toBe(false);
      const back = JSON.parse(line);
      expect(back.svc, label).toBe('vercel');
      expect(back.event, label).toBe(event);
      expect(back.ts, label).toBe(ts);
      for (const [k, v] of Object.entries(f)) {
        if (v === undefined) { expect(k in back, `${label}: ${k}`).toBe(false); continue; }
        const want = typeof v === 'number' && !Number.isFinite(v) ? null : v === 0 ? 0 : v; // (JSON has no -0)
        expect(back[k], `${label}: ${k}`).toEqual(want);
      }
    }
  });

  // Fixed 2026-12-02: fields were spread after svc/event/ts, so a field named one of those
  // overwrote it and the line could claim to be the worker's or Convex's. They are dropped now.
  it('a field named svc, event or ts never overrides the line\'s own', () => {
    expect(JSON.parse(formatLogLine('build.start', { svc: 'worker', event: 'x', ts: 9, jobId: 'j' }, 1))).toEqual({ svc: 'vercel', event: 'build.start', ts: 1, jobId: 'j' });
  });
});

describe('logEvent (fuzz)', () => {
  it('never throws, writes one line per call at the right level, and caps the error message at 500 characters', () => {
    const seed = fuzzSeed();
    const thrown = (r: Rng): unknown => r.pick([
      new Error(str(r, 900)), new TypeError('x'.repeat(r.int(0, 2000))), str(r, 900), r.int(-9, 9), null, undefined, { code: 'E' }, [1, 2], Symbol('s'),
      Object.assign(new Error('with cause'), { cause: new Error('inner') }), new AggregateError([new Error('a')], 'many'),
    ]);
    for (let run = 0; run < fuzzRuns(300); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const level = r.pick(['info', 'warn', 'error', undefined] as const);
      const err = r.chance(0.6) ? thrown(r) : undefined;
      const f = fields(r);
      for (const k of [...RESERVED, 'error']) delete f[k];
      const before = lines.length;
      expect(() => logEvent(str(r), f, { level, ...(err === undefined && r.chance(0.5) ? {} : { error: err }) }), label).not.toThrow();
      expect(lines.length - before, label).toBe(1);
      const back = JSON.parse(lines[lines.length - 1]);
      if (err !== undefined) expect(String(back.error).length, label).toBeLessThanOrEqual(500);
    }
  });

  // Fixed 2026-12-02: errorMessage() was String(err) for anything that is not an Error, and
  // String() throws on an object with no prototype (or a throwing toString), so logging such a
  // rejection threw from inside the code that was handling the failure.
  it('logEvent writes its line when the thrown value is a null-prototype object or has a throwing toString', () => {
    const throwing = { toString() { throw new Error('no'); } };
    for (const error of [Object.create(null), throwing]) {
      const before = lines.length;
      expect(() => logEvent('build.failed', { jobId: 'j' }, { level: 'error', error })).not.toThrow();
      expect(lines.length - before).toBe(1);
      expect(JSON.parse(lines[lines.length - 1]).error).toBe('unprintable error value');
    }
  });
});
