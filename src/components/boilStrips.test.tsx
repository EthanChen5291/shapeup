// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import MessageThread from './MessageThread';
import StatLane from './StatLane';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

// Safari asks for a picture again whenever an element that gets it through a CSS variable is
// restyled, and draws the element empty until the answer comes: with the story restyling every
// drawing on each frame of scroll, they all blinked. So every strip is set on its element.
describe('the drawings\' strips', () => {
  const strips = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>('.boil')].map((b) => ({ named: b.style.getPropertyValue('--strip'), set: b.style.backgroundImage.replace(/"/g, '') }));

  it('every drawing in the thread has its picture set on the element itself, the one its --strip names', () => {
    const { container } = render(<MessageThread sent="you describe it." received="your barber hears something different..." doodles />);
    const all = strips(container);
    expect(all.length).toBeGreaterThanOrEqual(10);
    for (const s of all) { expect(s.named).toMatch(/^url\(\/landing_doodles\/[\w-]+\.webp\)$/); expect(s.set).toBe(s.named); }
  });

  it('and so has every walker in the lane', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const { container } = render(<StatLane still={false} walk={6} />);
    const all = strips(container);
    expect(all.length).toBeGreaterThanOrEqual(6);
    for (const s of all) { expect(s.named).toMatch(/^url\(\/landing_doodles\/run-\d+\.webp\)$/); expect(s.set).toBe(s.named); }
  });

  it('the stylesheet keeps the variable out of everything but the fallback picture', () => {
    const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');
    const rule = css.match(/\n\.boil \{([^}]*)\}/)![1];
    expect(rule).toMatch(/background-image: var\(--strip\);/);
    expect(rule).not.toMatch(/background: /); // no shorthand: it would put the variable in the position, size and repeat as well
    expect(rule).toMatch(/background-position: 0 0; background-size: 300% 100%; background-repeat: no-repeat;/);
  });

  it('the redrawing says where it starts as well as where it ends: three whole drawings, never part of two', () => {
    // (With no `from`, the start is whatever the browser takes the element's own position to be,
    // and Safari was seen to take the middle drawing: steps of a third from there are between drawings.)
    const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');
    const frames = css.match(/@keyframes boil \{(.*)\}\n/)![1];
    expect(frames).toMatch(/from \{ background-position-x: 0%; \}/);
    expect(frames).toMatch(/to \{ background-position-x: 150%; \}/);
    // (In three steps from 0% to 150% the strip, three drawings wide, stands at 0%, 50%, 100%: a whole drawing each.)
    expect(css).toMatch(/animation: boil 1\.35s steps\(3\) /);
  });
});
