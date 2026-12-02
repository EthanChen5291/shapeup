// Fuzzing the turntable lab's config and frame schedule: any query string gives params in their
// documented ranges (finite numbers, a #rrggbb or transparent background, same-origin paths), the
// hair floor keeps the head and only the hair rows at or above it, in order, and the frame
// schedule goes once round and holds every look for the same number of frames. Seeded: a failure
// names its seed; replay it with FUZZ_SEED=<seed>, look harder with FUZZ_RUNS=<n> (test/fuzz.ts).

import { describe, expect, it } from 'vitest';

import { TURNTABLE_DEFAULTS, dropHairBelow, parseTurntableParams, turntableFrame } from './turntable';
import { SPLAT_ROW } from '@/lib/splat/splatMerge';
import { fuzzRuns, fuzzSeed, rng, type Rng } from '../../../../test/fuzz';

const ORIGIN = 'https://shapeup.test';
const NUMBERS = ['', ' ', '0', '-0', '1e3', '1e400', '-1e400', 'NaN', 'Infinity', '-Infinity', '0x10', '1_000', '12px', '.5', '5.', '+7', '  42  ', '9'.repeat(400)];
const PATHS = ['/lab/a.splat', '/', '//evil.com/x', 'https://evil.com/x', 'lab/a.splat', '', '/./a', '/%2F%2Fevil.com', 'javascript:alert(1)', '/lab/a.splat?x=//y', '/..//evil.com'];

function query(r: Rng): URLSearchParams {
  const q = new URLSearchParams();
  const maybe = (k: string, v: () => string) => { if (r.chance(0.6)) q.set(k, v()); };
  maybe('base', () => r.pick(PATHS));
  maybe('meta', () => r.pick(PATHS));
  for (const k of ['size', 'fov', 'y', 'alpha', 'floor']) maybe(k, () => (r.chance(0.5) ? r.pick(NUMBERS) : String(r.range(-5000, 5000))));
  maybe('bg', () => r.pick(['transparent', '#f6ecd8', '#ABCDEF', '#abc', 'red', '#1234567', 'url(x)', '#00000g', '']));
  return q;
}

describe('parseTurntableParams (fuzz)', () => {
  it('everything in range: finite numbers, a valid background, same-origin paths', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(500); run++) {
      const r = rng(seed + run);
      const q = query(r);
      const label = `FUZZ_SEED=${seed + run}: ?${q}`;
      const p = parseTurntableParams(q);
      expect(Number.isInteger(p.size) && p.size >= 64 && p.size <= 2048, label).toBe(true);
      expect(p.fov >= 5 && p.fov <= 90, label).toBe(true);
      expect(Number.isFinite(p.y), label).toBe(true);
      expect(p.hairAlpha >= 0.1 && p.hairAlpha <= 16, label).toBe(true);
      expect(p.hairFloor === null || Number.isFinite(p.hairFloor), label).toBe(true);
      expect(p.bg === 'transparent' || /^#[0-9a-fA-F]{6}$/.test(p.bg), label).toBe(true);
      for (const path of [p.base, ...(p.meta === '' ? [] : [p.meta])]) {
        expect(new URL(path, ORIGIN).origin, `${label}: ${path}`).toBe(ORIGIN);
      }
      if (!q.has('base')) expect(p.base, label).toBe(TURNTABLE_DEFAULTS.base);
    }
  });

  // Fixed 2026-12-02 (the page is dev-only, notFound() in production): the same-origin check was a
  // string test (starts with '/', not '//'), but the URL parser reads a backslash as a slash and
  // drops tabs and newlines, so `/\evil.com` and `/<TAB>/evil.com` loaded from another origin. The
  // check now asks the URL parser.
  it('base=/\\evil.com falls back to the default (same origin)', () => {
    const p = parseTurntableParams(new URLSearchParams({ base: '/\\evil.com/head.splat' }));
    expect(new URL(p.base, ORIGIN).origin).toBe(ORIGIN);
    expect(p.base).toBe(TURNTABLE_DEFAULTS.base);
  });
  it('base=/<tab>/evil.com falls back to the default (same origin)', () => {
    const p = parseTurntableParams(new URLSearchParams({ base: '/\t/evil.com/head.splat' }));
    expect(new URL(p.base, ORIGIN).origin).toBe(ORIGIN);
  });
});

describe('dropHairBelow (fuzz)', () => {
  it('keeps every head row and exactly the hair rows at or above the floor, whole and in order', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(200); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const n = r.int(0, 60);
      const merged = new Uint8Array(n * SPLAT_ROW + r.pick([0, 0, r.int(1, 31)]));
      for (let i = 0; i < merged.length; i++) merged[i] = r.int(0, 255);
      const v = new DataView(merged.buffer);
      const zs = Array.from({ length: n }, () => (r.chance(0.05) ? r.pick([NaN, Infinity, -Infinity]) : r.range(-1, 1)));
      zs.forEach((z, i) => v.setFloat32(i * SPLAT_ROW + 8, z, true));
      const headRows = r.pick([0, n, r.int(0, n), n + 5, -3]);
      const floor = r.range(-1, 1);
      const out = dropHairBelow(merged, headRows, floor);
      const keep = zs.map((z, i) => i < headRows || Math.fround(z) >= floor);
      const kept = keep.flatMap((k, i) => (k ? [i] : []));
      if (kept.length === n) { expect(out, label).toBe(merged); continue; }
      expect(out.length, label).toBe(kept.length * SPLAT_ROW);
      kept.forEach((row, i) => expect(out.subarray(i * SPLAT_ROW, (i + 1) * SPLAT_ROW), `${label}: row ${row}`).toEqual(merged.subarray(row * SPLAT_ROW, (row + 1) * SPLAT_ROW)));
    }
  });
});

describe('turntableFrame (fuzz)', () => {
  it('one turn from the start angle; looks in order, each held for an equal share (±1 frame)', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(120); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const frames = r.pick([1, 2, r.int(1, 400), r.range(1, 400)]);
      const looks = r.pick([0, 1, r.int(1, 12), -2]);
      const start = r.range(-10, 10);
      const n = Math.max(1, Math.floor(frames)), L = Math.max(1, looks);
      const held = new Array(L).fill(0);
      let lastLook = 0;
      for (let k = 0; k < n; k++) {
        const f = turntableFrame(k, frames, looks, start);
        expect(f.angle - start >= 0 && f.angle - start < 2 * Math.PI, `${label}: frame ${k}`).toBe(true);
        expect(f.look >= lastLook && f.look < L, `${label}: frame ${k}`).toBe(true);
        lastLook = f.look;
        held[f.look]++;
        // Any frame number (negative, past the end, fractional) is the same as its place in the loop.
        const wrapped = turntableFrame(k + n * r.int(-3, 3) + r.next() * 0.99, frames, looks, start);
        expect(wrapped, `${label}: frame ${k} wrapped`).toEqual(f);
      }
      if (n >= L) expect(Math.max(...held) - Math.min(...held), `${label}: ${held}`).toBeLessThanOrEqual(1);
    }
  });
});
