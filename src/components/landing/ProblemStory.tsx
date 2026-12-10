'use client';

// The landing's problem section as a short hand-drawn story the scroll plays: the message
// thread (the client and what he wants, the barber and what he heard, the cut he gets) and under
// it the lane (people with haircuts they did not ask for walking across the window, over what a
// bad cut costs). The story is pinned to the screen while a stretch of extra scroll plays it, so
// each beat takes a real pull of the wheel (lib/doodleStory has the beats). Then it is let go up
// the window to the lane, held there while the first three groups walk by, and after that it is
// over for good: nothing is pinned, the thread is simply there (all of it drawn, the client back
// where he began, with the cut he got), and the lane walks by itself (`settled`, until the page
// is loaded again). With reduced motion nothing is pinned
// and everything is simply there from the start.

import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import MessageThread from '@/components/landing/MessageThread';
import StatLane, { type LaneLine, type StatText } from '@/components/landing/StatLane';
import { AUTO_STEPS_PER_SECOND, GLOOM_WAIT_MS, RISE_AT, RISE_SPEED, SETTLE_HOLD_STEPS, SETTLE_STEP, STORY_BEATS, STEPS_PER_SCREEN, STORY_SCREENS, THUMB_AT, cursorAt, riseAt, scrubTo, dragAt, followAt, gloomy, liftAt, liftStretch, nudgeAt, handComing, shining, snipped, stepAside, storyStage, storyTime, thoughtFloat, thoughtGone, walkStep, type StoryCursor } from '@/lib/landing/doodleStory';

/** How long the story stays pinned, in window heights of scroll. */
export const STORY_SCROLL = STORY_SCREENS;
/** Where the walking stands when nothing is scrolled (reduced motion): everyone out. */
const WALKED = 9999;

/** The nearest thing that scrolls the story: an element (on a phone the page scrolls inside one) or the window. */
function scrollerOf(el: HTMLElement): HTMLElement | Window {
  for (let up = el.parentElement; up; up = up.parentElement) {
    const flow = getComputedStyle(up).overflowY;
    if ((flow === 'auto' || flow === 'scroll') && up.scrollHeight > up.clientHeight) return up;
  }
  return window;
}

/** On a touch screen, how long the page must have stood still before the story is let go (ms). */
export const REST_MS = 180;
/** On a touch screen the story is played no faster than this, in window heights of scroll a
    second, however fast the page is thrown. A phone adds repeated throws up, and it takes many
    to play the story: its later beats (the thumbs-up, the client's walk) went by in a blink, and
    the page left the story at thousands of pixels a second. What is scrolled over the pace is
    not played later: it is let go by, the story staying pinned for that much longer (its box
    grows by it, below the window, where nothing is seen to move). Scrolled back up, the page
    first comes back to where the story is, and only then is the story played back. */
export const STORY_PACE = 1.4;
/** While the scroll walks the client along the lane the story is played at this much of that
    pace: at the full pace he was across the window in a second. (The owner, 2026-12-02: his top
    speed "capped to be 15% slower", and then 15% slower again.) The pace he is handed over at
    is held as much lower: HANDOVER_MOST. */
export const CLIENT_PACE = 0.72;
/** Played out, the story's box goes on growing under a page that has lately gone faster than
    this (px a ms): it stays pinned, the lane walking by itself, until the page has slowed. Then
    the box is left as long as it is, the page comes to the foot of it and goes on from the lane
    at what speed it has left; nothing is scrolled and nothing is stopped. "Lately": the fastest
    the page has gone, fading by 1/e every PEAK_MS (peakSpeed). A phone adds repeated throws up
    (30 px a ms on the owner's phone, 2026-12-02, with the page all but standing under each new
    touch): let go at one of those touches, or after a set time, the next throw took the page
    from the lane to its foot in a blink ("i still teleport downward"). */
export const RELEASE_SPEED = 1.5;
export const PEAK_MS = 250;
export const peakSpeed = (peak: number, speed: number, dtMs: number) => Math.max(speed, peak * Math.exp(-Math.max(0, dtMs) / PEAK_MS));
/** The story's box is kept this far ahead of a thrown page, in ms of the page's late speed
    (peakSpeed), with 20px to spare: the box is made longer on the page's own frames, the page is
    scrolled by the browser between them, and a page that gets past the foot of the box in
    between takes the pinned story up the window with it until the next frame brings it back.
    (It was 50 ms of the speed of the moment, and half a window at most. At 30 to 46 px a ms,
    where repeated throws had the owner's phone, that is one frame's scroll: the walkers were
    seen to slip up and snap back, 1150px in one recording, 2026-12-03.) */
export const SPARE_MS = 150;
export const spareFor = (peak: number) => 20 + peak * SPARE_MS;
/** Whether a step of `stepped` px in `dtMs` is the page being put somewhere else (a link to a
    place on the page, a script), not scrolled there: more than a window in one go, and several
    times what the page's late speed (`peak`, before this step) would have it move in that time.
    A thrown page does a window and more in one slow frame too, and that is not a jump. */
export const jumped = (stepped: number, dtMs: number, peak: number, viewport: number) => Math.abs(stepped) > viewport && Math.abs(stepped) > 3 * peak * Math.max(16, dtMs);
/** Of the room the pinned story has after its end before the page comes to the foot of its box
    (as far as it rose to the lane), this much is taken off where the page is let go there: the
    owner asked for the wait after the walk to be 30% less (2026-12-02; the hold itself,
    SETTLE_HOLD_STEPS, is that much less too). */
export const FOOT_LESS = 0.3;
/** How far the story may be played in `dtMs` at STORY_PACE, in px, for a window `viewport` tall. */
export const paceLimit = (viewport: number, dtMs: number) => (STORY_PACE * viewport * Math.max(0, dtMs)) / 1000;
/** Where the story is played at (the top of its box, px, as if the page were there), from where
    it was (`goal`) and where the page has gone (`real`, from `was`), in `dtMs`: down the page no
    further than paceLimit in one go (`slow` of it: CLIENT_PACE on the lane) and never past the
    page; up the page not until the page is back to it. Not held back before it pins (`pinTop`),
    nor played past its end (`endTop`). */
export function pacedTop(goal: number, real: number, was: number, viewport: number, dtMs: number, pinTop: number, endTop: number, slow = 1): number {
  if (real > pinTop) return real;
  const next = real < was ? Math.max(real, goal - Math.min(was - real, paceLimit(viewport, dtMs) * slow)) : Math.max(goal, real);
  return Math.max(next, Math.min(endTop, pinTop), real);
}
/** The lane's pace as the scroll hands it over, in steps a second, from the steps it has just
    walked (`trail`: when each count of steps was reached, oldest first): what the client was
    walking at over the last stretch of scrolling, so that he does not change speed as the lane
    takes over. Undefined when there is too little to go on (he had hardly been walked, or all at
    once), and held between half and HANDOVER_MOST times the lane's own pace. */
export const HANDOVER_MOST = 2.5 * CLIENT_PACE;
export function handoverPace(trail: { at: number; step: number }[], own: number): number | undefined {
  if (trail.length < 2) return undefined;
  const last = trail[trail.length - 1], first = trail[0];
  const ms = last.at - first.at, steps = last.step - first.step;
  if (ms < 80 || steps < 3) return undefined;
  return Math.min(own * HANDOVER_MOST, Math.max(own * 0.5, (steps / ms) * 1000));
}
/** How far back the pace is taken from (ms). */
const PACE_OVER_MS = 600;

/** The window's height as the story takes it on a touch screen. There the browser's bars slide
    away as the page is scrolled down and come back when it is scrolled up, and the window grows
    and shrinks by their height (138px on the owner's phone). The story's length is a number of
    window heights, so taken from the window as it is, the story changed length under the
    visitor's finger. It is taken from the tallest the window has been at its present width (a
    phone turned on its side starts again). `held`: what it was taken as; returns what it is now. */
export function steadyHeight(held: { height: number; width: number }, height: number, width: number): { height: number; width: number } {
  return width === held.width ? { height: Math.max(held.height, height), width } : { height, width };
}

/** Where the cursor stands in the settled picture: the thumbs-up, held up beside him (the hand
    all the way in, and moved aside as far as it goes). */
const THUMB_HELD: [string, string][] = [['--hand-a', '0'], ['--hand-o', '0'], ['--nudge-a', '1'], ['--nudge-o', '0'], ['--aside-a', '1'], ['--aside-o', '0']];

/** How long the wavy edge glides (or fades and comes back) from where the stylesheet held it to
    where the story holds it, on the story's first reading (ms; the transitions in globals.css fit inside it). */
export const WAVE_EASE_MS = 450;

/** Set (for the tab) when the page is left with the story played out and above the window. */
const PAST_KEY = 'shapeup.story.past';
/** Run as the page's HTML is read, before its scripts: a reload (or a way back) that will find
    the story already played out (PAST_KEY) is marked on <html> (data-story-past), so the
    stylesheet does not hold the wavy edge in the window while the script is on its way; and the
    story itself is laid out played out (data-mode `settled`) from the first paint. Sent pinned,
    the page was many screens taller until the script came, the browser put the visitor back at
    their place against that, and then everything under the story jumped up by its whole extra
    scroll (found by e2e/landing-scroll-fuzz.spec.ts). The script runs from inside the story, so
    the story is document.currentScript's parent. */
export const STORY_PAST_SCRIPT = `try{var n=performance.getEntriesByType&&performance.getEntriesByType('navigation')[0];if(sessionStorage.getItem('${PAST_KEY}')==='1'&&n&&(n.type==='reload'||n.type==='back_forward')){document.documentElement.setAttribute('data-story-past','');var s=document.currentScript&&document.currentScript.parentElement;if(s)s.setAttribute('data-mode','settled')}}catch(e){}`;

/** The white line between the thread and the walkers, once the story has settled (data-rule;
    globals.css): `none`, the one shipped, is no line (its room is kept); `thin` is a tapered pen line; `dry` a dry brush; `ink` an ink
    stroke that is heavy in the middle (pictures made by scripts/landing-lane-lines.mjs); `plain`
    is a thin ruled line with no picture. */
export type ThreadRule = 'none' | 'plain' | 'thin' | 'dry' | 'ink';

export default function ProblemStory({ sent, received, doodles = true, statText, rule = 'none', laneLine }: {
  sent: string;
  received: string;
  doodles?: boolean;
  /** How the lane's words are set (StatLane's looks). */
  statText?: StatText;
  /** What the line between the thread and the walkers is. */
  rule?: ThreadRule;
  /** What the lane's ground line is (StatLane's lines). */
  laneLine?: LaneLine;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const pinRef = useRef<HTMLDivElement>(null);
  // `scroll`: pinned, played by the scroll (also what the server sends, so a reload lands on a
  // page of the right height; the pin stays hidden until the first reading: data-ready).
  // `still`: reduced motion: the whole story there, nothing pinned. `settled`: played out: as it
  // ended, nothing pinned.
  const [mode, setMode] = useState<'still' | 'scroll' | 'settled'>('scroll');
  const [ready, setReady] = useState(false);
  /** Whether this load found the visitor past a story already played out (read once). */
  const past = useRef<boolean | null>(null);
  const [beat, setBeat] = useState({ stage: STORY_BEATS.length, cursor: 'none' as StoryCursor, thoughtGone: false, shine: false, gloom: false, cut: false, walk: WALKED, hold: false, pace: undefined as number | undefined });

  useEffect(() => {
    const story = ref.current, pin = pinRef.current;
    if (!story || !pin) return;
    if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setMode('still'); setReady(true); return; }
    let frame = 0, gap = 0, over = false, first = true;
    // (steadyHeight, above. A hidden box as tall as the window at its tallest, where the browser
    // knows that height, lvh, gives it before the bars have ever gone.)
    const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    let held = { height: 0, width: 0 };
    const tallest = coarse ? document.createElement('div') : null;
    if (tallest) { tallest.style.cssText = 'position:fixed;left:0;top:0;width:0;height:100lvh;visibility:hidden;pointer-events:none'; document.body.appendChild(tallest); }
    const windowHeight = () => {
      if (!coarse) return window.innerHeight;
      held = steadyHeight(held, Math.max(window.innerHeight, tallest?.offsetHeight ?? 0), window.innerWidth);
      return held.height;
    };
    let easing: ReturnType<typeof setTimeout> | undefined;
    let sized: ResizeObserver | undefined;
    // The paper's wavy edge over the sky (LandingPage's .problem-band): while the story is pinned
    // the edge is held where it was when the pin took hold, as much of it showing as then, and it
    // goes up the window with the story when the story goes up to the lane (--wave-top, the edge's
    // sticky top; globals.css). Its box is at the band's top, so it keeps the distance from there
    // to the story: the pin's top less that distance. Unset, the edge scrolls as it always did.
    const band = story.closest<HTMLElement>('.problem-band');
    // (data-wave-held while it is: its top no longer fades, there being no paper above it to fade into.)
    // (And --follow, lib/doodleStory's followAt: as he is dragged down the edge goes up out of the
    // window; and --lift-at, liftAt, a little quicker: the thread goes up. On the band, so the edge
    // and the story both have them.)
    // (waveKept: on a page scrolled into the story before the script was up, the stylesheet was
    // already holding the edge at the window's top, above where the story holds it. Pulled down
    // to its place on the first reading it dropped in one frame while the page was busy loading
    // (27px in a 1511x950 window). So it is left where it was, the story's hold moved by as much,
    // until the edge is below both holds, where its hold is not seen, and from then on the
    // story's own.)
    const wave = band?.querySelector<HTMLElement>(':scope > .wave-cut:not(.wave-cut--flip)') ?? null;
    let waveKept = false;
    const freeWave = () => { waveKept = false; band?.style.removeProperty('--wave-top'); band?.style.removeProperty('--follow'); band?.style.removeProperty('--lift-at'); band?.removeAttribute('data-wave-held'); };
    // A visitor who had played the story out and was reading on below it, and reloads (or comes
    // back): the page they left had no pinned story in it, and their place in it is restored
    // against that page. So the story comes back played out, not from its start. Left while
    // the story was on screen, or above it, it plays again.
    const leave = () => {
      try {
        if (over && story.getBoundingClientRect().bottom < window.innerHeight / 2) sessionStorage.setItem(PAST_KEY, '1');
        else sessionStorage.removeItem(PAST_KEY);
      } catch { /* no storage: it plays again */ }
    };
    window.addEventListener('pagehide', leave);
    if (past.current === null) {
      past.current = false;
      try {
        const kind = (performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined)?.type;
        past.current = sessionStorage.getItem(PAST_KEY) === '1' && (kind === 'reload' || kind === 'back_forward');
        sessionStorage.removeItem(PAST_KEY);
      } catch { /* as above */ }
    }
    // (STORY_PAST_SCRIPT's mark has done its work: the script is up.)
    document.documentElement.removeAttribute('data-story-past');
    if (past.current) {
      over = true;
      for (const [name, value] of THUMB_HELD) story.style.setProperty(name, value);
      setBeat({ stage: STORY_BEATS.length, cursor: 'thumb', thoughtGone: false, shine: false, gloom: true, cut: true, walk: SETTLE_STEP, hold: true, pace: undefined });
      setMode('settled');
      setReady(true);
      if (coarse) { const tall = windowHeight(); (band ?? story).style.setProperty('--story-vh', `${tall / 100}px`); band?.style.setProperty('--sky-h', `${tall}px`); }
      tallest?.remove();
      return () => window.removeEventListener('pagehide', leave);
    }
    const queue = () => { if (!frame && !over) frame = requestAnimationFrame(read); };
    // On a touch screen the page is thrown, and goes on by itself after the finger lifts. A
    // phone carries that on from where it thinks the page is: if the story gave its scroll back
    // in the middle of it, the throw would land thousands of pixels on, at the foot of the
    // page. So there the story is only let go once the page has come to rest (no finger down,
    // no scroll for REST_MS); until then it simply plays on.
    let touched = false, fingers = 0, scrolledAt = 0, rest: ReturnType<typeof setTimeout> | undefined;
    let gloomTimer: ReturnType<typeof setTimeout> | undefined, waited = false;
    // And while a finger moves the page the story is drawn a little behind the scroll, coming up
    // to it over a few frames (lib/doodleStory's scrubTo): `shown` is where it is drawn, as the
    // top of its box in the window. With a mouse or a wheel, at rest, on the first reading and
    // after a jump of more than a window, it is simply where the scroll has it.
    let shown = 0, readAt = 0;
    const page = scrollerOf(story);
    const pageAt = () => (page === window ? window.scrollY : (page as HTMLElement).scrollTop);
    const scrolled = () => { scrolledAt = performance.now(); queue(); };
    // (pacedTop, above: `goal` is where the story is played at, `absorbed` the most the page has
    // been ahead of it, `spare` room for the frames a fast page is ahead by before that is known;
    // the story's box is that much longer, so it stays pinned.)
    let goal = 0, absorbed = 0, spare = 0;
    // (Played out, with the page gone slow, the box stops growing: `frozen`. The page then comes
    // to the foot of it and the story goes up the window with the page, the way anything pinned
    // does at the foot of its box; that is when it is settled, and nothing has to be scrolled
    // for it.)
    let frozen = false, boxLong = 0, peak = 0;
    // With a mouse or a trackpad, well inside the stretch where the pin is held, it is held by
    // `position: fixed` instead of sticky (data-held; globals.css), its room in the page kept by
    // a box as tall as it (--pin-h). Safari scrolls on a thread of its own, 120 times a second,
    // while the page is drawn at 60: when the story restyles itself in the middle of a trackpad's
    // throw (the thread lifting, the client dragged), Safari now and then draws everything pinned
    // by sticky for one frame where it was a frame's scroll earlier, so it jumps up with the page
    // by 10 to 20px and back. Fixed it does not (measured in Safari 27 on the owner's laptop,
    // 2026-12-10: 6 to 10 such jumps in a run over the thread's lift held by sticky, none in two
    // runs fixed; a mouse wheel showed none either way). Near either end of the stretch, a
    // quarter window, it stays sticky, so that the page is never ahead of the switch: where both
    // hold it, fixed and sticky draw it in the same place, and the change is not seen. Not on a
    // touch screen, where the pin is steady and the page is held differently (keepsPlace).
    let fixedHold = false;
    const letHold = () => { if (fixedHold) { fixedHold = false; story.removeAttribute('data-held'); } };
    // Settled, the story is shorter by all the scroll it was pinned for, and the lane, to stay
    // where it is in the window, has the page scrolled back up by as much: thousands of pixels
    // in one go. A phone's browser takes that for the visitor scrolling up and brings its bars
    // back (the Google app did, on the owner's phone: "it escapes full screen"), and may not
    // scroll at all while the page is still coming to rest, which leaves the visitor at the foot
    // of the page (recorded on that phone, 2026-12-02). So on a touch screen whose document
    // scrolls (`keepsPlace`) the page is never scrolled: as the story is settled, as much scroll
    // as it lost is given back to the page as room under its foot (--page-lead and
    // data-page-lead on <html>; globals.css), and the page itself, <main>, is made to hold to
    // the window's top over that much scroll, the way the story's own pin does. So with the
    // page scrolled further than the room, which it is, everything stands that much lower than
    // it is laid out: the page is as long as it was and the visitor is where they were; going
    // back up they find the thread as it ended and above it the page as it always was; and at
    // the page's top, with the room still to scroll, the page simply stays at the window's top,
    // held there by the browser. The room is cut down to where the page is scrolled whenever
    // that is less (topRoom, below), which moves nothing, so that no scroll is spent on it on
    // the way back down; at the very top it is gone. (It was first left above the thread: a
    // visitor going back up went through all of it, empty sky. Then the story was left pinned,
    // to play back on the way up: the owner wants the story as it ended there. Then the room
    // was a margin over the page, cut down by script frame by frame as the page came up to it:
    // on the owner's phone the page's top shook by 5 to 10px a frame while a throw died away.)
    const host = story.closest<HTMLElement>('main');
    const root = document.documentElement;
    const keepsPlace = coarse && page === window && !!host;
    let endRoom = () => {};
    const noRoom = () => { root.removeAttribute('data-page-lead'); root.style.removeProperty('--page-lead'); };
    /** The room under the page's foot, `room` px, and the page held to the window's top over it. */
    const topRoom = (room: number) => {
      let left = room, tick = 0;
      const set = () => { if (left > 0) { root.setAttribute('data-page-lead', ''); root.style.setProperty('--page-lead', `${left}px`); } else { noRoom(); endRoom(); } };
      const eat = () => {
        tick = 0;
        const to = Math.max(0, Math.floor(pageAt()));
        if (to < left) { left = to; set(); }
      };
      const stirred = () => { if (!tick) tick = requestAnimationFrame(eat); };
      // (The browser would put a reloaded page back where this one was scrolled, room and all:
      // useRestoreScroll does it, less the room.)
      const restore = history.scrollRestoration;
      try { history.scrollRestoration = 'manual'; } catch { /* as it was */ }
      window.addEventListener('scroll', stirred, { passive: true, capture: true });
      endRoom = () => {
        cancelAnimationFrame(tick);
        window.removeEventListener('scroll', stirred, { capture: true });
        try { history.scrollRestoration = restore; } catch { /* as it was */ }
        endRoom = () => {};
      };
      set();
    };
    // (How fast the page is going, px a ms, from where it really was a frame ago.)
    let realWas = 0, speed = 0;
    // (The steps the scroll has just walked the lane, for handoverPace.)
    let trail: { at: number; step: number }[] = [], pace: number | undefined;
    const down = (e: TouchEvent) => { touched = true; fingers = e.touches.length; };
    const up = (e: TouchEvent) => { fingers = e.touches.length; if (!fingers) { scrolledAt = performance.now(); queue(); } };
    const stop = () => {
      window.removeEventListener('scroll', scrolled, { capture: true });
      window.removeEventListener('resize', queue);
      window.removeEventListener('touchstart', down, { capture: true });
      window.removeEventListener('touchend', up, { capture: true });
      window.removeEventListener('touchcancel', up, { capture: true });
      clearTimeout(rest);
      clearTimeout(gloomTimer);
      clearTimeout(easing);
      sized?.disconnect();
      tallest?.remove();
      band?.removeAttribute('data-wave-easing');
      band?.removeAttribute('data-wave-fading');
      cancelAnimationFrame(frame);
    };
    const read = () => {
      frame = 0;
      if (over) return; // (a frame asked for before it settled)
      const viewport = windowHeight();
      const lane = pin.querySelector('.statlane') as HTMLElement | null;
      // (Until the first reading the gap above the lane is the stylesheet's, not the story's:
      // measured with that in it the story was pinned 169px too high for a frame on a page
      // reloaded inside it. So it is taken out first.)
      if (first) story.style.setProperty('--lane-gap', '0px');
      // While the thread plays, the lane is kept out of sight below the window: a gap is opened
      // above it (--lane-gap). What is pinned in the middle of the window is the thread and the
      // room under it (the story's box down to where the lane would begin); taller than the
      // window, it stands with its foot on the window's bottom edge.
      const stage = lane ? lane.offsetTop - gap : pin.offsetHeight;
      const pinTop = Math.min(Math.max(12, (viewport - stage) / 2), viewport - stage);
      // (The gap is also wide enough that, with the lane in the middle of the window, all of the
      // thread and the client put down under it are off the window's top.)
      gap = lane ? Math.max(0, Math.round(Math.max(viewport - pinTop - stage, viewport / 2 - lane.offsetHeight / 2)) + 8) : 0;
      story.style.setProperty('--lane-gap', `${gap}px`);
      // (And the stylesheet's rooms that go by the window's height go by this one: --story-vh.)
      // (On the band, so the sky behind it and the line under the story have it too: --sky-h is
      // the sky's height. By the window as it is, the sky's picture was drawn 16% smaller each
      // time the bars came back, and everything under the story moved 7px.)
      if (coarse) { (band ?? story).style.setProperty('--story-vh', `${viewport / 100}px`); band?.style.setProperty('--sky-h', `${viewport}px`); }
      const extra = viewport * STORY_SCROLL;
      // From RISE_AT the story goes up the window with the scroll until the lane is in the
      // middle of the window; there it is held while they walk. (So where it is held is moved
      // up, lib/doodleStory's riseAt, from `pinTop` to there.)
      const laneCentred = lane ? Math.min(pinTop, viewport / 2 - (stage + gap + lane.offsetHeight / 2)) : pinTop;
      const rise = pinTop - laneCentred;
      // (How much scroll the story needs to be played out, a step over: where its pinned box can
      // end. Where settling scrolls nothing the box is no longer than that, so that the page
      // comes to its foot, and is let go, as soon as it can be.)
      const need = RISE_AT * extra + rise / RISE_SPEED + ((SETTLE_STEP + SETTLE_HOLD_STEPS + 1) / STEPS_PER_SCREEN) * viewport;
      const long = keepsPlace ? Math.min(extra, need) : extra;
      const box = story.getBoundingClientRect(), real = box.top;
      const now = performance.now();
      const moving = touched && (fingers > 0 || now - scrolledAt < REST_MS);
      const dt = Math.min(100, now - readAt), stepped = real - realWas;
      const leapt = jumped(stepped, now - readAt, peak, viewport);
      if (now > readAt && !first) { speed = Math.abs(stepped) / (now - readAt); peak = peakSpeed(peak, speed, now - readAt); }
      // (With a mouse or a wheel, on the first reading and after a jump (`jumped`), the story is
      // simply where the page is.)
      // (A page that jumps while the edge is still gliding to its hold from the first reading,
      // below: the glide is dropped, and the edge goes with the jump. Left on, it crossed the
      // window by itself after the page had landed: e2e/landing-scroll-fuzz.spec.ts, seed 1010136344.)
      if (!first && band?.hasAttribute('data-wave-easing') && Math.abs(stepped) > viewport / 2) { clearTimeout(easing); band.removeAttribute('data-wave-easing'); }
      const free = first || !touched || leapt;
      // (Where the scroll walks the client, at CLIENT_PACE of the pace.)
      const onLane = goal <= pinTop - RISE_AT * extra - rise / RISE_SPEED;
      goal = free ? real : pacedTop(goal, real, realWas, viewport, dt, pinTop, pinTop - long, onLane ? CLIENT_PACE : 1);
      if (!free && !frozen) { absorbed = Math.max(absorbed, goal - real); spare = spareFor(peak); }
      realWas = real;
      shown = free || !moving ? goal : scrubTo(shown, goal, dt);
      readAt = now;
      const top = shown;
      if (top !== goal) queue(); // (not there yet: drawn again next frame, scroll or no scroll)
      const sinceRise = Math.max(0, pinTop - top - RISE_AT * extra);
      const pinNow = Math.round(pinTop - riseAt(sinceRise, rise));
      story.style.setProperty('--pin-top', `${pinNow}px`);
      if (band) {
        const bandTop = band.getBoundingClientRect().top;
        const waveTop = Math.round(pinNow - (real - bandTop));
        // (Kept where the stylesheet had it, 0px, and moved from there only by what the story has
        // risen: not by a number worked out once from where the story's own hold was on the first
        // reading. That reading can be out (it was, by 154px, on the owner's phone: the lane's gap
        // not yet the story's), the hold is put right on the next, and the edge was left that far
        // down the window with the sky above its straight top edge, 2026-12-03.)
        if (first && wave && bandTop < waveTop && getComputedStyle(wave).top === '0px') waveKept = true;
        else if (waveKept && bandTop >= waveTop) waveKept = false;
        band.style.setProperty('--wave-top', `${waveKept ? waveTop - Math.round(pinTop - (real - bandTop)) : waveTop}px`);
        band.toggleAttribute('data-wave-held', real < pinNow);
      }
      // (Risen, it stays pinned for `rise` px past the end of its box's length: FOOT_LESS of that is taken off the box.)
      if (!frozen) boxLong = Math.round(long - (keepsPlace ? FOOT_LESS * rise : 0) + absorbed + spare);
      story.style.setProperty('--story-extra', `${boxLong}px`);
      // (fixedHold, above. Sticky holds the pin while the story's top is between pinNow and
      // pinNow less the box's extra length.)
      if (!coarse) {
        const margin = viewport / 4;
        if (!first && real <= pinNow - margin && real >= pinNow - boxLong + margin) {
          story.style.setProperty('--pin-h', `${pin.offsetHeight}px`);
          story.style.setProperty('--pin-left', `${box.left}px`);
          story.style.setProperty('--pin-w', `${box.width}px`);
          if (!fixedHold) { fixedHold = true; story.setAttribute('data-held', ''); }
        } else letHold();
      }
      const t = storyTime(top, pinTop, extra, viewport);
      // The same for the cut: the thought's fade, the hand's way in and the drag follow the scroll.
      const hand = handComing(t), drag = dragAt(t);
      story.style.setProperty('--hand-a', hand.along.toFixed(4));
      story.style.setProperty('--hand-o', hand.off.toFixed(4));
      story.style.setProperty('--drag-a', drag.along.toFixed(4));
      story.style.setProperty('--drag-o', drag.off.toFixed(4));
      // His thought comes after him by its own way (lib/doodleStory's thoughtFloat).
      const float = thoughtFloat(t);
      story.style.setProperty('--float-a', float.along.toFixed(4));
      story.style.setProperty('--float-o', float.off.toFixed(4));
      story.style.setProperty('--drag-tilt', drag.tilt.toFixed(2));
      (band ?? story).style.setProperty('--follow', followAt(t).toFixed(4));
      // Until this first reading the stylesheet held the edge at the window's top by itself (a
      // page scrolled straight down before the script was up would otherwise have lost it, and
      // had it jump back). From there it glides to where it is held (data-wave-easing); or, with
      // the page already where the client is being dragged or further, where the edge is going up
      // and out of the window, it fades where it is and comes back (if at all) where it belongs
      // (data-wave-fading), rather than flying a long way in a few frames. For a moment only.
      if (first && band) {
        band.setAttribute(followAt(t) > 0 ? 'data-wave-fading' : 'data-wave-easing', '');
        easing = setTimeout(() => { band.removeAttribute('data-wave-easing'); band.removeAttribute('data-wave-fading'); }, WAVE_EASE_MS);
      }
      (band ?? story).style.setProperty('--lift-at', liftAt(t).toFixed(4));
      story.style.setProperty('--lift-stretch', liftStretch(t).toFixed(4));
      const nudge = nudgeAt(t);
      story.style.setProperty('--nudge-a', nudge.along.toFixed(4));
      story.style.setProperty('--nudge-o', nudge.off.toFixed(4));
      const aside = stepAside(t);
      story.style.setProperty('--aside-a', aside.along.toFixed(4));
      story.style.setProperty('--aside-o', aside.off.toFixed(4));
      // The walking counts the scroll from where the lane came to the middle of the window.
      // The blue comes over his face a little after the thumbs-up: by the scroll, or, with the
      // page left standing at the thumbs-up, by itself after GLOOM_WAIT_MS (and scrolled back
      // before the thumbs-up, that is forgotten).
      if (t < THUMB_AT) { clearTimeout(gloomTimer); gloomTimer = undefined; waited = false; }
      else if (!waited && gloomTimer === undefined && !gloomy(t)) gloomTimer = setTimeout(() => { waited = true; queue(); }, GLOOM_WAIT_MS);
      // From SETTLE_STEP the scroll no longer walks them: the lane is on its own time (`hold`), and
      // the story lets go SETTLE_HOLD_STEPS of scroll later, a short pause on the last fact.
      const walked = walkStep((sinceRise - rise / RISE_SPEED) / viewport);
      const done = walked >= SETTLE_STEP + SETTLE_HOLD_STEPS;
      if (walked < SETTLE_STEP) {
        pace = undefined;
        if (walked > 0 && trail[trail.length - 1]?.step !== walked) trail.push({ at: now, step: walked });
        else if (walked <= 0) trail = [];
        while (trail.length > 2 && now - trail[0].at > PACE_OVER_MS) trail.shift();
      } else if (pace === undefined && trail.length) { pace = handoverPace(trail, AUTO_STEPS_PER_SECOND); trail = []; }
      const next = { stage: storyStage(t), cursor: cursorAt(t), thoughtGone: thoughtGone(t), shine: shining(t), gloom: gloomy(t) || waited, cut: snipped(t), walk: Math.min(walked, SETTLE_STEP), hold: walked >= SETTLE_STEP, pace };
      // Where settling scrolls nothing (keepsPlace, above) the story is let go by the page
      // itself: played out, and the page gone slow (RELEASE_SPEED), its box stops growing; the
      // page scrolls on to the foot of it, and the pinned part starts up the window with the
      // page, as anything pinned does at the foot of its box. Only then is it settled: unpinned
      // where it already is, the room it was pinned in put at the top of the page, so nothing
      // moves and the page is as long as it was. Where settling scrolls the page back, it waits
      // for the page to have come to rest, as it always did.
      if (!done) frozen = false;
      else if (keepsPlace && !first && (!touched || peak <= RELEASE_SPEED)) frozen = true;
      // (Let go: the page has come to the foot of the story's box, and the pinned part has begun to go up with it.)
      const letGo = frozen && story.getBoundingClientRect().bottom <= pin.getBoundingClientRect().bottom + 1;
      const waiting = keepsPlace ? !letGo : moving;
      if (done && !first && waiting && !frozen) { clearTimeout(rest); rest = setTimeout(queue, keepsPlace ? 50 : REST_MS); }
      if (done && !first && !waiting) {
        // The story is over. It is unpinned and its extra scroll taken away, for good, and the
        // thread is left as a picture of the whole of it: everything drawn, the client back
        // where he began (beside what he sent, his thought over him again) but with the cut he
        // got. The lane's ground is kept where it is in the window: by scrolling the page back
        // by as much as all that moved it, or, where the page is not to be scrolled, by holding
        // the page that much lower (topRoom).
        over = true;
        stop();
        freeWave();
        letHold();
        const ground = pin.querySelector('.statlane__ground') ?? lane;
        const before = ground ? ground.getBoundingClientRect().top : 0;
        // (The room is put in before the story is unpinned, more of it than can be needed: a
        // page that is for a moment shorter than it is scrolled is put at its foot by the
        // browser, and that was seen, and brought the bars back too.)
        const room = keepsPlace ? story.offsetHeight : 0, hostWas = keepsPlace ? host!.getBoundingClientRect().top : 0;
        if (keepsPlace) { root.setAttribute('data-page-lead', ''); root.style.setProperty('--page-lead', `${room}px`); }
        for (const name of ['--drag-a', '--drag-o', '--drag-tilt', '--float-a', '--float-o']) story.style.setProperty(name, '0');
        for (const [name, value] of THUMB_HELD) story.style.setProperty(name, value);
        flushSync(() => { setBeat({ stage: STORY_BEATS.length, cursor: 'thumb', thoughtGone: false, shine: false, gloom: true, cut: true, walk: SETTLE_STEP, hold: true, pace }); setMode('settled'); });
        const moved = ground ? ground.getBoundingClientRect().top - before : 0;
        // (Now exactly as much of it as keeps the ground where it was: what unpinning alone
        // moved it by, the page having gone down by `lower` meanwhile.)
        if (keepsPlace) { const lower = host!.getBoundingClientRect().top - hostWas; topRoom(Math.max(0, Math.min(Math.round(lower - moved), Math.floor(pageAt())))); }
        else if (moved) page.scrollBy(0, moved);
        return;
      }
      setBeat((now) => (now.stage === next.stage && now.cursor === next.cursor && now.thoughtGone === next.thoughtGone && now.shine === next.shine && now.gloom === next.gloom && now.cut === next.cut && now.walk === next.walk && now.hold === next.hold && now.pace === next.pace ? now : next));
      // (The first reading is taken inside the effect, where nothing can be flushed: a page
      // loaded already past the story settles on the next frame.)
      if (first) { first = false; if (done) queue(); }
    };
    read();
    setReady(true);
    // Measured again whenever the pinned box changes size with no scroll or resize to say so (a
    // face arriving late for the lane's words, a picture loading): left to the next scroll, the
    // story, and the edge held with it, sat out of place until then and jumped to it on the first
    // pull of the wheel (found by e2e/landing-scroll-fuzz.spec.ts). Measuring again moves nothing
    // when nothing has changed, so this settles at once.
    sized = typeof ResizeObserver === 'function' ? new ResizeObserver(queue) : undefined;
    sized?.observe(pin);
    // Captured: on a phone the page scrolls inside an element, and that scroll does not bubble.
    window.addEventListener('scroll', scrolled, { passive: true, capture: true });
    window.addEventListener('resize', queue);
    window.addEventListener('touchstart', down, { passive: true, capture: true });
    window.addEventListener('touchend', up, { passive: true, capture: true });
    window.addEventListener('touchcancel', up, { passive: true, capture: true });
    return () => { stop(); endRoom(); noRoom(); freeWave(); letHold(); window.removeEventListener('pagehide', leave); };
  }, []);

  return (
    // (suppressHydrationWarning: STORY_PAST_SCRIPT may have set data-mode to `settled` before the
    // page's script was up, which the story then agrees with.)
    <div ref={ref} className="story" data-mode={mode} data-rule={rule} data-ready={ready || undefined} suppressHydrationWarning>
      {/* (Read as the HTML is: see STORY_PAST_SCRIPT. The browser runs it from the server's page only.) */}
      <script dangerouslySetInnerHTML={{ __html: STORY_PAST_SCRIPT }} />
      <div ref={pinRef} className="story__pin">
        {/* The headline is a two-text thread: what you send, and the reply that comes back wrong. */}
        <h2 className="type-chonk story__headline">
          <MessageThread sent={sent} received={received} doodles={doodles} stage={mode === 'still' ? undefined : beat.stage} cursor={mode === 'still' ? 'none' : beat.cursor} thoughtGone={mode !== 'still' && beat.thoughtGone} shine={mode !== 'still' && beat.shine} gloom={mode !== 'still' && beat.gloom} cut={mode !== 'still' && beat.cut} live={ready} thumbBy={mode === 'settled' ? 'barber' : 'client'} />
        </h2>
        <StatLane still={mode === 'still'} walk={beat.walk} auto={mode === 'settled' || beat.hold} pace={beat.pace} text={statText} line={laneLine} />
      </div>
    </div>
  );
}
