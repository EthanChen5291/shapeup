// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { glideTo, pageScroller } from './glideTo';

// A made-up page: the target stands `targetTop` px down the document, the window is scrolled `y`.
let y = 0;
let targetTop = 5000;
let queued: FrameRequestCallback[] = [];
let clock = 0;
/** Run the next animation frame, `ms` later. */
const frame = (ms = 100) => { clock += ms; const run = queued; queued = []; run.forEach((cb) => cb(clock)); };
const target = () => {
  const el = document.createElement('div');
  el.getBoundingClientRect = () => ({ top: targetTop - y, bottom: targetTop - y + 10, left: 0, right: 10, width: 10, height: 10, x: 0, y: targetTop - y, toJSON() {} }) as DOMRect;
  return el;
};

beforeEach(() => {
  y = 0; targetTop = 5000; queued = []; clock = 0;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { queued.push(cb); return queued.length; });
  vi.stubGlobal('cancelAnimationFrame', () => { queued = []; });
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
  Object.defineProperty(window, 'scrollY', { configurable: true, get: () => y });
  window.scrollTo = ((_: number, to: number) => { y = to; }) as typeof window.scrollTo;
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('glideTo', () => {
  it('brings the target to its gap below the window top, moving forward all the way', () => {
    glideTo(target(), 80, 1000);
    const seen: number[] = [];
    for (let i = 0; i <= 11; i++) { frame(); seen.push(y); }
    expect(y).toBeCloseTo(5000 - 80, 6);
    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]);
    expect(queued).toHaveLength(0); // and it is over: nothing more is asked for
  });

  it('still lands on the target when the page above it gives back thousands of pixels half way (the story unpinning)', () => {
    glideTo(target(), 80, 1000);
    for (let i = 0; i < 6; i++) frame();
    expect(y).toBeGreaterThan(1500);
    // The story settles: 3000 px above the target go, and the page is scrolled back to match.
    targetTop -= 3000; y -= 3000;
    const from = y;
    frame();
    expect(y).toBeGreaterThanOrEqual(from); // it goes on from where the page now is, not back to an old line
    expect(y - from).toBeLessThan(1500); // and without a leap
    for (let i = 0; i < 8; i++) frame();
    expect(y).toBeCloseTo(2000 - 80, 6);
  });

  it('is stopped by the visitor: a wheel, a touch or a key ends it where it is', () => {
    for (const type of ['wheel', 'touchstart', 'keydown']) {
      y = 0;
      glideTo(target(), 0, 1000);
      frame(); frame(); frame();
      const at = y;
      window.dispatchEvent(new Event(type));
      for (let i = 0; i < 12; i++) frame();
      expect(y, type).toBe(at);
    }
  });

  it('a second one takes over from the first (a double click does not leave two fighting)', () => {
    const first = target();
    glideTo(first, 0, 1000);
    frame(); frame();
    targetTop = 1000;
    glideTo(target(), 0, 1000);
    for (let i = 0; i < 13; i++) frame();
    expect(y).toBeCloseTo(1000, 6);
  });

  it('with reduced motion it is simply there', () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }));
    glideTo(target(), 80, 1000);
    expect(y).toBe(4920);
    expect(queued).toHaveLength(0);
  });

  it('scrolls the body where the page scrolls inside it (a phone), the window otherwise', () => {
    expect(pageScroller().read()).toBe(0);
    pageScroller().write(120);
    expect(y).toBe(120);
    document.body.style.overflowY = 'auto';
    Object.defineProperty(document.body, 'scrollHeight', { configurable: true, get: () => 9000 });
    Object.defineProperty(document.body, 'clientHeight', { configurable: true, get: () => 800 });
    const inside = pageScroller();
    inside.write(640);
    expect(document.body.scrollTop).toBe(640);
    expect(inside.read()).toBe(640);
    expect(y).toBe(120); // the window was left alone
    document.body.style.overflowY = '';
  });
});
