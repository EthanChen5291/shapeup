import { describe, expect, it } from 'vitest';
import { snapOut, trimKeyframes } from './burstMotion';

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

describe('trimKeyframes', () => {
  const span = 400;
  it('hides a line until any of it is out, and hides it again once its tail has caught its front, unless it is meant to be a dot', () => {
    const gone = trimKeyframes('gone', { duration: span, front: (ms) => 100 * snapOut(ms, 60, span), tail: (ms) => 100 * snapOut(ms - 60, 80, span - 60), gap: () => 0 });
    expect(gone.keyframes).toMatch(/0% \{[^}]*opacity: 0;/);
    expect(gone.rest).toContain('opacity: 0;');
    const dot = trimKeyframes('dot', { duration: span, front: (ms) => 100 * snapOut(ms, 60, span), tail: (ms) => 100 * snapOut(ms, 60, span), gap: () => 0, dot: true });
    expect(dot.rest).toContain('opacity: 1;');
    const stays = trimKeyframes('stays', { duration: span, front: (ms) => 80 * snapOut(ms, 60, span), tail: () => 0, gap: () => 0 });
    expect(stays.rest).toContain('opacity: 1;');
    expect(stays.rest).toContain('stroke-dashoffset: 0px;');
  });
  it('creeps on with the stage\'s --out only when asked to', () => {
    const c = { duration: span, front: (ms: number) => 80 * snapOut(ms, 60, span), tail: () => 0, gap: () => 0 };
    expect(trimKeyframes('a', c).rest).not.toContain('--out');
    expect(trimKeyframes('b', c, 10).rest).toContain('var(--out, 0) * 10px');
  });
});
