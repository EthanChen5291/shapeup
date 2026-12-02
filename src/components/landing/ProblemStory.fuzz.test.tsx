// @vitest-environment jsdom
// Fuzzing the problem story's scroll logic: random scroll paths (wheel nudges, flings, jumps,
// back and forth, resizes) through the story, checking after every step that what it sets for the
// stylesheet is sane, and that where it ends up depends only on where the page is, not on how it
// got there (until it settles, which is one-way by design). Seeded: a failure names its seed;
// replay it with FUZZ_SEED=<seed>, look harder with FUZZ_RUNS=<n> (test/fuzz.ts).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

import ProblemStory, { STORY_SCROLL } from './ProblemStory';
import { RISE_AT, RISE_SPEED, SETTLE_STEP, STEPS_PER_SCREEN, followAt, storyTime } from '@/lib/landing/doodleStory';
import { fuzzRuns, fuzzSeed, rng, type Rng } from '../../../test/fuzz';

// The same made-up layout as ProblemStory.test.tsx: a 768 px window, the lane LANE_TOP px down the
// pinned box and LANE_HEIGHT tall; the band (the wavy edge's box) ABOVE px over the story.
const VIEWPORT = 768;
const LANE_TOP = 400, LANE_HEIGHT = 276, ABOVE = 300;
const PIN_TOP = (VIEWPORT - LANE_TOP) / 2;
const GAP = Math.max(VIEWPORT - PIN_TOP - LANE_TOP, VIEWPORT / 2 - LANE_HEIGHT / 2) + 8;
const LANE_CENTRED = VIEWPORT / 2 - (LANE_TOP + GAP + LANE_HEIGHT / 2);
const RISE = PIN_TOP - LANE_CENTRED;
const EXTRA = Math.round(VIEWPORT * STORY_SCROLL);
/** The story's top where the lane has walked `step` steps (they are counted from the end of the rise). */
const walkedTop = (step: number) => PIN_TOP - RISE_AT * EXTRA - RISE / RISE_SPEED - ((step + 0.5) / STEPS_PER_SCREEN) * VIEWPORT;
/** The range the paths roam: from well before the story pins to a little before the walk is let
    run on its own clock (past that the lane keeps its own time, so where it is is not the scroll's alone). */
const FROM = PIN_TOP + VIEWPORT * 1.5;
const TO = walkedTop(SETTLE_STEP - 2);

let top = FROM;
let queued: FrameRequestCallback[] = [];
const flush = () => act(() => { const run = queued; queued = []; run.forEach((cb) => cb(0)); });
const scrollTo = (value: number) => { top = value; act(() => { window.dispatchEvent(new Event('scroll')); }); flush(); };

beforeEach(() => {
  top = FROM;
  queued = [];
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
    if (!this.classList.contains('statlane')) return 0;
    return LANE_TOP + (parseFloat(this.closest<HTMLElement>('.story')?.style.getPropertyValue('--lane-gap') ?? '') || 0);
  });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('statlane') ? LANE_HEIGHT : 0; });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const y = this.classList.contains('problem-band') ? top - ABOVE : top;
    return { top: y, bottom: y + 100, left: 0, right: 300, width: 300, height: 100, x: 0, y, toJSON() {} } as DOMRect;
  });
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { queued.push(cb); return queued.length; });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal('IntersectionObserver', undefined);
  try { sessionStorage.clear(); } catch { /* none */ }
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const mount = () => {
  const { container, unmount } = render(<div className="problem-band"><ProblemStory sent="you describe it." received="your barber hears something different..." /></div>);
  return { band: container.querySelector<HTMLElement>('.problem-band')!, story: container.querySelector<HTMLElement>('.story')!, unmount };
};

/** What the story has told the stylesheet and the page: everything that should follow from where the page is alone. */
const STORY_VARS = ['--pin-top', '--story-extra', '--lane-gap', '--hand-a', '--hand-o', '--drag-a', '--drag-o', '--drag-tilt', '--float-a', '--float-o', '--aside-a', '--aside-o'];
function snapshot(band: HTMLElement, story: HTMLElement) {
  const vars = Object.fromEntries(STORY_VARS.map((name) => [name, story.style.getPropertyValue(name)]));
  return {
    vars,
    wave: band.style.getPropertyValue('--wave-top'),
    follow: band.style.getPropertyValue('--follow'),
    held: band.hasAttribute('data-wave-held'),
    mode: story.getAttribute('data-mode'),
    stage: story.querySelector('.msg-thread')?.getAttribute('data-stage'),
    cursor: story.querySelector('.doodle__cursor')?.getAttribute('data-kind'),
    cut: story.querySelector('.doodle__drag')?.getAttribute('data-cut'),
    places: [...story.querySelectorAll<HTMLElement>('.runner')].map((r) => r.style.getPropertyValue('--p')),
  };
}

/** A random way through the story: what a visitor might do with a wheel, a trackpad fling, the scrollbar or a key. */
function path(r: Rng, length: number): number[] {
  const out: number[] = [];
  let at = r.range(TO, FROM);
  for (let i = 0; i < length; i++) {
    const move = r.pick(['nudge', 'nudge', 'nudge', 'fling', 'jump', 'back'] as const);
    if (move === 'nudge') at -= r.range(-40, 120);
    else if (move === 'fling') at -= r.range(300, 2500) * (r.chance(0.8) ? 1 : -1);
    else if (move === 'jump') at = r.range(TO, FROM);
    else at += r.range(50, 900);
    at = Math.min(FROM, Math.max(TO, at));
    out.push(Math.round(at * 10) / 10);
  }
  return out;
}

describe('ProblemStory under random scrolling (fuzz)', () => {
  it('keeps what it sets sane at every step: pinned between its two places, the edge held with it, follow within 0..1 and matching the story\'s time', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(25); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      top = FROM;
      const { band, story, unmount } = mount();
      for (const [i, y] of path(r, 60).entries()) {
        if (r.chance(0.05)) { act(() => { window.dispatchEvent(new Event('resize')); }); flush(); }
        scrollTo(y);
        const at = `${label}, step ${i}, top ${y}`;
        const s = snapshot(band, story);
        expect(s.mode, at).toBe('scroll');
        for (const [name, value] of Object.entries(s.vars)) expect(Number.isFinite(parseFloat(value)), `${at}: ${name}=${value}`).toBe(true);
        const pin = parseFloat(s.vars['--pin-top']);
        expect(pin, at).toBeGreaterThanOrEqual(LANE_CENTRED);
        expect(pin, at).toBeLessThanOrEqual(PIN_TOP);
        // The edge keeps its distance to the story: held as far above the pin as the band is above the story.
        expect(parseFloat(s.wave), at).toBe(pin - ABOVE);
        expect(s.held, at).toBe(y < pin);
        const follow = Number(s.follow);
        expect(follow, at).toBeGreaterThanOrEqual(0);
        expect(follow, at).toBeLessThanOrEqual(1);
        expect(follow, at).toBeCloseTo(followAt(storyTime(y, PIN_TOP, EXTRA, VIEWPORT)), 3);
      }
      unmount();
      // Taken off the page mid-story, it leaves the edge as it found it.
      expect(band.style.getPropertyValue('--wave-top'), label).toBe('');
      expect(band.style.getPropertyValue('--follow'), label).toBe('');
      expect(band.hasAttribute('data-wave-held'), label).toBe(false);
      cleanup();
    }
  }, 120_000); // (room for FUZZ_RUNS in the hundreds; the default runs take well under a second)

  it('ends up the same wherever it came from: a random path to a place, and a fresh page opened at that place, agree', () => {
    const seed = fuzzSeed();
    for (let run = 0; run < fuzzRuns(25); run++) {
      const r = rng(seed + run);
      const label = `FUZZ_SEED=${seed + run}`;
      const steps = path(r, r.int(3, 40));
      const end = steps[steps.length - 1];
      top = FROM;
      const walked = mount();
      for (const y of steps) scrollTo(y);
      const there = snapshot(walked.band, walked.story);
      cleanup();
      top = end;
      const fresh = mount();
      flush();
      expect(there, `${label}: ${steps.length} steps, ending at top ${end}`).toEqual(snapshot(fresh.band, fresh.story));
      cleanup();
    }
  }, 120_000); // (room for FUZZ_RUNS in the hundreds; the default runs take well under a second)
});
