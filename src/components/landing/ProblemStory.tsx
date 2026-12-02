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
import { GLOOM_WAIT_MS, RISE_AT, RISE_SPEED, SETTLE_HOLD_STEPS, SETTLE_STEP, STORY_BEATS, STORY_SCREENS, THUMB_AT, cursorAt, dragAt, followAt, gloomy, liftAt, liftStretch, nudgeAt, handComing, shining, snipped, stepAside, storyStage, storyTime, thoughtFloat, thoughtGone, walkStep, type StoryCursor } from '@/lib/landing/doodleStory';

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
  const [beat, setBeat] = useState({ stage: STORY_BEATS.length, cursor: 'none' as StoryCursor, thoughtGone: false, shine: false, gloom: false, cut: false, walk: WALKED, hold: false });

  useEffect(() => {
    const story = ref.current, pin = pinRef.current;
    if (!story || !pin) return;
    if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setMode('still'); setReady(true); return; }
    let frame = 0, gap = 0, over = false, first = true;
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
    const freeWave = () => { band?.style.removeProperty('--wave-top'); band?.style.removeProperty('--follow'); band?.style.removeProperty('--lift-at'); band?.removeAttribute('data-wave-held'); };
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
      setBeat({ stage: STORY_BEATS.length, cursor: 'thumb', thoughtGone: false, shine: false, gloom: true, cut: true, walk: SETTLE_STEP, hold: true });
      setMode('settled');
      setReady(true);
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
    const scrolled = () => { scrolledAt = performance.now(); queue(); };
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
      band?.removeAttribute('data-wave-easing');
      band?.removeAttribute('data-wave-fading');
      cancelAnimationFrame(frame);
    };
    const read = () => {
      frame = 0;
      const viewport = window.innerHeight;
      const lane = pin.querySelector('.statlane') as HTMLElement | null;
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
      const extra = viewport * STORY_SCROLL;
      const top = story.getBoundingClientRect().top;
      // From RISE_AT the story goes up the window with the scroll until the lane is in the
      // middle of the window; there it is held while they walk. (So where it is held is moved
      // up, RISE_SPEED px for a px of scroll, from `pinTop` to there.)
      const laneCentred = lane ? Math.min(pinTop, viewport / 2 - (stage + gap + lane.offsetHeight / 2)) : pinTop;
      const sinceRise = Math.max(0, pinTop - top - RISE_AT * extra);
      const rise = pinTop - laneCentred;
      const pinNow = Math.round(pinTop - Math.min(rise, sinceRise * RISE_SPEED));
      story.style.setProperty('--pin-top', `${pinNow}px`);
      if (band) {
        band.style.setProperty('--wave-top', `${Math.round(pinNow - (top - band.getBoundingClientRect().top))}px`);
        band.toggleAttribute('data-wave-held', top < pinNow);
      }
      story.style.setProperty('--story-extra', `${Math.round(extra)}px`);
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
      const next = { stage: storyStage(t), cursor: cursorAt(t), thoughtGone: thoughtGone(t), shine: shining(t), gloom: gloomy(t) || waited, cut: snipped(t), walk: Math.min(walked, SETTLE_STEP), hold: walked >= SETTLE_STEP };
      const moving = touched && (fingers > 0 || performance.now() - scrolledAt < REST_MS);
      if (done && !first && moving) { clearTimeout(rest); rest = setTimeout(queue, REST_MS); }
      if (done && !first && !moving) {
        // The third group has gone over the words: the story is over. It is unpinned and its
        // extra scroll taken away, for good, and the thread is left as a picture of the whole
        // of it: everything drawn, the client back where he began (beside what he sent, his
        // thought over him again) but with the cut he got. The lane's ground is kept where it
        // is in the window by scrolling the page back by as much as all that moved it.
        over = true;
        stop();
        freeWave();
        const ground = pin.querySelector('.statlane__ground') ?? lane;
        const before = ground ? ground.getBoundingClientRect().top : 0;
        for (const name of ['--drag-a', '--drag-o', '--drag-tilt', '--float-a', '--float-o']) story.style.setProperty(name, '0');
        for (const [name, value] of THUMB_HELD) story.style.setProperty(name, value);
        flushSync(() => { setBeat({ stage: STORY_BEATS.length, cursor: 'thumb', thoughtGone: false, shine: false, gloom: true, cut: true, walk: SETTLE_STEP, hold: true }); setMode('settled'); });
        const moved = ground ? ground.getBoundingClientRect().top - before : 0;
        if (moved) scrollerOf(story).scrollBy(0, moved);
        return;
      }
      setBeat((now) => (now.stage === next.stage && now.cursor === next.cursor && now.thoughtGone === next.thoughtGone && now.shine === next.shine && now.gloom === next.gloom && now.cut === next.cut && now.walk === next.walk && now.hold === next.hold ? now : next));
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
    return () => { stop(); freeWave(); window.removeEventListener('pagehide', leave); };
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
        <StatLane still={mode === 'still'} walk={beat.walk} auto={mode === 'settled' || beat.hold} text={statText} line={laneLine} />
      </div>
    </div>
  );
}
