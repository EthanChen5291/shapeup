// The landing page's own smooth scroll to a section (the header's "how it works"). Not the
// browser's: on the way down the page changes height under it (the pinned problem story plays
// out, is unpinned and gives its scroll back), so where it is going is read again on every frame
// and each frame covers its share of what is then left. The visitor's own wheel, touch or key
// stops it, and so does starting another.

const ease = (t: number) => (t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2);

/** What scrolls the page: the window, or (on a phone, where the page scrolls inside it) the body. */
export function pageScroller(): { read: () => number; write: (y: number) => void } {
  const body = document.body;
  const flow = getComputedStyle(body).overflowY;
  if ((flow === 'auto' || flow === 'scroll') && body.scrollHeight > body.clientHeight + 1) {
    return { read: () => body.scrollTop, write: (y) => { body.scrollTop = y; } };
  }
  return { read: () => window.scrollY, write: (y) => window.scrollTo(0, y) };
}

let stopCurrent: (() => void) | null = null;

/** Scroll until `el`'s top is `gap` px below the window's top, over `duration` ms. Returns a stop. */
export function glideTo(el: Element, gap = 0, duration = 1100): () => void {
  stopCurrent?.();
  const page = pageScroller();
  const end = () => page.read() + el.getBoundingClientRect().top - gap;
  if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    page.write(end());
    return () => {};
  }
  let frame = 0, began = -1, done = 0, on = true;
  const stop = () => {
    if (!on) return;
    on = false;
    cancelAnimationFrame(frame);
    for (const type of ['wheel', 'touchstart', 'keydown'] as const) window.removeEventListener(type, stop, true);
    if (stopCurrent === stop) stopCurrent = null;
  };
  const step = (now: number) => {
    if (!on) return;
    if (began < 0) began = now;
    const t = Math.min(1, (now - began) / duration);
    const share = ease(t);
    const at = page.read();
    // Its share of the way that is left, measured from where the page is now.
    page.write(t >= 1 || done >= 1 ? end() : at + (end() - at) * ((share - done) / (1 - done)));
    done = share;
    if (t >= 1) { stop(); return; }
    frame = requestAnimationFrame(step);
  };
  for (const type of ['wheel', 'touchstart', 'keydown'] as const) window.addEventListener(type, stop, { capture: true, passive: true });
  stopCurrent = stop;
  frame = requestAnimationFrame(step);
  return stop;
}
