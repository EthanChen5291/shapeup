// Fuzzing the SPZ codec: the decoder reads bytes from the network (prebaked hair .spz files), so
// on random, corrupt and truncated input it either returns well-formed .splat rows or throws an
// Error, never anything else; and on random clouds pack → unpack keeps the format's stated
// precision. Seeded: a failure names its seed; replay it with FUZZ_SEED=<seed>, look harder with
// FUZZ_RUNS=<n> (test/fuzz.ts).

import { describe, expect, it } from 'vitest';

import { SPZ_MAGIC, SPZ_VERSION, decodeSpz, encodeSpz, packSpz, unpackSpz } from './spz';
import { fuzzRuns, fuzzSeed, rng, type Rng } from '../../../test/fuzz';

const ROW = 32;
const randomBytes = (r: Rng, n: number) => Uint8Array.from({ length: n }, () => r.int(0, 255));

/** A header that passes the magic and version checks, claiming `n` points. */
function header(n: number, fractionalBits = 12): Uint8Array {
  const out = new Uint8Array(16);
  const v = new DataView(out.buffer);
  v.setUint32(0, SPZ_MAGIC, true);
  v.setUint32(4, SPZ_VERSION, true);
  v.setUint32(8, n >>> 0, true);
  out[13] = fractionalBits;
  return out;
}
const concat = (a: Uint8Array, b: Uint8Array) => { const out = new Uint8Array(a.length + b.length); out.set(a); out.set(b, a.length); return out; };

/** Random .splat rows a head or a prebake could hold. */
function cloud(r: Rng, n: number): Uint8Array {
  const out = new Uint8Array(n * ROW);
  const v = new DataView(out.buffer);
  for (let i = 0; i < n; i++) {
    const o = i * ROW;
    for (let k = 0; k < 3; k++) v.setFloat32(o + k * 4, r.range(-2, 2), true);
    for (let k = 0; k < 3; k++) v.setFloat32(o + 12 + k * 4, Math.exp(r.range(-9.5, 5.5)), true);
    for (let k = 24; k < 32; k++) out[o + k] = r.int(0, 255);
  }
  return out;
}

/** What unpackSpz promised: whole .splat rows, finite positions and scales, scales positive. */
function expectWellFormedRows(rows: Uint8Array, label: string) {
  expect(rows.length % ROW, label).toBe(0);
  const v = new DataView(rows.buffer, rows.byteOffset, rows.byteLength);
  for (let o = 0; o < rows.length; o += ROW) {
    for (let k = 0; k < 6; k++) expect(Number.isFinite(v.getFloat32(o + k * 4, true)), `${label}: row ${o / ROW} float ${k}`).toBe(true);
    for (let k = 3; k < 6; k++) expect(v.getFloat32(o + k * 4, true), `${label}: row ${o / ROW} scale`).toBeGreaterThan(0);
  }
}

/** Runs `fn`; a throw must be an Error (a typed failure the loader can fall back on), never a string or undefined. */
function readOrError(fn: () => Uint8Array, label: string): Uint8Array | null {
  try {
    return fn();
  } catch (err) {
    expect(err, label).toBeInstanceOf(Error);
    return null;
  }
}

describe('unpackSpz on untrusted bytes (fuzz)', () => {
  it('random bytes, random headers and off-by-one bodies: rows that are well formed, or an Error', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(300); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const n = r.pick([0, 1, 2, r.int(0, 40), r.int(0, 0xffffffff), 0xffffffff, 0x80000000]);
      const body = n * 19;
      const kind = r.int(0, 3);
      let bytes: Uint8Array;
      if (kind === 0) bytes = randomBytes(r, r.int(0, 120));
      else if (kind === 1) bytes = concat(header(n, r.int(0, 255)), randomBytes(r, Math.min(4000, Math.max(0, body + r.int(-2, 2)))));
      else if (kind === 2) bytes = concat(header(r.int(0, 40), r.int(0, 255)), randomBytes(r, r.int(0, 800)));
      else { bytes = header(n); bytes = bytes.subarray(0, r.int(0, 16)); }
      // Sometimes a view into a bigger buffer, the way a fetch/gunzip result can be.
      if (r.chance(0.3)) { const pad = r.int(1, 9); const big = new Uint8Array(bytes.length + pad * 2); big.set(bytes, pad); bytes = big.subarray(pad, pad + bytes.length); }
      const rows = readOrError(() => unpackSpz(bytes), label);
      if (!rows) continue;
      const claimed = new DataView(bytes.buffer, bytes.byteOffset).getUint32(8, true);
      expect(rows.length, label).toBe(claimed * ROW);
      expectWellFormedRows(rows, label);
    }
  });

  it('every truncation of a good file is either refused or read whole (never a short read)', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(40); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const n = r.int(1, 12);
      const packed = packSpz(cloud(r, n));
      const cut = r.int(0, packed.length - 1);
      const rows = readOrError(() => unpackSpz(packed.subarray(0, cut)), `${label}, cut at ${cut}/${packed.length}`);
      expect(rows, `${label}, cut at ${cut}/${packed.length}`).toBeNull();
      // Bytes past the rotations (spherical harmonics the viewer ignores) are allowed and skipped.
      const longer = concat(packed, randomBytes(r, r.int(1, 30)));
      expect(unpackSpz(longer).length, label).toBe(n * ROW);
    }
  });
});

describe('packSpz → unpackSpz round trip (fuzz)', () => {
  it('keeps the format precision on random clouds: positions to 1/8192, scales ~3%, colour ±1, alpha exact', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(60); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const n = r.int(0, 50);
      const src = cloud(r, n);
      const back = unpackSpz(packSpz(src));
      expect(back.length, label).toBe(src.length);
      expectWellFormedRows(back, label);
      const sv = new DataView(src.buffer), bv = new DataView(back.buffer);
      for (let i = 0; i < n; i++) {
        const o = i * ROW;
        const at = `${label}, row ${i}`;
        for (let k = 0; k < 3; k++) {
          expect(Math.abs(bv.getFloat32(o + k * 4, true) - sv.getFloat32(o + k * 4, true)), at).toBeLessThanOrEqual(1 / 8192 + 1e-6);
          expect(Math.abs(bv.getFloat32(o + 12 + k * 4, true) / sv.getFloat32(o + 12 + k * 4, true) - 1), at).toBeLessThan(0.033);
          expect(Math.abs(back[o + 24 + k] - src[o + 24 + k]), at).toBeLessThanOrEqual(1);
        }
        expect(back[o + 27], at).toBe(src[o + 27]);
      }
      // Packing what came back again changes positions, alpha, colours and scales no further (their
      // quantisation is already done); a rotation can still move one step (w is rebuilt from x, y, z
      // and a component at the edge of its byte leaves |xyz| a hair over 1, e.g. FUZZ_SEED=94252227).
      const once = packSpz(back), twice = packSpz(unpackSpz(once));
      const rotAt = 16 + n * 16;
      expect(twice.subarray(0, rotAt), label).toEqual(once.subarray(0, rotAt));
      for (let i = rotAt; i < once.length; i++) expect(Math.abs(twice[i] - once[i]), `${label}, rotation byte ${i - rotAt}`).toBeLessThanOrEqual(1);
    }
  });

  it('packs NaN, ±Infinity, -0 and huge values without throwing, into bytes that read back finite', () => {
    const seed = fuzzSeed();
    const WEIRD = [NaN, Infinity, -Infinity, -0, 0, 3.4e38, -3.4e38, 1e-45, -1e-45, 5000, -5000];
    for (let run = 0; run < fuzzRuns(60); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const n = r.int(1, 8);
      const src = cloud(r, n);
      const v = new DataView(src.buffer);
      for (let i = 0; i < n * 6; i++) if (r.chance(0.5)) v.setFloat32(Math.floor(i / 6) * ROW + (i % 6) * 4, r.pick(WEIRD), true);
      expectWellFormedRows(unpackSpz(packSpz(src)), label);
    }
  });

  it('refuses .splat buffers that are not whole rows, with an Error', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(60); run++) {
      const r = rng(seed + run);
      const len = r.int(0, 400);
      const bytes = randomBytes(r, len);
      if (len % ROW === 0) expect(packSpz(bytes).length, `FUZZ_SEED=${seed + run}`).toBe(16 + (len / ROW) * 19);
      else expect(() => packSpz(bytes), `FUZZ_SEED=${seed + run}`).toThrow(Error);
    }
  });
});

describe('decodeSpz (gunzip + unpack) on untrusted files (fuzz)', () => {
  it('round-trips encodeSpz, and rejects random and truncated files with an Error', async () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(15); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const src = cloud(r, r.int(0, 30));
      const file = await encodeSpz(src);
      expect(await decodeSpz(file), label).toEqual(unpackSpz(packSpz(src)));
      expect(await decodeSpz(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer), label).toEqual(unpackSpz(packSpz(src)));
      const bad = r.chance(0.5) ? file.subarray(0, r.int(0, file.length - 1)) : randomBytes(r, r.int(0, 64));
      try {
        const rows = await decodeSpz(bad);
        expectWellFormedRows(rows, label); // (a cut that lands exactly on a gzip boundary may still read)
      } catch (err) {
        expect(err, label).toBeInstanceOf(Error);
      }
    }
  });
});
