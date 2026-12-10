'use client';

import { useEffect } from 'react';

// Puts the page back where the visitor was after a reload or a Back, which the browser does not
// do for them here: on a phone the landing scrolls on <body> (html and body are both overflow:auto
// with a fixed height), and the browser restores only the window's scroll; and Next's own Back to
// a client-routed page lands at the top.
//
// What counts as "came back": the first page view of this tab's script is a reload or a
// back_forward visit (Navigation Timing); any later mount (a client-side route change) counts only
// if a popstate (Back/Forward) happened a moment before it. A link, a typed address, a fresh
// visit: the page starts at the top and the saved place is thrown away.
//
// The saved place carries the problem story's layout mode (.story[data-mode]): the story lays
// the page out "settled" (shorter) when the visitor had played it out and returns, and "scroll"
// (pinned, taller) otherwise (ProblemStory, PAST_KEY). A pixel offset is only meaningful against
// the same layout, so it is restored only once the story has read the scroll (data-ready) and its
// mode is the one the offset was taken in; otherwise the page stays at the top.

type Saved = { top: number; body: boolean; mode: string | null };

const SAVE_EVERY_MS = 250;
const GIVE_UP_MS = 1500;
const POP_WINDOW_MS = 3000;

let poppedAt = -Infinity;
let firstMount = true;
if (typeof window !== 'undefined') window.addEventListener('popstate', () => { poppedAt = Date.now(); });

/** The element that scrolls the page: the window's, or <body> when that is what overflows. */
function scroller(): HTMLElement {
  const root = (document.scrollingElement ?? document.documentElement) as HTMLElement;
  if (root.scrollHeight > window.innerHeight + 1) return root;
  const body = document.body;
  return body.scrollHeight > body.clientHeight + 1 ? body : root;
}

const storyMode = () => document.querySelector('.story')?.getAttribute('data-mode') ?? null;

export function useRestoreScroll(key: string) {
  useEffect(() => {
    const read = (): Saved => {
      const el = scroller();
      // (A settled story may hold the page lower than it is laid out, by scroll a reload will
      // not have: ProblemStory's --page-lead. It is not part of the place.)
      const lead = parseFloat(document.documentElement.style.getPropertyValue('--page-lead')) || 0;
      return { top: Math.max(0, el.scrollTop - lead), body: el === document.body, mode: storyMode() };
    };
    let last: Saved | null = null;
    const write = () => {
      if (!last) return;
      try { sessionStorage.setItem(key, JSON.stringify(last)); } catch { /* no storage: the page starts at the top */ }
    };

    // Is this page view a return to the page?
    let back = false;
    try {
      const kind = (performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined)?.type;
      back = firstMount ? kind === 'reload' || kind === 'back_forward' : Date.now() - poppedAt < POP_WINDOW_MS;
    } catch { /* as above */ }
    // (Deferred: React's development double-run of an effect is one page view, not two.)
    setTimeout(() => { firstMount = false; }, 0);

    let saved: Saved | null = null;
    try {
      const raw = sessionStorage.getItem(key);
      if (back && raw) saved = JSON.parse(raw) as Saved;
      if (!back) sessionStorage.removeItem(key);
    } catch { saved = null; }

    // Restore: after the first layout; retried until the page is tall enough, then given up.
    let frame = 0;
    if (saved && saved.top > 0) {
      const want = saved;
      const deadline = Date.now() + GIVE_UP_MS;
      const attempt = () => {
        frame = 0;
        const el = want.body ? document.body : scroller();
        if (el.scrollTop > 0) return; // the visitor (or the browser) already moved: never fight them
        const story = document.querySelector('.story');
        const ready = !story || story.hasAttribute('data-ready');
        if (ready && storyMode() !== want.mode) return; // another layout: the offset means nothing here
        if (ready && el.scrollHeight - el.clientHeight >= want.top) {
          el.scrollTop = want.top;
          return;
        }
        if (Date.now() < deadline) frame = requestAnimationFrame(attempt);
      };
      frame = requestAnimationFrame(() => { frame = requestAnimationFrame(attempt); });
    }

    // Save: the latest place seen while scrolling (at most every 250 ms to storage), and again when
    // the page is left. The last seen value, not a fresh read: by the time a client-side route change
    // unmounts the page, the router may already have sent the window to the top.
    let timer: ReturnType<typeof setTimeout> | undefined;
    let frozen = false;
    const onScroll = () => {
      if (frozen) return;
      last = read();
      if (timer === undefined) timer = setTimeout(() => { timer = undefined; write(); }, SAVE_EVERY_MS);
    };
    const leave = () => { write(); };
    // A click on a link to another page of the site: the place is taken now, and no longer updated.
    // The router sends the window to the top as it swaps the page in, and that scroll event can reach
    // this page (still mounted for a moment) before it is gone, which would save "the top".
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== '_self') || a.origin !== window.location.origin || a.pathname === window.location.pathname) return;
      last = read();
      write();
      frozen = true;
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    window.addEventListener('pagehide', leave);
    return () => {
      document.removeEventListener('scroll', onScroll, { capture: true });
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('pagehide', leave);
      if (timer !== undefined) clearTimeout(timer);
      if (frame) cancelAnimationFrame(frame);
      write();
    };
  }, [key]);
}
