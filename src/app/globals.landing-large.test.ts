import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The landing on a very large window (a big monitor, or the page zoomed out: 2160x1350 at 67%
// of 1440). Everything that grows lives in ONE media query, so a window under 1800x1000 is
// laid out exactly as before; these are the rules it holds, checked as text.
const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');

const QUERY = '@media (min-width: 1800px) and (min-height: 1000px) {';
const start = css.indexOf(QUERY);
const end = css.indexOf('\n}\n', start);
const block = css.slice(start, end);

describe('the landing in a very large window', () => {
  it('has the query once, and the story headline and the new rules in it', () => {
    expect(start).toBeGreaterThan(-1);
    expect(css.indexOf(QUERY, start + 1)).toBe(-1);
    expect(block).toContain('.story__headline { font-size: clamp(2.8rem, 2.3vw, 4rem); }');
  });

  it('defines one unit, --u: a pixel of 1440x900 grown with the window, never over 1.8', () => {
    expect(block).toContain(':root { --u: min(calc(100vw / 1440), calc(100vh / 900), 1.8px); }');
  });

  it('lifts the hero\'s inline 1320px cap with !important, and scales its parts', () => {
    expect(block).toMatch(/\.lp-shell \{ max-width: calc\(1320 \* var\(--u\)\) !important;/);
    for (const selector of ['.lp-hero ', '.lp-hero-h1.type-chonk', '.lp-hero-sub', '.lp-hero-art ', '.lp-hero-art__inner', '.lp-nav-links', '.lp-shell .wordmark']) {
      expect(block, selector).toContain(selector);
    }
    expect(block).toMatch(/\.lp-hero-art \{ height: calc\(640 \* var\(--u\)\); \}/);
  });

  it('raises the lane (--lane) and the signs with it, in front of the lane\'s own rules', () => {
    expect(block).toMatch(/\.problem \.statlane \{ --lu: min\(var\(--u\), 1\.52px\); --lane: calc\(276 \* var\(--lu\)\);/);
    expect(block).toContain('[data-sign="plate"][data-mode="scroll"] .statlane__sign { --sign-w: min(calc(430 * var(--lu))');
  });

  it('raises the demo stage\'s 1080px cap and its wrapper\'s inline 1320px cap', () => {
    expect(block).toContain('.reel .reel-stage { width: min(100%, calc(1080 * var(--u)), calc(74vh * 1.6667)); }');
    expect(block).toMatch(/div:has\(> #how-it-works\) \{ max-width: calc\(1320 \* var\(--u\)\) !important; \}/);
  });

  it('keeps every use of --u inside the query (nothing outside it can change a smaller window)', () => {
    let at = css.indexOf('var(--u)');
    expect(at).toBeGreaterThan(-1);
    while (at !== -1) {
      expect(at > start && at < end, `var(--u) at ${at}`).toBe(true);
      at = css.indexOf('var(--u)', at + 1);
    }
    // (--lu is only ever set from --u.)
    let lu = css.indexOf('var(--lu)');
    while (lu !== -1) {
      expect(lu > start && lu < end, `var(--lu) at ${lu}`).toBe(true);
      lu = css.indexOf('var(--lu)', lu + 1);
    }
  });
});

// The demo's request, set smaller (--fit, set by HowItWorksSend) when it is longer than the box.
describe('the demo box\'s request', () => {
  it('is sized by --fit (1 when unset), in the laptop rule and in the phone one', () => {
    expect(css).toContain('font-size: calc(1.8cqi * var(--fit, 1));');
    expect(css).toContain('.reel-box__text { font-size: calc(3.5cqi * var(--fit, 1)); }');
  });

  it('has the whole request unseen and out of the flow, to be measured', () => {
    expect(css).toMatch(/\.reel-box__ghost \{ position: absolute;[^}]*visibility: hidden;/);
  });
});

describe('the hero\'s spacing', () => {
  it('moves the headline, the sign-up card and the picture down a little and runs on longer before the wavy edge, on a laptop and a big screen, not on a phone', () => {
    expect(css).toMatch(/\n\.lp-hero \{ margin-bottom: 52px; \}\n\.lp-hero-h1, \.lp-hero-sub \{ translate: 0 32px; \}\n\.lp-hero-signup \{ translate: 0 24px; \}\n\.lp-hero-art \{ translate: 0 36px; \}\n/);
    expect(css).toMatch(/@media \(max-width: 768px\) \{\n  \.lp-hero \{ margin-bottom: 0; \}\n  \.lp-hero-h1, \.lp-hero-sub, \.lp-hero-signup, \.lp-hero-art \{ translate: none; \}/);
    expect(block).toContain('.lp-hero { margin-bottom: calc(52 * var(--u)); }');
    expect(block).toContain('.lp-hero-h1, .lp-hero-sub { translate: 0 calc(32 * var(--u)); }');
    expect(block).toContain('.lp-hero-signup { translate: 0 calc(24 * var(--u) / 1.3); }');
    expect(block).toContain('.lp-hero-art { translate: 0 calc(36 * var(--u)); }');
  });
});
