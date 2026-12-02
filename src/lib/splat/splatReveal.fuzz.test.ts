// Fuzzing the reveal helpers: for any progress the uniform and the ease stay in range and only
// rise with it, patching a material is idempotent whatever shader text it holds, and the outgoing
// source is chosen by the documented rule. Seeded: a failure names its seed; replay it with
// FUZZ_SEED=<seed>, look harder with FUZZ_RUNS=<n> (test/fuzz.ts).

import { describe, expect, it } from 'vitest';
import type * as THREE from 'three';

import { REVEAL_FEATHER, applySplatReveal, isSplatMaterial, nextOutgoingSrc, patchSplatMaterialForReveal, revealEase, revealUniformValue } from './splatReveal';
import { fuzzRuns, fuzzSeed, rng, type Rng } from '../../../test/fuzz';

const WEIRD = [-0, 0, 1, -1, 0.5, 1e-300, -1e-300, 1e308, -1e308, Infinity, -Infinity];
const t = (r: Rng) => (r.chance(0.2) ? r.pick(WEIRD) : r.range(-0.5, 1.5));

describe('reveal progress → uniform and ease (fuzz)', () => {
  it('stay finite and in range, and never fall as progress rises', () => {
    const seed = fuzzSeed();
    const top = 1 + REVEAL_FEATHER + 0.02;
    for (let run = 0; run < fuzzRuns(2000); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const [a, b] = [t(r), t(r)].sort((p, q) => p - q);
      for (const [lo, hi] of [[revealUniformValue(a), revealUniformValue(b)], [revealEase(a), revealEase(b)]]) {
        expect(Number.isFinite(lo) && Number.isFinite(hi), `${label}: ${a}, ${b}`).toBe(true);
        expect(hi, `${label}: ${a} → ${b}`).toBeGreaterThanOrEqual(lo);
      }
      expect(revealUniformValue(a), label).toBeGreaterThanOrEqual(0);
      expect(revealUniformValue(a), label).toBeLessThanOrEqual(top);
      expect(revealEase(a) >= 0 && revealEase(a) <= 1, label).toBe(true);
    }
    expect(revealUniformValue(null)).toBeGreaterThan(top); // "no reveal": past where any edge could be
    expect(revealEase(0)).toBe(0);
    expect(revealEase(1)).toBe(1);
  });

  // KNOWN GAP (reported, not fixed): NaN progress is not clamped (Math.min/max pass NaN through),
  // so the shader gets a NaN uniform and smoothstep's result is undefined. Nothing in the app is
  // known to pass NaN; pinned so a fix shows up.
  it.fails('KNOWN GAP: revealUniformValue(NaN) and revealEase(NaN) are NaN, not a value in range', () => {
    expect(Number.isFinite(revealUniformValue(NaN))).toBe(true);
    expect(Number.isFinite(revealEase(NaN))).toBe(true);
  });
});

describe('nextOutgoingSrc (fuzz)', () => {
  it('keeps the old source only for a real change while replacing, else null', () => {
    const seed = fuzzSeed();
    const srcs = [null, '', 'a.splat', 'b.splat', 'blob:x'];
    for (let run = 0; run < fuzzRuns(500); run++) {
      const r = rng(seed + run);
      const prev = r.pick(srcs), next = r.pick(srcs), replace = r.chance(0.5);
      const want = replace && prev && next && prev !== next ? prev : null;
      expect(nextOutgoingSrc(prev, next, replace), `FUZZ_SEED=${seed + run}`).toBe(want);
    }
  });
});

describe('patching a splat material (fuzz)', () => {
  const ANCHOR = 'float B = exp(A) * vColor.a;';
  const DECL = 'in vec3 vPosition;';
  function material(r: Rng) {
    const parts = ['void main() {', ANCHOR, DECL, 'gl_FragColor = vec4(1.0);', '}', 'float B = exp(A);', 'uniform float uReveal;'];
    const shader = Array.from({ length: r.int(0, 8) }, () => r.pick(parts)).join('\n');
    return { fragmentShader: shader, uniforms: { centerAndScaleTexture: { value: null } } as Record<string, { value: unknown }>, userData: {}, needsUpdate: false } as unknown as THREE.ShaderMaterial & { userData: { splatRevealPatched?: boolean } };
  }

  it('patches at most once, only when both anchors are there, and applying a reveal never throws', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(300); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const mat = material(r);
      expect(isSplatMaterial(mat), label).toBe(true);
      const canPatch = mat.fragmentShader.includes(ANCHOR) && mat.fragmentShader.includes(DECL);
      expect(patchSplatMaterialForReveal(mat), label).toBe(canPatch);
      const once = mat.fragmentShader;
      expect(patchSplatMaterialForReveal(mat), label).toBe(false);
      expect(mat.fragmentShader, label).toBe(once);
      for (let i = 0; i < 5; i++) applySplatReveal(mat, r.chance(0.2) ? null : t(r), r.chance(0.5));
      expect(mat.fragmentShader, label).toBe(once);
      if (canPatch) {
        expect(once.split('uniform float uRevealAbove;').length - 1, label).toBe(1);
        expect(Number.isFinite(mat.uniforms.uReveal.value as number), label).toBe(true);
      } else {
        expect('uRevealAbove' in mat.uniforms, label).toBe(false);
      }
    }
    for (const notOne of [null, undefined, {}, { fragmentShader: 'x' }, { fragmentShader: 1, uniforms: { centerAndScaleTexture: 1 } }, { fragmentShader: 'x', uniforms: {} }]) {
      expect(isSplatMaterial(notOne)).toBe(false);
    }
  });
});
