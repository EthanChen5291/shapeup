import { describe, expect, it } from 'vitest';
import { BURST_MOTIONS, REST, burstDuration, burstFrames, burstMotionCss, drawOut, snapOut, trimKeyframes } from './burstMotion';

const MOTIONS = ['snap', 'snap-short', 'two-beat'] as const;

describe('snapOut', () => {
  it('runs from 0 to 1 over its span, only rising, and is out at full speed at once (most of the way in the first third)', () => {
    expect(snapOut(-10, 90, 760)).toBe(0);
    expect(snapOut(0, 90, 760)).toBe(0);
    expect(snapOut(760, 90, 760)).toBe(1);
    expect(snapOut(2000, 90, 760)).toBe(1);
    let last = 0;
    for (let ms = 1; ms <= 760; ms += 7) { const v = snapOut(ms, 90, 760); expect(v).toBeGreaterThan(last); last = v; }
    expect(snapOut(760 / 3, 90, 760)).toBeGreaterThan(0.9);
    // Fastest at the start: the first 20 ms cover more than any later 20 ms.
    expect(snapOut(20, 90, 760)).toBeGreaterThan(snapOut(400, 90, 760) - snapOut(380, 90, 760));
  });
});

describe.each(MOTIONS)('the %s motion', (motion) => {
  const frames = burstFrames(motion);
  const rest = motion === 'snap-short' ? REST.short : REST.long;

  it('is listed, with a label and a note', () => {
    const listed = BURST_MOTIONS.find((m) => m.id === motion)!;
    expect(listed.label.length).toBeGreaterThan(0);
    expect(listed.note.length).toBeGreaterThan(0);
  });

  it('starts as nothing at the start of the path and ends at its resting place', () => {
    expect(frames[0]).toEqual({ ms: 0, tail: 0, front: 0, dot: 0 });
    const last = frames[frames.length - 1];
    expect(last.ms).toBe(burstDuration(motion));
    expect(last.tail).toBeCloseTo(rest.tail, 6);
    expect(last.front).toBeCloseTo(rest.front, 6);
    expect(last.dot).toBeCloseTo(rest.dot, 6);
  });

  it('only ever goes forwards: its tail, front and dot never move back, and stay in that order', () => {
    for (let k = 1; k < frames.length; k++) {
      expect(frames[k].ms).toBeGreaterThan(frames[k - 1].ms);
      expect(frames[k].tail).toBeGreaterThanOrEqual(frames[k - 1].tail - 1e-9);
      expect(frames[k].front).toBeGreaterThanOrEqual(frames[k - 1].front - 1e-9);
      expect(frames[k].dot).toBeGreaterThanOrEqual(frames[k - 1].dot - 1e-9);
    }
    for (const f of frames) { expect(f.tail).toBeLessThanOrEqual(f.front); expect(f.front).toBeLessThanOrEqual(f.dot); }
  });

  it('is out quickly: its front is a third of the way out within the first 120 ms of moving', () => {
    const early = frames.filter((f) => f.ms <= 120);
    expect(early[early.length - 1].front).toBeGreaterThan(rest.front / 3);
  });

  it('keeps the dot on the piece until near the end, then lets it go on ahead', () => {
    const quarter = frames.filter((f) => f.ms <= burstDuration(motion) / 4);
    for (const f of quarter) expect(f.dot - f.front).toBeCloseTo(0, 6);
    expect(frames[frames.length - 1].dot - frames[frames.length - 1].front).toBeGreaterThan(5);
  });

  it('writes keyframes for its dash pattern, scoped to its own data-motion, with a resting state and no motion when motion is reduced', () => {
    const css = burstMotionCss(motion);
    expect(css).toContain(`@keyframes reel-wave-${motion}`);
    expect(css).toContain(`.reel-rays[data-motion="${motion}"]`);
    expect(css).toContain('0% {');
    expect(css).toContain('100% {');
    expect(css).toContain('prefers-reduced-motion: reduce');
    // The creep outward after it is in still applies (--out), as for the first motion.
    expect(css).toContain('var(--out, 0)');
    expect(css).not.toMatch(/NaN|Infinity/);
  });
});

describe('Snap, settles short', () => {
  it('is long while it is quick and short once it slows: at its longest the piece is well over its resting length', () => {
    const frames = burstFrames('snap-short');
    const longest = Math.max(...frames.map((f) => f.front - f.tail));
    expect(longest).toBeGreaterThan(1.4 * (REST.short.front - REST.short.tail));
  });
});

describe('Two beats', () => {
  it('goes out in two pushes: the front slows to a drift between them, then speeds up again', () => {
    const frames = burstFrames('two-beat');
    const speed = (from: number, to: number) => {
      const at = (ms: number) => frames.reduce((best, f) => (Math.abs(f.ms - ms) < Math.abs(best.ms - ms) ? f : best));
      return (at(to).front - at(from).front) / (at(to).ms - at(from).ms);
    };
    const drift = speed(260, 350);
    expect(speed(360, 430)).toBeGreaterThan(2 * drift);
    expect(speed(0, 90)).toBeGreaterThan(2 * drift);
  });
});

describe('trimKeyframes', () => {
  const span = 400;
  it('hides a line until any of it is out, and hides it again once its tail has caught its front, unless it is meant to be a dot', () => {
    const gone = trimKeyframes('gone', { duration: span, front: (ms) => 100 * snapOut(ms, 60, span), tail: (ms) => 100 * snapOut(ms - 60, 80, span - 60), gap: () => 0 });
    expect(gone.keyframes).toMatch(/0% \{[^}]*opacity: 0;/);
    expect(gone.rest).toContain('opacity: 0;');
    const dot = trimKeyframes('dot', { duration: span, front: (ms) => 100 * snapOut(ms, 60, span), tail: (ms) => 100 * snapOut(ms, 60, span), gap: () => 0, dot: true });
    expect(dot.rest).toContain('opacity: 1;');
    const stays = trimKeyframes('stays', { duration: span, front: (ms) => 100 * drawOut(ms, span), tail: () => 0, gap: () => 0 });
    expect(stays.rest).toContain('opacity: 1;');
    expect(stays.rest).toContain('stroke-dashoffset: 0px;');
  });
  it('creeps on with the stage\'s --out only when asked to', () => {
    const c = { duration: span, front: (ms: number) => 80 * snapOut(ms, 60, span), tail: () => 0, gap: () => 0 };
    expect(trimKeyframes('a', c).rest).not.toContain('--out');
    expect(trimKeyframes('b', c, 10).rest).toContain('var(--out, 0) * 10px');
  });
});

describe('drawOut', () => {
  it('eases in and out from 0 to 1, only rising, slowest at both ends', () => {
    expect(drawOut(0, 500)).toBe(0);
    expect(drawOut(500, 500)).toBe(1);
    expect(drawOut(250, 500)).toBeCloseTo(0.5, 6);
    let last = 0;
    for (let ms = 5; ms <= 500; ms += 5) { const v = drawOut(ms, 500); expect(v).toBeGreaterThanOrEqual(last); last = v; }
    expect(drawOut(25, 500)).toBeLessThan(drawOut(260, 500) - drawOut(235, 500));
  });
});
