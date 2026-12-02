import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The landing's pinned story in a short window. The script (ProblemStory's read) stands a
// stage taller than the window on the window's bottom edge, so whatever does not fit is cut
// off at the TOP: the first text and the heads. At 851x375 that left mostly empty sky. The
// stylesheet keeps the stage inside the window there; these are its numbers, checked.
const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');

const start = css.indexOf('@media (min-width: 769px) and (max-height: 600px)');
const block = css.slice(start, css.indexOf('\n}\n', start));

/** Measured on the page (2026-12-01): the stage is the pin's padding, then the thread with the
    room the client is put down in, about 8.1em, then the headline's bottom margin. */
const THREAD_EM = 8.1;

describe('the pinned story in a short, wide window', () => {
  it('has a rule for it: wide layout only, under 600px of height', () => {
    expect(start).toBeGreaterThan(-1);
    expect(block).toContain('.story__pin { padding-top: 34px; }');
  });

  const font = block.match(/\.story__headline \{ font-size: min\(([\d.]+)rem, ([\d.]+)vw, ([\d.]+)vh\); margin-bottom: max\(([\d.]+)em, ([\d.]+)vh\);/);

  it('sets the thread by the window\'s height as well as its width', () => {
    expect(font, 'the headline rule').not.toBeNull();
  });

  it('so the thread, where it is drawn, is inside the window at every such size', () => {
    const [capRem, vw, vh, marginEm, marginVh] = font!.slice(1).map(Number);
    for (const height of [300, 320, 375, 390, 450, 520, 600]) {
      for (const width of [769, 851, 1024, 1280, 1920]) {
        const em = Math.min(capRem * 16, (vw / 100) * width, (vh / 100) * height);
        const margin = Math.max(marginEm * em, (marginVh / 100) * height);
        const stage = 34 + THREAD_EM * em + margin;
        // Pinned as the script pins it: in the middle, never closer than 12px to the top, and
        // with its foot on the bottom edge if it is taller than the window.
        const pinTop = Math.min(Math.max(12, (height - stage) / 2), height - stage);
        // The margin is empty room: what must be inside the window is the padding and the thread.
        const threadBottom = pinTop + 34 + THREAD_EM * em;
        // (What is drawn starts about 1.8em above the thread's own box: the thought bubbles.)
        const drawnTop = pinTop + 34 - 1.8 * em;
        expect(drawnTop, `${width}x${height}: top of the thread`).toBeGreaterThanOrEqual(-4);
        expect(threadBottom, `${width}x${height}: foot of the thread`).toBeLessThanOrEqual(height);
      }
    }
  });

  it('keeps the demo readable: never under 620px wide, whatever the height', () => {
    expect(block).toContain('.reel .reel-stage { width: min(100%, 1080px, max(calc(74vh * 1.6667), 620px)); }');
  });
});

describe('the story in a very large window', () => {
  it('lets the thread go on growing past 2.8rem', () => {
    const at = css.indexOf('@media (min-width: 1800px) and (min-height: 1000px)');
    expect(at).toBeGreaterThan(-1);
    expect(css.slice(at, css.indexOf('\n}\n', at))).toContain('.story__headline { font-size: clamp(2.8rem, 2.3vw, 4rem); }');
  });
});

describe('the view following the client down', () => {
  it('lifts the thread as he is dragged (never lowers it), like the wavy edge', () => {
    const rule = css.match(/\.story \.msg-thread \{ --lift: calc\(var\(--lift-at, 0\) \* ([\d.]+)em\); translate: 0 calc\(-1 \* var\(--lift\)\); \}/);
    expect(rule).not.toBeNull();
    const em = Number(rule![1]);
    expect(em).toBeGreaterThan(0);
    expect(em).toBeLessThan(4);
  });

  it('puts the client, the hand on him and his thought back down by as much, so the lift does not carry them', () => {
    expect(css).toContain('.story .doodle--me { translate: 0 var(--lift, 0); }');
  });

  it('stretches the texts and the barber upwards from their feet as they go up, by how fast (only taller, never narrower), and never the client', () => {
    const rule = css.match(/\.story \.msg-thread--doodles \.msg, \.story \.doodle--barber \{ --stretch: calc\(var\(--lift-stretch, 0\) \* ([\d.]+)\); scale: 1 calc\(1 \+ var\(--stretch\)\); \}/);
    expect(rule).not.toBeNull();
    expect(Number(rule![1])).toBeGreaterThan(0);
    expect(Number(rule![1])).toBeLessThan(0.15);
    expect(css).toContain('.story .msg-thread--doodles .msg { transform-origin: 50% 100%; }');
    expect(css).not.toMatch(/\.doodle--me[^{]*\{[^}]*--lift-stretch/);
  });
});
