// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { CONCEPTS, WordAccent, conceptCss, smooth, spiral } from './FinaleAccents';
import { trimFrames, trimKeyframes } from '@/lib/burstMotion';

afterEach(cleanup);

const PALETTE = ['#ff7ea8', '#7fb1ff', '#f06af2', '#ffffff'];

describe('the path helpers', () => {
  it('draw smooth paths through points and spiral arcs, with nothing undefined in them', () => {
    expect(smooth([[0, 0], [1, 1], [2, 0]])).toMatch(/^M0 0C/);
    const arc = spiral(0, 0, 2, 9, -90, -60);
    expect(arc).toMatch(/^M/);
    expect(arc).not.toMatch(/NaN|undefined|Infinity/);
    // It starts at radius 2 straight up (angle -90 on screen) and ends at radius 9, 30 degrees on.
    const nums = arc.match(/-?\d+(\.\d+)?/g)!.map(Number);
    expect(nums[0]).toBeCloseTo(0, 1);
    expect(nums[1]).toBeCloseTo(-2, 1);
    const [x, y] = nums.slice(-2);
    expect(Math.hypot(x, y)).toBeCloseTo(9, 1);
    expect((Math.atan2(y, x) * 180) / Math.PI).toBeCloseTo(-60, 0);
  });
});

describe.each(CONCEPTS.map((c) => [c.id, c] as const))('the %s concept', (_, concept) => {
  it('has a label, a note and something to draw, in the finale\'s colours only', () => {
    expect(concept.label.length).toBeGreaterThan(0);
    expect(concept.note.length).toBeGreaterThan(0);
    expect(concept.lines.length + (concept.stars?.length ?? 0)).toBeGreaterThan(0);
    for (const line of concept.lines) { expect(PALETTE).toContain(line.colour); expect(line.d).not.toMatch(/NaN|undefined|Infinity/); expect(line.width).toBeGreaterThan(0); }
    for (const star of concept.stars ?? []) expect(PALETTE).toContain(star.colour);
  });

  it('only ever moves its lines forwards along their paths, and starts each with nothing drawn', () => {
    for (const line of concept.lines) {
      const frames = trimFrames(line.curves);
      expect(frames[0].front).toBe(0);
      for (let k = 1; k < frames.length; k++) {
        expect(frames[k].tail).toBeGreaterThanOrEqual(frames[k - 1].tail - 1e-9);
        expect(frames[k].front).toBeGreaterThanOrEqual(frames[k - 1].front - 1e-9);
        expect(frames[k].dot).toBeGreaterThanOrEqual(frames[k - 1].dot - 1e-9);
      }
      expect(frames[frames.length - 1].front).toBeLessThanOrEqual(100 + 1e-9);
    }
  });

  it('leaves something on the page once it is done (a line, a dot or a star)', () => {
    const stays = concept.lines.some((line) => /opacity: 1;$/.test(trimKeyframes('x', line.curves).rest)) || (concept.stars?.length ?? 0) > 0;
    expect(stays).toBe(true);
  });

  it('never animates a line\'s shape or weight: its keyframes change only its dash pattern and whether it is shown', () => {
    const css = conceptCss(concept);
    for (const block of css.match(/@keyframes [^{]+\{(.*?)\}\s*\}/g) ?? []) {
      const props = [...block.matchAll(/([a-z-]+):/g)].map((m) => m[1]);
      for (const prop of props) expect(['stroke-dasharray', 'stroke-dashoffset', 'opacity']).toContain(prop);
    }
    expect(css).toContain(`.reel-accent[data-accent="${concept.id}"]`);
    expect(css).toContain('prefers-reduced-motion: reduce');
    expect((css.match(/@keyframes /g) ?? []).length).toBe(concept.lines.length);
  });

  it('draws as an svg on the word: one path a hundred long per line, a star per star, waiting for the finale ([data-sent]) to start', () => {
    const { container } = render(<WordAccent concept={concept} />);
    const svg = container.querySelector('svg.reel-accent')!;
    expect(svg.getAttribute('data-accent')).toBe(concept.id);
    expect(svg.getAttribute('data-place')).toBe(concept.place);
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    const lines = svg.querySelectorAll('path.reel-accent__line');
    expect(lines).toHaveLength(concept.lines.length);
    for (const path of lines) expect(path.getAttribute('pathLength')).toBe('100');
    expect(svg.querySelectorAll('path.reel-accent__star')).toHaveLength(concept.stars?.length ?? 0);
    expect(svg.querySelector('style')).toBeNull(); // (its styles go beside the line: ConceptStyle)
    expect(conceptCss(concept)).toContain('.reel-stage[data-sent]');
  });
});

describe('the concepts together', () => {
  it('are all different, and include the ones built on the research (Google pop, Duolingo curtain, swish trio)', () => {
    const ids = CONCEPTS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ['pop', 'streaks', 'trio', 'circle', 'swash']) expect(ids).toContain(id);
    // The curtain is drawn behind the words; the rest over them.
    expect(CONCEPTS.find((c) => c.id === 'streaks')!.behind).toBe(true);
  });
});
