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
import MessageThread from '@/components/MessageThread';
import StatLane, { type LaneLine, type StatText } from '@/components/StatLane';
import { RISE_AT, RISE_SPEED, SETTLE_STEP, STORY_BEATS, STORY_SCREENS, cursorAt, dragAt, handComing, snipped, stepAside, storyStage, storyTime, thoughtGone, walkStep, type StoryCursor } from '@/lib/doodleStory';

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

/** Set (for the tab) when the page is left with the story played out and above the window. */
const PAST_KEY = 'shapeup.story.past';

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
  const [beat, setBeat] = useState({ stage: STORY_BEATS.length, cursor: 'none' as StoryCursor, thoughtGone: false, cut: false, walk: WALKED });

  useEffect(() => {
    const story = ref.current, pin = pinRef.current;
    if (!story || !pin) return;
    if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setMode('still'); setReady(true); return; }
    let frame = 0, gap = 0, over = false, first = true;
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
    if (past.current) {
      over = true;
      setBeat({ stage: STORY_BEATS.length, cursor: 'none', thoughtGone: false, cut: true, walk: SETTLE_STEP });
      setMode('settled');
      setReady(true);
      return () => window.removeEventListener('pagehide', leave);
    }
    const queue = () => { if (!frame && !over) frame = requestAnimationFrame(read); };
    const stop = () => {
      window.removeEventListener('scroll', queue, { capture: true });
      window.removeEventListener('resize', queue);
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
      story.style.setProperty('--pin-top', `${Math.round(pinTop - Math.min(rise, sinceRise * RISE_SPEED))}px`);
      story.style.setProperty('--story-extra', `${Math.round(extra)}px`);
      const t = storyTime(top, pinTop, extra, viewport);
      // The same for the cut: the thought's fade, the hand's way in and the drag follow the scroll.
      const hand = handComing(t), drag = dragAt(t);
      story.style.setProperty('--hand-a', hand.along.toFixed(4));
      story.style.setProperty('--hand-o', hand.off.toFixed(4));
      story.style.setProperty('--drag-a', drag.along.toFixed(4));
      story.style.setProperty('--drag-o', drag.off.toFixed(4));
      story.style.setProperty('--drag-tilt', drag.tilt.toFixed(2));
      const aside = stepAside(t);
      story.style.setProperty('--aside-a', aside.along.toFixed(4));
      story.style.setProperty('--aside-o', aside.off.toFixed(4));
      // The walking counts the scroll from where the lane came to the middle of the window.
      const next = { stage: storyStage(t), cursor: cursorAt(t), thoughtGone: thoughtGone(t), cut: snipped(t), walk: walkStep((sinceRise - rise / RISE_SPEED) / viewport) };
      if (next.walk >= SETTLE_STEP && !first) {
        // The third group has gone over the words: the story is over. It is unpinned and its
        // extra scroll taken away, for good, and the thread is left as a picture of the whole
        // of it: everything drawn, the client back where he began (beside what he sent, his
        // thought over him again) but with the cut he got. The lane's ground is kept where it
        // is in the window by scrolling the page back by as much as all that moved it.
        over = true;
        stop();
        const ground = pin.querySelector('.statlane__ground') ?? lane;
        const before = ground ? ground.getBoundingClientRect().top : 0;
        for (const name of ['--drag-a', '--drag-o', '--drag-tilt']) story.style.setProperty(name, '0');
        flushSync(() => { setBeat({ stage: STORY_BEATS.length, cursor: 'none', thoughtGone: false, cut: true, walk: SETTLE_STEP }); setMode('settled'); });
        const moved = ground ? ground.getBoundingClientRect().top - before : 0;
        if (moved) scrollerOf(story).scrollBy(0, moved);
        return;
      }
      setBeat((now) => (now.stage === next.stage && now.cursor === next.cursor && now.thoughtGone === next.thoughtGone && now.cut === next.cut && now.walk === next.walk ? now : next));
      // (The first reading is taken inside the effect, where nothing can be flushed: a page
      // loaded already past the story settles on the next frame.)
      if (first) { first = false; if (next.walk >= SETTLE_STEP) queue(); }
    };
    read();
    setReady(true);
    // Captured: on a phone the page scrolls inside an element, and that scroll does not bubble.
    window.addEventListener('scroll', queue, { passive: true, capture: true });
    window.addEventListener('resize', queue);
    return () => { stop(); window.removeEventListener('pagehide', leave); };
  }, []);

  return (
    <div ref={ref} className="story" data-mode={mode} data-rule={rule} data-ready={ready || undefined}>
      <div ref={pinRef} className="story__pin">
        {/* The headline is a two-text thread: what you send, and the reply that comes back wrong. */}
        <h2 className="type-chonk story__headline">
          <MessageThread sent={sent} received={received} doodles={doodles} stage={mode === 'still' ? undefined : beat.stage} cursor={mode === 'still' ? 'none' : beat.cursor} thoughtGone={mode !== 'still' && beat.thoughtGone} cut={mode !== 'still' && beat.cut} />
        </h2>
        <StatLane still={mode === 'still'} walk={beat.walk} auto={mode === 'settled'} text={statText} line={laneLine} />
      </div>
    </div>
  );
}
