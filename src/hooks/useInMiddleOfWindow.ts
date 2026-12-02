'use client';

import { useEffect, useState, type RefObject } from 'react';

/**
 * Whether the element is (nearly all) inside the middle `share` of the window's height. Only on
 * a device that cannot hover (a phone): there it stands in for hovering, so a button can light
 * up as it comes to the middle of the screen. With a mouse it is always false.
 *
 * With `stayAfterMs`, once the element has been there that long without leaving (long enough for
 * what it lights to finish), it stays true for good, wherever the page is scrolled after; passed
 * through more quickly than that, it goes false again.
 */
export function useInMiddleOfWindow(ref: RefObject<Element | null>, share = 0.7, stayAfterMs?: number): boolean {
  const [inside, setInside] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver !== 'function' || typeof window.matchMedia !== 'function') return;
    if (!window.matchMedia('(hover: none)').matches) return;
    const edge = `${-Math.round(((1 - share) / 2) * 1000) / 10}%`;
    let stay: ReturnType<typeof setTimeout> | undefined;
    let stayed = false;
    const watch = new IntersectionObserver(([entry]) => {
      if (stayed) return;
      setInside(entry.isIntersecting);
      clearTimeout(stay);
      if (entry.isIntersecting && stayAfterMs !== undefined) stay = setTimeout(() => { stayed = true; watch.disconnect(); }, stayAfterMs);
    }, { rootMargin: `${edge} 0px ${edge} 0px`, threshold: 0.9 });
    watch.observe(el);
    return () => { watch.disconnect(); clearTimeout(stay); setInside(false); };
  }, [ref, share, stayAfterMs]);
  return inside;
}
