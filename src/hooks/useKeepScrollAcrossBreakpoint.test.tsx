// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { useKeepScrollAcrossBreakpoint } from './useKeepScrollAcrossBreakpoint';

function Page() { useKeepScrollAcrossBreakpoint(); return null; }

// A made-up page: 10000 px long in an 800 px window; `phone` says which side of the breakpoint.
let y = 0, phone = false;
let changed: (() => void)[] = [];
let queued: FrameRequestCallback[] = [];
const frames = (n: number) => { for (let i = 0; i < n; i++) { const run = queued; queued = []; run.forEach((cb) => cb(0)); } };

beforeEach(() => {
  y = 0; phone = false; changed = []; queued = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { queued.push(cb); return queued.length; });
  vi.stubGlobal('cancelAnimationFrame', () => { queued = []; });
  vi.stubGlobal('matchMedia', () => ({ get matches() { return phone; }, addEventListener: (_: string, cb: () => void) => { changed.push(cb); }, removeEventListener: (_: string, cb: () => void) => { changed = changed.filter((c) => c !== cb); } }));
  Object.defineProperty(window, 'scrollY', { configurable: true, get: () => y });
  Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => 800 });
  Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, get: () => 10000 });
  window.scrollTo = ((_: number, to: number) => { y = to; }) as typeof window.scrollTo;
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('useKeepScrollAcrossBreakpoint', () => {
  it('puts the page back as far down as it was when the window crosses the breakpoint and the browser has sent it to the top', () => {
    render(<Page />);
    y = 4600; window.dispatchEvent(new Event('scroll'));
    // The window narrows: the browser resets the scroll (and says so) before the query reports.
    phone = true; y = 0; window.dispatchEvent(new Event('scroll'));
    changed.forEach((cb) => cb());
    expect(y).toBe(0); // not before the page has been laid out again
    frames(2);
    expect(y).toBe(4600);
  });

  it('leaves the page alone when it was at the top, and when nothing crossed', () => {
    render(<Page />);
    phone = true; changed.forEach((cb) => cb());
    frames(2);
    expect(y).toBe(0);
    y = 300; window.dispatchEvent(new Event('scroll'));
    frames(3);
    expect(y).toBe(300);
  });

  it('listens to nothing once unmounted', () => {
    const { unmount } = render(<Page />);
    expect(changed).toHaveLength(1);
    unmount();
    expect(changed).toHaveLength(0);
  });
});
