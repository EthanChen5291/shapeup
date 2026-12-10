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

describe('the story on a phone', () => {
  const rule = (selector: string, from = 0) => {
    const at = css.indexOf(selector, from);
    return at < 0 ? '' : css.slice(at, css.indexOf('}', at) + 1);
  };
  const phone = css.indexOf('@media (max-width: 960px) {', css.indexOf('/* No room beside the bubbles'));
  const em = (text: string, name: string) => Number(text.match(new RegExp(`${name}: (-?[\\d.]+)em`))?.[1]);

  it('lets the document scroll on the landing pages, not <body>: sideways overflow is clipped there, which makes no scroller (iOS shook what was pinned inside one)', () => {
    const at = css.indexOf('@media (max-width: 768px) {\n  /* Prevent accidental horizontal scroll');
    expect(at).toBeGreaterThan(-1);
    const block = css.slice(at, css.indexOf('\n}\n', at));
    expect(block).toMatch(/html, body \{\s*overflow-x: hidden;/); // (still, for browsers that know neither clip nor :has)
    expect(block).toContain('html:has(main.landing), html:has(main.landing) body { overflow-x: clip; }');
    // And nothing on a phone gives <body> an overflow-y of its own again.
    expect(block).not.toMatch(/body[^{]*\{[^}]*overflow-y/);
  });

  it('grows the client a little as he is dragged, from the point he is held by, and keeps the cursor its own size on him', () => {
    const grow = rule('.doodle__drag { --grown:', phone);
    const by = Number(grow.match(/--grown: calc\(1 \+ var\(--drag-a, 0\) \* ([\d.]+)\)/)![1]);
    expect(by).toBeGreaterThan(0.05);
    expect(by).toBeLessThanOrEqual(0.2); // (a bit larger, the owner's word)
    expect(grow).toContain('scale: var(--grown); transform-origin: var(--hold-x) var(--hold-y);');
    // (The fingertip is 0.44 across and 0.1 down the cursor's box: .doodle__cursor's own left and top.)
    expect(rule('.doodle--me .doodle__cursor { scale:', phone)).toContain('scale: calc(1 / var(--grown)); transform-origin: 44% 10%;');
  });

  it('makes the lane\'s box what is seen of it (ground line to the plate\'s top), so the walkers are in the middle of the window when the lane is', () => {
    const lanes = css.indexOf('@media (max-width: 768px) {\n  .story__pin');
    const box = rule('.statlane[data-mode="scroll"] { --lane:', lanes);
    const lane = Number(box.match(/--lane: (\d+)px/)![1]);
    const less = Number(box.match(/height: calc\(var\(--lane\) - (\d+)px\)/)![1]);
    // Measured on the page: the ground line is 13px over the lane's foot, the plate's top 180px (49px of foot and its own 131px).
    const middleOfBox = (lane - less) / 2, middleOfSeen = (13 + 180) / 2;
    expect(Math.abs(middleOfBox - middleOfSeen)).toBeLessThanOrEqual(4);
  });

  it('draws the two of them and their thoughts 15% larger than they were (3.7em and 3.9em), with room between the texts for the taller client', () => {
    const who = Number(rule('.doodle__who { bottom: auto;', phone).match(/width: ([\d.]+)em/)![1]);
    const thought = Number(rule('.doodle__bubble { top:', phone).match(/width: ([\d.]+)em/)![1]);
    expect(who / 3.7).toBeCloseTo(1.15, 2);
    expect(thought / 3.9).toBeCloseTo(1.15, 2);
    // He stands 2.75em down from the thread's top and 0.4em down his own box: he ends above where the reply's row begins.
    const gap = Number(css.slice(phone).match(/row-gap: ([\d.]+)em/)![1]);
    const sentTall = 2.7; // (the sent text's row, about: one line of the headline and its padding)
    expect(2.75 + 0.4 + who).toBeLessThanOrEqual(sentTall + gap);
    // And the point he is held by is on him: inside his box, which is `who` wide at the right of an 8.5em one.
    const drag = rule('.doodle--me { --dx:', phone);
    expect(em(drag, '--hold-x')).toBeGreaterThan(8.5 - who);
    expect(em(drag, '--hold-x')).toBeLessThan(8.5);
  });

  it('closes the reply and the barber up under the sent text as the client is dragged away, by the lift\'s own clock', () => {
    const close = css.match(/@media \(max-width: 960px\) \{\n  \.story \.msg-thread--doodles \.msg--received, \.story \.doodle--barber \{ translate: 0 calc\(var\(--lift-at, 0\) \* (-[\d.]+)em\); \}/);
    expect(close, 'the rule').not.toBeNull();
    // Up, and by less than the room he stood in (the thread's row-gap there): they do not run into the sent text.
    const gap = Number(css.slice(phone).match(/row-gap: ([\d.]+)em/)![1]);
    expect(Number(close![1])).toBeLessThan(-3);
    expect(-Number(close![1])).toBeLessThan(gap);
  });

  it('puts him down further down and nearer the middle than the first drag did, with his thought beside him on his right', () => {
    const drag = rule('.doodle--me { --dx:', phone), thought = rule('.doodle--me { --bx:', phone);
    // (To the middle of the window: he starts 2.4em from its right edge, so half the window less that; and at least 5.75em, his thought's room on the narrowest phones. It was -2em, at the right edge, then -6.1em, a little right of the middle on a wide phone.)
    expect(drag).toContain('--dx: min(calc(2.4em - 50vw), -5.75em);');
    expect(em(drag, '--dy')).toBeGreaterThan(9); // (it was 7.9em)
    // His thought starts 5.2em to his left (his own box: he is 3.7em in, it is 1.5em out): to
    // stand clear on his right it goes his width and that again further than he does, and not down.
    expect(em(thought, '--bx')).toBeGreaterThan(5.2 + 3.7);
    expect(Math.abs(em(thought, '--by'))).toBeLessThan(1);
  });

  it('shows the client\'s thumbs-up larger there, 15% and then 15% again (the owner, twice); the barber\'s, once the story is over, 30% smaller than that made it (the owner again)', () => {
    const out = Number(css.slice(phone).match(/\.cursor\[data-face="thumb"\] \{ inset: -([\d.]+)%; \}/)![1]);
    expect((1 + (2 * out) / 100) / 1.02).toBeCloseTo(1.15 * 1.15, 1); // (of its box, from the 1.02 it has on a wide window)
    expect(em(rule('.doodle--barber .doodle__cursor { --cursor:', phone), '--cursor')).toBeCloseTo(2.5 * 0.7, 2);
  });

  it('sizes the plate so the tips of the tall walkers\' heads reach the tip of its text (the client aside), at every phone width', () => {
    const lanes = css.indexOf('@media (max-width: 768px) {\n  .story__pin');
    const lane = Number(rule('.statlane[data-mode="scroll"] { --lane:', lanes).match(/--lane: (\d+)px/)![1]);
    const cap = Number(rule('.statlane[data-mode="scroll"][data-sign="plate"] .statlane__sign', lanes).match(/--sign-w: min\((\d+)px, calc\(100vw - 32px\)\)/)![1]);
    const [w, h] = css.match(/\[data-sign="plate"\] \.statlane__sign \{[^}]*--sign-ar: (\d+) \/ (\d+)/)!.slice(1).map(Number);
    // Measured on the page and in the drawings (2026-12-02). The plate's foot is 49px over the
    // lane's foot (its note is under it); the highest lettering on any of the three plates starts
    // 0.14 of the way down; a walker's box is the lane less 36px; the three tall walkers who walk
    // last in a group (bouffant, spiky top, mohawk) have their hair 0.93 of the box up or more.
    const FOOT = 49, TEXT_FROM_TOP = 0.14, TALL_BRINGER = 0.93;
    for (const width of [320, 360, 375, 390, 414, 430, 600, 768]) {
      const wide = Math.min(cap, width - 32);
      const textTop = FOOT + ((wide * h) / w) * (1 - TEXT_FROM_TOP);
      expect(textTop, `${width}px`).toBeLessThanOrEqual(TALL_BRINGER * (lane - 36));
    }
    expect(cap).toBeGreaterThanOrEqual(340); // (and not made small to get there: 288px was too small, the owner's word)
  });

  it('walks the client 10% larger than the 136px everyone was, and the others 15% smaller than the 208px they were tried at', () => {
    const lanes = css.indexOf('@media (max-width: 768px) {\n  .story__pin');
    const box = Number(rule('.statlane[data-mode="scroll"] { --lane:', lanes).match(/--lane: (\d+)px/)![1]) - 36;
    const client = Number(rule('.statlane[data-mode="scroll"] .runner[data-client] .runner__rock', lanes).match(/scale: ([\d.]+)/)![1]);
    expect(box / 208).toBeCloseTo(0.85, 2);
    expect((box * client) / 136).toBeCloseTo(1.1, 2);
    // (the mist over him rises from his own head, so it is lower by as much)
    expect(rule('.statlane { --head-y:', lanes)).toContain(`* 0.739 * ${client} - 13px`);
  });
});

describe('the nav\'s dashboard button', () => {
  it('only grows a little from its middle on hover: no lift, and the shadow it has at rest (no glow)', () => {
    const at = css.indexOf('.btn-tomato.btn-lift-half:hover:not(:disabled)');
    const hover = css.slice(at, css.indexOf('}', at) + 1);
    expect(hover).toMatch(/transform: scale\(1\.0\d\);/);
    expect(hover).not.toContain('translate');
    const rest = css.match(/\.btn-tomato \{[^}]*box-shadow: ([^;]+);/)![1];
    expect(hover).toContain(`box-shadow: ${rest};`);
    expect(css).toMatch(/\.btn-tomato\.btn-lift-half \{ transition: transform \d+ms cubic-bezier/);
  });
});

describe('the rooms of the story that go by the window\'s height', () => {
  it('go by --story-vh (the story\'s own steady height on a phone), the window\'s where that is not set; and a settled story has no room of its own above or below it', () => {
    expect(css).toContain('.story { --rule-over: clamp(192px, calc(var(--story-vh, 1vh) * 10 + 127px), 227px); }');
    expect(css).toContain('.story[data-mode="settled"] .story__headline { margin-bottom: clamp(150px, calc(var(--story-vh, 1vh) * 10 + 85px), 185px); }');
    // (So do the line under the story and the sky behind the band: nothing there follows the bars.)
    expect(css).toContain('.problem-bridge { margin-top: clamp(105px, calc(var(--story-vh, 1vh) * 5 + 73px), 123px);');
    expect(css).toContain('@supports (height: 100lvh) { .problem-band__sky > div { height: var(--sky-h, 100lvh); } }');
    expect(css).toContain('.story .msg-thread { --lift: calc(var(--lift-at, 0) * 3.6em); }'); // (on a phone the thread goes up further: the owner, 2026-12-03)
    expect(css).not.toContain('--story-lead');
    expect(css).not.toContain('--story-trail');
    // (On a phone that scroll is room under the page's foot instead, the page held to the window's top over it by the browser: ProblemStory's topRoom.)
    expect(css).toContain('html[data-page-lead], html[data-page-lead] body { height: auto; }');
    expect(css).toContain('html[data-page-lead] body::after { content: ""; display: block; height: var(--page-lead, 0px); }');
    expect(css).toContain('html[data-page-lead] main.landing { position: sticky; top: 0; }');
    expect(css).not.toContain('margin-top: var(--page-lead');
  });
});
