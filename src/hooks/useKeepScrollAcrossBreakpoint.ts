'use client';

import { useEffect } from 'react';
import { MOBILE_BREAKPOINT } from '@/hooks/useMediaQuery';
import { pageScroller } from '@/lib/landing/glideTo';

/** How far down the page the window is, 0 to 1 (whichever of the window and the body scrolls). */
function scrolledShare(): number {
  const body = document.body, doc = document.documentElement;
  const inBody = body.scrollTop > 0;
  const top = inBody ? body.scrollTop : window.scrollY;
  const room = inBody ? body.scrollHeight - body.clientHeight : doc.scrollHeight - window.innerHeight;
  return room > 0 ? Math.min(1, Math.max(0, top / room)) : 0;
}

/**
 * Below the phone breakpoint the page scrolls inside the body, above it the window scrolls. A
 * window that crosses the breakpoint (a phone turned on its side, a browser window dragged
 * narrower) therefore changes what scrolls, and the browser starts the new one at the top. This
 * puts the page back as far down as it was, by share of its length.
 */
export function useKeepScrollAcrossBreakpoint(breakpoint: number = MOBILE_BREAKPOINT) {
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(`(max-width: ${breakpoint}px)`);
    let side = query.matches;
    let share = scrolledShare();
    let frame = 0;
    // (The scroll that the switch itself causes, to the top, comes before the query reports
    // the change: it is told apart by the query already reading the other way.)
    const note = () => { if (query.matches === side) share = scrolledShare(); };
    const crossed = () => {
      side = query.matches;
      const keep = share;
      cancelAnimationFrame(frame);
      // Two frames on: the page has been laid out again for its new width.
      frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => {
        const page = pageScroller();
        const body = document.body, doc = document.documentElement;
        const room = Math.max(body.scrollHeight - body.clientHeight, doc.scrollHeight - window.innerHeight);
        if (keep > 0 && room > 0) page.write(keep * room);
      }); });
    };
    window.addEventListener('scroll', note, { passive: true, capture: true });
    query.addEventListener('change', crossed);
    return () => { window.removeEventListener('scroll', note, { capture: true }); query.removeEventListener('change', crossed); cancelAnimationFrame(frame); };
  }, [breakpoint]);
}
