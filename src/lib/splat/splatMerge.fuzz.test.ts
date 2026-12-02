// Fuzzing the head + hair merge: on random and ragged buffers (lengths that are not whole rows,
// empty clouds, odd byte offsets) and random fit options it keeps whole rows only, leaves the head
// rows' bytes alone except the alpha it was asked to gain, leaves the hair's colour and rotation
// alone, applies exactly the transform it documents to the hair's positions and scales, and keeps
// the vertical fit monotonic and continuous at the hairline. Seeded: a failure names its seed;
// replay it with FUZZ_SEED=<seed>, look harder with FUZZ_RUNS=<n> (test/fuzz.ts).

import { describe, expect, it } from 'vitest';

import { SPLAT_ROW, gainSplatAlpha, mergeSplatBuffers, mergeSplatBuffersWith, type MergeOptions } from './splatMerge';
import { hairlineFit } from './splatFit';
import { fuzzRuns, fuzzSeed, rng, type Rng } from '../../../test/fuzz';

const FLOATS = SPLAT_ROW / 4;

/** A cloud of `n` rows (positions about a head, small scales, random bytes), plus `ragged` stray bytes. */
function cloud(r: Rng, n: number, ragged = 0): ArrayBuffer {
  const out = new Uint8Array(n * SPLAT_ROW + ragged);
  for (let i = 0; i < out.length; i++) out[i] = r.int(0, 255);
  const v = new DataView(out.buffer);
  for (let i = 0; i < n; i++) for (let k = 0; k < 6; k++) v.setFloat32(i * SPLAT_ROW + k * 4, k < 3 ? r.range(-1, 1) : r.range(0.0005, 0.1), true);
  return out.buffer;
}

function options(r: Rng): MergeOptions {
  const o: MergeOptions = { k: r.range(0.2, 3) };
  if (r.chance(0.5)) o.kx = r.range(0.85, 1.2);
  if (r.chance(0.5)) o.ky = r.range(0.85, 1.2);
  if (r.chance(0.5)) { o.dx = r.range(-0.1, 0.1); o.dy = r.range(-0.1, 0.1); o.dz = r.range(-0.1, 0.1); }
  if (r.chance(0.5)) o.alpha = r.pick([1, r.range(0, 3)]);
  if (r.chance(0.5)) o.headAlpha = r.pick([1, r.range(0, 3)]);
  if (r.chance(0.3)) o.headAlphaAbove = { z: r.range(-0.5, 0.8), gain: r.range(0, 2) };
  if (r.chance(0.6)) {
    const anchor = r.range(-0.1, 0.1);
    o.zFit = r.chance(0.5)
      ? { anchor, scale: r.range(0.7, 1) }
      : hairlineFit({ crown: r.range(0.45, 0.8), hairline: r.range(0.15, 0.45) }, { anchorZ: anchor, crownZ: r.range(0.5, 0.75), hairlineZ: r.range(0.2, 0.45) });
  }
  return o;
}

/** The z the merge documents for a hair row at (already k/kx/ky-scaled) height z, before dz. */
function fittedZ(z: number, zFit: MergeOptions['zFit']): number {
  if (!zFit || !(z > zFit.anchor)) return z;
  const hl = zFit.hairline;
  if (hl && z < hl.house) return zFit.anchor + (z - zFit.anchor) * hl.scaleBelow;
  if (hl) return hl.wearer + (z - hl.house) * zFit.scale;
  return zFit.anchor + (z - zFit.anchor) * zFit.scale;
}

const f32 = Math.fround;
const close = (a: number, b: number) => Math.abs(a - b) <= 1e-5 * Math.max(1, Math.abs(b));

describe('mergeSplatBuffersWith (fuzz)', () => {
  it('whole rows only; head bytes untouched but for the alpha gain asked for; hair transformed exactly as documented', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(80); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const hn = r.pick([0, 1, r.int(0, 60)]), pn = r.pick([0, 1, r.int(0, 60)]);
      const head = cloud(r, hn, r.pick([0, 0, r.int(1, 31)]));
      const hair = cloud(r, pn, r.pick([0, 0, r.int(1, 31)]));
      const opts = options(r);
      const out = mergeSplatBuffersWith(head, hair, opts);
      expect(out.length, label).toBe((hn + pn) * SPLAT_ROW);

      const h = new Uint8Array(head), p = new Uint8Array(hair);
      const hv = new DataView(head), pv = new DataView(hair), ov = new DataView(out.buffer);
      const gain = (a: number, g: number) => Math.min(255, Math.round(a * g));
      for (let i = 0; i < hn; i++) {
        const o = i * SPLAT_ROW;
        const at = `${label}, head row ${i}`;
        // Everything but the alpha byte is the head's own.
        for (let b = 0; b < SPLAT_ROW; b++) if (b !== 27) expect(out[o + b], at).toBe(h[o + b]);
        let a = opts.headAlpha === undefined || opts.headAlpha === 1 ? h[o + 27] : gain(h[o + 27], opts.headAlpha);
        if (opts.headAlphaAbove && opts.headAlphaAbove.gain !== 1 && hv.getFloat32(o + 8, true) > opts.headAlphaAbove.z) a = gain(a, opts.headAlphaAbove.gain);
        expect(out[o + 27], at).toBe(a);
      }
      const { k, kx = 1, ky = 1, dx = 0, dy = 0, dz = 0, alpha = 1, zFit } = opts;
      for (let i = 0; i < pn; i++) {
        const o = i * SPLAT_ROW, m = (hn + i) * SPLAT_ROW;
        const at = `${label}, hair row ${i}`;
        // Colour and rotation are the hair's own; alpha gained (clamped to a byte).
        for (const b of [24, 25, 26, 28, 29, 30, 31]) expect(out[m + b], at).toBe(p[o + b]);
        expect(out[m + 27], at).toBe(alpha === 1 ? p[o + 27] : gain(p[o + 27], alpha));
        const x = f32(f32(pv.getFloat32(o, true) * k) * kx), y = f32(f32(pv.getFloat32(o + 4, true) * k) * ky), z = f32(pv.getFloat32(o + 8, true) * k);
        expect(close(ov.getFloat32(m, true), x + dx), `${at}: x`).toBe(true);
        expect(close(ov.getFloat32(m + 4, true), y + dy), `${at}: y`).toBe(true);
        expect(close(ov.getFloat32(m + 8, true), fittedZ(z, zFit) + dz), `${at}: z`).toBe(true);
        for (let s = 0; s < 3; s++) expect(ov.getFloat32(m + 12 + s * 4, true), `${at}: scale ${s}`).toBeGreaterThan(0);
      }
    }
  });

  it('the vertical fit only ever raises a row that was higher, and is continuous at the hairline', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(80); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const anchor = r.range(-0.1, 0.1);
      const zFit = hairlineFit({ crown: r.range(0.3, 0.9), hairline: r.chance(0.8) ? r.range(0.1, 0.5) : null }, { anchorZ: anchor, crownZ: r.range(0.45, 0.8), hairlineZ: r.chance(0.8) ? r.range(0.15, 0.45) : undefined });
      // Rows on a ladder of heights, merged with no other change.
      const zs = Array.from({ length: 200 }, (_, i) => -0.3 + i * 0.006);
      if (zFit.hairline) zs.push(zFit.hairline.house - 1e-6, zFit.hairline.house);
      zs.sort((a, b) => a - b);
      const hair = new ArrayBuffer(zs.length * SPLAT_ROW);
      zs.forEach((z, i) => new Float32Array(hair, i * SPLAT_ROW, 6).set([0, 0, z, 0.01, 0.01, 0.01]));
      const out = new Float32Array(mergeSplatBuffersWith(new ArrayBuffer(0), hair, { k: 1, zFit }).buffer);
      const fitted = zs.map((_, i) => out[i * FLOATS + 2]);
      for (let i = 1; i < fitted.length; i++) expect(fitted[i], `${label}: z ${zs[i - 1]} → ${zs[i]}`).toBeGreaterThanOrEqual(fitted[i - 1] - 1e-6);
      // Below the eye line nothing moves.
      zs.forEach((z, i) => { if (z <= anchor) expect(fitted[i], `${label}: z ${z}`).toBe(f32(z)); });
      if (zFit.hairline) {
        const j = zs.indexOf(zFit.hairline.house);
        expect(Math.abs(fitted[j] - fitted[j - 1]), `${label}: jump at the hairline`).toBeLessThan(1e-4);
      }
    }
  });

  it('the legacy signature is the same merge with dz = -dropZ', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(50); run++) {
      const r = rng(seed + run);
      const head = cloud(r, r.int(0, 10), r.int(0, 5)), hair = cloud(r, r.int(0, 10), r.int(0, 5));
      const k = r.range(0.5, 2), dropZ = r.range(-0.1, 0.1);
      expect(mergeSplatBuffers(head, hair, k, dropZ), `FUZZ_SEED=${seed + run}`).toEqual(mergeSplatBuffersWith(head, hair, { k, dz: -dropZ }));
    }
  });
});

describe('gainSplatAlpha (fuzz)', () => {
  it('copies (never aliases), changes only alpha bytes of whole rows, clamps at 255, and gain 1 is the identity', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(150); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const src = new Uint8Array(cloud(r, r.int(0, 20), r.int(0, 40)));
      const before = src.slice();
      const g = r.pick([1, 0, r.range(0, 4), 1e9]);
      const out = gainSplatAlpha(r.chance(0.5) ? src : src.buffer, g);
      expect(src, label).toEqual(before);
      expect(out.buffer === src.buffer, label).toBe(false);
      expect(out.length, label).toBe(src.length);
      for (let i = 0; i < src.length; i++) {
        const row = Math.floor(i / SPLAT_ROW);
        const isAlpha = i % SPLAT_ROW === 27 && (row + 1) * SPLAT_ROW <= src.length;
        expect(out[i], `${label}, byte ${i}`).toBe(isAlpha && g !== 1 ? Math.min(255, Math.round(src[i] * g)) : src[i]);
      }
    }
  });
});
