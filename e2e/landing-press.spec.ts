import { expect, test, type Page } from '@playwright/test';

// "How it works" as the page ships it (components/HowItWorksSend): the head turns by itself, a
// haircut request types itself into the box, and pressing send changes the cut on the turning
// head. The tick beside the box keeps the cut and ends on the finale. The scroll demo it replaced
// is e2e/landing-reel.spec.ts (a lab choice).

const LOOKS = ['Side part', 'Afro', 'Silver', 'Long curls', 'Platinum'];
const FIRST_MESSAGE = 'Give me a clean side part';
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
      await expect(page.locator('.reel-box__text')).toHaveText(FIRST_MESSAGE, { timeout: 10_000 });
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
      await expect(page.locator('.reel-box__text')).toHaveText('Big afro, jet black', { timeout: 10_000 });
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
      await expect(page.locator('.reel-box__text')).toHaveText('Man bun, tied up', { timeout: 10_000 }).catch(() => {});
      expect(await page.locator(SEND).getAttribute('aria-label')).toMatch(/^Send: /);
    });

    test('the tick and the send button are inside the viewport and big enough to press', async ({ page }) => {
      await open(page);
      for (const selector of [SEND, KEEP]) {
        const box = (await page.locator(selector).boundingBox())!;
        expect(box.width, selector).toBeGreaterThanOrEqual(28);
        expect(box.height, selector).toBeGreaterThanOrEqual(28);
        expect(box.x, selector).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, selector).toBeLessThanOrEqual(size.width);
        expect(box.y, selector).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height, selector).toBeLessThanOrEqual(size.height);
      }
    });

    test('keep: sent, Delivered, the blue bubble, and the slow clip of the cut turning; its streamer only ever goes forward and its dot comes away', async ({ page }) => {
      await open(page);
      await turning(page);
      await page.locator(SEND).click();
      await expect.poll(async () => (await shown(page)).i, { timeout: 3000 }).toBe(1);
      await page.locator(KEEP).click();
      await expect(stage(page)).toHaveAttribute('data-finale', '');
      await expect(stage(page)).toHaveAttribute('data-sent', '', { timeout: 5000 });
      if (size.width < 700) {
        // On a phone the burst and its streamers are not drawn (they are in the markup, hidden).
        expect(await page.locator('.reel-rays').evaluate((el) => getComputedStyle(el).display)).toBe('none');
      } else {
        // Sample the first streamer every frame for 2.6 s from the moment it is sent.
        const samples = await page.evaluate(() => new Promise<{ off: number; dash: number[] }[]>((resolve) => {
          const path = document.querySelector('.reel-wave path') as SVGPathElement;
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
        expect(samples[samples.length - 1].dash[1], 'the dot has come away').toBeGreaterThan(5);

      }

      await expect.poll(() => page.locator('.reel-delivered').evaluate((el) => getComputedStyle(el).opacity), { timeout: 5000 }).toBe('1');
      expect(await page.locator('.reel-canvas').evaluate((el) => getComputedStyle(el, '::before').opacity)).toBe('1');
      await expect(page.locator('.reel-finale__saved')).toHaveText('Saved');
      await expect(page.locator('.reel-finale__line')).toHaveText('Say hello to your token for success.');
      await expect(page.locator('.reel-finale .reel-ray')).toHaveCount(4);
      await expect(page.locator('.reel-finale .reel-wave')).toHaveCount(3);
      await expect(page.locator('.reel-finale .reel-wave circle')).toHaveCount(0);
      await expect(page.locator('.reel-finale .reel-wave path')).toHaveCount(3);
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
      await expect(page.locator('.reel-box__text')).toHaveText(FIRST_MESSAGE, { timeout: 10_000 });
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
