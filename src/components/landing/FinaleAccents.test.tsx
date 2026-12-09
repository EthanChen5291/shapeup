// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { FINALE_LINES, FinaleBurst, LAP, LAP_LAG, ORBIT, POP, START, finaleCss, smooth, spiral } from './FinaleAccents';
import { trimFrames, trimKeyframes } from '@/lib/landing/burstMotion';

afterEach(cleanup);

const PALETTE = ['#ff7ea8', '#7fb1ff', '#f06af2'];
const numbers = (d: string) => d.match(/-?\d+(\.\d+)?/g)!.map(Number);
const start = (d: string) => numbers(d).slice(0, 2) as [number, number];
const end = (d: string) => numbers(d).slice(-2) as [number, number];

describe('the path helpers', () => {
  it('draw smooth paths through points and spiral arcs, with nothing undefined in them', () => {
    expect(smooth([[0, 0], [1, 1], [2, 0]])).toMatch(/^M0 0C/);
    const arc = spiral(0, 0, 2, 9, -90, -60);
    expect(arc).not.toMatch(/NaN|undefined|Infinity/);
    // It starts at radius 2 straight up (angle -90 on screen) and ends at radius 9, 30 degrees on.
    expect(start(arc)[0]).toBeCloseTo(0, 1);
    expect(start(arc)[1]).toBeCloseTo(-2, 1);
    const [x, y] = end(arc);
    expect(Math.hypot(x, y)).toBeCloseTo(9, 1);
    expect((Math.atan2(y, x) * 180) / Math.PI).toBeCloseTo(-60, 0);
  });
});

describe('the finale\'s celebration: an orbit that leads into a pop', () => {
  it('is drawn in the finale\'s colours, every line a path with nothing undefined in it', () => {
    expect(FINALE_LINES).toEqual([...ORBIT, ...POP]);
    for (const line of FINALE_LINES) {
      expect(PALETTE).toContain(line.colour);
      expect(line.d).not.toMatch(/NaN|undefined|Infinity/);
      expect(line.width).toBeGreaterThan(0);
    }
  });

  it('only ever moves its lines forwards along their paths, and starts each with nothing drawn', () => {
    for (const line of FINALE_LINES) {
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

  it('never animates a line\'s shape or weight: its keyframes change only its dash pattern and whether it is shown', () => {
    const css = finaleCss();
    for (const block of css.match(/@keyframes [^{]+\{(.*?)\}\s*\}/g) ?? []) {
      for (const [, prop] of block.matchAll(/([a-z-]+):/g)) expect(['stroke-dasharray', 'stroke-dashoffset', 'opacity']).toContain(prop);
    }
    expect((css.match(/@keyframes /g) ?? []).length).toBe(FINALE_LINES.length);
    expect(css).toContain('.reel-stage[data-sent] .reel-accent');
    expect(css).toContain('prefers-reduced-motion: reduce');
  });

  describe('the orbit', () => {
    it('sends four comets out of the full stop and back into it (each loop starts and ends at the dot)', () => {
      expect(ORBIT).toHaveLength(4);
      for (const comet of ORBIT) {
        expect(Math.hypot(...start(comet.d))).toBeLessThan(0.8);
        expect(Math.hypot(...end(comet.d))).toBeLessThan(0.8);
      }
    });

    it('swings round in a little over half a second (540 ms: 40% quicker than the first lap of 760)', () => {
      expect(LAP).toBe(540);
      for (const comet of ORBIT) expect(comet.curves.duration).toBe(LAP + LAP_LAG);
    });

    it('is quick out of the dot and quick back in, hanging at the far side (its piece is longest leaving and arriving, shortest in between)', () => {
      const frames = trimFrames(ORBIT[0].curves);
      const len = (ms: number) => { const f = frames.reduce((b, x) => (Math.abs(x.ms - ms) < Math.abs(b.ms - ms) ? x : b)); return f.front - f.tail; };
      expect(len(LAP * 0.5)).toBeLessThan(len(LAP * 0.15));
      expect(len(LAP * 0.5)).toBeLessThan(len(LAP * 0.92));
    });
  });

  it('sets the orbit out 100 ms after the finale is sent (half a second sooner than the 600 it was), the pop counting from it', () => {
    expect(START).toBe(100);
    for (const comet of ORBIT) expect(comet.at).toBe(START);
    expect(finaleCss()).toContain(`linear ${START}ms backwards`);
  });

  it('brings every comet home on the same beat, swallowed by the dot (nothing of it left), and the pop goes off as they land', () => {
    const lands = ORBIT.map((c) => c.at + c.curves.duration);
    expect(new Set(lands).size).toBe(1);
    for (const comet of ORBIT) {
      const frames = trimFrames(comet.curves);
      const last = frames[frames.length - 1];
      expect(last.front - last.tail).toBeCloseTo(0, 6);
      expect(trimKeyframes('x', comet.curves).rest).toContain('opacity: 0;');
    }
    const firstPop = Math.min(...POP.map((l) => l.at));
    expect(firstPop).toBeGreaterThanOrEqual(ORBIT[0].at + LAP - 40);
    expect(firstPop).toBeLessThan(lands[0]);
  });

  it('pops strokes out of the full stop that come to rest as short pills, and leaves them (and the thrown dots) on the page', () => {
    for (const line of POP) {
      expect(Math.hypot(...start(line.d))).toBeGreaterThan(2); // (they start a little way out from the dot)
      expect(Math.hypot(...start(line.d))).toBeLessThan(3);
      expect(trimKeyframes('x', line.curves).rest).toContain('opacity: 1;');
    }
    // The thrown dots rest a little short of their paths' ends, so their dot is still on the path
    // (Safari drops a dash of no length, and one past the end is that).
    for (const dot of POP.filter((l) => l.curves.dot)) {
      const last = trimFrames(dot.curves).at(-1)!;
      expect(last.front).toBeLessThanOrEqual(99.5);
      expect(last.front).toBeGreaterThan(95);
    }
    const strokes = POP.filter((l) => !l.curves.dot);
    expect(strokes.length).toBeGreaterThanOrEqual(6);
    for (const stroke of strokes) {
      const last = trimFrames(stroke.curves).at(-1)!;
      expect(last.front - last.tail).toBeGreaterThan(5);
      expect(last.front - last.tail).toBeLessThan(25);
    }
  });

  it('draws as an svg: one path a hundred long per line, hidden from readers', () => {
    const { container } = render(<FinaleBurst />);
    const svg = container.querySelector('svg.reel-accent')!;
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    const paths = svg.querySelectorAll('path.reel-accent__line');
    expect(paths).toHaveLength(FINALE_LINES.length);
    for (const path of paths) expect(path.getAttribute('pathLength')).toBe('100');
    expect(svg.querySelector('style')).toBeNull(); // (its styles go beside the line: FinaleStyle)
  });
});
