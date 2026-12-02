// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

import HowItWorksSend from './HowItWorksSend';

// Safari in Low Power Mode starts a clip only in the visitor's own press: a start made by the
// page's clock is refused. The demo then stood on its stills for good, presses and all. Here the
// browser is one that refuses every start outside a press, and remembers which clips a press has
// started (those may be stopped and started again freely, as in Safari).
type Clip = { paused: boolean; started: boolean; time: number; sought: number[] };
const clipOf = new WeakMap<object, Clip>();
const clip = (el: object) => { let c = clipOf.get(el); if (!c) { c = { paused: true, started: false, time: 0, sought: [] }; clipOf.set(el, c); } return c; };
let undo: (() => void)[] = [];
afterEach(() => { cleanup(); undo.forEach((u) => u()); undo = []; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function lowPowerBrowser() {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  vi.stubGlobal('fetch', undefined);
  let now = performance.now(), next = 1;
  const queue = new Map<number, FrameRequestCallback>();
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { queue.set(next, cb); return next++; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { queue.delete(id); });
  const proto = HTMLMediaElement.prototype;
  const own = (name: string, get: (el: HTMLMediaElement) => unknown, set?: (el: HTMLMediaElement, v: never) => void) => {
    const was = Object.getOwnPropertyDescriptor(proto, name)!;
    Object.defineProperty(proto, name, { configurable: true, get(this: HTMLMediaElement) { return get(this); }, set: set ? function (this: HTMLMediaElement, v: never) { set(this, v); } : undefined });
    undo.push(() => Object.defineProperty(proto, name, was));
  };
  own('duration', () => 2);
  own('paused', (el) => clip(el).paused);
  own('seeking', () => false);
  own('readyState', () => 4);
  own('currentSrc', () => 'blob:clip');
  own('currentTime', (el) => clip(el).time, (el, v: number) => { clip(el).time = v; clip(el).sought.push(v); });
  own('playbackRate', () => 1, () => {});
  const state = { pressing: false, refusals: 0, inPress: [] as HTMLMediaElement[] };
  vi.spyOn(proto, 'play').mockImplementation(function (this: HTMLMediaElement) {
    const c = clip(this);
    if (state.pressing) { c.started = true; state.inPress.push(this); }
    if (!c.started) { state.refusals += 1; return Promise.reject(Object.assign(new Error('refused'), { name: 'NotAllowedError' })); }
    c.paused = false;
    return Promise.resolve();
  } as () => Promise<void>);
  vi.spyOn(proto, 'pause').mockImplementation(function (this: HTMLMediaElement) { clip(this).paused = true; } as () => void);
  return {
    state,
    /** A few animation frames, with the browser's answers to play() delivered between them. */
    async frames(count = 3) {
      for (let i = 0; i < count; i++) {
        now += 16;
        const due = [...queue.values()]; queue.clear();
        await act(async () => { for (const cb of due) cb(now); await Promise.resolve(); });
      }
    },
    press(button: HTMLElement) { state.pressing = true; state.inPress = []; fireEvent.click(button); state.pressing = false; return state.inPress; },
  };
}

describe('HowItWorksSend where a clip starts only in a press (Low Power Mode)', () => {
  const quick = (c: HTMLElement) => [...c.querySelectorAll<HTMLVideoElement>('video.reel-clip:not([data-slow])')];
  const send = () => screen.getByRole('button', { name: /^Send: / });

  it('stands on its stills until send is pressed; the press itself starts the clip on show, the one called for and the next ones, and they keep playing', async () => {
    const browser = lowPowerBrowser();
    const { container } = render(<HowItWorksSend />);
    const clips = quick(container);
    await browser.frames(4);
    // The clock's own starts were refused: nothing plays.
    expect(browser.state.refusals).toBeGreaterThan(0);
    expect(clips.every((c) => clip(c).paused)).toBe(true);
    const refusedSoFar = browser.state.refusals;
    await browser.frames(4);
    expect(browser.state.refusals).toBe(refusedSoFar); // and it does not keep asking

    // The press: started there and then, in the press (clip 0 is on show, 1 is called for, 2 and 3 come next).
    const first = browser.press(send());
    expect(new Set(first)).toEqual(new Set([clips[0], clips[1], clips[2], clips[3]]));
    await browser.frames(6);
    expect(clip(clips[1]).paused).toBe(false); // the cut called for is turning
    expect(browser.state.refusals).toBe(refusedSoFar); // nothing was refused after the press
    expect(clips[1].hasAttribute('data-off')).toBe(false); // and it is the one on show

    // Every press starts what the next ones will need: the fourth clip was not started until now.
    expect(clip(clips[4]).started).toBe(false);
    const second = browser.press(send());
    expect(second).toContain(clips[4]);
    await browser.frames(6);
    expect(clip(clips[2]).paused).toBe(false);
    expect(browser.state.refusals).toBe(refusedSoFar);
  });

  it('refused, every clip is put back to the start of its turn (his face); a press lines each clip up with the one on show before it starts it', async () => {
    const browser = lowPowerBrowser();
    const { container } = render(<HowItWorksSend />);
    const clips = quick(container);
    // The clips had got somewhere into their turns when the browser stopped them.
    for (const c of clips.slice(0, 3)) clip(c).time = 1.3;
    await browser.frames(4);
    expect(browser.state.refusals).toBeGreaterThan(0);
    for (const c of clips.slice(0, 3)) expect(clip(c).time).toBe(0); // left standing on his face, not wherever the turn had got to

    browser.press(send());
    await browser.frames(4);
    // The clip on show has turned a way round; the clip a second press will need was never started.
    clip(clips[0]).time = 0.9; clip(clips[1]).time = 0.9; clip(clips[2]).time = 0.9; clip(clips[3]).time = 0.9;
    clip(clips[4]).time = 0; clip(clips[4]).sought = [];
    const started = browser.press(send());
    expect(started).toContain(clips[4]);
    expect(clip(clips[4]).sought[0]).toBeCloseTo(0.9, 5); // put where the clip on show is, and only then started
  });

  it('keeping a cut starts the slow clip in that press too', async () => {
    const browser = lowPowerBrowser();
    const { container } = render(<HowItWorksSend />);
    await browser.frames(4);
    browser.press(send());
    await browser.frames(4);
    const slow = container.querySelector<HTMLVideoElement>('video.reel-clip[data-slow]')!;
    expect(slow.getAttribute('src')).toBeNull();
    const started = browser.press(screen.getByRole('button', { name: 'Keep this cut' }));
    expect(started).toContain(slow);
    expect(slow.getAttribute('src')).toMatch(/^\/landing_reel\/\w+\.mp4$/); // given its source there, so there is something to start
  });

  it('a browser that starts clips by itself is left alone: a press starts nothing of its own', async () => {
    const browser = lowPowerBrowser();
    // (Every clip counts as already started: nothing is ever refused.)
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (this: HTMLMediaElement) {
      if (browser.state.pressing) browser.state.inPress.push(this);
      clip(this).paused = false;
      return Promise.resolve();
    } as () => Promise<void>);
    render(<HowItWorksSend />);
    await browser.frames(4);
    expect(browser.press(send())).toEqual([]);
  });
});
