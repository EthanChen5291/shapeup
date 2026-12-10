// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import HowItWorksSend, { NAMES_PLACES, RING_GRADIENTS, SEND_SPOTLIGHT_MS, SWAP_WAIT_MS, TURN } from './HowItWorksSend';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REEL_LOOKS } from './HowItWorksReel';

function stubMatchMedia(reduced: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q.includes('prefers-reduced-motion') ? reduced : false,
    media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
  }));
}
/** jsdom has no object URLs: give it some for a test (afterEach takes them away again). */
function stubBlobUrls() {
  Object.assign(URL, { createObjectURL: () => 'blob:clip', revokeObjectURL: () => {} });
}

beforeEach(() => {
  // jsdom has no video playback: the clips stay on their stills, and the demo shows the cut called for at once.
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.stubGlobal('fetch', undefined); // no clips are fetched in jsdom
  stubMatchMedia(true); // most of what is checked here is about what a press does, not about timing
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  delete (URL as Partial<typeof URL>).createObjectURL;
  delete (URL as Partial<typeof URL>).revokeObjectURL;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ---- A fake video clock, for what the clips are made to do while they play. ----
// jsdom plays nothing, so the video properties the clock reads are given per element here, and the
// frame loop is run by hand (a test calls frame() for one animation frame).
type FakeVideo = {
  duration: number; currentTime: number; paused: boolean; seeking: boolean; readyState: number; playbackRate: number;
  /** Every value the component assigned to currentTime. */
  seeks: number[];
  /** The requestVideoFrameCallback waiting (where the browser has it), and the id it was given. */
  cb: ((now: number, frame: { mediaTime: number }) => void) | null;
  id: number;
};
const fakes = new WeakMap<object, FakeVideo>();
const fake = (el: object): FakeVideo => {
  let f = fakes.get(el);
  if (!f) { f = { duration: 2, currentTime: 0, paused: true, seeking: false, readyState: 4, playbackRate: 1, seeks: [], cb: null, id: 0 }; fakes.set(el, f); }
  return f;
};
let undo: (() => void)[] = [];
afterEach(() => { undo.forEach((u) => u()); undo = []; });

/** Motion on, the clips faked and the frame loop in hand. `vfc`: the browser has requestVideoFrameCallback. */
function clockHarness({ vfc }: { vfc: boolean }) {
  stubMatchMedia(false);
  let now = performance.now();
  let next = 1;
  const queue = new Map<number, FrameRequestCallback>();
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { queue.set(next, cb); return next++; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { queue.delete(id); });

  const proto = HTMLMediaElement.prototype;
  const own = (name: string, get: (f: FakeVideo) => unknown, set?: (f: FakeVideo, v: never) => void) => {
    const was = Object.getOwnPropertyDescriptor(proto, name)!;
    Object.defineProperty(proto, name, {
      configurable: true,
      get(this: HTMLMediaElement) { return get(fake(this)); },
      set: set ? function (this: HTMLMediaElement, v: never) { set(fake(this), v); } : undefined,
    });
    undo.push(() => Object.defineProperty(proto, name, was));
  };
  own('duration', (f) => f.duration);
  own('paused', (f) => f.paused);
  own('seeking', (f) => f.seeking);
  own('readyState', (f) => f.readyState);
  own('currentTime', (f) => f.currentTime, (f, v: number) => { f.seeks.push(v); f.currentTime = v; });
  own('playbackRate', (f) => f.playbackRate, (f, v: number) => { f.playbackRate = v; });
  vi.spyOn(proto, 'play').mockImplementation(function (this: HTMLMediaElement) { fake(this).paused = false; return Promise.resolve(); } as () => Promise<void>);
  vi.spyOn(proto, 'pause').mockImplementation(function (this: HTMLMediaElement) { fake(this).paused = true; } as () => void);

  const cancelled: number[] = [];
  let ids = 0;
  if (vfc) {
    const video = HTMLVideoElement.prototype as unknown as Record<string, unknown>;
    video.requestVideoFrameCallback = function (this: HTMLVideoElement, cb: (now: number, frame: { mediaTime: number }) => void) {
      const f = fake(this); f.cb = cb; f.id = ++ids; return f.id;
    };
    video.cancelVideoFrameCallback = function (this: HTMLVideoElement, id: number) { cancelled.push(id); const f = fake(this); if (f.id === id) f.cb = null; };
    undo.push(() => { delete video.requestVideoFrameCallback; delete video.cancelVideoFrameCallback; });
  }

  return {
    cancelled,
    /** One animation frame (16 ms on). */
    frame(ms = 16) {
      now += ms;
      const due = [...queue.entries()];
      queue.clear();
      act(() => { for (const [, cb] of due) cb(now); });
    },
    /** The browser puts one frame of this clip on screen, at mediaTime seconds in. */
    present(el: Element, mediaTime: number) {
      const f = fake(el);
      const cb = f.cb;
      f.cb = null;
      cb!(now, { mediaTime });
    },
  };
}
/** The section with its clock running: clips 0 (on show), 1 and 2 (the next ones) are playing, in step at 0.5 s of 2 s. */
function warm(vfc: boolean) {
  const h = clockHarness({ vfc });
  const view = render(<HowItWorksSend />);
  const clips = quick(view.container);
  h.frame(); h.frame();
  for (const i of [0, 1, 2]) expect(fake(clips[i]).paused).toBe(false);
  fake(clips[0]).currentTime = 0.5;
  fake(clips[1]).currentTime = 0.5;
  for (const c of clips) fake(c).seeks.length = 0;
  return { ...h, ...view, clips };
}

const stageOf = (c: HTMLElement) => c.querySelector('.reel-stage') as HTMLElement;
const send = () => screen.getByRole('button', { name: /^Send: / });
const keep = () => screen.getByRole('button', { name: 'Keep this cut' }) as HTMLButtonElement;
const lines = (c: HTMLElement) => [...c.querySelectorAll('.reel-line')];
const quick = (c: HTMLElement) => [...c.querySelectorAll<HTMLVideoElement>('video.reel-clip:not([data-slow])')];
const onShow = (c: HTMLElement) => quick(c).flatMap((v, i) => (v.hasAttribute('data-off') ? [] : [i]));
const typedText = (c: HTMLElement) => [...c.querySelectorAll('.reel-box .reel-char')].map((e) => e.textContent).join('');
const press = (n = 1) => { for (let i = 0; i < n; i++) fireEvent.click(send()); };

describe('HowItWorksSend', () => {
  it('is the press demo: one stage about a screen tall, no rail, no pause button, no pinned height', () => {
    const { container } = render(<HowItWorksSend />);
    const section = container.querySelector('section.reel') as HTMLElement;
    expect(section.getAttribute('data-mode')).toBe('press');
    expect(section.getAttribute('data-style')).toBe('studio');
    expect(section.style.height).toBe('');
    expect(container.querySelector('.reel-rail')).toBeNull();
    expect(container.querySelector('.reel-pause')).toBeNull();
    expect(quick(container)).toHaveLength(25);
    expect(container.querySelectorAll('video.reel-clip[data-slow]')).toHaveLength(1);
    for (const c of quick(container)) {
      expect(c.loop).toBe(true);
      expect(c.getAttribute('poster')).toMatch(/^\/landing_face1\/face1[a-z]?\.jpg$/);
    }
    expect(onShow(container)).toEqual([0]);
    expect(lines(container)).toHaveLength(0);
    expect(stageOf(container).hasAttribute('data-finale')).toBe(false);
    expect(stageOf(container).hasAttribute('data-sent')).toBe(false);
  });

  it('the send button has its moment the first time it is all on screen: data-spot for SEND_SPOTLIGHT_MS, once; and not at all with motion reduced', () => {
    vi.useFakeTimers();
    // Every observer made, with what it watches (the section has one of its own).
    const watches: { owner: object; call: (entries: { isIntersecting: boolean }[]) => void; el: Element; threshold: unknown; off: boolean }[] = [];
    vi.stubGlobal('IntersectionObserver', class {
      constructor(private call: (entries: { isIntersecting: boolean }[]) => void, private options?: { threshold?: unknown }) {}
      observe(el: Element) { watches.push({ owner: this, call: this.call, el, threshold: this.options?.threshold, off: false }); }
      unobserve() {}
      disconnect() { for (const w of watches) if (w.owner === this) w.off = true; }
    });
    stubMatchMedia(false);
    const first = render(<HowItWorksSend />);
    const watch = watches.find((w) => w.el === send() && !w.off)!;
    expect(watch.threshold).toBe(0.9); // all but all of it on screen
    expect(send().hasAttribute('data-spot')).toBe(false);
    act(() => watch.call([{ isIntersecting: false }]));
    expect(send().hasAttribute('data-spot')).toBe(false);
    expect(send().hasAttribute('data-ring')).toBe(false); // no ring until its moment
    act(() => watch.call([{ isIntersecting: true }]));
    expect(send().hasAttribute('data-spot')).toBe(true);
    expect(send().hasAttribute('data-ring'), 'its ring draws in with the moment').toBe(true);
    expect(send().querySelector('svg.reel-ring path')?.getAttribute('pathLength')).toBe('100');
    expect(watch.off).toBe(true); // once: it stops watching
    act(() => { vi.advanceTimersByTime(SEND_SPOTLIGHT_MS - 1); });
    expect(send().hasAttribute('data-spot')).toBe(true);
    act(() => { vi.advanceTimersByTime(1); });
    expect(send().hasAttribute('data-spot')).toBe(false);
    expect(send().hasAttribute('data-ring'), 'and stays after it').toBe(true);
    first.unmount();

    watches.length = 0;
    stubMatchMedia(true);
    render(<HowItWorksSend />);
    expect(watches.filter((w) => w.el === send() && !w.off)).toHaveLength(0);
    expect(send().hasAttribute('data-spot')).toBe(false);
  });

  it('on a phone has the prompt box at the sheet\'s foot and the newest name over the sheet (the stylesheet); a name\'s other places can be asked for in the address, in development only', () => {
    const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');
    const phone = css.slice(css.indexOf('/* A phone: the stage stands tall'));
    expect(phone).toContain('.reel[data-mode="press"] .reel-boxwrap--press { top: 75%; translate: 0 0; margin-top: 0; }');
    expect(phone).toContain('.reel[data-mode="press"] .reel-canvas { top: 9%; height: 71%; }'); // (its foot at 80%: the box is over that edge)
    expect(phone).toContain('.reel[data-mode="press"] .reel-rack { left: 6.5%; top: 1.4%; }');
    expect(phone).toContain('.reel[data-mode="press"] .reel-line[data-old] { opacity: 0; }');
    for (const place of NAMES_PLACES.filter((p) => p !== 'top')) expect(phone).toContain(`.reel[data-mode="press"][data-names="${place}"] .reel-rack {`);
    // With nothing asked for, the shipped place: no attribute.
    const plain = render(<HowItWorksSend />);
    expect(plain.container.querySelector('section.reel')!.hasAttribute('data-names')).toBe(false);
    plain.unmount();
    window.history.replaceState(null, '', '/?names=below');
    const asked = render(<HowItWorksSend />);
    expect(asked.container.querySelector('section.reel')!.getAttribute('data-names')).toBe('below');
    asked.unmount();
    window.history.replaceState(null, '', '/?names=sideways'); // (not a place)
    const wrong = render(<HowItWorksSend />);
    expect(wrong.container.querySelector('section.reel')!.hasAttribute('data-names')).toBe(false);
    wrong.unmount();
    vi.stubEnv('NODE_ENV', 'production');
    window.history.replaceState(null, '', '/?names=below');
    const live = render(<HowItWorksSend />);
    expect(live.container.querySelector('section.reel')!.hasAttribute('data-names')).toBe(false);
    live.unmount();
    vi.unstubAllEnvs();
    window.history.replaceState(null, '', '/');
  });

  it('takes the variant prop onto data-style', () => {
    const { container } = render(<HowItWorksSend variant="night" />);
    expect(container.querySelector('section.reel')!.getAttribute('data-style')).toBe('night');
  });

  it('fetches the quick clips from /landing_face1 as blobs, and has the slow clip ask for nothing until a cut is kept', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => { asked.push(url); return { blob: async () => new Blob(['x']) }; });
    stubBlobUrls();
    const { container } = render(<HowItWorksSend />);
    await waitFor(() => expect(asked).toHaveLength(25));
    for (const url of asked) expect(url).toMatch(/^\/landing_face1\/face1[a-z]?\.mp4$/);
    expect(asked[0]).toBe('/landing_face1/face1.mp4');
    const slow = container.querySelector('video.reel-clip[data-slow]')!;
    expect(slow.hasAttribute('src')).toBe(false);
    expect(slow.hasAttribute('data-off')).toBe(true);
  });

  it('types the first request into the box (a letter every 26 ms after a 220 ms wait), whole at once in reduced motion', () => {
    // Reduced motion: whole at once.
    const { container } = render(<HowItWorksSend />);
    expect(typedText(container)).toBe(REEL_LOOKS[0].message);
    cleanup();

    stubMatchMedia(false);
    vi.useFakeTimers();
    const { container: live } = render(<HowItWorksSend />);
    const text = REEL_LOOKS[0].message;
    expect(typedText(live)).toBe('');
    act(() => { vi.advanceTimersByTime(219); });
    expect(typedText(live)).toBe('');
    act(() => { vi.advanceTimersByTime(2); });
    expect(typedText(live)).toBe(text.slice(0, 1));
    act(() => { vi.advanceTimersByTime(26 * 4); });
    expect(typedText(live)).toBe(text.slice(0, 5));
    act(() => { vi.advanceTimersByTime(26 * text.length); });
    expect(typedText(live)).toBe(text);
    // The cue and the ready send button appear once it is whole, before the first press.
    expect(live.querySelector('.reel-cue--press')!.hasAttribute('data-on')).toBe(true);
    expect(live.querySelector('.reel-cue--press')!.textContent).toBe('Press send');
    expect(send().hasAttribute('data-ready')).toBe(true);
  });

  it('sets a request longer than the box smaller (--fit on the text, from the unseen whole-request ghost) and leaves one that fits alone', () => {
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect');
    const room = vi.spyOn(Element.prototype, 'clientWidth', 'get');
    const text = (c: HTMLElement) => c.querySelector<HTMLElement>('.reel-box__text')!;
    rect.mockReturnValue({ width: 300 } as DOMRect);
    room.mockReturnValue(200);
    const { container, unmount } = render(<HowItWorksSend />);
    expect(container.querySelector('.reel-box__ghost')!.textContent).toBe(REEL_LOOKS[0].message);
    expect(parseFloat(text(container).style.getPropertyValue('--fit'))).toBeCloseTo((199 * 0.985) / 300, 3);
    unmount();
    room.mockReturnValue(400); // it fits: nothing is set, so the text keeps its own size
    const { container: fits } = render(<HowItWorksSend />);
    expect(text(fits).style.getPropertyValue('--fit')).toBe('');
  });

  it('names the request in the send button: "Send: " and the message', () => {
    const { container } = render(<HowItWorksSend />);
    expect(send().getAttribute('aria-label')).toBe(`Send: ${REEL_LOOKS[0].message}`);
    expect(screen.getByRole('button', { name: `Send: ${REEL_LOOKS[0].message}` })).toBe(send());
    press();
    expect(send().getAttribute('aria-label')).toBe(`Send: ${REEL_LOOKS[1].message}`);
    expect(container.querySelector('button.reel-send:not(.reel-keep)')).toBe(send());
  });

  it('a press names the cut on the rack, shows that cut\'s clip, and types the next request', () => {
    const { container } = render(<HowItWorksSend />);
    press();
    expect(lines(container)).toHaveLength(1);
    expect(lines(container)[0].querySelector('.reel-line__t')!.textContent).toBe(`01${REEL_LOOKS[0].label}`);
    expect(lines(container)[0].hasAttribute('data-old')).toBe(false);
    expect(onShow(container)).toEqual([1]); // the look's clip: index look + 1
    expect(typedText(container)).toBe(REEL_LOOKS[1].message);
    expect(send().hasAttribute('data-ready')).toBe(false);
    expect(container.querySelector('.reel-cue--press')!.hasAttribute('data-on')).toBe(false);
    press();
    expect(lines(container)).toHaveLength(2);
    expect(lines(container)[0].hasAttribute('data-old')).toBe(true);
    expect(lines(container)[1].hasAttribute('data-old')).toBe(false);
    expect(lines(container)[1].querySelector('.reel-line__t')!.textContent).toContain(REEL_LOOKS[1].label);
    expect(onShow(container)).toEqual([2]);
    expect(typedText(container)).toBe(REEL_LOOKS[2].message);
    // Only the first clip stays still, and the one on show lands with a pop.
    expect(container.querySelectorAll('.reel-clip[data-pop]')).toHaveLength(1);
  });

  it('keeps one clip drawn after every press', () => {
    const { container } = render(<HowItWorksSend />);
    for (let i = 0; i < 6; i++) { press(); expect(onShow(container)).toHaveLength(1); }
  });

  it('with motion, the cut on show follows the press once its clip is in step (at once, here, as no clip has a duration)', async () => {
    stubMatchMedia(false);
    const { container } = render(<HowItWorksSend />);
    press();
    await waitFor(() => expect(onShow(container)).toEqual([1]));
    expect(lines(container)).toHaveLength(1);
  });

  it('with motion reduced the send button wears its ring at once; a press does not take it away but gives it the next gradient, round and round', () => {
    render(<HowItWorksSend />); // (reduced motion, as stubbed for these tests; in jsdom the section is on screen, so seen)
    const colours = () => [...send().querySelectorAll<SVGStopElement>('svg.reel-ring stop')].map((stop) => stop.style.stopColor);
    expect(send().hasAttribute('data-ring')).toBe(true);
    expect(RING_GRADIENTS.length).toBeGreaterThanOrEqual(4);
    for (const g of RING_GRADIENTS) expect(g).toHaveLength(5);
    expect(new Set(RING_GRADIENTS.map((g) => g.join())).size).toBe(RING_GRADIENTS.length);
    const seen: string[] = [colours().join()];
    for (let i = 1; i <= RING_GRADIENTS.length; i++) {
      press();
      expect(send().hasAttribute('data-ring'), `after press ${i}`).toBe(true);
      seen.push(colours().join());
    }
    expect(colours()).toHaveLength(5);
    for (let i = 1; i < seen.length; i++) expect(seen[i], `press ${i} changes it`).not.toBe(seen[i - 1]);
    expect(seen[RING_GRADIENTS.length], 'and after them all, the first again').toBe(seen[0]);
  });

  it('keep is disabled until a request has been sent, then enabled', () => {
    render(<HowItWorksSend />);
    expect(keep().disabled).toBe(true);
    fireEvent.click(keep());
    expect(screen.queryByText('Saved')).not.toBeNull(); // in the markup, but not on show:
    press();
    expect(keep().disabled).toBe(false);
  });

  it('keeping shows the finale (reduced motion: sent at once): Saved, Try another, the hello line, four rays and three single-path waves', () => {
    const { container } = render(<HowItWorksSend />);
    const stage = stageOf(container);
    const finale = container.querySelector('.reel-finale')!;
    expect(finale.getAttribute('aria-hidden')).toBe('true');
    press(3);
    fireEvent.click(keep());
    expect(stage.hasAttribute('data-finale')).toBe(true);
    expect(stage.hasAttribute('data-sent')).toBe(true);
    expect(stage.style.getPropertyValue('--fin')).toBe('1');
    expect(finale.hasAttribute('aria-hidden')).toBe(false);
    expect(finale.querySelector('.reel-finale__saved')!.textContent).toBe('Saved');
    expect(finale.querySelector('.reel-finale__line')!.textContent).toBe('Say hello to your token for success.');
    expect(screen.getByRole('button', { name: 'Try another' })).toBeTruthy();
    // The celebration: the orbit into a pop, drawn on the line's last word (its lines a hundred long each, trimmed in CSS).
    const burst = finale.querySelector('.reel-finale__last svg.reel-accent')!;
    expect(burst.querySelectorAll('path.reel-accent__line').length).toBeGreaterThan(10);
    for (const path of burst.querySelectorAll('path')) expect(path.getAttribute('pathLength')).toBe('100');
    expect(container.querySelector('.reel-canvas .reel-delivered')!.textContent).toBe('Delivered');
    // The box is hidden from readers, the cut on show is the last one sent, and the slow clip is asked for.
    expect(container.querySelector('.reel-boxwrap')!.getAttribute('aria-hidden')).toBe('true');
    expect(onShow(container)).toEqual([3]);
    expect(container.querySelector('video.reel-clip[data-slow]')!.getAttribute('src')).toBe(`/landing_reel/${REEL_LOOKS[2].clip}.mp4`);
    // Sending does nothing while kept (the box is hidden from readers, so the button is found by class).
    fireEvent.click(container.querySelector('.reel-box .reel-send')!);
    expect(lines(container)).toHaveLength(3);
    expect(screen.getByText(/^Saved: /).textContent).toBe(`Saved: ${REEL_LOOKS[2].label}`);
  });

  it('with motion the finale comes in over 560 ms, data-finale first and data-sent when --fin reaches 1', async () => {
    stubMatchMedia(false);
    const { container } = render(<HowItWorksSend />);
    press();
    fireEvent.click(keep());
    const stage = stageOf(container);
    await waitFor(() => expect(stage.hasAttribute('data-finale')).toBe(true));
    await waitFor(() => expect(stage.hasAttribute('data-sent')).toBe(true), { timeout: 3000 });
    expect(stage.style.getPropertyValue('--fin')).toBe('1');
  });

  it('"Try another" takes the finale away and the demo is where it was', () => {
    const { container } = render(<HowItWorksSend />);
    press(2);
    fireEvent.click(keep());
    expect(stageOf(container).hasAttribute('data-sent')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Try another' }));
    expect(stageOf(container).hasAttribute('data-finale')).toBe(false);
    expect(stageOf(container).hasAttribute('data-sent')).toBe(false);
    expect(container.querySelector('.reel-finale')!.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('.reel-boxwrap')!.hasAttribute('aria-hidden')).toBe(false);
    expect(lines(container)).toHaveLength(2);
    expect(onShow(container)).toEqual([2]);
    press();
    expect(lines(container)).toHaveLength(3);
    expect(onShow(container)).toEqual([3]);
  });

  it('the rack never holds more than seven lines, newest last and not old, numbered by how many were sent', () => {
    const { container } = render(<HowItWorksSend />);
    for (let i = 1; i <= 12; i++) {
      press();
      const shown = lines(container);
      expect(shown).toHaveLength(Math.min(7, i));
      expect(shown[shown.length - 1].hasAttribute('data-old')).toBe(false);
      expect(shown.slice(0, -1).every((l) => l.hasAttribute('data-old'))).toBe(true);
      expect(shown[shown.length - 1].querySelector('.reel-line__i')!.textContent).toBe(String(i).padStart(2, '0'));
    }
    expect(lines(container)[0].querySelector('.reel-line__i')!.textContent).toBe('06');
  });

  it('after the 24th request they come round again: the 25th press sends the first look once more', () => {
    const { container } = render(<HowItWorksSend />);
    press(23);
    expect(send().getAttribute('aria-label')).toBe(`Send: ${REEL_LOOKS[23].message}`);
    press();
    expect(onShow(container)).toEqual([24]);
    expect(typedText(container)).toBe(REEL_LOOKS[0].message);
    expect(send().getAttribute('aria-label')).toBe(`Send: ${REEL_LOOKS[0].message}`);
    press();
    expect(onShow(container)).toEqual([1]);
    const shown = lines(container);
    expect(shown).toHaveLength(7);
    expect(shown[shown.length - 1].querySelector('.reel-line__t')!.textContent).toBe(`25${REEL_LOOKS[0].label}`);
  });

  it('the clip on show is the clock: once it plays it is never sought or hurried, however it stalls or wraps', () => {
    const { frame, clips, container } = warm(false);
    const lead = fake(clips[0]);
    lead.playbackRate = 1; // something else slowed it: it is put back to a turn in TURN seconds, not seeked
    lead.currentTime = 0.3;
    frame();
    expect(lead.playbackRate).toBeCloseTo(2 / TURN, 6);
    // It stalls for 200 ms (a free-running clock would be 0.17 of a turn on by now) ...
    for (let i = 0; i < 13; i++) frame();
    // ... and comes round to its start, and then to the end again.
    lead.currentTime = 1.9; frame();
    lead.currentTime = 0; frame();
    lead.currentTime = 0.6; frame();
    expect(lead.seeks).toEqual([]);
    expect(lead.playbackRate).toBeCloseTo(2 / TURN, 6);
    expect(onShow(container)).toEqual([0]);
  });

  it('the clips called for and the next two follow the clip on show: a hard re-sync when more than 0.03 of a turn out, a rate nudge when less', () => {
    const { frame, clips } = warm(false);
    const [, near, far] = [0, 1, 2].map((i) => fake(clips[i]));
    // The clock is at 0.25 of a turn (0.5 s of 2 s).
    near.currentTime = 1.0; // half a turn out: put back on the clock at once
    far.duration = 3;
    far.currentTime = (0.25 + 0.02) * 3; // 0.02 of a turn ahead: eased back by playing slower
    frame();
    expect(near.seeks).toEqual([0.5]);
    expect(far.seeks).toEqual([]);
    expect(far.playbackRate).toBeCloseTo((3 / TURN) * (1 - 5 * 0.02), 6);
    // Round the wrap: the clock at 0.01, the clip at 0.99 is 0.02 behind, so it plays faster.
    fake(clips[0]).currentTime = 0.02;
    far.currentTime = 0.99 * 3;
    frame();
    expect(far.seeks).toEqual([]);
    expect(far.playbackRate).toBeCloseTo((3 / TURN) * (1 + 5 * 0.02), 6);
    // A clip out of the warm set (the 11th) is not touched.
    expect(fake(clips[10]).paused).toBe(true);
    expect(fake(clips[10]).seeks).toEqual([]);
  });

  it('with requestVideoFrameCallback, the new cut waits for the frame it has on screen to be the one on show, and for two frames since it was started', () => {
    const { frame, present, clips, container } = warm(true);
    present(clips[0], 0.44); // the clip on show has 0.22 of a turn on screen
    press(); // the cut called for is clip 1, which is in step by its time
    frame();
    expect(onShow(container)).toEqual([0]); // no frame of it has been drawn yet
    // Two frames drawn, but 0.03 of a turn from the one on show (0.5 s is 0.25 of a turn).
    present(clips[1], 0.5); present(clips[1], 0.5);
    frame();
    expect(onShow(container)).toEqual([0]);
    expect(clips[1].hasAttribute('data-off')).toBe(true);
    // A frame in step with it: on show, on the next animation frame and not before.
    present(clips[1], 0.45);
    expect(onShow(container)).toEqual([0]);
    frame();
    expect(onShow(container)).toEqual([1]);
  });

  it('with requestVideoFrameCallback, one frame is not enough: the cut goes on show on the second frame drawn in step', () => {
    const { frame, present, clips, container } = warm(true);
    present(clips[0], 0.44);
    press();
    present(clips[1], 0.44);
    frame();
    expect(onShow(container)).toEqual([0]);
    present(clips[1], 0.44);
    frame();
    expect(onShow(container)).toEqual([1]);
  });

  it('a cut that never gets in step is not left waiting: after SWAP_WAIT_MS it goes on show as it is', () => {
    const { frame, present, clips, container } = warm(true);
    present(clips[0], 0.44);
    press(); // and the clip called for never says it has drawn a frame
    const frames = Math.ceil(SWAP_WAIT_MS / 16);
    for (let i = 0; i < frames - 2; i++) frame();
    expect(onShow(container)).toEqual([0]); // still waiting, short of the limit
    for (let i = 0; i < 5; i++) frame();
    expect(onShow(container)).toEqual([1]);
  });

  it('with requestVideoFrameCallback, a clip that is sought has to draw two frames again before its cut goes on show', () => {
    const { frame, present, clips, container } = warm(true);
    present(clips[0], 0.44);
    press();
    present(clips[1], 0.44); present(clips[1], 0.44); // two frames, in step ...
    fake(clips[1]).currentTime = 1.5; // ... but then it drifts and is put back on the clock
    frame();
    expect(fake(clips[1]).seeks).toEqual([0.5]);
    frame();
    expect(onShow(container)).toEqual([0]); // in step by its time again, but nothing drawn since the seek
    present(clips[1], 0.44);
    frame();
    expect(onShow(container)).toEqual([0]);
    present(clips[1], 0.44);
    frame();
    expect(onShow(container)).toEqual([1]);
  });

  it('with requestVideoFrameCallback, every clip\'s frame callback is cancelled on unmount, and when the section goes out of view', () => {
    const { present, clips, cancelled, unmount, container } = warm(true);
    present(clips[3], 0.4); // re-registered: the id to cancel is the newest
    const latest = clips.map((c) => fake(c).id);
    expect(new Set(latest).size).toBe(25);
    // Out of view first.
    const section = container.querySelector('section.reel') as HTMLElement;
    vi.spyOn(section, 'getBoundingClientRect').mockReturnValue({ top: -9000, bottom: -8000 } as DOMRect);
    act(() => { window.dispatchEvent(new Event('scroll')); });
    expect(cancelled.slice().sort((a, b) => a - b)).toEqual(latest.slice().sort((a, b) => a - b));
    // Back in view, then gone.
    cancelled.length = 0;
    vi.spyOn(section, 'getBoundingClientRect').mockReturnValue({ top: 0, bottom: 500 } as DOMRect);
    act(() => { window.dispatchEvent(new Event('scroll')); });
    const again = clips.map((c) => fake(c).id);
    expect(cancelled).toEqual([]);
    unmount();
    expect(cancelled.slice().sort((a, b) => a - b)).toEqual(again.slice().sort((a, b) => a - b));
  });

  it('without requestVideoFrameCallback, the cut goes on show as soon as its clip is in step by its time', () => {
    const { frame, clips, container } = warm(false);
    fake(clips[2]).currentTime = 0.5;
    press();
    frame(); // clip 1 is at 0.5 s of 2 s like the one on show: no frame has to be seen drawn
    expect(onShow(container)).toEqual([1]);
    // Out of step, it is put back on the clock first and shown on the next frame.
    press();
    fake(clips[2]).currentTime = 1.5;
    frame();
    expect(fake(clips[2]).seeks).toEqual([0.5]);
    expect(onShow(container)).toEqual([1]);
    frame();
    expect(onShow(container)).toEqual([2]);
  });
});
