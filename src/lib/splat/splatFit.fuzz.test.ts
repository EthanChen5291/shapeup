// Fuzzing the per-head measurements: they read a head .splat built by the GPU worker, so on random
// clouds (dense, sparse, ragged, at odd byte offsets) each answer is null or a finite number in
// its documented range, a planted hairline is found where it was planted, and the fit helpers keep
// their clamps for any input. Seeded: a failure names its seed; replay it with FUZZ_SEED=<seed>,
// look harder with FUZZ_RUNS=<n> (test/fuzz.ts).

import { describe, expect, it } from 'vitest';

import { HAIRLINE_OVERLAP, axisFitScale, crownFitScale, crownZ, hairlineFit, hairlineZ, headCenterX, headDepthY, headWidthX } from './splatFit';
import { SPLAT_ROW } from './splatMerge';
import { fuzzRuns, fuzzSeed, rng, type Rng } from '../../../test/fuzz';

type Row = { x: number; y: number; z: number; rgb?: [number, number, number]; a: number };

function pack(rows: Row[], { ragged = 0, offset = 0 } = {}): Uint8Array {
  const buf = new ArrayBuffer(offset + rows.length * SPLAT_ROW + ragged);
  const u8 = new Uint8Array(buf, offset);
  const v = new DataView(buf, offset);
  rows.forEach((row, i) => {
    const o = i * SPLAT_ROW;
    v.setFloat32(o, row.x, true); v.setFloat32(o + 4, row.y, true); v.setFloat32(o + 8, row.z, true);
    for (let k = 0; k < 3; k++) v.setFloat32(o + 12 + k * 4, 0.01, true);
    const [r, g, b] = row.rgb ?? [128, 128, 128];
    u8.set([r, g, b, row.a, 255, 128, 128, 128], o + 24);
  });
  return u8;
}

/** A random cloud over (and around) where a head sits, of a random density. */
function randomHead(r: Rng): Row[] {
  const n = r.pick([0, 5, r.int(0, 400), r.int(500, 4000)]);
  return Array.from({ length: n }, () => ({
    x: r.range(-0.4, 0.4), y: r.range(-0.4, 0.5), z: r.range(-0.3, 0.9),
    rgb: [r.int(0, 255), r.int(0, 255), r.int(0, 255)] as [number, number, number], a: r.int(0, 255),
  }));
}

const finiteOrNull = (v: number | null) => v === null || Number.isFinite(v);

describe('head measurements on random clouds (fuzz)', () => {
  it('each is null or finite and within its range: crown among the rows, hairline in its band, extents ≥ 0, centre inside them', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(60); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const rows = randomHead(r);
      const bytes = pack(rows, { ragged: r.pick([0, r.int(1, 31)]), offset: r.pick([0, 4, 8]) });
      const input = r.chance(0.5) ? bytes : bytes.slice().buffer;
      const crown = crownZ(input);
      expect(finiteOrNull(crown), label).toBe(true);
      if (crown !== null) expect(rows.some((row) => Math.fround(row.z) === crown), `${label}: crown ${crown} is no row's z`).toBe(true);
      const hairline = hairlineZ(input, crown);
      expect(finiteOrNull(hairline), label).toBe(true);
      if (hairline !== null) {
        expect(hairline, label).toBeGreaterThanOrEqual(0.15);
        expect(hairline, label).toBeLessThanOrEqual((crown ?? 0.66) - 0.08);
      }
      const width = headWidthX(input), depth = headDepthY(input), center = headCenterX(input);
      for (const v of [width, depth]) { expect(finiteOrNull(v), label).toBe(true); if (v !== null) expect(v, label).toBeGreaterThanOrEqual(0); }
      expect((width === null) === (center === null), label).toBe(true);
      if (center !== null) {
        const xs = rows.map((row) => row.x);
        expect(center, label).toBeGreaterThanOrEqual(Math.fround(Math.min(...xs)));
        expect(center, label).toBeLessThanOrEqual(Math.fround(Math.max(...xs)));
      }
    }
  });

  it('finds a planted hairline (forehead colour below, stubble colour above) within a bin, at any skin and stubble colours that differ enough', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(40); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const line = r.range(0.2, 0.5);
      const skin: [number, number, number] = [r.int(40, 230), r.int(30, 200), r.int(20, 180)];
      let stubble: [number, number, number];
      do stubble = [r.int(0, 255), r.int(0, 255), r.int(0, 255)];
      while (Math.hypot(...stubble.map((c, i) => (c - skin[i]) / 255)) < 0.3);
      const rows: Row[] = [];
      for (const xc of [-0.1, 0, 0.1]) {
        for (let i = 0; i < 700; i++) {
          const z = r.range(0, 0.66);
          rows.push({ x: xc + r.range(-0.04, 0.04), y: r.range(-0.3, -0.2), z, rgb: z < line ? skin : stubble, a: r.int(60, 255) });
        }
      }
      // Some unrelated rows: behind the face, transparent ones, far off to the side.
      for (let i = 0; i < 300; i++) rows.push({ x: r.range(-0.4, 0.4), y: r.range(0.01, 0.4), z: r.range(-0.2, 0.8), rgb: [r.int(0, 255), 0, 0], a: r.int(0, 255) });
      for (let i = r.int(0, rows.length - 1); i > 0; i--) { const j = r.int(0, i); [rows[i], rows[j]] = [rows[j], rows[i]]; }
      const z = hairlineZ(pack(rows), null);
      expect(z, `${label}: planted at ${line.toFixed(3)}`).not.toBeNull();
      expect(Math.abs((z as number) - line), `${label}: planted at ${line.toFixed(3)}, found ${z}`).toBeLessThanOrEqual(0.045);
    }
  });

  // Fixed 2026-12-02: a NaN coordinate used to pass every `<`/`>=` "outside" test (all false for
  // NaN), so the row was binned at index NaN (crownZ and hairlineZ threw a TypeError) or sorted
  // into the temple percentiles (headWidthX/headCenterX answered NaN, and axisFitScale passed it
  // on). A FaceLift head with one NaN Gaussian would have failed the whole try-on base load.
  // Non-finite rows are now left out, like rows outside the measured band.
  const nanRow = (over: Partial<Row>): Row => ({ x: 0, y: 0.15, z: 0.4, a: 200, ...over });
  it('crownZ leaves out a row whose x is NaN (minimal input: one row, x NaN)', () => {
    expect(crownZ(pack([nanRow({ x: NaN })]))).toBeNull();
  });
  it('hairlineZ leaves out a row whose z is NaN in front of the face (minimal input: one row x -0.1, y -0.2, z NaN)', () => {
    expect(hairlineZ(pack([nanRow({ x: -0.1, y: -0.2, z: NaN })]))).toBeNull();
  });
  it('headWidthX and headCenterX answer finite numbers when over 2% of the temple-band rows have x NaN (10 of 120)', () => {
    const rows = Array.from({ length: 120 }, (_, i) => nanRow({ x: i < 10 ? NaN : -0.08 + (i % 17) * 0.01, y: 0, z: 0.25 }));
    const w = headWidthX(pack(rows)), c = headCenterX(pack(rows));
    expect(w === null || Number.isFinite(w)).toBe(true);
    expect(c === null || Number.isFinite(c)).toBe(true);
    // The NaN rows are simply not there: the same answers as the 110 finite rows alone.
    expect(w).toBe(headWidthX(pack(rows.slice(10))));
    expect(c).toBe(headCenterX(pack(rows.slice(10))));
  });
  it('axisFitScale is 1 for a non-finite wearer measurement', () => {
    for (const wearer of [NaN, Infinity, -Infinity]) expect(axisFitScale(wearer, 0.3)).toBe(1);
  });
});

describe('fit helpers on any input (fuzz)', () => {
  const WEIRD = [NaN, Infinity, -Infinity, -0, 0, 1e308, -1e308, 5e-324];
  const num = (r: Rng) => (r.chance(0.15) ? r.pick(WEIRD) : r.range(-1, 1.5));

  it('crownFitScale is always in [0.7, 1]; axisFitScale in [0.85, 1.2] for a finite wearer (1 when unknown)', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(2000); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const s = crownFitScale(num(r), num(r), num(r));
      expect(s >= 0.7 && s <= 1, `${label}: ${s}`).toBe(true);
      const wearer = r.chance(0.2) ? null : r.chance(0.1) ? r.pick([0, -0, 1e-300, 1e300]) : r.range(-1, 2);
      const ref = r.chance(0.2) ? undefined : num(r);
      const a = axisFitScale(wearer, ref);
      if (wearer === null || ref === undefined || !(ref > 0)) expect(a, label).toBe(1);
      else expect(a >= 0.85 && a <= 1.2, `${label}: ${a}`).toBe(true);
    }
  });

  it('hairlineFit: finite, in its clamps, and continuous at the hairline (the house hairline lands where `wearer` says)', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(2000); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const anchor = r.range(-0.2, 0.2);
      const house = { anchorZ: anchor, crownZ: r.range(-0.2, 1), hairlineZ: r.chance(0.8) ? r.range(-0.2, 1) : undefined };
      const wearer = { crown: r.range(-0.5, 1.5), hairline: r.chance(0.8) ? r.range(-0.5, 1.5) : null };
      const fit = hairlineFit(wearer, house);
      expect(fit.anchor, label).toBe(anchor);
      expect(Number.isFinite(fit.scale), label).toBe(true);
      if (!fit.hairline) { expect(fit.scale >= 0.7 && fit.scale <= 1, `${label}: ${fit.scale}`).toBe(true); continue; }
      const { house: h, wearer: w, scaleBelow } = fit.hairline;
      expect(fit.scale >= 0.7 && fit.scale <= 1.25, `${label}: ${fit.scale}`).toBe(true);
      expect(scaleBelow >= 0.6 && scaleBelow <= 1.4, `${label}: ${scaleBelow}`).toBe(true);
      expect(Math.abs(anchor + (h - anchor) * scaleBelow - w), label).toBeLessThan(1e-12);
      // Unclamped, the fringe lands HAIRLINE_OVERLAP under the wearer's hairline.
      const raw = (wearer.hairline! - HAIRLINE_OVERLAP - anchor) / (h - anchor);
      if (raw >= 0.6 && raw <= 1.4) expect(Math.abs(w - (wearer.hairline! - HAIRLINE_OVERLAP)), label).toBeLessThan(1e-9);
    }
  });
});
