// Fuzzing the thumbnail capture rules: blank-frame detection on random pixel data (odd lengths,
// out-of-byte values, random options) never throws, and hiding more of a frame never makes a
// blank frame count as drawn; the capture schedule, view-change test and delay keep their rules
// for any numbers. Seeded: a failure names its seed; replay it with FUZZ_SEED=<seed>, look harder
// with FUZZ_RUNS=<n> (test/fuzz.ts).

import { describe, expect, it } from 'vitest';

import {
  THUMBNAIL_RETRY_EVERY_FRAMES, THUMBNAIL_SETTLE_FRAMES, THUMBNAIL_VIEW_IDLE_MS, isBlankFrame, isLegacyThumbnailKey,
  nextViewCaptureDelay, shouldAttemptCapture, viewChangedEnough, type ViewPose,
} from './thumbnailFrame';
import { fuzzRuns, fuzzSeed, rng, type Rng } from '../../../test/fuzz';

/** RGBA data: a backdrop (transparent, black or one colour) with a random share of drawn pixels. */
function frame(r: Rng): number[] {
  const pixels = r.pick([0, 1, 3, r.int(0, 400), r.int(400, 4000)]);
  const drawn = r.pick([0, 0.01, 0.05, r.next()]);
  const fill = r.pick([[0, 0, 0, 0], [0, 0, 0, 255], [r.int(0, 255), r.int(0, 255), r.int(0, 255), 255]]);
  const data: number[] = [];
  for (let p = 0; p < pixels; p++) {
    if (r.next() < drawn) data.push(r.int(0, 255), r.int(0, 255), r.int(0, 255), r.int(0, 255));
    else data.push(...fill);
  }
  for (let i = r.pick([0, 0, r.int(1, 3)]); i > 0; i--) data.push(r.int(0, 255)); // a ragged tail
  return data;
}

describe('isBlankFrame (fuzz)', () => {
  it('never throws; empty is blank; hiding drawn pixels (transparent or black) never turns blank into drawn', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(150); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const data = frame(r);
      const opts = r.chance(0.5) ? {} : { stride: r.int(1, 20), alphaFloor: r.int(0, 255), blackCeil: r.int(0, 255), voidFraction: r.next(), minLumaSpread: r.range(0, 40) };
      const blank = isBlankFrame(r.chance(0.5) ? data : Uint8ClampedArray.from(data), opts);
      expect(typeof blank, label).toBe('boolean');
      if (data.length < 4) expect(blank, label).toBe(true);
      if (!blank) continue;
      const hidden = data.slice();
      for (let p = 0; p + 3 < hidden.length; p += 4) if (r.chance(0.3)) { if (r.chance(0.5)) hidden[p + 3] = 0; else hidden.fill(0, p, p + 3); }
      expect(isBlankFrame(hidden, opts), label).toBe(true);
    }
  });

  it('a frame with a fifth of it drawn in varied colours is never blank (defaults)', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(100); run++) {
      const r = rng(seed + run);
      const pixels = r.int(700, 3000);
      const data: number[] = [];
      for (let p = 0; p < pixels; p++) {
        // Every 5th pixel drawn: two clearly different greys, on a transparent backdrop.
        if (p % 5 === 0) { const v = p % 10 === 0 ? 60 : 220; data.push(v, v, v, 255); } else data.push(0, 0, 0, 0);
      }
      expect(isBlankFrame(data), `FUZZ_SEED=${seed + run}`).toBe(false);
    }
  });
});

describe('capture schedule and view changes (fuzz)', () => {
  it('shouldAttemptCapture: never before settling, at settling, then every RETRY frames', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(1000); run++) {
      const r = rng(seed + run);
      const f = r.int(-10, 20000);
      const want = f === THUMBNAIL_SETTLE_FRAMES || (f > THUMBNAIL_SETTLE_FRAMES && (f - THUMBNAIL_SETTLE_FRAMES) % THUMBNAIL_RETRY_EVERY_FRAMES === 0);
      expect(shouldAttemptCapture(f), `FUZZ_SEED=${seed + run}: frame ${f}`).toBe(want);
    }
  });

  it('viewChangedEnough is symmetric and true for any first capture; the delay is never under the idle time', () => {
    const seed = fuzzSeed();
    const v3 = (r: Rng): [number, number, number] => [r.range(-5, 5), r.range(-5, 5), r.range(-5, 5)];
    for (let run = 0; run < fuzzRuns(1000); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const a: ViewPose = { position: v3(r), target: v3(r) };
      const b: ViewPose = r.chance(0.3) ? { position: [...a.position], target: [...a.target] } : { position: v3(r), target: v3(r) };
      const min = r.range(0, 3);
      expect(viewChangedEnough(a, b, min), label).toBe(viewChangedEnough(b, a, min));
      expect(viewChangedEnough(null, b, min), label).toBe(true);
      const now = r.range(0, 1e12), last = r.chance(0.2) ? 0 : now - r.range(-1e4, 1e5);
      expect(nextViewCaptureDelay(now, last), label).toBeGreaterThanOrEqual(THUMBNAIL_VIEW_IDLE_MS);
    }
  });

  it('isLegacyThumbnailKey: only thumbnails/… ending .jpg or .png', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(500); run++) {
      const r = rng(seed + run);
      const key = r.pick(['thumbnails/', 'Thumbnails/', 'x/thumbnails/', '', 'thumbnails']) + 'a'.repeat(r.int(0, 3)) + r.pick(['.jpg', '.png', '.webp', '.JPG', '.jpg?x', '']);
      expect(isLegacyThumbnailKey(key), `FUZZ_SEED=${seed + run}: ${key}`).toBe(key.startsWith('thumbnails/') && (key.endsWith('.jpg') || key.endsWith('.png')));
    }
    expect(isLegacyThumbnailKey(null)).toBe(false);
    expect(isLegacyThumbnailKey(undefined)).toBe(false);
  });
});
