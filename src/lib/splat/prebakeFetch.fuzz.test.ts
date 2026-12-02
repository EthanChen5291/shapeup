// Fuzzing the prebake download path: whatever the .spz request does (missing, corrupt, truncated,
// a network error, a body that errors mid-stream), fetchPrebake ends with the right .splat rows
// (decoded from a good .spz, else the .splat itself) or an Error when the .splat fails too; and
// readWithProgress puts any chunking of a body back together exactly, reporting progress that
// only ever rises. Seeded: a failure names its seed; replay it with FUZZ_SEED=<seed>, look harder
// with FUZZ_RUNS=<n> (test/fuzz.ts).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fetchPrebake, readWithProgress, spzUrlFor } from './prebakeFetch';
import { encodeSpz, packSpz, unpackSpz } from './spz';
import { fuzzRuns, fuzzSeed, rng, type Rng } from '../../../test/fuzz';

beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); });

const randomBytes = (r: Rng, n: number) => Uint8Array.from({ length: n }, () => r.int(0, 255));
function cloud(r: Rng, n: number): Uint8Array {
  const out = randomBytes(r, n * 32);
  const v = new DataView(out.buffer);
  for (let i = 0; i < n; i++) for (let k = 0; k < 6; k++) v.setFloat32(i * 32 + k * 4, k < 3 ? r.range(-1, 1) : r.range(0.001, 0.2), true);
  return out;
}

/** A body delivered in random chunks (some empty), optionally erroring part way. */
function chunkedBody(r: Rng, bytes: Uint8Array, failAfter: number | null = null): ReadableStream<Uint8Array> {
  const chunks: Uint8Array[] = [];
  for (let at = 0; at < bytes.length;) {
    const n = r.chance(0.1) ? 0 : r.int(1, Math.max(1, Math.ceil(bytes.length / 3)));
    chunks.push(bytes.slice(at, at + n));
    at += n;
  }
  let i = 0;
  return new ReadableStream({
    pull(controller) {
      // (It errors before the end, however few chunks there are.)
      if (failAfter !== null && i >= Math.min(failAfter, chunks.length)) { controller.error(new TypeError('network reset')); return; }
      if (i < chunks.length) controller.enqueue(chunks[i++]);
      else controller.close();
    },
  });
}

describe('readWithProgress (fuzz)', () => {
  it('reassembles any chunking exactly, with progress that only rises and ends at the byte count', async () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(150); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const bytes = randomBytes(r, r.pick([0, 1, r.int(0, 3000)]));
      const length = r.pick([String(bytes.length), '', 'abc', '0', String(bytes.length + 7)]);
      const res = new Response(chunkedBody(r, bytes), { headers: length ? { 'Content-Length': length } : {} });
      const seen: Array<[number, number]> = [];
      const out = await readWithProgress(res, (loaded, total) => seen.push([loaded, total]));
      expect(new Uint8Array(out), label).toEqual(bytes);
      for (let i = 1; i < seen.length; i++) expect(seen[i][0], label).toBeGreaterThanOrEqual(seen[i - 1][0]);
      if (seen.length) expect(seen[seen.length - 1][0], label).toBe(bytes.length);
      for (const [, total] of seen) expect(total, label).toBe(Number(length) || 0);
    }
  });

  it('a body that errors part way rejects with an Error', async () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(60); run++) {
      const r = rng(seed + run);
      const res = new Response(chunkedBody(r, randomBytes(r, r.int(1, 500)), r.int(0, 3)));
      await expect(readWithProgress(res, () => {}), `FUZZ_SEED=${seed + run}`).rejects.toBeInstanceOf(Error);
    }
  });
});

describe('fetchPrebake (fuzz)', () => {
  it('ends on the right rows whatever the .spz request does, and fails with an Error only when the .splat does', async () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(40); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const rows = cloud(r, r.int(0, 40));
      const spzFile = await encodeSpz(rows);
      const spz = r.pick(['good', 'missing', 'garbage', 'truncated', 'throws', 'stream-error'] as const);
      const splat = r.pick(['good', 'good', 'good', 'missing', 'throws'] as const);
      const preferSpz = r.chance(0.8);
      const fetchImpl = vi.fn(async (url: string) => {
        if (url.endsWith('.spz')) {
          if (spz === 'throws') throw new TypeError('Failed to fetch');
          if (spz === 'missing') return new Response('nope', { status: 404 });
          const body = spz === 'good' ? spzFile : spz === 'truncated' ? spzFile.slice(0, r.int(0, spzFile.length - 1)) : randomBytes(r, r.int(0, 80));
          return new Response(spz === 'stream-error' ? chunkedBody(r, spzFile, r.int(0, 2)) : body as BodyInit);
        }
        if (splat === 'throws') throw new TypeError('Failed to fetch');
        if (splat === 'missing') return new Response('nope', { status: 403 });
        return new Response(chunkedBody(r, rows));
      }) as unknown as typeof fetch;
      const onProgress = r.chance(0.5) ? () => {} : undefined;
      let got: ArrayBuffer | null = null;
      try {
        got = await fetchPrebake('/prebakes/m/cut-1.splat', fetchImpl, { preferSpz, onProgress });
      } catch (err) {
        expect(err, label).toBeInstanceOf(Error);
      }
      const spzUsable = preferSpz && spz === 'good';
      if (spzUsable) expect(new Uint8Array(got!), label).toEqual(unpackSpz(packSpz(rows)));
      else if (splat === 'good') expect(new Uint8Array(got!), `${label}: spz ${spz}`).toEqual(rows);
      else expect(got, `${label}: spz ${spz}, splat ${splat}`).toBeNull();
      // A .spz that was truncated or garbage may still gunzip to a good file by chance only if the
      // bytes happen to be one; any rows that come back are whole rows.
      if (got) expect(got.byteLength % 32, label).toBe(0);
    }
  });

  it('spzUrlFor swaps a trailing .splat for .spz and leaves every other URL alone', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(300); run++) {
      const r = rng(seed + run);
      const stem = Array.from({ length: r.int(0, 20) }, () => r.pick([...'abc./?#=splatz%-_'])).join('');
      const url = stem + r.pick(['.splat', '.splat?v=1', '.SPLAT', '.spz', '', '.splat.splat']);
      const out = spzUrlFor(url);
      if (url.endsWith('.splat')) expect(out, `FUZZ_SEED=${seed + run}: ${url}`).toBe(url.slice(0, -'.splat'.length) + '.spz');
      else expect(out, `FUZZ_SEED=${seed + run}: ${url}`).toBe(url);
    }
  });
});
