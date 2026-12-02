// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

const KEY = 'test.scroll';

// A made-up page: the window scrolls (documentElement), `tall` px long in an 800 px window.
let top = 0, tall = 5000, navType: string | undefined, store: Map<string, string>;
let story: HTMLElement | null;

async function mount() {
  vi.resetModules(); // each test is a fresh page load of the module
  const { useRestoreScroll } = await import('./useRestoreScroll');
  function Page() { useRestoreScroll(KEY); return null; }
  return render(<Page />);
}
const frames = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

beforeEach(() => {
  vi.useFakeTimers();
  top = 0; tall = 5000; navType = 'navigate'; store = new Map(); story = null;
  vi.stubGlobal('sessionStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
  });
  vi.spyOn(performance, 'getEntriesByType').mockImplementation(() => (navType ? [{ type: navType } as PerformanceEntry] : []));
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => setTimeout(() => cb(0), 16) as unknown as number);
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
  Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => 800 });
  const root = document.documentElement;
  Object.defineProperty(document, 'scrollingElement', { configurable: true, get: () => root });
  Object.defineProperty(root, 'scrollHeight', { configurable: true, get: () => tall });
  Object.defineProperty(root, 'clientHeight', { configurable: true, get: () => 800 });
  Object.defineProperty(root, 'scrollTop', { configurable: true, get: () => top, set: (v: number) => { top = v; } });
  Object.defineProperty(document.body, 'scrollHeight', { configurable: true, get: () => 800 });
  Object.defineProperty(document.body, 'clientHeight', { configurable: true, get: () => 800 });
});
afterEach(() => { cleanup(); story?.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const saved = () => JSON.parse(store.get(KEY) ?? 'null') as { top: number; body: boolean; mode: string | null } | null;

describe('useRestoreScroll', () => {
  it('saves where the page is when it is left (pagehide), and on unmount', async () => {
    const view = await mount();
    top = 1200; document.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('pagehide'));
    expect(saved()).toEqual({ top: 1200, body: false, mode: null });
    top = 2000; document.dispatchEvent(new Event('scroll'));
    view.unmount();
    expect(saved()?.top).toBe(2000);
  });

  it('writes to storage at most every 250 ms while scrolling', async () => {
    await mount();
    top = 100; document.dispatchEvent(new Event('scroll'));
    top = 300; document.dispatchEvent(new Event('scroll'));
    expect(saved()).toBeNull();
    await frames(250);
    expect(saved()?.top).toBe(300);
  });

  it('restores the saved place on a reload', async () => {
    navType = 'reload';
    store.set(KEY, JSON.stringify({ top: 3000, body: false, mode: null }));
    await mount();
    await frames(100);
    expect(top).toBe(3000);
  });

  it('restores on <body> when that is what scrolled', async () => {
    navType = 'reload';
    store.set(KEY, JSON.stringify({ top: 3000, body: true, mode: null }));
    let bodyTop = 0;
    Object.defineProperty(document.body, 'scrollHeight', { configurable: true, get: () => 6000 });
    Object.defineProperty(document.body, 'scrollTop', { configurable: true, get: () => bodyTop, set: (v: number) => { bodyTop = v; } });
    await mount();
    await frames(100);
    expect(bodyTop).toBe(3000);
    expect(top).toBe(0);
  });

  it('does not restore on a fresh visit, and clears the saved place', async () => {
    store.set(KEY, JSON.stringify({ top: 3000, body: false, mode: null }));
    await mount();
    await frames(2000);
    expect(top).toBe(0);
    expect(store.has(KEY)).toBe(false);
  });

  it('does not restore if the visitor has already scrolled', async () => {
    navType = 'back_forward';
    store.set(KEY, JSON.stringify({ top: 3000, body: false, mode: null }));
    await mount();
    top = 40; // before the first layout frames run
    await frames(2000);
    expect(top).toBe(40);
  });

  it('waits for the page to get tall enough, then gives up quietly', async () => {
    navType = 'reload';
    store.set(KEY, JSON.stringify({ top: 3000, body: false, mode: null }));
    tall = 1000;
    await mount();
    await frames(800);
    expect(top).toBe(0);
    tall = 5000; // grew in time
    await frames(100);
    expect(top).toBe(3000);

    cleanup(); top = 0; tall = 1000;
    await mount();
    await frames(3000); // never tall enough: nothing happens, nothing throws
    tall = 5000;
    await frames(500);
    expect(top).toBe(0);
  });

  it('restores on a client-side return (popstate just before), not on a plain link visit', async () => {
    store.set(KEY, JSON.stringify({ top: 3000, body: false, mode: null }));
    vi.resetModules();
    const { useRestoreScroll } = await import('./useRestoreScroll');
    function Page() { useRestoreScroll(KEY); return null; }
    render(<Page />); // the first view of the module: a plain navigation, so: cleared
    await frames(10);
    cleanup();
    expect(store.has(KEY)).toBe(false);

    store.set(KEY, JSON.stringify({ top: 3000, body: false, mode: null }));
    render(<Page />); // later mount, no popstate: still the top
    await frames(100);
    expect(top).toBe(0);
    cleanup();

    store.set(KEY, JSON.stringify({ top: 3000, body: false, mode: null }));
    window.dispatchEvent(new PopStateEvent('popstate'));
    render(<Page />);
    await frames(100);
    expect(top).toBe(3000);
  });

  it('does not restore into a different layout of the problem story', async () => {
    navType = 'reload';
    story = document.createElement('div');
    story.className = 'story'; story.setAttribute('data-mode', 'scroll'); story.setAttribute('data-ready', 'true');
    document.body.appendChild(story);
    store.set(KEY, JSON.stringify({ top: 3000, body: false, mode: 'settled' }));
    await mount();
    await frames(2000);
    expect(top).toBe(0);

    cleanup();
    store.set(KEY, JSON.stringify({ top: 3000, body: false, mode: 'scroll' }));
    await mount();
    await frames(100);
    expect(top).toBe(3000);
  });

  it('keeps the place from before a click on a link to another page, though the router then scrolls to the top', async () => {
    const view = await mount();
    top = 600; document.dispatchEvent(new Event('scroll'));
    const link = document.createElement('a');
    link.href = '/contact';
    document.body.appendChild(link);
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    top = 0; document.dispatchEvent(new Event('scroll')); // the router's reset
    view.unmount();
    expect(saved()?.top).toBe(600);
    link.remove();
  });
});
