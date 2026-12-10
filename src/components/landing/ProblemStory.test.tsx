// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { renderToString } from 'react-dom/server';

import ProblemStory, { CLIENT_PACE, FOOT_LESS, HANDOVER_MOST, PEAK_MS, RELEASE_SPEED, SPARE_MS, STORY_PACE, jumped, peakSpeed, spareFor, paceLimit, pacedTop, handoverPace, REST_MS, STORY_PAST_SCRIPT, STORY_SCROLL, WAVE_EASE_MS, steadyHeight } from './ProblemStory';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { dragAt, riseAt, GLOOM_WAIT_MS, GLOOM_AT, AUTO_STEPS_PER_SECOND, CROSS_STEPS, CURSOR_GONE, DRAG, DROP_AT, FLOAT, GRAB_AT, HAND_COMES, MEMBER_GAP, RISE_AT, RISE_SPEED, SCISSORS_AT, SETTLE_HOLD_STEPS, SETTLE_STEP, SNIP_AT, STEPS_PER_SCREEN, SHINE_AT, THUMB_AT, STORY_BEATS, STORY_SCREENS, groupStart, walkerAt, setsOut, wiperAt } from '@/lib/landing/doodleStory';
import { LANE_GROUPS } from '@/data/landingRunners';

const SENT = 'you describe it.';
const RECEIVED = 'your barber hears something different...';

// jsdom has no layout, so the story's is made up here: a 768 px window; the lane begins LANE_TOP
// px down the pinned box (below whatever gap the story has opened above it: --lane-gap) and is
// LANE_HEIGHT px tall. What is pinned in the middle of the window is the box down to where the
// lane would begin without the gap (the "stage"); the gap keeps the lane below the window's
// bottom edge, and is wide enough that with the lane in the middle of the window the whole stage
// is off the window's top; and from RISE_AT the story goes up RISE px (RISE_SPEED px for each px
// scrolled), to where the lane's middle is the window's.
const VIEWPORT = 768;
const LANE_TOP = 400, LANE_HEIGHT = 276;
const PIN_TOP = (VIEWPORT - LANE_TOP) / 2;
const GAP = Math.max(VIEWPORT - PIN_TOP - LANE_TOP, VIEWPORT / 2 - LANE_HEIGHT / 2) + 8;
const LANE_CENTRED = VIEWPORT / 2 - (LANE_TOP + GAP + LANE_HEIGHT / 2);
const RISE = PIN_TOP - LANE_CENTRED;
const EXTRA = Math.round(VIEWPORT * STORY_SCROLL);

let top = 5000;
let laneTop = LANE_TOP;
let queued: FrameRequestCallback[] = [];
const flush = () => act(() => { const run = queued; queued = []; run.forEach((cb) => cb(0)); });
const scrollToTop = (value: number) => { top = value; act(() => { window.dispatchEvent(new Event('scroll')); }); flush(); };
/** Put the story at its time `t`: the inverse of lib/doodleStory's storyTime for this window. */
const at = (t: number) => scrollToTop(t < 0 ? PIN_TOP - t * (VIEWPORT * 0.9 - PIN_TOP) : PIN_TOP - t * EXTRA);
/** Where the story's top is with the page scrolled `px` on from RISE_AT (the rise to the lane takes RISE / RISE_SPEED px of it). */
const risenTop = (px: number) => PIN_TOP - RISE_AT * EXTRA - px;
const RISE_SCROLL = RISE / RISE_SPEED;
/** Scroll on until the walking has gone `step` steps (they are counted from the end of the rise). */
const walked = (step: number) => scrollToTop(risenTop(RISE_SCROLL) - ((step + 0.5) / STEPS_PER_SCREEN) * VIEWPORT);
/** Every place in the lane's groups, in the order the lane draws them. */
const SLOTS = LANE_GROUPS.flatMap((group, g) => group.map((_, member) => ({ g, member, size: group.length })));
/** The steps on which the last walker of group `g` sets out (the next fact comes in behind him) and has gone. */
// (Counted, not worked out: the second group sets out late and walks quicker: lib/doodleStory's SECOND_LATE.)
const sets = (g: number) => { let s = groupStart(g); while (wiperAt(s + 1, g, LANE_GROUPS[g].length) <= 0) s++; return s; };
const gone = (g: number) => { let s = sets(g); while (wiperAt(s, g, LANE_GROUPS[g].length) < 1) s++; return s; };
/** How many times the story has read where it is (it is the only thing that measures its own box). */
/** How far past the start of the drag the story is drawn, px of scroll (from its --drag-a: the inverse of dragAt, found by search). */
const pacedPlayed = (c: HTMLElement) => { const a = Number(c.querySelector<HTMLElement>('.story')!.style.getPropertyValue('--drag-a')); let lo = DRAG[0], hi = (DRAG[0] + DRAG[1]) / 2; for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (dragAt(mid).along < a) lo = mid; else hi = mid; } return (lo - DRAG[0]) * EXTRA; };
const storyReads = () => vi.mocked(Element.prototype.getBoundingClientRect).mock.contexts.filter((el) => (el as Element).classList.contains('story')).length;

const motion = (reduced: boolean) => vi.stubGlobal('matchMedia', (q: string) => ({ matches: reduced && q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }));

beforeEach(() => {
  top = 5000;
  laneTop = LANE_TOP;
  queued = [];
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
    if (!this.classList.contains('statlane')) return 0;
    return laneTop + (parseFloat(this.closest<HTMLElement>('.story')?.style.getPropertyValue('--lane-gap') ?? '') || 0);
  });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('statlane') ? LANE_HEIGHT : 0; });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => ({ top, bottom: top + 100, left: 0, right: 300, width: 300, height: 100, x: 0, y: top, toJSON() {} }) as DOMRect);
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { queued.push(cb); return queued.length; });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal('IntersectionObserver', undefined);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

const stage = (c: HTMLElement) => c.querySelector('.msg-thread')!.getAttribute('data-stage');
const story = (c: HTMLElement) => c.querySelector<HTMLElement>('.story')!;
const lane = (c: HTMLElement) => c.querySelector('.statlane')!;
const outs = (c: HTMLElement) => [...c.querySelectorAll('.runner')].map((r) => r.getAttribute('data-out'));
const facts = (c: HTMLElement) => [...c.querySelectorAll('.statlane__fact')].map((f) => f.getAttribute('data-on'));
const places = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>('.runner')].map((r) => Number(r.style.getPropertyValue('--p')));
const vars = (c: HTMLElement) => ({
  pin: story(c).style.getPropertyValue('--pin-top'),
  extra: story(c).style.getPropertyValue('--story-extra'),
  gap: story(c).style.getPropertyValue('--lane-gap'),
});
/** What the thread shows of the cut. */
const cutNow = (c: HTMLElement) => ({
  gone: c.querySelector('.doodle--me .doodle__dot--2')!.getAttribute('data-gone'),
  cursor: c.querySelector('.doodle__cursor')!.getAttribute('data-kind'),
  cut: c.querySelector('.doodle__drag')!.getAttribute('data-cut'),
});

/** Where the story lets go: the walk at SETTLE_STEP, and the short hold on the last fact after it. */
const SETTLES = SETTLE_STEP + SETTLE_HOLD_STEPS;

describe('ProblemStory', () => {
  it('renders the story: a pinned box holding the headline with the thread, and the lane under it', () => {
    motion(false);
    const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
    const root = container.querySelector('.story')!;
    const pin = root.querySelector(':scope > .story__pin')!;
    const h2 = pin.querySelector(':scope > h2.story__headline')!;
    expect(h2.querySelector('.msg-thread')).not.toBeNull();
    expect(h2.querySelector('.msg--sent')!.textContent).toBe(SENT);
    expect(h2.querySelector('.msg--received')!.textContent).toBe(RECEIVED);
    expect(pin.querySelector(':scope > .statlane')).not.toBeNull();
  });

  it('hands the lane its looks (the words on the safety plate, the drawn ground) and says what the line over the lane is (the pen line), unless told otherwise', () => {
    motion(false);
    const shipped = render(<ProblemStory sent={SENT} received={RECEIVED} />);
    expect(shipped.container.querySelector('.statlane')!.getAttribute('data-text')).toBe('plate');
    expect(shipped.container.querySelector('.statlane')!.getAttribute('data-line')).toBe('drawn');
    expect(shipped.container.querySelector('.statlane__brush')).toBeNull();
    expect(shipped.container.querySelector('.story')!.getAttribute('data-rule')).toBe('none');
    expect(shipped.container.querySelector('.statlane')!.hasAttribute('data-lines')).toBe(false);
    cleanup();
    for (const rule of ['thin', 'plain', 'dry', 'ink'] as const) {
      const other = render(<ProblemStory sent={SENT} received={RECEIVED} statText="card" rule={rule} laneLine="thin-black" />);
      expect(other.container.querySelector('.statlane')!.getAttribute('data-text')).toBe('card');
      expect(other.container.querySelector('.story')!.getAttribute('data-rule')).toBe(rule);
      expect(other.container.querySelector('.statlane')!.getAttribute('data-line')).toBe('thin-black');
      expect(other.container.querySelectorAll('.statlane__brush')).toHaveLength(1);
      expect(other.container.querySelector('.statlane__ground')).not.toBeNull(); // still there to be measured by
      cleanup();
    }
  });

  it('is sent from the server in the pinned layout, not ready (hidden until the script reads where the scroll is), so a reload lands on a page of the right height', () => {
    const html = renderToString(<ProblemStory sent={SENT} received={RECEIVED} />);
    const box = new DOMParser().parseFromString(html, 'text/html').querySelector('.story')!;
    expect(box.getAttribute('data-mode')).toBe('scroll');
    expect(box.hasAttribute('data-ready')).toBe(false);
    expect(box.querySelector('.statlane')!.getAttribute('data-mode')).toBe('scroll');
  });

  it('is ready once mounted, with the first reading already on it; with reduced motion, ready and still', () => {
    motion(false);
    const moving = render(<ProblemStory sent={SENT} received={RECEIVED} />);
    expect(story(moving.container).getAttribute('data-ready')).toBe('true');
    expect(story(moving.container).getAttribute('data-mode')).toBe('scroll');
    expect(vars(moving.container).extra).toBe(`${EXTRA}px`);
    cleanup();
    motion(true);
    const still = render(<ProblemStory sent={SENT} received={RECEIVED} />);
    expect(story(still.container).getAttribute('data-ready')).toBe('true');
    expect(story(still.container).getAttribute('data-mode')).toBe('still');
  });

  it('marks nothing as having left when the page first reads where it is (it was sent whole, and is then at its real place): only pieces the scroll has really shown and taken back', () => {
    motion(false);
    const c = render(<ProblemStory sent={SENT} received={RECEIVED} />).container as HTMLElement;
    flush();
    expect(stage(c)).not.toBe(String(STORY_BEATS.length)); // far below the window: nothing has come
    expect(c.querySelectorAll('.msg-thread [data-left]')).toHaveLength(0);
    at(STORY_BEATS[7] + 0.002); // the whole thread
    expect(c.querySelectorAll('.msg-thread [data-left]')).toHaveLength(0);
    at(STORY_BEATS[3] + 0.002); // back to his thought: the reply, the barber and what he pictured have left
    expect([...c.querySelectorAll('.msg-thread [data-left]')].map((el) => el.className)).toEqual(['msg-row msg-row--received', 'doodle__item doodle__who', 'doodle__item doodle__dot doodle__dot--1', 'doodle__item doodle__dot doodle__dot--2', 'doodle__item doodle__bubble']);
  });

  describe('the blue over his face', () => {
    const gloom = (c: HTMLElement) => c.querySelector('.doodle--me .doodle__drag')!.getAttribute('data-gloom');

    it('comes by the scroll: not at the thumbs-up, there from GLOOM_AT, and gone again scrolled back before it', () => {
      motion(false);
      const c = render(<ProblemStory sent={SENT} received={RECEIVED} />).container as HTMLElement;
      flush();
      at(THUMB_AT - 0.01);
      expect(gloom(c)).toBe('false');
      at(GLOOM_AT - 0.002);
      expect(gloom(c)).toBe('false');
      at(GLOOM_AT + 0.002);
      expect(gloom(c)).toBe('true');
      at(THUMB_AT - 0.01);
      expect(gloom(c)).toBe('false');
    });

    it('or by itself: left standing at the thumbs-up it comes after GLOOM_WAIT_MS with no scroll at all, and scrolled back before the thumbs-up that is forgotten', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); // (not the frames: the harness runs those)
      motion(false);
      const c = render(<ProblemStory sent={SENT} received={RECEIVED} />).container as HTMLElement;
      flush();
      at(THUMB_AT + 0.002); // the thumb is up; the scroll stops here, short of GLOOM_AT
      expect(gloom(c)).toBe('false');
      act(() => { vi.advanceTimersByTime(GLOOM_WAIT_MS - 50); });
      flush();
      expect(gloom(c)).toBe('false');
      act(() => { vi.advanceTimersByTime(100); });
      flush();
      expect(gloom(c)).toBe('true');
      at(THUMB_AT + 0.004); // a little more scroll: it stays
      expect(gloom(c)).toBe('true');
      at(THUMB_AT - 0.01); // back before the thumbs-up
      expect(gloom(c)).toBe('false');
      at(THUMB_AT - 0.02);
      act(() => { vi.advanceTimersByTime(GLOOM_WAIT_MS * 3); }); // and no clock is left running to bring it back
      flush();
      expect(gloom(c)).toBe('false');
    });

    it('is still on him once the story has settled, and is not there at all with reduced motion', () => {
      motion(false);
      const c = render(<ProblemStory sent={SENT} received={RECEIVED} />).container as HTMLElement;
      flush();
      walked(SETTLES + 4);
      expect(story(c).getAttribute('data-mode')).toBe('settled');
      expect(gloom(c)).toBe('true');
      cleanup();
      motion(true);
      const still = render(<ProblemStory sent={SENT} received={RECEIVED} />).container as HTMLElement;
      expect(gloom(still)).toBe('false');
    });
  });

  describe('on a touch screen', () => {
    const touch = (type: string, fingers: number) => act(() => { const e = new Event(type); Object.defineProperty(e, 'touches', { value: { length: fingers } }); window.dispatchEvent(e); });

    it('the story is not let go while the page is still moving (a thrown page would land at the foot of it): it plays on, and settles once the page has stood still with no finger down', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }); // (not the frames: the harness runs those)
      motion(false);
      const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
      const c = container as HTMLElement;
      flush();
      touch('touchstart', 1);
      walked(SETTLES + 4); // dragged past the point where it would settle, the finger still down
      expect(story(c).getAttribute('data-mode')).toBe('scroll');
      touch('touchend', 0); // let go: the page goes on by itself
      flush();
      walked(SETTLES + 30);
      expect(story(c).getAttribute('data-mode')).toBe('scroll');
      expect(outs(c).filter((o) => o === 'true').length).toBeGreaterThan(0); // still walking by the scroll
      act(() => { vi.advanceTimersByTime(REST_MS - 40); });
      flush();
      expect(story(c).getAttribute('data-mode')).toBe('scroll'); // not yet at rest
      act(() => { vi.advanceTimersByTime(80); });
      flush();
      expect(story(c).getAttribute('data-mode')).toBe('settled');
    });

    /** The finger pulls the page on by `px` in `ms`, a frame every 16 ms. */
    const pull = (px: number, ms: number) => {
      const frames = Math.max(1, Math.round(ms / 16));
      for (let i = 0; i < frames; i++) { act(() => { vi.advanceTimersByTime(ms / frames); }); scrollToTop(top - px / frames); }
    };
    const touchClock = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }); // (not the frames: the harness runs those)

    it('with a finger on the page the story comes after the scroll over a few frames, not in one jump, and is there in the end', () => {
      touchClock();
      motion(false);
      const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
      const c = container as HTMLElement;
      flush();
      const dragged = () => Number(story(c).style.getPropertyValue('--drag-a'));
      const mid = (DRAG[0] + DRAG[1]) / 2;
      at(mid); // (with no touch yet, the story is put straight there: this is where `mid` has him)
      const there = dragged();
      expect(there).toBeCloseTo(dragAt(mid).along, 2);
      at(DRAG[0]);
      expect(dragged()).toBe(0);
      touch('touchstart', 1);
      const way = (mid - DRAG[0]) * EXTRA; // a third of a window
      pull(way, 640); // at an easy pace, well under STORY_PACE
      expect(paceLimit(VIEWPORT, 640)).toBeGreaterThan(way);
      const arrived = dragged();
      expect(arrived).toBeGreaterThan(0);
      expect(arrived).toBeLessThan(there); // the page is there; the story is still coming
      const seen: number[] = [];
      for (let i = 0; i < 60 && Math.abs(dragged() - there) > 0.002; i++) { act(() => { vi.advanceTimersByTime(16); }); flush(); seen.push(dragged()); }
      expect(dragged()).toBeCloseTo(there, 2);
      expect(seen.length).toBeGreaterThan(3); // over several frames, the scroll not moving
      for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]);
    });

    describe('the pace the story is played at under a finger (pacedTop)', () => {
      const PIN = 100, END = -6000;
      it('is the page\'s own while the page is scrolled no faster than STORY_PACE window heights a second', () => {
        const limit = paceLimit(800, 16);
        expect(limit).toBeCloseTo((STORY_PACE * 800 * 16) / 1000, 9);
        expect(pacedTop(-500, -500 - limit / 2, -500, 800, 16, PIN, END)).toBe(-500 - limit / 2);
      });
      it('and no faster than that when the page is thrown: the rest of the throw is let go by', () => {
        const limit = paceLimit(800, 16);
        expect(pacedTop(-500, -700, -500, 800, 16, PIN, END)).toBeCloseTo(-500 - limit, 9);
        // And it is not made up afterwards: with the page standing where the throw left it, the story stays where it got to.
        expect(pacedTop(-500 - limit, -700, -700, 800, 16, PIN, END)).toBeCloseTo(-500 - limit, 9);
      });
      it('scrolled back up, the page first comes back to where the story is, and only then is the story played back', () => {
        expect(pacedTop(-520, -650, -700, 800, 16, PIN, END)).toBe(-520); // still below it: the story waits
        expect(pacedTop(-520, -480, -530, 800, 16, PIN, END)).toBe(-480); // above it: the story goes back with the page, however fast
      });
      it('is never ahead of the page, not held back before the story pins, and not played past its end', () => {
        expect(pacedTop(-500, -400, -450, 800, 16, PIN, END)).toBe(-400);
        expect(pacedTop(300, 150, 300, 800, 16, PIN, END)).toBe(150); // (still coming up to its pin)
        expect(pacedTop(-5990, -9000, -8000, 800, 16, PIN, END)).toBe(END);
        // (And on the lane, where the scroll walks the client, at CLIENT_PACE of it: 15% slower.)
        expect(CLIENT_PACE).toBeCloseTo(0.85 * 0.85, 2);
        expect(pacedTop(-500, -700, -500, 800, 16, PIN, END, CLIENT_PACE)).toBeCloseTo(-500 - paceLimit(800, 16) * CLIENT_PACE, 9);
      });
    });

    it('a thrown page plays the story at the story\'s pace, not the throw\'s: what the page scrolled over the pace is added to the story\'s length, so it is still pinned, and it does not go on by itself afterwards', () => {
      touchClock();
      motion(false);
      const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
      const c = container as HTMLElement;
      flush();
      at(DRAG[0]);
      const before = parseFloat(vars(c).extra);
      touch('touchstart', 1);
      pull(600, 100); // 600 px in a tenth of a second: far over the pace
      const over = 600 - paceLimit(VIEWPORT, 116);
      expect(parseFloat(vars(c).extra) - before).toBeGreaterThanOrEqual(over);
      const dragged = Number(story(c).style.getPropertyValue('--drag-a'));
      touch('touchend', 0);
      act(() => { vi.advanceTimersByTime(REST_MS * 3); });
      flush();
      // At rest the story is where it was played to, not where the page is: it has not gone on by itself past that.
      const played = pacedPlayed(c);
      expect(played).toBeLessThanOrEqual(paceLimit(VIEWPORT, 116) + 1);
      expect(Number(story(c).style.getPropertyValue('--drag-a'))).toBeGreaterThanOrEqual(dragged);
    });

    it('on the lane, where the scroll walks the client, a thrown page plays the story at CLIENT_PACE of the pace', () => {
      touchClock();
      motion(false);
      const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
      const c = container as HTMLElement;
      flush();
      /** The step the client is on, from how far across he is drawn. */
      const stepNow = () => { const p = Number(c.querySelector<HTMLElement>('.runner')!.style.getPropertyValue('--p')); let step = 0; while (step < 200 && (walkerAt(step + 1, 0, 0, LANE_GROUPS.length, false, LANE_GROUPS[0].length) ?? 2) <= p + 1e-9) step++; return step; };
      walked(4); // (no touch yet: put straight there)
      const from = stepNow();
      expect(from).toBe(4);
      touch('touchstart', 1);
      pull(600, 100); // far over the pace
      touch('touchend', 0);
      act(() => { vi.advanceTimersByTime(REST_MS * 3); });
      flush();
      const px = (stepNow() - from) * (VIEWPORT / STEPS_PER_SCREEN);
      expect(px).toBeGreaterThan(paceLimit(VIEWPORT, 100) * CLIENT_PACE * 0.6);
      expect(px).toBeLessThanOrEqual(paceLimit(VIEWPORT, 116) * CLIENT_PACE + 1);
    });

    describe('a page thrown very hard (30 to 46 px a ms on the owner\'s phone)', () => {
      it('has the story\'s box kept SPARE_MS of its late speed ahead of it: more than the page scrolls in a slow frame', () => {
        expect(spareFor(0)).toBe(20);
        expect(spareFor(46)).toBe(20 + 46 * SPARE_MS);
        expect(spareFor(46)).toBeGreaterThan(46 * 85); // (the slowest frame in that recording: 85 ms, 2084px)
        expect(spareFor(RELEASE_SPEED)).toBeLessThan(300); // (let go, the foot of the box is close)
      });

      it('is not taken for a page put somewhere else, though it does more than a window in one frame: that is a step several times what its speed explains', () => {
        expect(jumped(-2084, 85, 20, 873)).toBe(false); // thrown: 20 px a ms before this frame
        expect(jumped(-780, 16, 30, 873)).toBe(false); // (under a window)
        expect(jumped(-5000, 16, 0.4, 873)).toBe(true); // a link down the page, from a page hardly moving
        expect(jumped(4000, 16, 0, 873)).toBe(true);
        expect(jumped(-900, 16, 30, 873)).toBe(false);
      });

      it('so the story is not put at its end by a slow frame of a throw: it is played on at its pace, and its box takes what the frame scrolled', () => {
        touchClock();
        motion(false);
        const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
        const c = container as HTMLElement;
        flush();
        at(DRAG[0]);
        touch('touchstart', 1);
        touch('touchend', 0);
        pull(3000, 80); // five frames of 600px
        const before = parseFloat(vars(c).extra);
        act(() => { vi.advanceTimersByTime(50); });
        scrollToTop(top - 2000); // and one slow one: 2000px, two and a half windows
        expect(parseFloat(vars(c).extra) - before).toBeGreaterThan(2000 - paceLimit(VIEWPORT, 50) - 1);
        touch('touchstart', 1); // the finger stops the page
        act(() => { vi.advanceTimersByTime(REST_MS * 3); });
        touch('touchend', 0);
        act(() => { vi.advanceTimersByTime(REST_MS * 3); });
        flush();
        expect(pacedPlayed(c)).toBeLessThanOrEqual(paceLimit(VIEWPORT, 80 + 50 + 20) + 1); // (where the pace has it, not where the page is)
        expect(pacedPlayed(c)).toBeGreaterThan(0);
      });
    });

    describe('peakSpeed (how fast the page has lately gone)', () => {
      it('is the speed while that is the most, and fades by 1/e every PEAK_MS once the page slows: a page stopped for a moment under a new touch is still a fast one', () => {
        expect(peakSpeed(0, 6, 16)).toBe(6);
        expect(peakSpeed(6, 9, 16)).toBe(9);
        expect(peakSpeed(20, 0, PEAK_MS)).toBeCloseTo(20 / Math.E, 9);
        expect(peakSpeed(20, 0, 100)).toBeGreaterThan(RELEASE_SPEED); // (a touch between two throws)
        let peak = 20;
        for (let ms = 0; ms < 1000; ms += 16) peak = peakSpeed(peak, 0, 16);
        expect(peak).toBeLessThan(RELEASE_SPEED);
      });
    });

    describe('settling on a phone (a touch screen whose document scrolls): nothing is scrolled and nothing is stopped', () => {
      const pointer = () => vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('coarse'), media: q, addEventListener() {}, removeEventListener() {} }));
      /** Unpinned, with the gap and the extra scroll gone, the ground would be 3210 px higher up. */
      const settles = () => vi.mocked(Element.prototype.getBoundingClientRect).mockImplementation(function (this: Element) {
        const settled = this.closest('.story')?.getAttribute('data-mode') === 'settled';
        const y = this.classList.contains('statlane__ground') && settled ? top - 3210 : top;
        return { top: y, bottom: y + 100, left: 0, right: 300, width: 300, height: 100, x: 0, y, toJSON() {} } as DOMRect;
      });
      const lead = (_c?: HTMLElement) => document.documentElement.style.getPropertyValue('--page-lead');
      const held = () => document.documentElement.hasAttribute('data-page-lead');
      const pageIs = (y: number) => { vi.stubGlobal('scrollY', y); act(() => { window.dispatchEvent(new Event('scroll')); }); flush(); };
      const begin = () => {
        touchClock();
        pointer();
        const scrollBy = vi.fn(), scrollTo = vi.fn();
        vi.stubGlobal('scrollBy', scrollBy);
        vi.stubGlobal('scrollTo', scrollTo);
        vi.stubGlobal('scrollY', 9000);
        settles();
        // (The page's <main> is where the room is put.)
        const { container } = render(<main><ProblemStory sent={SENT} received={RECEIVED} /></main>);
        const c = container as HTMLElement;
        flush();
        walked(SETTLES - 2); // (no touch yet: put straight there)
        return { c, scrollBy, scrollTo };
      };
      const wait = (ms: number) => { for (let at = 0; at < ms; at += 16) { act(() => { vi.advanceTimersByTime(16); }); flush(); } };

      it('a page going slowly: the story settles under the finger, the scroll it was pinned for left as room for the page to hold to the window\'s top over; the page is not scrolled and not stopped', () => {
        const { c, scrollBy, scrollTo } = begin();
        touch('touchstart', 1);
        pull(4 * (VIEWPORT / STEPS_PER_SCREEN), 200); // four steps of scroll in a fifth of a second: slow
        wait(400);
        expect(story(c).getAttribute('data-mode')).toBe('settled');
        expect(lead(c)).toBe('3210px');
        expect(held()).toBe(true);
        expect(story(c).style.getPropertyValue('--story-lead')).toBe('');
        expect(scrollBy).not.toHaveBeenCalled();
        expect(scrollTo).not.toHaveBeenCalled();
        expect(document.documentElement.style.overflowY).toBe('');
      });

      it('a page still being thrown: the story stays pinned, played out, until the page has slowed; then it settles the same way', () => {
        const { c, scrollBy, scrollTo } = begin();
        touch('touchstart', 1);
        touch('touchend', 0);
        pull(3000, 480); // thrown on: over six thousand pixels a second
        expect(3000 / 480).toBeGreaterThan(RELEASE_SPEED);
        expect(story(c).getAttribute('data-mode')).toBe('scroll');
        pull(1800, 480); // still going
        expect(story(c).getAttribute('data-mode')).toBe('scroll');
        pull(200, 400); // slowed
        wait(400);
        expect(story(c).getAttribute('data-mode')).toBe('settled');
        expect(lead(c)).toBe('3210px');
        expect(scrollBy).not.toHaveBeenCalled();
        expect(scrollTo).not.toHaveBeenCalled();
      });

      it('throw after throw, the page all but standing under each new touch: it is not let go at one of those touches, nor after any set time, only once the throwing is over', () => {
        const { c } = begin();
        const before = parseFloat(vars(c).extra);
        for (let i = 0; i < 14; i++) {
          touch('touchstart', 1);
          wait(80); // the finger down, the page standing
          touch('touchend', 0);
          pull(2400, 240); // thrown: ten thousand pixels a second
          expect(story(c).getAttribute('data-mode')).toBe('scroll');
        }
        expect(parseFloat(vars(c).extra) - before).toBeGreaterThan(14 * 2400 * 0.8); // (its box has taken all of that)
        wait(PEAK_MS * 8); // the last throw has died away
        expect(story(c).getAttribute('data-mode')).toBe('settled');
      });

      it('the room is cut down to where the page is scrolled whenever that is less, never by scrolling, and is gone at the page\'s top', () => {
        const restores = history.scrollRestoration;
        const { c, scrollBy, scrollTo } = begin();
        touch('touchstart', 1);
        pull(4 * (VIEWPORT / STEPS_PER_SCREEN), 200);
        touch('touchend', 0);
        wait(400);
        expect(lead(c)).toBe('3210px');
        expect(history.scrollRestoration).toBe('manual'); // (the browser is not to put a reloaded page back by this one's scroll: useRestoreScroll does, less the room)
        pageIs(9400); // on down the page
        wait(REST_MS * 3);
        expect(lead(c)).toBe('3210px');
        pageIs(4000); // back up it, the top of the page not reached yet
        wait(100);
        expect(lead(c)).toBe('3210px');
        pageIs(3000); // within the room: the page is at its top, held there
        wait(100);
        expect(lead(c)).toBe('3000px');
        pageIs(1200);
        wait(100);
        expect(lead(c)).toBe('1200px');
        pageIs(2500); // down again: none comes back
        wait(100);
        expect(lead(c)).toBe('1200px');
        expect(held()).toBe(true);
        pageIs(0);
        wait(100);
        expect(lead(c)).toBe('');
        expect(held()).toBe(false);
        expect(history.scrollRestoration).toBe(restores);
        expect(scrollBy).not.toHaveBeenCalled();
        expect(scrollTo).not.toHaveBeenCalled();
      });
    });

    describe('handoverPace (what the client was walking at as the lane takes over)', () => {
      const OWN = 16;
      it('is the steps over the time of the trail, in steps a second', () => {
        expect(handoverPace([{ at: 0, step: 40 }, { at: 100, step: 42 }, { at: 500, step: 50 }], OWN)).toBeCloseTo(20, 9);
      });
      it('is held between half and two and a half times the lane\'s own pace', () => {
        expect(handoverPace([{ at: 0, step: 10 }, { at: 100, step: 60 }], OWN)).toBe(OWN * HANDOVER_MOST);
        expect(HANDOVER_MOST).toBeCloseTo(2.5 * 0.72, 9); // (15% under what it was, twice: the owner, 2026-12-02)
        expect(handoverPace([{ at: 0, step: 10 }, { at: 5000, step: 14 }], OWN)).toBe(OWN * 0.5);
      });
      it('is not given when there is too little to go on: a step or two, or all of it in an instant', () => {
        expect(handoverPace([], OWN)).toBeUndefined();
        expect(handoverPace([{ at: 0, step: 10 }], OWN)).toBeUndefined();
        expect(handoverPace([{ at: 0, step: 10 }, { at: 400, step: 12 }], OWN)).toBeUndefined();
        expect(handoverPace([{ at: 0, step: 10 }, { at: 5, step: 60 }], OWN)).toBeUndefined();
      });
    });

    describe('the browser\'s bars sliding away and back (the window growing and shrinking under the finger)', () => {
      it('steadyHeight: the tallest the window has been at its width; a new width starts again', () => {
        let held = { height: 0, width: 0 };
        held = steadyHeight(held, 735, 430);
        expect(held).toEqual({ height: 735, width: 430 });
        held = steadyHeight(held, 873, 430); // the bars have gone
        expect(held.height).toBe(873);
        held = steadyHeight(held, 735, 430); // and come back: it is still taken as 873
        expect(held.height).toBe(873);
        held = steadyHeight(held, 400, 932); // turned on its side
        expect(held).toEqual({ height: 400, width: 932 });
      });

      const windowIs = (height: number) => { vi.stubGlobal('innerHeight', height); act(() => { window.dispatchEvent(new Event('resize')); }); flush(); };
      const pointer = (coarse: boolean) => vi.stubGlobal('matchMedia', (q: string) => ({ matches: coarse && q.includes('coarse'), media: q, addEventListener() {}, removeEventListener() {} }));

      it('on a touch screen the story keeps its length when the window shrinks again, and is longer only when the window is taller than it has ever been', () => {
        pointer(true);
        const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
        const c = container as HTMLElement;
        flush();
        const long = () => parseFloat(vars(c).extra);
        const first = long();
        expect(first).toBeLessThanOrEqual(Math.round(VIEWPORT * STORY_SCROLL)); // (no longer than it plays for: it ends where it is played out)
        windowIs(VIEWPORT + 138); // the bars slide away
        const tall = long();
        expect(tall).toBeGreaterThan(first);
        windowIs(VIEWPORT); // and back
        expect(long()).toBe(tall);
        windowIs(VIEWPORT - 300); // (a keyboard coming up, say)
        expect(long()).toBe(tall);
      });

      it('with a mouse the story is as long as the window says, both ways (a window dragged shorter is shorter)', () => {
        pointer(false);
        const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
        const c = container as HTMLElement;
        flush();
        windowIs(VIEWPORT + 138);
        expect(vars(c).extra).toBe(`${Math.round((VIEWPORT + 138) * STORY_SCROLL)}px`);
        windowIs(VIEWPORT);
        expect(vars(c).extra).toBe(`${Math.round(VIEWPORT * STORY_SCROLL)}px`);
      });
    });

    it('a mouse or a wheel is never made to wait: without a touch the story is where the scroll is at once', () => {
      motion(false);
      const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
      const c = container as HTMLElement;
      flush();
      at(DRAG[0]);
      const mid = (DRAG[0] + DRAG[1]) / 2;
      at(mid);
      expect(Number(story(c).style.getPropertyValue('--drag-a'))).toBeCloseTo(dragAt(mid).along, 2);
    });

    it('with no touch at all (a mouse wheel) it settles at once, as before', () => {
      motion(false);
      const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
      flush();
      walked(SETTLES + 4);
      expect(story(container).getAttribute('data-mode')).toBe('settled');
    });
  });

  describe('a reload', () => {
    const arrive = (kind: string) => vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ type: kind } as unknown as PerformanceEntry]);
    afterEach(() => sessionStorage.clear());

    it('by a visitor who had left the page below a story already played out: the story is played out from the start, nothing pinned, nothing listening to the scroll', () => {
      motion(false);
      sessionStorage.setItem('shapeup.story.past', '1');
      arrive('reload');
      const add = vi.spyOn(window, 'addEventListener');
      const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
      const c = container as HTMLElement;
      expect(story(c).getAttribute('data-mode')).toBe('settled');
      expect(story(c).getAttribute('data-ready')).toBe('true');
      expect(lane(c).getAttribute('data-auto')).toBe('true'); // the lane walks by itself
      expect(cutNow(c).cut).toBe('true');
      expect(add.mock.calls.filter(([type]) => type === 'scroll' || type === 'resize')).toHaveLength(0);
      expect(sessionStorage.getItem('shapeup.story.past')).toBeNull(); // used once
    });

    it('plays again when the mark is there but the page was opened afresh, and when there is no mark', () => {
      motion(false);
      sessionStorage.setItem('shapeup.story.past', '1');
      arrive('navigate');
      const fresh = render(<ProblemStory sent={SENT} received={RECEIVED} />);
      expect(story(fresh.container).getAttribute('data-mode')).toBe('scroll');
      cleanup();
      arrive('reload');
      const unmarked = render(<ProblemStory sent={SENT} received={RECEIVED} />);
      expect(story(unmarked.container).getAttribute('data-mode')).toBe('scroll');
    });

    it('the mark is left only when the page is left with the story played out and above the middle of the window', () => {
      motion(false);
      arrive('navigate');
      const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
      flush();
      top = 200; // the story on screen, still playing
      window.dispatchEvent(new Event('pagehide'));
      expect(sessionStorage.getItem('shapeup.story.past')).toBeNull();
      walked(SETTLES + 4);
      expect(story(container).getAttribute('data-mode')).toBe('settled');
      top = 200; // played out, but still on screen (its box ends 100 px on: above the middle only if top < 284)
      window.dispatchEvent(new Event('pagehide'));
      expect(sessionStorage.getItem('shapeup.story.past')).toBe('1');
      top = 600; // scrolled back up: the story is below the middle of the window
      window.dispatchEvent(new Event('pagehide'));
      expect(sessionStorage.getItem('shapeup.story.past')).toBeNull();
    });
  });

  it('doodles are on by default, and off when asked', () => {
    motion(false);
    expect(render(<ProblemStory sent={SENT} received={RECEIVED} />).container.querySelector('.msg-thread--doodles')).not.toBeNull();
    cleanup();
    expect(render(<ProblemStory sent={SENT} received={RECEIVED} doodles={false} />).container.querySelector('.doodle')).toBeNull();
  });

  describe('with reduced motion', () => {
    it('is still: everything shown, nothing listening, nothing set on the story', () => {
      motion(true);
      const add = vi.spyOn(window, 'addEventListener');
      const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
      const c = container as HTMLElement;
      expect(story(c).getAttribute('data-mode')).toBe('still');
      expect(stage(c)).toBe(String(STORY_BEATS.length));
      for (const el of container.querySelectorAll('.msg-thread [data-on]')) expect(el.getAttribute('data-on')).toBe('true');
      expect(lane(c).getAttribute('data-mode')).toBe('still');
      expect(lane(c).getAttribute('data-auto')).toBe('false'); // and the lane keeps no time of its own
      expect([...container.querySelectorAll('.runner')].map((r) => r.getAttribute('data-out'))).toEqual(Array(6).fill('false')); // each walker once, laid out in a row, not walking
      expect(facts(c)).toEqual(['true', 'true', 'true']);
      expect(cutNow(c)).toEqual({ gone: 'false', cursor: 'none', cut: 'false' });
      expect(add.mock.calls.filter(([type]) => type === 'scroll' || type === 'resize')).toHaveLength(0);
      expect(storyReads()).toBe(0);
      expect(vars(c)).toEqual({ pin: '', extra: '', gap: '' });
      expect(story(c).getAttribute('style') ?? '').toBe('');
    });
  });

  describe('scrolling', () => {
    beforeEach(() => { motion(false); });

    it('is in scroll mode and sets how far it is pinned for (the story\'s length in window heights) and where it pins: the thread and the room under it in the middle of the window', () => {
      expect(STORY_SCROLL).toBe(STORY_SCREENS);
      const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
      const c = container as HTMLElement;
      expect(story(c).getAttribute('data-mode')).toBe('scroll');
      const v = vars(c);
      expect(PIN_TOP).toBe(184);
      expect(v.pin).toBe(`${PIN_TOP}px`); // (window - stage) / 2, the stage being the box down to the lane
      expect(v.extra).toBe(`${EXTRA}px`);
    });

    it('keeps the lane out of sight while the thread plays: a gap above it puts its top below the window\'s bottom edge, wide enough that with the lane in the middle of the window the whole stage is off the top; and measuring again does not move anything', () => {
      const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
      const c = container as HTMLElement;
      expect(vars(c).gap).toBe(`${GAP}px`);
      expect(GAP).toBe(VIEWPORT / 2 - LANE_HEIGHT / 2 + 8); // here the second of the two decides
      expect(PIN_TOP + LANE_TOP + GAP).toBeGreaterThanOrEqual(VIEWPORT + 8); // the lane's top in the window while it is pinned
      expect(LANE_CENTRED + LANE_TOP).toBe(-8); // and the foot of the stage, once the lane is in the middle: above the window's top
      // (The lane's offsetTop now has the gap in it: the stage is still the box without it.)
      for (const t of [-0.5, 0, 0.3, RISE_AT - 0.01]) { at(t); expect(vars(c), String(t)).toEqual({ pin: `${PIN_TOP}px`, extra: `${EXTRA}px`, gap: `${GAP}px` }); }
      act(() => { window.dispatchEvent(new Event('resize')); });
      flush();
      expect(vars(c).gap).toBe(`${GAP}px`);
    });

    it('a thread taller than the window stands with its foot on the window\'s bottom edge, the lane under it', () => {
      laneTop = 900;
      const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
      const c = container as HTMLElement;
      expect(vars(c).pin).toBe(`${VIEWPORT - 900}px`);
      expect(vars(c).gap).toBe(`${GAP}px`); // still what clears the stage off the top once the lane is in the middle
      at(0.2);
      expect(vars(c)).toMatchObject({ pin: `${VIEWPORT - 900}px`, gap: `${GAP}px` });
    });

    it('under a short thread the gap is what it takes to put the lane just below the window: 8px under its bottom edge', () => {
      laneTop = 200;
      const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
      const c = container as HTMLElement;
      const pin = (VIEWPORT - 200) / 2;
      expect(vars(c).pin).toBe(`${pin}px`);
      expect(vars(c).gap).toBe(`${VIEWPORT - pin - 200 + 8}px`);
      expect(VIEWPORT - pin - 200).toBeGreaterThan(VIEWPORT / 2 - LANE_HEIGHT / 2); // here the first of the two decides
      at(0.2);
      expect(vars(c)).toMatchObject({ pin: `${pin}px`, gap: `${VIEWPORT - pin - 200 + 8}px` });
    });

    it('a short thread is never pinned closer than 12px to the window\'s top', () => {
      laneTop = 760;
      const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
      expect(vars(container as HTMLElement).pin).toBe(`${VIEWPORT - 760}px`); // 8: its foot on the bottom edge wins over the 12
      cleanup();
      laneTop = 750;
      const other = render(<ProblemStory sent={SENT} received={RECEIVED} />);
      expect(vars(other.container as HTMLElement).pin).toBe('12px');
    });

    it('far below it nothing has happened: stage 0, nobody out, no fact up, nothing of the cut', () => {
      const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
      const c = container as HTMLElement;
      expect(stage(c)).toBe('0');
      expect(outs(c)).toEqual(SLOTS.map(() => 'false'));
      expect(facts(c)).toEqual(['false', 'false', 'false']);
      expect(lane(c).getAttribute('data-mode')).toBe('scroll');
      expect(lane(c).getAttribute('data-auto')).toBe('false');
      expect(cutNow(c)).toEqual({ gone: 'false', cursor: 'none', cut: 'false' });
      for (const name of ['--lines', '--lines-drop', '--suck', '--suck-seen']) expect(story(c).style.getPropertyValue(name), name).toBe('');
    });

    it('plays the thread beat by beat as it scrolls up, and back as it scrolls down', () => {
      const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
      const c = container as HTMLElement;
      const seen: string[] = [];
      // Just past each beat: -0.55 is on the way up, the rest pinned.
      for (const beat of STORY_BEATS) { at(beat < 0 ? beat + 0.03 : beat + 0.004); seen.push(stage(c)!); }
      expect(seen).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
      const back: string[] = [];
      // (Just before each: the nearest two beats are under 0.01 of the story apart.)
      for (const beat of [...STORY_BEATS].reverse()) { at(beat - 0.004); back.push(stage(c)!); }
      expect(back).toEqual(['7', '6', '5', '4', '3', '2', '1', '0']);
    });

    it('plays the cut after the thread: a hand comes and drags him (his circles go as it starts to, his thought is carried with him, and it flashes at the thumbs-up), scissors snip, and the cursor goes', () => {
      const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
      const c = container as HTMLElement;
      const now = () => ({
        gone: c.querySelector('.doodle--me .doodle__dot--2')!.getAttribute('data-gone'),
        hand: Number(story(c).style.getPropertyValue('--hand-a')),
        drag: Number(story(c).style.getPropertyValue('--drag-a')),
        tilt: Number(story(c).style.getPropertyValue('--drag-tilt')),
        cursor: c.querySelector('.doodle__cursor')!.getAttribute('data-kind'),
        cut: c.querySelector('.doodle__drag')!.getAttribute('data-cut'),
      });
      at((STORY_BEATS[STORY_BEATS.length - 1] + HAND_COMES[0]) / 2); // the wait: nothing yet
      expect(now()).toEqual({ gone: 'false', hand: 1, drag: 0, tilt: 0, cursor: 'none', cut: 'false' });
      at((HAND_COMES[0] + HAND_COMES[1]) / 2);
      expect(now().cursor).toBe('hand');
      expect(now().hand).toBeGreaterThan(0);
      expect(now().hand).toBeLessThan(1);
      at(GRAB_AT + 0.001);
      expect(now()).toMatchObject({ gone: 'false', hand: 0, drag: 0, cursor: 'grab' }); // it has hold of him: his thought is still there
      at(DRAG[0] + (DRAG[1] - DRAG[0]) * 0.3);
      expect(now().gone).toBe('true'); // and it goes as he starts to be moved
      expect(now().drag).toBeGreaterThan(0.1);
      expect(now().drag).toBeLessThan(0.9);
      expect(now().tilt).toBeGreaterThan(3); // leaning as he goes
      at(DROP_AT + 0.001);
      expect(now()).toMatchObject({ drag: 1, tilt: 0, cursor: 'hand', cut: 'false' });
      at(SCISSORS_AT + 0.001);
      expect(now()).toMatchObject({ cursor: 'scissors', cut: 'false' });
      at(SNIP_AT + 0.001);
      expect(now()).toMatchObject({ cursor: 'scissors', cut: 'true', drag: 1 });
      at(THUMB_AT + 0.001);
      expect(now()).toMatchObject({ cursor: 'thumb', cut: 'true' });
      at(CURSOR_GONE - 0.001); // still up a good while later
      expect(now()).toMatchObject({ cursor: 'thumb' });
      at(CURSOR_GONE + 0.001); // and it does not go: it is still up as the story starts up the window
      expect(CURSOR_GONE + 0.001).toBeLessThan(RISE_AT);
      expect(now()).toMatchObject({ cursor: 'thumb', cut: 'true' });
      expect(vars(c).pin).toBe(`${PIN_TOP}px`);
      at(GRAB_AT - 0.01); // and scrolled back, it is undone
      expect(now()).toMatchObject({ drag: 0, cut: 'false', cursor: 'hand' });
    });

    it('carries his thought with him from the moment he is moved (it stays showing), and flashes it white from SHINE_AT (a little after the thumbs-up) until the cursor goes', () => {
      const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
      const c = container as HTMLElement;
      const bubble = () => c.querySelector('.doodle--me .doodle__bubble')!;
      const now = () => [bubble().getAttribute('data-on'), bubble().getAttribute('data-carried'), bubble().getAttribute('data-shine')];
      at(GRAB_AT + 0.001);
      expect(now()).toEqual(['true', 'false', 'false']); // held, not yet moving
      at(DRAG[0] + 0.001);
      expect(now()).toEqual(['true', 'true', 'false']);
      expect(bubble().hasAttribute('data-gone')).toBe(false);
      at(DROP_AT + 0.001);
      expect(now()).toEqual(['true', 'true', 'false']);
      at(THUMB_AT - 0.001);
      expect(now()[2]).toBe('false');
      at(THUMB_AT + 0.001);
      expect(now()).toEqual(['true', 'true', 'false']); // the thumbs-up alone does not light it
      at(SHINE_AT - 0.001);
      expect(now()[2]).toBe('false');
      at(SHINE_AT + 0.001);
      expect(now()).toEqual(['true', 'true', 'true']);
      at(CURSOR_GONE - 0.001);
      expect(now()[2]).toBe('true');
      at(CURSOR_GONE + 0.001);
      expect(now()).toEqual(['true', 'true', 'false']);
      at(SHINE_AT - 0.01); // scrolled back before it
      expect(now()[2]).toBe('false');
      at(DRAG[0] - 0.01); // scrolled back, he is not being moved
      expect(now()).toEqual(['true', 'false', 'false']);
    });

    it('sets how far his thought has floated (--float-a, --float-o) as it scrolls: none before the drag, on its way when he is put down, all the way by the snip, and reset once settled', () => {
      const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
      const c = container as HTMLElement;
      const f = (name: string) => story(c).style.getPropertyValue(name);
      at(GRAB_AT + 0.001);
      expect([f('--float-a'), f('--float-o')]).toEqual(['0.0000', '0.0000']);
      at(DROP_AT);
      expect(Number(f('--float-a'))).toBeGreaterThan(0);
      expect(Number(f('--float-a'))).toBeLessThan(1);
      expect(Number(f('--float-o'))).toBeGreaterThan(0);
      at(SNIP_AT);
      expect(f('--float-a')).toBe('1.0000');
      expect(f('--float-o')).toBe('0.0000');
      expect(FLOAT[1]).toBeLessThan(SNIP_AT);
    });

    it('holds the paper\'s wavy edge above it as it was when the pin took hold, goes up with the story to the lane, and lets it scroll again once settled or gone', () => {
      // The band's top (where the edge's box is) is 300px above the story's.
      const ABOVE = 300;
      vi.mocked(Element.prototype.getBoundingClientRect).mockImplementation(function (this: Element) {
        const y = this.classList.contains('problem-band') ? top - ABOVE : top;
        return { top: y, bottom: y + 100, left: 0, right: 300, width: 300, height: 100, x: 0, y, toJSON() {} } as DOMRect;
      });
      const { container, unmount } = render(<div className="problem-band"><ProblemStory sent={SENT} received={RECEIVED} /></div>);
      const band = container.querySelector<HTMLElement>('.problem-band')!;
      const wave = () => band.style.getPropertyValue('--wave-top');
      // Pinned (and before it is, a top it has not come up to yet): where the edge was as the story pinned.
      for (const t of [-0.2, 0, 0.3, RISE_AT]) { at(t); expect(wave(), String(t)).toBe(`${PIN_TOP - ABOVE}px`); }
      // Held (from the moment the story pins, not before it), its top does not fade: data-wave-held.
      at(-0.2);
      expect(band.hasAttribute('data-wave-held')).toBe(false);
      at(0.3);
      expect(band.hasAttribute('data-wave-held')).toBe(true);
      // As he is dragged down it follows him (--follow: the edge goes up out of the window, the thread goes up a little).
      const follow = () => band.style.getPropertyValue('--follow');
      at(DRAG[0] - 0.01);
      expect(follow()).toBe('0.0000');
      at((DRAG[0] + DRAG[1]) / 2);
      expect(Number(follow())).toBeGreaterThan(0.2);
      expect(Number(follow())).toBeLessThan(0.8);
      // The thread's lift (--lift-at) is a little quicker: further along by the middle, done before the drag is.
      const lift = () => Number(band.style.getPropertyValue('--lift-at'));
      expect(lift()).toBeGreaterThan(Number(follow()));
      at(DRAG[0] + 0.9 * (DRAG[1] - DRAG[0]));
      expect(lift()).toBe(1);
      at(DROP_AT);
      expect(follow()).toBe('1.0000');
      at(RISE_AT);
      // Rising, it goes up as far as the story does.
      scrollToTop(risenTop(100));
      expect(Math.abs(parseFloat(wave()) - (PIN_TOP - riseAt(100, RISE) - ABOVE))).toBeLessThanOrEqual(1); // (to the pixel: the test's window is a rounded one)
      scrollToTop(risenTop(RISE_SCROLL + 0.5));
      expect(wave()).toBe(`${LANE_CENTRED - ABOVE}px`);
      // Settled, nothing holds it.
      walked(SETTLES + 4);
      expect(story(container as HTMLElement).getAttribute('data-mode')).toBe('settled');
      expect(wave()).toBe('');
      expect(band.hasAttribute('data-wave-held')).toBe(false);
      expect(follow()).toBe('');
      expect(band.style.getPropertyValue('--lift-at')).toBe('');
      unmount();
    });

    it('drops that glide when the page jumps while it is on (the edge goes with the jump, not across the window by itself afterwards), and keeps it for an ordinary scroll', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const { container } = render(<div className="problem-band"><ProblemStory sent={SENT} received={RECEIVED} /></div>);
      const band = container.querySelector<HTMLElement>('.problem-band')!;
      flush();
      expect(band.hasAttribute('data-wave-easing')).toBe(true);
      scrollToTop(top - 120); // a pull of the wheel
      expect(band.hasAttribute('data-wave-easing')).toBe(true);
      scrollToTop(top - VIEWPORT * 3); // a jump down the page
      expect(band.hasAttribute('data-wave-easing')).toBe(false);
    });

    it('lets the wavy edge glide, not jump, from where the stylesheet held it before the script was up to where the story holds it, for a moment only', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const { container } = render(<div className="problem-band"><ProblemStory sent={SENT} received={RECEIVED} /></div>);
      const band = container.querySelector<HTMLElement>('.problem-band')!;
      expect(band.hasAttribute('data-wave-easing')).toBe(true);
      act(() => { vi.advanceTimersByTime(WAVE_EASE_MS); });
      expect(band.hasAttribute('data-wave-easing')).toBe(false);
      // The stylesheet's hold is for a story the script has not taken up yet, and the glide is shorter than the moment it is allowed.
      const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');
      expect(css).toContain('html:not([data-story-past]) .problem-band:has(.story[data-mode="scroll"]:not([data-ready])) > .wave-cut:not(.wave-cut--flip) { top: 0px; }');
      const ms = Number(css.match(/\[data-wave-easing\] > \.wave-cut:not\(\.wave-cut--flip\) \{ transition: top (\d+)ms/)![1]);
      expect(ms).toBeLessThan(WAVE_EASE_MS);
    });

    it('scrolled into the story before its script was up, leaves the edge where the stylesheet held it at the window\'s top (no drop as the script comes), and holds it its own way again once it is below both holds', () => {
      const ABOVE = 300;
      vi.mocked(Element.prototype.getBoundingClientRect).mockImplementation(function (this: Element) {
        const y = this.classList.contains('problem-band') ? top - ABOVE : top;
        return { top: y, bottom: y + 100, left: 0, right: 300, width: 300, height: 100, x: 0, y, toJSON() {} } as DOMRect;
      });
      // The stylesheet's hold, in force until the story is ready: the edge's top is 0px.
      const real = window.getComputedStyle.bind(window);
      vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element, pseudo?: string | null) => (el.classList.contains('wave-cut') && !el.closest('.problem-band')!.querySelector('.story[data-ready]') ? ({ top: '0px' } as CSSStyleDeclaration) : real(el, pseudo)));
      top = PIN_TOP - 0.3 * EXTRA; // pinned, the page already well into the story
      const { container, unmount } = render(<div className="problem-band"><img className="wave-cut" alt="" /><ProblemStory sent={SENT} received={RECEIVED} /></div>);
      const band = container.querySelector<HTMLElement>('.problem-band')!;
      const wave = () => band.style.getPropertyValue('--wave-top');
      expect(PIN_TOP - ABOVE).not.toBe(0); // (the story's own hold is somewhere else: there would have been a move)
      expect(wave()).toBe('0px');
      // (And if the story's own hold was out on that first reading, the lane not yet laid out as it will be, the edge is not left out by as much when it is put right.)
      laneTop = LANE_TOP - 150;
      scrollToTop(top - 1);
      expect(wave()).toBe('0px');
      laneTop = LANE_TOP;
      scrollToTop(top - 1);
      expect(wave()).toBe('0px');
      at(0.4);
      expect(wave()).toBe('0px'); // still where it was, scrolled on
      // Back up until the edge is below both holds (there, where it is held is not seen): the story's own hold from then on.
      scrollToTop(PIN_TOP + 400);
      expect(wave()).toBe(`${PIN_TOP - ABOVE}px`);
      at(0.3);
      expect(wave()).toBe(`${PIN_TOP - ABOVE}px`);
      unmount();
    });

    it('loaded where the client is being dragged or further (the edge on its way out of the window), fades the edge out and back instead of gliding it a long way', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      top = PIN_TOP - ((DRAG[0] + DRAG[1]) / 2) * EXTRA; // mid-drag
      const { container } = render(<div className="problem-band"><ProblemStory sent={SENT} received={RECEIVED} /></div>);
      const band = container.querySelector<HTMLElement>('.problem-band')!;
      expect(band.hasAttribute('data-wave-fading')).toBe(true);
      expect(band.hasAttribute('data-wave-easing')).toBe(false);
      act(() => { vi.advanceTimersByTime(WAVE_EASE_MS); });
      expect(band.hasAttribute('data-wave-fading')).toBe(false);
      const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');
      // (It moves only once it has faded out: the jump to its place waits for the fade.)
      const fade = css.match(/\[data-wave-fading\] > \.wave-cut:not\(\.wave-cut--flip\) \{ opacity: 0; transition: opacity (\d+)ms ease, top 0s (\d+)ms, translate 0s (\d+)ms; \}/)!;
      expect(fade).not.toBeNull();
      expect(Number(fade[2])).toBeGreaterThan(Number(fade[1])); // (a little past the fade: at its very end it can still just be seen)
      expect(Number(fade[3])).toBeGreaterThan(Number(fade[1]));
    });

    it('marks, as the HTML is read, a reload that will find the story played out (so the stylesheet does not hold the edge for it), and clears the mark once its script is up', () => {
      const html = document.documentElement;
      const run = (type: string) => {
        html.removeAttribute('data-story-past');
        vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ type } as PerformanceNavigationTiming]);
        new Function(STORY_PAST_SCRIPT)();
        return html.hasAttribute('data-story-past');
      };
      sessionStorage.setItem('shapeup.story.past', '1');
      expect(run('reload')).toBe(true);
      // Run from inside the story (as it is, in the page), it also lays the story out played out from the first paint.
      const holder = document.createElement('div');
      holder.className = 'story';
      holder.setAttribute('data-mode', 'scroll');
      const tag = document.createElement('script');
      holder.appendChild(tag);
      document.body.appendChild(holder);
      Object.defineProperty(document, 'currentScript', { configurable: true, get: () => tag });
      run('reload');
      expect(holder.getAttribute('data-mode')).toBe('settled');
      Object.defineProperty(document, 'currentScript', { configurable: true, get: () => null });
      holder.remove();
      expect(run('back_forward')).toBe(true);
      expect(run('navigate')).toBe(false);
      sessionStorage.removeItem('shapeup.story.past');
      expect(run('reload')).toBe(false);
      vi.restoreAllMocks();
      // The story, once its script is up, takes the mark away (it has done its work).
      html.setAttribute('data-story-past', '');
      render(<ProblemStory sent={SENT} received={RECEIVED} />);
      expect(html.hasAttribute('data-story-past')).toBe(false);
    });

    it('lets go of the wavy edge when it is taken off the page mid-story', () => {
      const { container, unmount } = render(<div className="problem-band"><ProblemStory sent={SENT} received={RECEIVED} /></div>);
      const band = container.querySelector<HTMLElement>('.problem-band')!;
      at(0.3);
      expect(band.style.getPropertyValue('--wave-top')).not.toBe('');
      unmount();
      expect(band.style.getPropertyValue('--wave-top')).toBe('');
    });

    it('holds the story where it pins until RISE_AT; then where it is held goes up as the page is scrolled on, slowly at first, quickest halfway and slowly at the end (lib/doodleStory\'s riseAt), until the lane is in the middle of the window, and there it stays', () => {
      const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
      const c = container as HTMLElement;
      const pin = () => Number(vars(c).pin.replace('px', ''));
      for (const t of [0, 0.3, CURSOR_GONE, RISE_AT]) { at(t); expect(pin(), String(t)).toBe(PIN_TOP); }
      scrollToTop(risenTop(100));
      const near = (px: number) => expect(Math.abs(pin() - px)).toBeLessThanOrEqual(1); // (to the pixel: the test's window is a rounded one)
      near(PIN_TOP - riseAt(100, RISE));
      expect(PIN_TOP - pin()).toBeLessThan(100 * RISE_SPEED); // (setting off: not yet as far as a fixed RISE_SPEED px for a px would have it)
      scrollToTop(risenTop(110));
      near(PIN_TOP - riseAt(110, RISE));
      scrollToTop(risenTop(RISE_SCROLL / 2));
      near(PIN_TOP - RISE / 2); // halfway at half the scroll
      scrollToTop(risenTop(RISE_SCROLL - 10));
      near(PIN_TOP - riseAt(RISE_SCROLL - 10, RISE));
      expect(pin() - LANE_CENTRED).toBeLessThan(10 * RISE_SPEED); // (arriving: nearer than a fixed speed would have it)
      scrollToTop(risenTop(RISE_SCROLL + 0.5)); // there: the lane's middle is the window's middle
      expect(pin()).toBe(LANE_CENTRED);
      expect(pin() + LANE_TOP + GAP + LANE_HEIGHT / 2).toBe(VIEWPORT / 2);
      for (const step of [1, 40, SETTLE_STEP - 1]) { walked(step); expect(pin(), `step ${step}`).toBe(LANE_CENTRED); } // held there while they walk
      expect(vars(c).gap).toBe(`${GAP}px`);
      at(RISE_AT - 0.01); // scrolled back, it is where it was
      expect(pin()).toBe(PIN_TOP);
    });

    it('nobody walks until the lane is in the middle of the window: the walking counts the scroll from the end of the rise', () => {
      const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
      const c = container as HTMLElement;
      for (const px of [0, RISE_SCROLL / 2, RISE_SCROLL - 2, RISE_SCROLL]) {
        scrollToTop(risenTop(px));
        expect(outs(c), `${px}px on from RISE_AT`).toEqual(SLOTS.map(() => 'false'));
      }
      walked(0);
      expect(outs(c)).toEqual(SLOTS.map(() => 'false'));
      walked(1); // the first step after it: the client sets out
      expect(outs(c)).toEqual(SLOTS.map((_, i) => String(i === 0)));
      expect(places(c)[0]).toBe(0);
      walked(1 + CROSS_STEPS / 2);
      expect(places(c)[0]).toBeCloseTo(0.5, 9);
    });

    it('then they walk: the client alone, bringing the first fact in behind him; the next group sets out while he is still out, and that is as far as the scroll takes them', () => {
      const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
      const c = container as HTMLElement;
      const fact = (k: number) => c.querySelectorAll<HTMLElement>('.statlane__fact')[k];
      walked(groupStart(0) + 20);
      expect(outs(c)).toEqual(SLOTS.map((_, i) => String(i === 0)));
      expect(facts(c)).toEqual(['true', 'false', 'false']);
      expect(fact(0).getAttribute('data-to')).toBe('true');
      expect(fact(0).style.getPropertyValue('--to')).toBe(String(places(c)[0])); // shown up to where he is
      expect(container.querySelector('.statlane .count-up')).toBeNull(); // the figure is plain text, no count-up
      // The second group does not set out by the scroll at all: it comes a second after its turn
      // (SECOND_LATE), and from SETTLE_STEP the lane is on its own time.
      expect(setsOut(1)).toBeGreaterThan(SETTLE_STEP);
      expect(sets(1)).toBeGreaterThanOrEqual(SETTLE_STEP);
      walked(groupStart(1) + 4);
      expect(outs(c).slice(0, 4)).toEqual(['true', 'false', 'false', 'false']);
      expect(facts(c)).toEqual(['true', 'false', 'false']); // still only his fact
      expect(fact(0).hasAttribute('style') ? fact(0).style.getPropertyValue('--from') : '').toBe('');
      expect(story(c).getAttribute('data-mode')).toBe('scroll'); // not over yet
      expect(lane(c).getAttribute('data-auto')).toBe('false');
      walked(groupStart(0) + 20); // back, it goes back
      expect(outs(c)).toEqual(SLOTS.map((_, i) => String(i === 0)));
      expect(facts(c)).toEqual(['true', 'false', 'false']);
      at(0.5); // and pulled back up into the thread, nobody is out and no fact is up
      expect(outs(c)).toEqual(SLOTS.map(() => 'false'));
      expect(facts(c)).toEqual(['false', 'false', 'false']);
    });

    it('walkers are placed by the scroll alone: where lib/doodleStory puts them for the steps scrolled, and the same scroll position is the same place', () => {
      const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
      const c = container as HTMLElement;
      for (const step of [5, groupStart(0) + 30, groupStart(1) + 3, SETTLE_STEP - 1]) {
        walked(step);
        const want = SLOTS.map((slot) => walkerAt(step, slot.g, slot.member, LANE_GROUPS.length, false, slot.size));
        expect(outs(c), `step ${step}`).toEqual(want.map((p) => String(p !== null)));
        places(c).forEach((p, i) => expect(p, `runner ${i} at step ${step}`).toBeCloseTo(want[i] ?? 0, 9));
        const before = places(c);
        scrollToTop(top);
        expect(places(c)).toEqual(before);
      }
      expect(story(c).getAttribute('data-mode')).toBe('scroll');
    });

    describe('settling', () => {
      // (The settled lane keeps its own time: only that clock is faked, the frames are the stub above.)
      beforeEach(() => { vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }); });
      const tick = (steps: number) => act(() => { for (let i = 0; i < steps; i++) vi.advanceTimersToNextTimer(); });
      const placedAt = (step: number) => SLOTS.map((slot) => walkerAt(step, slot.g, slot.member, LANE_GROUPS.length, true, slot.size) ?? 0);

      it('is over once the scroll is SETTLE_HOLD_STEPS past SETTLE_STEP, not a step before: the story is `settled` and the lane is left to itself', () => {
        const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
        const c = container as HTMLElement;
        walked(SETTLE_STEP - 1);
        expect(story(c).getAttribute('data-mode')).toBe('scroll');
        expect(lane(c).getAttribute('data-auto')).toBe('false');
        expect(vi.getTimerCount()).toBe(0);
        // From SETTLE_STEP the lane is on its own time, the scroll no longer walks it, but the page is
        // held a little longer: still pinned for SETTLE_HOLD_STEPS of scroll.
        walked(SETTLE_STEP + 4);
        expect(story(c).getAttribute('data-mode')).toBe('scroll');
        expect(lane(c).getAttribute('data-auto')).toBe('true');
        places(c).forEach((p, i) => expect(p, `runner ${i}, held`).toBeCloseTo(placedAt(SETTLE_STEP)[i], 9));
        walked(SETTLES - 1);
        expect(story(c).getAttribute('data-mode')).toBe('scroll');
        // Scrolled back before it lets go, the scroll walks them again, from where it has them.
        walked(SETTLE_STEP - 10);
        expect(lane(c).getAttribute('data-auto')).toBe('false');
        places(c).forEach((p, i) => expect(p, `runner ${i}, back`).toBeCloseTo(placedAt(SETTLE_STEP - 10)[i], 9));
        walked(SETTLES);
        expect(story(c).getAttribute('data-mode')).toBe('settled');
        expect(lane(c).getAttribute('data-mode')).toBe('scroll'); // the lane is still the walking one, not the reduced-motion row
        expect(lane(c).getAttribute('data-auto')).toBe('true');
        expect(vi.getTimerCount()).toBeGreaterThanOrEqual(1);
        // It is where the scroll left it: SETTLE_STEP steps in, the first fact there behind the client.
        places(c).forEach((p, i) => expect(p, `runner ${i}`).toBeCloseTo(placedAt(SETTLE_STEP)[i], 9));
        expect(facts(c)).toEqual(['true', 'false', 'false']);
      });

      it('leaves the thread as a picture of the whole of it: every beat drawn, the client back where he began (not dragged, his thought over him again), with the cut he got and the thumbs-up still held up to him', () => {
        const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
        const c = container as HTMLElement;
        walked(SETTLES - 1);
        expect(cutNow(c)).toEqual({ gone: 'true', cursor: 'thumb', cut: 'true' });
        expect(story(c).style.getPropertyValue('--drag-a')).toBe('1.0000');
        walked(SETTLES + 4);
        expect(story(c).getAttribute('data-mode')).toBe('settled');
        expect(stage(c)).toBe(String(STORY_BEATS.length));
        for (const el of container.querySelectorAll('.msg-thread [data-on]')) expect(el.getAttribute('data-on')).toBe('true');
        expect(cutNow(c)).toEqual({ gone: 'false', cursor: 'thumb', cut: 'true' });
        expect([...c.querySelectorAll('.doodle--me [data-gone]')].map((el) => el.getAttribute('data-gone'))).toEqual(['false', 'false']);
        const bubble = c.querySelector('.doodle--me .doodle__bubble')!;
        expect([bubble.getAttribute('data-carried'), bubble.getAttribute('data-shine')]).toEqual(['false', 'false']); // his thought is back over him, with no shine
        for (const name of ['--drag-a', '--drag-o', '--drag-tilt', '--float-a', '--float-o']) expect(story(c).style.getPropertyValue(name), name).toBe('0');
      });

      it('settles for good: scrolled back up (or on down) it stays settled, nothing is read again, and it has let go of the scroll', () => {
        const remove = vi.spyOn(window, 'removeEventListener');
        const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
        const c = container as HTMLElement;
        walked(SETTLES);
        expect(story(c).getAttribute('data-mode')).toBe('settled');
        expect(remove.mock.calls.some(([type, , opts]) => type === 'scroll' && (opts as { capture?: boolean })?.capture === true)).toBe(true);
        expect(remove.mock.calls.some(([type]) => type === 'resize')).toBe(true);
        const reads = storyReads();
        const style = story(c).getAttribute('style');
        for (const go of [() => at(0.5), () => at(STORY_BEATS[2]), () => at(-0.9), () => scrollToTop(5000), () => at(1), () => scrollToTop(-99999)]) {
          go();
          expect(story(c).getAttribute('data-mode')).toBe('settled');
          expect(stage(c)).toBe(String(STORY_BEATS.length));
          expect(cutNow(c)).toEqual({ gone: 'false', cursor: 'thumb', cut: 'true' });
          expect(lane(c).getAttribute('data-auto')).toBe('true');
          expect(facts(c)).toEqual(['true', 'false', 'false']); // (the lane's own clock is stopped here: it is where it settled)
        }
        act(() => { window.dispatchEvent(new Event('resize')); });
        flush();
        expect(storyReads()).toBe(reads);
        expect(story(c).getAttribute('style')).toBe(style);
      });

      it('then the lane walks by itself, with no scrolling: a few steps a second on from where the scroll left it, and the facts go on round', () => {
        const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
        const c = container as HTMLElement;
        walked(SETTLES);
        expect(facts(c)).toEqual(['true', 'false', 'false']);
        act(() => { vi.advanceTimersByTime(1000 + 500 / AUTO_STEPS_PER_SECOND); });
        places(c).forEach((p, i) => expect(p, `runner ${i} a second on`).toBeCloseTo(placedAt(SETTLE_STEP + AUTO_STEPS_PER_SECOND)[i], 9));
        // The second group sets out a little over a second on (SECOND_LATE): its last walker comes in then,
        const more = Math.max(0, sets(1) + 1 - (SETTLE_STEP + AUTO_STEPS_PER_SECOND));
        expect(more).toBeLessThan(AUTO_STEPS_PER_SECOND);
        tick(more);
        expect(facts(c)).toEqual(['true', 'true', 'false']); // the second fact, behind him, with no scrolling
        tick(gone(1) - SETTLE_STEP - AUTO_STEPS_PER_SECOND - more); // he has gone over: the first has been wiped away
        // The third comes behind the last walker of the next group (left to itself every group brings one).
        // (He walks alone now, so he sets out a few steps before the second group's last walker is off: the two at the lane's two ends.)
        const bringer = groupStart(2, true) + (LANE_GROUPS[2].length - 1) * MEMBER_GAP;
        expect(gone(1) - bringer).toBeLessThan(AUTO_STEPS_PER_SECOND); // (under a second of the two together)
        expect(facts(c)).toEqual(['false', 'true', bringer < gone(1) ? 'true' : 'false']);
        tick(Math.max(0, bringer + 1 - gone(1)));
        expect(facts(c)).toEqual(['false', 'true', 'true']);
        expect(story(c).getAttribute('data-mode')).toBe('settled');
      });

      it('a page loaded already past the story settles on the next frame (the first reading is inside the effect, where nothing can be flushed)', () => {
        top = -99999;
        const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
        const c = container as HTMLElement;
        expect(story(c).getAttribute('data-mode')).toBe('scroll');
        expect(storyReads()).toBe(1);
        flush();
        expect(storyReads()).toBe(2);
        expect(story(c).getAttribute('data-mode')).toBe('settled');
        expect(lane(c).getAttribute('data-auto')).toBe('true');
        expect(cutNow(c)).toEqual({ gone: 'false', cursor: 'thumb', cut: 'true' });
        flush();
        expect(storyReads()).toBe(2);
      });

      it('a page loaded short of the end does not queue a frame for itself', () => {
        top = risenTop(RISE_SCROLL) - ((SETTLES - 0.5) / STEPS_PER_SCREEN) * VIEWPORT;
        const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
        expect(storyReads()).toBe(1);
        flush();
        flush();
        expect(storyReads()).toBe(1);
        expect(story(container as HTMLElement).getAttribute('data-mode')).toBe('scroll');
      });

      it('keeps the lane\'s ground where it is in the window as it settles: the page is scrolled back by as much as unpinning moved it', () => {
        const scrollBy = vi.fn();
        vi.stubGlobal('scrollBy', scrollBy);
        // Unpinned, with the gap and the extra scroll gone, the ground would be 3210 px higher up.
        vi.mocked(Element.prototype.getBoundingClientRect).mockImplementation(function (this: Element) {
          const moved = this.classList.contains('statlane__ground') && this.closest('.story')!.getAttribute('data-mode') === 'settled' ? -3210 : 0;
          return { top: top + moved, bottom: top + moved + 100, left: 0, right: 300, width: 300, height: 100, x: 0, y: top + moved, toJSON() {} } as DOMRect;
        });
        const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
        walked(SETTLES - 1);
        expect(scrollBy).not.toHaveBeenCalled();
        walked(SETTLES);
        expect(story(container as HTMLElement).getAttribute('data-mode')).toBe('settled');
        expect(scrollBy).toHaveBeenCalledTimes(1);
        expect(scrollBy.mock.calls[0][0]).toBe(0);
        expect(scrollBy.mock.calls[0][1]).toBeCloseTo(-3210, 6);
        scrollToTop(0); // and never again
        expect(scrollBy).toHaveBeenCalledTimes(1);
      });

      it('does not scroll the page when settling moves nothing', () => {
        const scrollBy = vi.fn();
        vi.stubGlobal('scrollBy', scrollBy);
        const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
        walked(SETTLES);
        expect(story(container as HTMLElement).getAttribute('data-mode')).toBe('settled');
        expect(scrollBy).not.toHaveBeenCalled();
      });

      it('stops the lane\'s clock when the page goes away', () => {
        const { unmount } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
        walked(SETTLES);
        expect(vi.getTimerCount()).toBe(1);
        unmount();
        expect(vi.getTimerCount()).toBe(0);
      });
    });

    it('listens to a captured scroll (for a page that scrolls inside an element) and to resize, and lets go on unmount', () => {
      const add = vi.spyOn(window, 'addEventListener');
      const remove = vi.spyOn(window, 'removeEventListener');
      const { unmount } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
      const scroll = add.mock.calls.find(([type]) => type === 'scroll')!;
      expect(scroll[2]).toMatchObject({ capture: true, passive: true });
      expect(add.mock.calls.some(([type]) => type === 'resize')).toBe(true);
      unmount();
      expect(remove.mock.calls.some(([type, , opts]) => type === 'scroll' && (opts as { capture?: boolean })?.capture === true)).toBe(true);
      expect(remove.mock.calls.some(([type]) => type === 'resize')).toBe(true);
    });

    it('batches scrolls: many events in one frame queue one read', () => {
      render(<ProblemStory sent={SENT} received={RECEIVED} />);
      flush();
      queued = [];
      act(() => { for (let i = 0; i < 5; i++) window.dispatchEvent(new Event('scroll')); });
      expect(queued).toHaveLength(1);
    });
  });

  describe('held fixed with a mouse or a trackpad (Safari drew the sticky pin a frame out of place mid-throw)', () => {
    const pointer = (coarse: boolean) => vi.stubGlobal('matchMedia', (q: string) => ({ matches: coarse && q.includes('coarse'), media: q, addEventListener() {}, removeEventListener() {} }));
    const held = (c: HTMLElement) => story(c).hasAttribute('data-held');

    it('is fixed only well inside the stretch sticky holds it for, in the place it was, its room kept; sticky near either end and outside it', () => {
      pointer(false);
      const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
      const c = container as HTMLElement;
      flush();
      expect(held(c)).toBe(false); // (above the story)
      at(0);
      expect(held(c)).toBe(false); // (just pinned: within a quarter window of where sticky takes hold)
      scrollToTop(PIN_TOP - VIEWPORT / 4 - 1);
      expect(held(c)).toBe(true);
      at(0.3);
      expect(held(c)).toBe(true);
      expect(story(c).style.getPropertyValue('--pin-left')).toBe('0px');
      expect(story(c).style.getPropertyValue('--pin-w')).toBe('300px');
      expect(story(c).style.getPropertyValue('--pin-h')).toBe('0px'); // (the pin's own height: none in jsdom)
      expect(vars(c).pin).toBe(`${PIN_TOP}px`); // (fixed at the same top sticky held it at)
      scrollToTop(5000);
      expect(held(c)).toBe(false);
    });

    it('is never fixed on a touch screen (sticky is steady there)', () => {
      pointer(true);
      const { container } = render(<ProblemStory sent={SENT} received={RECEIVED} />);
      const c = container as HTMLElement;
      flush();
      at(0.3);
      expect(held(c)).toBe(false);
    });

    it('the stylesheet fixes the held pin and keeps its room with a box as tall as it', () => {
      const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');
      expect(css).toMatch(/\.story\[data-mode="scroll"\]\[data-held\] \.story__pin \{ position: fixed; left: var\(--pin-left, 0px\); width: var\(--pin-w, 100%\); \}/);
      expect(css).toMatch(/\.story\[data-mode="scroll"\]\[data-held\]::before \{ content: ""; display: block; height: var\(--pin-h, 0px\); \}/);
    });
  });
});
