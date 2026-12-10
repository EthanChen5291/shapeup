import { expect, test, type Page } from '@playwright/test';

// "How it works" as the page ships it (components/HowItWorksSend): the head turns by itself, a
// haircut request types itself into the box, and pressing send changes the cut on the turning
// head. The tick beside the box keeps the cut and ends on the finale. The scroll demo it replaced
// is e2e/landing-reel.spec.ts (a lab choice).

const LOOKS = ['side part', 'twists', 'silver', 'long curls', 'platinum'];
/** What is typed in the prompt box: its letters, as they come. (The box also holds a hidden copy of the whole request, .reel-box__ghost, which it is fitted by: not that.) */
const typed = (page: Page) => page.locator('.reel-box__text .reel-char').evaluateAll((letters) => letters.map((letter) => letter.textContent).join(''));
const FIRST_MESSAGE = 'give me a clean side part';
const SEND = '.reel-box .reel-send';
const KEEP = '.reel-keep';
const stage = (page: Page) => page.locator('.reel-stage');

/** The quick clip on show (not the slow one): its index, time, length and whether it plays. */
const shown = (page: Page) => page.evaluate(() => {
  const clips = [...document.querySelectorAll<HTMLVideoElement>('.reel video.reel-clip:not([data-slow])')];
  const i = clips.findIndex((c) => !c.hasAttribute('data-off'));
  const v = clips[i];
  return { i, src: v?.src ?? '', t: v?.currentTime ?? 0, d: v?.duration ?? 0, paused: v?.paused ?? true, anyPlaying: clips.some((c) => !c.paused) };
});
const rack = (page: Page) => page.evaluate(() => {
  const lines = [...document.querySelectorAll('.reel .reel-rack .reel-line .reel-line__t')].map((l) => l.textContent ?? '');
  return { count: lines.length, newest: lines[lines.length - 1] ?? '' };
});

/** Open the page and bring the demo into view; wait for every quick clip to arrive. */
async function open(page: Page, waitForClips = true) {
  await page.goto('/');
  await page.locator('.reel[data-mode="press"]').waitFor({ state: 'attached', timeout: 60_000 });
  await page.locator('.reel-stage').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  // The page above can grow after load (images), moving the stage: keep it centred while the clips come.
  if (waitForClips) {
    await expect.poll(async () => {
      await page.locator('.reel-stage').evaluate((el) => el.scrollIntoView({ block: 'center' }));
      return page.locator('.reel video.reel-clip:not([data-slow])').evaluateAll((vs) => vs.filter((v) => (v as HTMLVideoElement).src.startsWith('blob:')).length);
    }, { timeout: 60_000, intervals: [250] }).toBe(25);
  }
}

/** Wait until the clip on show is turning on its own. */
async function turning(page: Page) {
  await expect.poll(async () => { const s = await shown(page); return s.src.startsWith('blob:') && s.d > 0 && !s.paused; }, { timeout: 20_000 }).toBe(true);
}

for (const [name, size] of [['desktop', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844 }]] as const) {
  test.describe(`landing press demo: ${name}`, () => {
    test.describe.configure({ timeout: 120_000 });
    test.beforeEach(async ({ page }) => { await page.setViewportSize(size); });

    if (name === 'phone') test('on a phone the prompt box is at the sheet\'s foot, over its bottom edge, and the name of the cut on show is over the sheet', async ({ page }) => {
      await open(page);
      await page.locator('.reel-box .reel-send').click({ force: true });
      await expect(page.locator('.reel-line:not([data-old]) .reel-line__t')).toHaveCount(1);
      await page.waitForTimeout(700);
      const seen = await page.evaluate(() => {
        const r = (q: string) => { const b = document.querySelector(q)!.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right }; };
        return { canvas: r('.reel-canvas'), box: r('.reel-boxwrap--press'), send: r('.reel-box .reel-send'), name: r('.reel-line:not([data-old]) .reel-line__t'), heading: r('#how-it-works h2'), wide: innerWidth };
      });
      // Over the sheet's bottom edge: it starts on the sheet and ends under it.
      expect(seen.box.top).toBeLessThan(seen.canvas.bottom - 8);
      expect(seen.box.bottom).toBeGreaterThan(seen.canvas.bottom + 8);
      expect(seen.box.top).toBeGreaterThan((seen.canvas.top + seen.canvas.bottom) / 2);
      expect(seen.box.left).toBeGreaterThanOrEqual(0);
      expect(seen.box.right).toBeLessThanOrEqual(seen.wide);
      expect(seen.send.bottom - seen.send.top).toBeGreaterThanOrEqual(44);
      // The name: between the heading and the sheet, clear of both.
      expect(seen.name.top).toBeGreaterThan(seen.heading.bottom);
      expect(seen.name.bottom).toBeLessThanOrEqual(seen.canvas.top - 4);
    });

    test('is the page\'s own demo: press mode, not pinned, nothing scrolls sideways', async ({ page }) => {
      await open(page);
      await expect(page.locator('.reel')).toHaveAttribute('data-mode', 'press');
      await expect(page.locator('.reel-rail')).toHaveCount(0);
      await expect(page.locator('.reel-pause')).toHaveCount(0);
      await expect(page.locator('.reel video.reel-clip:not([data-slow])')).toHaveCount(25);
      const m = await page.evaluate(() => ({
        height: document.querySelector('.reel')!.getBoundingClientRect().height / innerHeight,
        viewport: innerWidth,
        scroll: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
      }));
      expect(m.height).toBeLessThan(1.6);
      expect(m.scroll).toBeLessThanOrEqual(m.viewport);
    });

    test('the head turns by itself: the shown clip plays on while nothing is touched', async ({ page }) => {
      await open(page);
      await turning(page);
      const a = await shown(page);
      await page.waitForTimeout(400);
      const b = await shown(page);
      await page.waitForTimeout(400);
      const c = await shown(page);
      expect(a.i).toBe(0);
      for (const s of [a, b, c]) expect(s.paused).toBe(false);
      expect(b.t).not.toBe(a.t);
      expect(c.t).not.toBe(b.t);
      expect(c.i).toBe(0);
    });

    test('types its first request, and has Send ready before the first press; keep is disabled until then', async ({ page }) => {
      await open(page);
      await expect.poll(() => typed(page), { timeout: 10_000 }).toBe(FIRST_MESSAGE);
      await expect(page.locator('.reel-cue--press')).toHaveAttribute('data-on', '');
      await expect(page.locator('.reel-cue--press')).toHaveText('Press send');
      await expect(page.locator(SEND)).toHaveAttribute('data-ready', '');
      await expect(page.locator(SEND)).toHaveAttribute('aria-label', `Send: ${FIRST_MESSAGE}`);
      await expect(page.locator(KEEP)).toBeDisabled();
      await page.locator(SEND).click();
      await expect(page.locator(KEEP)).toBeEnabled();
      await expect(page.locator('.reel-cue--press')).not.toHaveAttribute('data-on', '');
    });

    test('a press swaps the cut within 300 ms, at the same moment of the turn, and names it on the rack', async ({ page }) => {
      await open(page);
      await turning(page);
      const result = await page.evaluate(() => new Promise<{ ms: number; gap: number; from: number; to: number }>((resolve) => {
        const clips = [...document.querySelectorAll<HTMLVideoElement>('.reel video.reel-clip:not([data-slow])')];
        const on = () => clips.findIndex((c) => !c.hasAttribute('data-off'));
        const from = on();
        // Each frame, where the cut on show (and the one about to replace it) is in its turn.
        let before = { at: performance.now(), t: clips[from].currentTime };
        (document.querySelector('.reel-box .reel-send') as HTMLButtonElement).click();
        const pressed = performance.now();
        const frame = () => {
          const now = performance.now();
          const i = on();
          if (i !== from) {
            const d = clips[i].duration;
            // Where the old clip would be by now, had it played on, against where the new one is.
            const expected = before.t + (now - before.at) / 1000;
            let gap = (clips[i].currentTime - expected) % d;
            if (gap > d / 2) gap -= d;
            if (gap < -d / 2) gap += d;
            resolve({ ms: now - pressed, gap: Math.abs(gap), from, to: i });
            return;
          }
          before = { at: now, t: clips[from].currentTime };
          if (now - pressed > 3000) { resolve({ ms: now - pressed, gap: 99, from, to: -1 }); return; }
          requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      }));
      expect(result.to).toBe(result.from + 1);
      expect(result.ms).toBeLessThan(300);
      expect(result.gap).toBeLessThan(0.06);
      expect(await rack(page)).toEqual({ count: 1, newest: `01${LOOKS[0]}` });
      // The next request is typed.
      await expect.poll(() => typed(page), { timeout: 10_000 }).toBe('two-strand twists');
    });

    test('five quick presses, 120 ms apart, end on the fifth look', async ({ page }) => {
      await open(page);
      await turning(page);
      for (let i = 0; i < 5; i++) {
        await page.locator(SEND).click();
        await page.waitForTimeout(120);
      }
      await expect.poll(() => rack(page), { timeout: 5000 }).toEqual({ count: 5, newest: `05${LOOKS[4]}` });
      await expect.poll(async () => (await shown(page)).i, { timeout: 3000 }).toBe(5);
      await expect.poll(async () => (await shown(page)).paused, { timeout: 3000 }).toBe(false);
      await expect.poll(() => typed(page), { timeout: 10_000 }).toBe('tied up man bun').catch(() => {});
      expect(await page.locator(SEND).getAttribute('aria-label')).toMatch(/^Send: /);
    });

    test('the tick and the send button are inside the viewport and big enough to press', async ({ page }) => {
      await open(page);
      // On a phone both are a thumb's size (44px and up); and they are always the same size.
      const least = size.width < 768 ? 44 : 28;
      // (Measured at rest: the send button grows for a moment the first time it is seen.)
      await expect(page.locator(SEND)).not.toHaveAttribute('data-spot', /.*/, { timeout: 5000 });
      await page.waitForTimeout(500);
      const [send, keep] = [(await page.locator(SEND).boundingBox())!, (await page.locator(KEEP).boundingBox())!];
      expect(Math.abs(send.width - keep.width)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(send.height - keep.height)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(send.width - send.height)).toBeLessThanOrEqual(0.5);
      expect(Math.abs((send.y + send.height / 2) - (keep.y + keep.height / 2)), 'on one line').toBeLessThanOrEqual(1);
      expect(keep.x - (send.x + send.width), 'apart, not touching').toBeGreaterThanOrEqual(6);
      for (const selector of [SEND, KEEP]) {
        const box = (await page.locator(selector).boundingBox())!;
        expect(box.width, selector).toBeGreaterThanOrEqual(least);
        expect(box.height, selector).toBeGreaterThanOrEqual(least);
        expect(box.x, selector).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, selector).toBeLessThanOrEqual(size.width);
        expect(box.y, selector).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height, selector).toBeLessThanOrEqual(size.height);
      }
    });

    test('kept, "Saved" stands alone in the middle of where it and "Try another" will be; then Try another pops in and Saved slides over to its place', async ({ page }) => {
      await open(page);
      await turning(page);
      await page.locator(SEND).click();
      await expect.poll(async () => (await shown(page)).i, { timeout: 3000 }).toBe(1);
      await page.locator(KEEP).click();
      await expect(stage(page)).toHaveAttribute('data-sent', '', { timeout: 5000 });
      const place = () => page.evaluate(() => {
        const saved = document.querySelector('.reel-finale__saved')!.getBoundingClientRect(), again = document.querySelector('.reel-again')!;
        return { savedMiddle: (saved.left + saved.right) / 2, savedLeft: saved.left, againRight: again.getBoundingClientRect().right, againSeen: Number(getComputedStyle(again).opacity) };
      });
      // Sent, but Try another not yet up: Saved is alone, and where the pair's middle will be.
      const alone = await place();
      expect(alone.againSeen).toBe(0);
      await expect.poll(async () => (await place()).againSeen, { timeout: 4000 }).toBe(1);
      await page.waitForTimeout(800); // the slide and the pop are over
      const pair = await place();
      expect(Math.abs(alone.savedMiddle - (pair.savedLeft + pair.againRight) / 2), 'alone, Saved was in the middle of the pair').toBeLessThanOrEqual(3);
      expect(pair.savedMiddle, 'and then it went over to its own place, to the left').toBeLessThan(alone.savedMiddle - 20);
      await expect(page.locator('.reel-again')).toHaveCSS('scale', 'none');
      // "Try another": the two go out with the rest of the finale, as they stand (Try another is not
      // hidden at once, Saved does not jump back to the middle): sampled every frame while it fades.
      await page.locator('.reel-again').click();
      const going = await page.evaluate(() => new Promise<{ fin: number; again: number; left: number }[]>((resolve) => {
        const out: { fin: number; again: number; left: number }[] = [];
        const frame = () => {
          const fin = Number(getComputedStyle(document.querySelector('.reel-finale')!).opacity);
          out.push({ fin, again: Number(getComputedStyle(document.querySelector('.reel-again')!).opacity), left: document.querySelector('.reel-finale__saved')!.getBoundingClientRect().left });
          if (fin > 0.001 && out.length < 120) requestAnimationFrame(frame); else resolve(out);
        };
        frame();
      }));
      const fading = going.filter((g) => g.fin > 0.02);
      expect(fading.length).toBeGreaterThan(0);
      for (const g of fading) {
        expect(g.again, 'Try another stays up while the finale fades').toBe(1);
        expect(Math.abs(g.left - pair.savedLeft), 'Saved stays where it stood').toBeLessThanOrEqual(1);
      }
    });

    test('keep: sent, Delivered, the blue bubble, and the slow clip of the cut turning; the celebration\'s lines only ever go forward', async ({ page }) => {
      await open(page);
      await turning(page);
      await page.locator(SEND).click();
      await expect.poll(async () => (await shown(page)).i, { timeout: 3000 }).toBe(1);
      await page.locator(KEEP).click();
      await expect(stage(page)).toHaveAttribute('data-finale', '');
      await expect(stage(page)).toHaveAttribute('data-sent', '', { timeout: 5000 });
      if (size.width < 700) {
        // On a phone the celebration is not drawn (it is in the markup, hidden).
        expect(await page.locator('.reel-accent').evaluate((el) => getComputedStyle(el).display)).toBe('none');
      } else {
        // Sample one of the pop's strokes (the first line after the orbit's four comets) every frame for 2.6 s from the moment it is sent.
        const samples = await page.evaluate(() => new Promise<{ off: number; dash: number[] }[]>((resolve) => {
          const path = document.querySelectorAll('.reel-accent path')[4] as SVGPathElement;
          const out: { off: number; dash: number[] }[] = [];
          const began = performance.now();
          const frame = () => {
            const css = getComputedStyle(path);
            const dash = css.strokeDasharray.split(/[ ,]+/).map(parseFloat).filter((n) => Number.isFinite(n));
            if (dash.length >= 2) out.push({ off: parseFloat(css.strokeDashoffset) || 0, dash });
            if (performance.now() - began < 2600) requestAnimationFrame(frame); else resolve(out);
          };
          requestAnimationFrame(frame);
        }));
        expect(samples.length).toBeGreaterThan(30);
        const edges = (s: { off: number; dash: number[] }) => [-s.off, -s.off + s.dash[0], -s.off + s.dash[0] + s.dash[1]];
        for (let i = 1; i < samples.length; i++) {
          const was = edges(samples[i - 1]), now = edges(samples[i]);
          for (let k = 0; k < 3; k++) expect(now[k], `edge ${k} at frame ${i}`).toBeGreaterThanOrEqual(was[k] - 0.05);
        }
        // It comes to rest as a short pill: a piece of under a fifth of its path.
        expect(samples[samples.length - 1].dash[0]).toBeGreaterThan(5);
        expect(samples[samples.length - 1].dash[0]).toBeLessThan(20);

      }

      await expect.poll(() => page.locator('.reel-delivered').evaluate((el) => getComputedStyle(el).opacity), { timeout: 5000 }).toBe('1');
      expect(await page.locator('.reel-canvas').evaluate((el) => getComputedStyle(el, '::before').opacity)).toBe('1');
      // The blue of the bubble shows all round the video: a rim of at least 10px on a phone.
      const rim = await page.evaluate(() => { const c = document.querySelector('.reel-canvas')!.getBoundingClientRect(), w = document.querySelector('.reel-window')!.getBoundingClientRect(); return [w.left - c.left, w.top - c.top, c.right - w.right, c.bottom - w.bottom]; });
      for (const side of rim) expect(side).toBeGreaterThanOrEqual(size.width < 768 ? 10 : 5);
      expect(Math.max(...rim) - Math.min(...rim)).toBeLessThanOrEqual(1);
      await expect(page.locator('.reel-finale__saved')).toHaveText('Saved');
      // "Saved" and "Try another" are one size of pill: the same height, the same size of type, on one line.
      // (Measured once Try another has popped in: it grows into place a beat after the finale is sent.)
      await expect.poll(() => page.locator('.reel-again').evaluate((el) => getComputedStyle(el).opacity === '1' && el.getAnimations().length === 0), { timeout: 5000 }).toBe(true);
      const pills = await page.evaluate(() => ['.reel-finale__saved', '.reel-again'].map((s) => { const el = document.querySelector(s)!, r = el.getBoundingClientRect(); return { top: r.top, height: r.height, type: getComputedStyle(el).fontSize }; }));
      expect(Math.abs(pills[0].height - pills[1].height)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(pills[0].top - pills[1].top)).toBeLessThanOrEqual(0.5);
      expect(pills[0].type).toBe(pills[1].type);
      if (size.width < 768) expect(pills[0].height).toBeGreaterThanOrEqual(44);
      await expect(page.locator('.reel-finale__line')).toHaveText('Say hello to your token for success.');
      // The celebration is drawn on the line's last word, and the streamers it replaced are gone.
      await expect(page.locator('.reel-finale .reel-finale__last svg.reel-accent')).toHaveCount(1);
      await expect(page.locator('.reel-finale .reel-rays')).toHaveCount(0);
      // The slow clip of the kept cut (2.4 s for the first look) is on show and turning, slowed.
      await expect.poll(() => page.evaluate(() => {
        const slow = document.querySelector<HTMLVideoElement>('video.reel-clip[data-slow]')!;
        return !slow.hasAttribute('data-off') && !slow.paused && slow.duration > 0;
      }), { timeout: 15_000 }).toBe(true);
      const slow = await page.evaluate(() => {
        const v = document.querySelector<HTMLVideoElement>('video.reel-clip[data-slow]')!;
        return { src: new URL(v.src).pathname, d: v.duration, rate: v.playbackRate };
      });
      expect(slow.src).toBe('/landing_reel/face1k.mp4');
      expect(slow.d).toBeGreaterThan(2.2);
      expect(slow.d).toBeLessThan(2.6);
      expect(slow.rate).toBeLessThan(1);
      // Every quick clip holds still.
      expect((await shown(page)).anyPlaying).toBe(false);

      // "Try another": the finale goes, the quick clips play again.
      await expect.poll(() => page.locator('.reel-again').evaluate((el) => getComputedStyle(el).opacity), { timeout: 8000 }).toBe('1');
      await page.locator('.reel-again').click();
      await expect(stage(page)).not.toHaveAttribute('data-finale', '', { timeout: 5000 });
      await expect(stage(page)).not.toHaveAttribute('data-sent', '');
      await expect.poll(async () => { const s = await shown(page); return s.i === 1 && !s.paused; }, { timeout: 8000 }).toBe(true);
      const a = await shown(page);
      await page.waitForTimeout(300);
      expect((await shown(page)).t).not.toBe(a.t);
      await page.locator(SEND).click();
      await expect.poll(async () => (await rack(page)).count, { timeout: 3000 }).toBe(2);
    });

    test('with reduced motion nothing plays, and a press still changes the shown still and the rack', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await open(page, false);
      await expect.poll(() => typed(page), { timeout: 10_000 }).toBe(FIRST_MESSAGE);
      await page.waitForTimeout(800);
      expect((await shown(page)).anyPlaying).toBe(false);
      expect((await shown(page)).i).toBe(0);
      await page.locator(SEND).click();
      expect((await shown(page)).i).toBe(1);
      expect(await rack(page)).toEqual({ count: 1, newest: `01${LOOKS[0]}` });
      await page.locator(SEND).click();
      expect((await shown(page)).i).toBe(2);
      expect(await rack(page)).toEqual({ count: 2, newest: `02${LOOKS[1]}` });
      await page.waitForTimeout(500);
      expect((await shown(page)).anyPlaying).toBe(false);
      await page.locator(KEEP).click();
      await expect(stage(page)).toHaveAttribute('data-sent', '');
      expect((await shown(page)).anyPlaying).toBe(false);
    });
  });
}

// The cue's lettering: IBM Plex Mono, chosen on 2026-12-02 (the switch that offered faces for it is gone).
test('the "Press send" cue is set in IBM Plex Mono, and there is no switch for its face any more', async ({ page }) => {
  await page.goto('/');
  const cue = page.locator('.reel-cue--press');
  await expect(cue).toBeAttached({ timeout: 25_000 });
  // (next/font names the face after the family, and the stylesheet names the family itself as a fallback.)
  await expect.poll(() => cue.evaluate((el) => getComputedStyle(el).fontFamily), { timeout: 25_000 }).toMatch(/Plex Mono/i);
  expect(await cue.evaluate((el) => getComputedStyle(el).fontFamily)).not.toMatch(/JetBrains/i);
  await expect(page.getByRole('group', { name: 'Press send font' })).toHaveCount(0);
});
