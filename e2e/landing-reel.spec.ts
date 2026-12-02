import { expect, test, type Page } from '@playwright/test';
import { RACK_INTRO, STEADY_FINALE_TURN, rackFrame, rackLength, rackOutro, rackPlace, rackStops, rackY, type ReelMotion } from '../src/lib/landing/demoScript';

// "How it works" (components/HowItWorksReel). On a wide screen it is scrubbed by scroll: the
// section is tall, its stage is pinned, and how far the page has scrolled into it (y, in screens)
// picks one place on the rack of twenty-four haircut requests; the box rising, the typing, the turn of
// the head and the cut changing all follow that place, and nothing moves while the scroll holds
// still. On a phone a clock scrolls the rack and it loops; with reduced motion it is a still.

// Twenty-four cuts. This spec is the scroll demo, which is no longer the page's own (that is the
// press demo, e2e/landing-press.spec.ts): every test picks a scroll motion in the dev-only hero
// lab. `steady` (the head turns by a clock, the scroll only
// picks the cut) is the lab's `scroll-steady`; the tests of the scrubbed head (`spin`: it faces forward holding each cut and
// whips round to change it) run with the dev-only hero lab set to it (its id there is `whip`).
const COUNT = 24;
const MOTION: ReelMotion = 'spin';
const STEADY: ReelMotion = 'steady';
const stops = rackStops(COUNT, MOTION);
const OUTRO = rackOutro(MOTION);
const placeAt = (y: number) => rackPlace(stops, y, OUTRO);
const yAt = (place: number) => rackY(stops, place, OUTRO);
const FIRST = 'give me a clean side part';
const stage = (page: Page) => page.locator('.reel-stage');
const LAB_KEY = 'shapeup.heroLab.v3';
const LAST_CLIP = 'face1r';

/** What is on the stage right now, read in one go so the numbers belong to the same frame. */
const snapshot = (page: Page) => page.evaluate(() => {
  const root = document.querySelector('.reel-stage')!;
  const lines = [...root.querySelectorAll('.reel-line__t')].map((l) => l.textContent ?? '');
  const clips = [...root.querySelectorAll<HTMLVideoElement>('.reel-clip')];
  return {
    lines: lines.length,
    newest: lines[lines.length - 1] ?? '',
    rise: parseFloat((root.querySelector('.reel-boxwrap') as HTMLElement).style.getPropertyValue('--rise')),
    typed: [...root.querySelectorAll('.reel-box .reel-char')].map((c) => c.textContent).join(''),
    clipsShown: clips.filter((c) => !c.hasAttribute('data-off')).length,
    times: clips.map((c) => c.currentTime),
    cueOn: root.querySelector('.reel-cue')?.hasAttribute('data-on') ?? null,
    /** The clips drawn (no data-off), by index: exactly one when steady. */
    drawn: clips.flatMap((c, i) => (c.hasAttribute('data-off') ? [] : [i])),
  };
});

/** Screens scrolled into the section (negative above it). */
const where = (page: Page) => page.evaluate(() => -document.querySelector('.reel')!.getBoundingClientRect().top / innerHeight);

/**
 * Scroll to `y` screens into the section. The page above the section can grow after load
 * (images), which moves the section under us, so the position is re-read and corrected until it
 * holds still.
 */
async function goTo(page: Page, y: number) {
  for (let i = 0; i < 12; i++) {
    await page.evaluate((target) => {
      const top = document.querySelector('.reel')!.getBoundingClientRect().top + (document.scrollingElement?.scrollTop ?? 0);
      window.scrollTo(0, top + target * innerHeight);
    }, y);
    await page.waitForTimeout(150);
    if (Math.abs((await where(page)) - y) < 0.004) return;
  }
  throw new Error(`could not settle at y=${y} (at ${await where(page)})`);
}

async function open(page: Page) {
  await page.goto('/');
  await stage(page).waitFor({ state: 'attached', timeout: 60_000 });
}

test.describe('landing: how it works reel', () => {
  test.describe.configure({ timeout: 90_000 });

  test.describe('desktop: scrubbed by scroll (the lab\'s spin motion)', () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      // The head is scrubbed by the scroll only in the old motions: ask the hero lab for the old spin.
      await page.addInitScript(([key]) => localStorage.setItem(key, JSON.stringify({ motion: 'whip' })), [LAB_KEY]);
    });

    test('is a tall section whose stage stays pinned while the page scrolls through it', async ({ page }) => {
      await open(page);
      await expect(page.locator('.reel')).toHaveAttribute('data-mode', 'scroll');
      await expect(page.locator('.reel')).toHaveAttribute('data-style', 'studio');
      await expect(page.locator('.reel')).toHaveAttribute('data-motion', 'spin');
      const tall = await page.evaluate(() => document.querySelector('.reel')!.getBoundingClientRect().height / innerHeight);
      expect(tall).toBeCloseTo(1 + rackLength(COUNT, MOTION), 1);
      await goTo(page, 0.3);
      const a = await stage(page).evaluate((el) => el.getBoundingClientRect().top);
      await goTo(page, 1.2);
      const b = await stage(page).evaluate((el) => el.getBoundingClientRect().top);
      expect(Math.abs(a - b)).toBeLessThanOrEqual(1);
    });

    test('starts with no lines and the box down; by the end of the intro the box has risen', async ({ page }) => {
      await open(page);
      await goTo(page, 0);
      await expect.poll(async () => (await snapshot(page)).rise, { timeout: 5000 }).toBeLessThan(0.05);
      expect((await snapshot(page)).lines).toBe(0);
      await goTo(page, RACK_INTRO - 0.005);
      await expect.poll(async () => (await snapshot(page)).rise, { timeout: 5000 }).toBeGreaterThan(0.99);
      expect((await snapshot(page)).lines).toBe(0);
    });

    test('typing follows the scroll: part of the first request is in the box, holding still adds nothing', async ({ page }) => {
      await open(page);
      const text = FIRST;
      const typedAt = (place: number) => Math.round(rackFrame(place, COUNT, MOTION).typed * text.length);
      await goTo(page, yAt(0.2));
      await expect.poll(async () => (await snapshot(page)).typed.length, { timeout: 6000 }).toBeGreaterThanOrEqual(typedAt(0.2) - 2);
      const part = (await snapshot(page)).typed;
      expect(part.length).toBeLessThanOrEqual(typedAt(0.2) + 2);
      expect(part.length).toBeGreaterThan(0);
      expect(part.length).toBeLessThan(text.length);
      expect(text.startsWith(part)).toBe(true);

      await goTo(page, yAt(0.35));
      await expect.poll(async () => (await snapshot(page)).typed.length, { timeout: 6000 }).toBeGreaterThan(part.length);

      // Hold still: no more letters, and no clip moves.
      await page.waitForTimeout(600); // let the stage settle
      const before = await snapshot(page);
      await page.waitForTimeout(1500);
      const after = await snapshot(page);
      expect(after.typed).toBe(before.typed);
      expect(after.times).toEqual(before.times);
    });

    test('the finished request stays whole in the box through the send, and the next request takes over once the cut is on', async ({ page }) => {
      await open(page);
      await goTo(page, yAt(0.55)); // typed in full, the change has not begun
      await expect.poll(async () => (await snapshot(page)).typed, { timeout: 10_000 }).toBe(FIRST);
      expect((await snapshot(page)).lines).toBe(0);
      await goTo(page, yAt(0.95)); // the head is whipping round: still whole
      await expect.poll(async () => (await snapshot(page)).typed, { timeout: 10_000 }).toBe(FIRST);
      await goTo(page, yAt(1.02)); // the cut is on and named
      await expect.poll(async () => (await snapshot(page)).lines, { timeout: 15_000 }).toBe(1);
      expect((await snapshot(page)).newest).toContain('side part');
      await expect.poll(async () => (await snapshot(page)).typed, { timeout: 5000 }).not.toBe(FIRST);
      await expect(page.locator('.reel-lift')).toHaveCount(0);
    });

    test('between two cuts the head is held facing forward, near the start (or end) of its clip', async ({ page }) => {
      await open(page);
      await goTo(page, (stops[2] + stops[3]) / 2);
      await expect.poll(async () => (await snapshot(page)).lines, { timeout: 8000 }).toBe(3);
      await page.waitForTimeout(600);
      const top = await page.evaluate((i) => {
        const v = document.querySelectorAll<HTMLVideoElement>('.reel-clip')[i];
        return { t: v.currentTime, d: v.duration };
      }, 3);
      expect(top.d).toBeGreaterThan(0);
      const share = top.t / top.d;
      expect(Math.min(share, 1 - share), `clip share ${share}`).toBeLessThan(0.04);
    });

    test('a scroll wheel glides the rail bead: it moves on nearly every frame, not tick by tick', async ({ page }) => {
      await open(page);
      await goTo(page, 0.05);
      await page.waitForTimeout(800);
      const end = yAt(3) - 0.05;
      const tops: number[] = await page.evaluate(async (endY) => {
        const bead = document.querySelector('.reel-rail b') as HTMLElement;
        const section = document.querySelector('.reel')!;
        const top = () => bead.style.top;
        const out: number[] = [];
        let wheel = 0;
        const t0 = performance.now();
        const timer = setInterval(() => { window.scrollBy(0, 100); wheel++; }, 130);
        await new Promise<void>((resolve) => {
          const frame = () => {
            out.push(parseFloat(top()));
            const y = -section.getBoundingClientRect().top / innerHeight;
            if (y >= endY || performance.now() - t0 > 20_000) resolve(); else requestAnimationFrame(frame);
          };
          requestAnimationFrame(frame);
        });
        clearInterval(timer);
        return out;
      }, end);
      // The wait for the first wheel tick to take effect is not a stop between ticks: count from when the bead first moves.
      const start = tops.findIndex((t, i) => i > 0 && t !== tops[i - 1]);
      expect(start).toBeGreaterThanOrEqual(0);
      const run = tops.slice(start);
      expect(run.length).toBeGreaterThan(30);
      let moved = 0;
      for (let i = 1; i < run.length; i++) if (run[i] !== run[i - 1]) moved++;
      expect(moved / (run.length - 1)).toBeGreaterThanOrEqual(0.9);
    });

    test('each stop passed names a cut: 1, 8 and 24 lines after the first, eighth and last', async ({ page }) => {
      await open(page);
      for (const [stop, lines, newest] of [[0, 1, 'side part'], [7, 8, 'curly mop'], [23, 24, 'curly middle part']] as const) {
        await goTo(page, stops[stop] + 0.01);
        // The stage trails the scroll by well under a second, however far it was flicked.
        await expect.poll(async () => (await snapshot(page)).lines, { timeout: 5000 }).toBe(lines);
        const s = await snapshot(page);
        expect(s.newest).toContain(newest);
      }
    });

    test('the stage keeps up with the scroll: a jump of 1.5 screens is shown within half a second', async ({ page }) => {
      await open(page);
      await goTo(page, 0.5);
      // The clips are fetched again when the lab's motion takes over from the page's own: wait for
      // the first ones, so that what is timed is the stage keeping up, not a download.
      await expect.poll(() => page.evaluate(() => [...document.querySelectorAll<HTMLVideoElement>('.reel-clip')].filter((v) => v.duration > 0).length), { timeout: 20_000 }).toBeGreaterThan(8);
      await page.waitForTimeout(500);
      await page.evaluate(() => window.scrollBy(0, 1.5 * innerHeight));
      await page.waitForTimeout(500);
      const y = await where(page);
      const place = placeAt(y);
      const frame = rackFrame(place, COUNT, MOTION);
      expect(frame.named).toBeGreaterThan(0);
      const s = await snapshot(page);
      expect(s.lines).toBe(frame.named);
      // The head is at the angle the scroll calls for: the top clip's frame is (turn mod 1) of its length.
      const top = await page.evaluate((i) => {
        const v = document.querySelectorAll<HTMLVideoElement>('.reel-clip')[i];
        return { t: v.currentTime, d: v.duration };
      }, frame.top);
      expect(top.d).toBeGreaterThan(0);
      const want = Math.min(top.d - 0.004, (((frame.turn % 1) + 1) % 1) * top.d);
      expect(Math.abs(top.t - want)).toBeLessThan(0.03);
    });

    test('two clips are drawn at most, exactly two while a cut is wiping on', async ({ page }) => {
      await open(page);
      // Find where, in request 2, the wipe is half done.
      await goTo(page, stops[2]); // a cut is exactly half wiped on at its stop
      await expect.poll(async () => (await snapshot(page)).clipsShown, { timeout: 15_000 }).toBe(2);

      for (let i = 0; i <= 24; i++) {
        await goTo(page, stops[0] + ((stops[5] - stops[0]) * i) / 24);
        expect((await snapshot(page)).clipsShown, `step ${i}`).toBeLessThanOrEqual(2);
      }
    });

    test('scrolling back to the top takes every cut off again', async ({ page }) => {
      await open(page);
      await goTo(page, stops[5] + 0.01);
      await expect.poll(async () => (await snapshot(page)).lines, { timeout: 15_000 }).toBe(6);
      await goTo(page, 0);
      await expect.poll(async () => (await snapshot(page)).lines, { timeout: 15_000 }).toBe(0);
    });

    test('all twenty-five clips end up with a blob: source', async ({ page }) => {
      await open(page);
      await goTo(page, 0.1);
      await expect.poll(() => page.locator('.reel-clip').evaluateAll((vs) => vs.filter((v) => (v as HTMLVideoElement).src.startsWith('blob:')).length), { timeout: 40_000 }).toBe(25);
    });

    test('the page reloads promptly after sitting in the section (its clips must not hog the connections)', async ({ page }) => {
      await open(page);
      await goTo(page, 0.5);
      await page.waitForTimeout(5000);
      const t0 = Date.now();
      await page.reload({ timeout: 15_000, waitUntil: 'load' });
      expect(Date.now() - t0).toBeLessThan(15_000);
      await stage(page).waitFor({ state: 'attached', timeout: 15_000 });
    });

    test('scrolled to the end it clears for the finale, and the head keeps turning by itself', async ({ page }) => {
      await open(page);
      await goTo(page, rackLength(COUNT, MOTION) - 0.05);
      await expect(page.locator('.reel-stage')).toHaveAttribute('data-finale', '', { timeout: 15_000 });
      await expect.poll(() => page.locator('.reel-stage').evaluate((el) => (el as HTMLElement).style.getPropertyValue('--fin')), { timeout: 15_000 }).toBe('1');
      await expect(page.locator('.reel-finale__line')).toHaveText('Say hello to your token for success.');
      await expect(page.locator('.reel-finale__saved')).toHaveText('Saved');
      await expect.poll(() => page.locator('.reel-rack').evaluate((el) => getComputedStyle(el).opacity), { timeout: 5000 }).toBe('0');
      // No scrolling from here: the top clip's frame still changes.
      await expect.poll(() => page.locator('.reel-clip').nth(COUNT).evaluate((v: HTMLVideoElement) => v.src.startsWith('blob:') && v.duration > 0), { timeout: 30_000 }).toBe(true);
      const t1 = await page.locator('.reel-clip').nth(COUNT).evaluate((v: HTMLVideoElement) => v.currentTime);
      await page.waitForTimeout(1500);
      const t2 = await page.locator('.reel-clip').nth(COUNT).evaluate((v: HTMLVideoElement) => v.currentTime);
      expect(t2, 'the finale turns by itself').not.toBe(t1);
    });

    test('scrolling back out of the finale brings the rack back', async ({ page }) => {
      await open(page);
      await goTo(page, rackLength(COUNT, MOTION) - 0.05);
      await expect(page.locator('.reel-stage')).toHaveAttribute('data-finale', '', { timeout: 15_000 });
      await goTo(page, stops[COUNT - 1] - 0.3);
      await expect(page.locator('.reel-stage')).not.toHaveAttribute('data-finale', '', { timeout: 15_000 });
    });

    test('with reduced motion it is a still with the finale shown: not pinned, 24 lines, box risen, no cue, no pause button', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await open(page);
      await expect(page.locator('.reel')).toHaveAttribute('data-mode', 'still');
      expect(await page.evaluate(() => document.querySelector('.reel')!.getBoundingClientRect().height / innerHeight)).toBeLessThan(1.5);
      await expect.poll(async () => { const s = await snapshot(page); return { lines: s.lines, rise: s.rise }; }, { timeout: 6000 }).toEqual({ lines: 24, rise: 1 });
      expect((await snapshot(page)).newest).toContain('curly middle part');
      await expect(page.locator('.reel-stage')).toHaveAttribute('data-finale', '');
      expect(await page.locator('.reel-stage').evaluate((el) => (el as HTMLElement).style.getPropertyValue('--fin'))).toBe('1');
      await expect(page.locator('.reel-finale__line')).toHaveText('Say hello to your token for success.');
      await expect(page.locator('.reel-cue')).toHaveCount(0);
      await expect(page.locator('.reel-pause')).toHaveCount(0);
    });

    test('the dev-only hero lab can switch to the turntable: a shorter section, no finale', async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('shapeup.heroLab.v3', JSON.stringify({ motion: 'turntable' })));
      await open(page);
      await expect(page.locator('.reel')).toHaveAttribute('data-motion', 'turntable');
      const tall = await page.evaluate(() => document.querySelector('.reel')!.getBoundingClientRect().height / innerHeight);
      expect(tall).toBeCloseTo(1 + rackLength(COUNT, 'turntable'), 1);
      expect(tall).toBeLessThan(1 + rackLength(COUNT, MOTION));
      await goTo(page, rackLength(COUNT, 'turntable') - 0.02);
      await expect.poll(async () => (await snapshot(page)).lines, { timeout: 15_000 }).toBe(24);
      await page.waitForTimeout(500);
      await expect(page.locator('.reel-stage')).not.toHaveAttribute('data-finale', '');
    });

    test('just before the pin starts, the canvas sits right under the "try it yourself:" heading', async ({ page }) => {
      await open(page);
      await expect(page.locator('#how-it-works h2')).toHaveText('try it yourself:');
      await goTo(page, -0.3);
      const gap = await page.evaluate(() => document.querySelector('.reel-canvas')!.getBoundingClientRect().top - document.querySelector('#how-it-works h2')!.getBoundingClientRect().bottom);
      expect(gap).toBeGreaterThanOrEqual(0);
      expect(gap).toBeLessThanOrEqual(140);
    });

    test('the dev-only hero lab can dress it in another style', async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('shapeup.heroLab.v3', JSON.stringify({ demo: 'night', motion: 'whip' })));
      await open(page);
      await expect(page.locator('.reel')).toHaveAttribute('data-style', 'night');
    });
  });

  test.describe('desktop: steady (the lab\'s scroll-steady motion)', () => {
    const sStops = rackStops(COUNT, STEADY);
    const sEnd = rackLength(COUNT, STEADY);
    /** The clip on show, read in one go: its index, source, time and whether it is playing. */
    const onShow = (page: Page) => page.evaluate(() => {
      const clips = [...document.querySelectorAll<HTMLVideoElement>('.reel-clip')];
      const i = clips.findIndex((c) => !c.hasAttribute('data-off'));
      const v = clips[i];
      return { i, src: v.src, t: v.currentTime, d: v.duration, paused: v.paused };
    });

    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      // The page's own demo is the press one: the scroll demo is a lab choice.
      await page.addInitScript(([key]) => localStorage.setItem(key, JSON.stringify({ motion: 'scroll-steady' })), [LAB_KEY]);
    });

    test('is the lab\'s scroll-steady: data-motion steady, a section as tall as the steady rack, with one clip on show', async ({ page }) => {
      await open(page);
      await expect(page.locator('.reel')).toHaveAttribute('data-mode', 'scroll');
      await expect(page.locator('.reel')).toHaveAttribute('data-motion', 'steady');
      const tall = await page.evaluate(() => document.querySelector('.reel')!.getBoundingClientRect().height / innerHeight);
      expect(tall).toBeCloseTo(1 + sEnd, 1);
      expect((await snapshot(page)).drawn).toEqual([0]);
      await expect(page.locator('.reel-clip[data-pop]')).toHaveCount(0);
    });

    test('once the box is up the head turns by itself: the shown clip plays on while the scroll holds still', async ({ page }) => {
      await open(page);
      await goTo(page, RACK_INTRO + 0.05);
      await expect.poll(async () => (await snapshot(page)).rise, { timeout: 5000 }).toBeGreaterThan(0.99);
      // Wait until the clip on show has arrived (a blob: source with a duration), then watch it.
      await expect.poll(async () => { const c = await onShow(page); return c.src.startsWith('blob:') && c.d > 0; }, { timeout: 40_000 }).toBe(true);
      await expect.poll(async () => (await onShow(page)).paused, { timeout: 10_000 }).toBe(false);
      const a = await onShow(page);
      await page.waitForTimeout(400);
      const b = await onShow(page);
      await page.waitForTimeout(400);
      const c = await onShow(page);
      expect(a.i).toBe(0);
      for (const clip of [a, b, c]) expect(clip.paused).toBe(false);
      expect(b.t).not.toBe(a.t);
      expect(c.t).not.toBe(b.t);
      expect(b.i).toBe(a.i); // the scroll did not move
    });

    test('scrolling on changes the cut on show and the rack\'s newest label, forwards and back', async ({ page }) => {
      await open(page);
      for (const [stop, newest] of [[0, 'side part'], [2, 'silver'], [8, 'long straight']] as const) {
        await goTo(page, sStops[stop] + 0.02);
        await expect.poll(async () => (await snapshot(page)).lines, { timeout: 8000 }).toBe(stop + 1);
        await expect.poll(async () => (await snapshot(page)).drawn, { timeout: 15_000 }).toEqual([stop + 1]);
        expect((await snapshot(page)).newest).toContain(newest);
      }
      await goTo(page, sStops[1] + 0.02);
      await expect.poll(async () => (await snapshot(page)).drawn, { timeout: 15_000 }).toEqual([2]);
      expect((await snapshot(page)).newest).toContain('twists');
      await goTo(page, 0);
      await expect.poll(async () => (await snapshot(page)).drawn, { timeout: 15_000 }).toEqual([0]);
      expect((await snapshot(page)).lines).toBe(0);
    });

    test('scrolled to the end it shows the finale: the curly middle part, saved, with the hello line', async ({ page }) => {
      await open(page);
      await goTo(page, sEnd - 0.05);
      await expect(page.locator('.reel-stage')).toHaveAttribute('data-finale', '', { timeout: 15_000 });
      await expect.poll(() => page.locator('.reel-stage').evaluate((el) => (el as HTMLElement).style.getPropertyValue('--fin')), { timeout: 15_000 }).toBe('1');
      // The cut it ends on is the curly middle part (named last on the rack); the chip only says it is kept.
      await expect(page.locator('.reel-line').last()).toContainText('curly middle part');
      await expect(page.locator('.reel-finale__saved')).toHaveText('Saved');
      await expect(page.locator('.reel-finale__line')).toHaveText('Say hello to your token for success.');
      await expect.poll(async () => (await snapshot(page)).drawn, { timeout: 15_000 }).toEqual([COUNT]);
      expect((await snapshot(page)).newest).toContain('curly middle part');
      // Back out of it, the rack returns.
      await goTo(page, sStops[COUNT - 1] - 0.3);
      await expect(page.locator('.reel-stage')).not.toHaveAttribute('data-finale', '', { timeout: 15_000 });
    });

    test('at the end of the section it is sent: the blue bubble, "Delivered", and the celebration pops at the full stop; scrolling back removes it', async ({ page }) => {
      await open(page);
      // The finale is in 0.45 screens after the last cut (0.15 to settle, 0.3 to clear), 0.65 from the end.
      await goTo(page, sEnd - 0.55);
      await expect.poll(() => page.locator('.reel-stage').evaluate((el) => (el as HTMLElement).style.getPropertyValue('--fin')), { timeout: 15_000 }).toBe('1');
      await expect(page.locator('.reel-stage')).toHaveAttribute('data-sent', '');
      await expect.poll(() => page.locator('.reel-delivered').evaluate((el) => getComputedStyle(el).opacity), { timeout: 5000 }).toBe('1');
      // The pop's strokes (after the orbit's four comets) are out and resting round the full stop.
      const stroke = page.locator('.reel-finale__last .reel-accent path').nth(4);
      await expect.poll(() => stroke.evaluate((el) => getComputedStyle(el).opacity), { timeout: 5000 }).toBe('1');
      await goTo(page, sEnd - 0.01);
      await expect(page.locator('.reel-stage')).toHaveAttribute('data-sent', '');
      await expect.poll(() => page.locator('.reel-delivered').evaluate((el) => getComputedStyle(el).opacity), { timeout: 5000 }).toBe('1');
      expect(await page.locator('.reel-canvas').evaluate((el) => getComputedStyle(el, '::before').opacity)).toBe('1');
      // Back above the finale: not sent any more.
      await goTo(page, sStops[COUNT - 1] - 0.3);
      await expect(page.locator('.reel-stage')).not.toHaveAttribute('data-sent', '', { timeout: 15_000 });
    });

    test('the final cut is the long face1r clip: it is requested, and runs about 6 s a turn', async ({ page }) => {
      const asked: string[] = [];
      page.on('request', (req) => { const u = new URL(req.url()); if (u.pathname.startsWith('/landing_reel/')) asked.push(u.pathname); });
      await open(page);
      await goTo(page, sEnd - 0.05);
      await expect.poll(() => asked, { timeout: 40_000 }).toContain(`/landing_reel/${LAST_CLIP}.mp4`);
      // Its source is a blob: URL, so what is asked of the network is the proof of where it came from.
      await expect.poll(() => page.locator('.reel-clip').nth(COUNT).evaluate((v: HTMLVideoElement) => v.src.startsWith('blob:') && v.duration > 0), { timeout: 40_000 }).toBe(true);
      const duration = await page.locator('.reel-clip').nth(COUNT).evaluate((v: HTMLVideoElement) => v.duration);
      expect(duration).toBeGreaterThan(5.5);
      expect(duration).toBeLessThan(6.5);
      expect(Math.abs(duration - STEADY_FINALE_TURN)).toBeLessThan(0.5);
      // And no clip is read from the old folder.
      expect(asked.some((p) => p.startsWith('/landing_face1/'))).toBe(false);
    });

    test('every /landing_reel clip answers 200, all twenty-five of them', async ({ page }) => {
      const answers = new Map<string, number>();
      page.on('response', (res) => { const u = new URL(res.url()); if (/^\/landing_reel\/.+\.mp4$/.test(u.pathname)) answers.set(u.pathname, res.status()); });
      await open(page);
      await goTo(page, 0.1);
      await expect.poll(() => page.locator('.reel-clip').evaluateAll((vs) => vs.filter((v) => (v as HTMLVideoElement).src.startsWith('blob:')).length), { timeout: 60_000 }).toBe(25);
      expect(answers.size).toBe(25);
      for (const [path, status] of answers) expect(status, path).toBe(200);
    });

    test('with reduced motion the last clip is the one shown, as a still with the finale', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await open(page);
      await expect(page.locator('.reel')).toHaveAttribute('data-mode', 'still');
      await expect(page.locator('.reel')).toHaveAttribute('data-motion', 'steady');
      await expect.poll(async () => (await snapshot(page)).drawn, { timeout: 6000 }).toEqual([COUNT]);
      await expect(page.locator('.reel-finale__saved')).toHaveText('Saved');
    });
  });

  test.describe('phone: a clock scrolls the rack', () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.addInitScript(([key]) => localStorage.setItem(key, JSON.stringify({ motion: 'scroll-steady' })), [LAB_KEY]);
    });

    const centre = (page: Page) => stage(page).evaluate((el) => el.scrollIntoView({ block: 'center' }));
    // The page above can still grow while it loads (images), moving the stage off screen, where the clock stops: keep it centred while waiting.
    const lines = async (page: Page) => { await centre(page); return (await snapshot(page)).lines; };

    test('plays by itself, and pause freezes it until play', async ({ page }) => {
      await open(page);
      await expect(page.locator('.reel')).toHaveAttribute('data-mode', 'auto');
      await centre(page);
      await expect.poll(() => lines(page), { timeout: 12_000, intervals: [100] }).toBeGreaterThanOrEqual(2);

      await page.getByRole('button', { name: 'Pause the demo' }).click();
      await expect(page.getByRole('button', { name: 'Play the demo' })).toHaveAttribute('aria-pressed', 'true');
      await page.waitForTimeout(600); // the shown place settles on the frozen clock
      const frozen = await snapshot(page);
      await page.waitForTimeout(1500);
      const later = await snapshot(page);
      expect(later.lines).toBe(frozen.lines);
      expect(later.times[0]).toBe(frozen.times[0]);

      await page.getByRole('button', { name: 'Play the demo' }).click();
      await centre(page); // it only plays while on screen
      await expect.poll(async () => { const s = await snapshot(page); return s.lines !== frozen.lines || s.times[0] !== frozen.times[0]; }, { timeout: 8000 }).toBe(true);
    });

    test('is taller than wide, the box and rack stay inside the viewport, and the page does not scroll sideways', async ({ page }) => {
      await open(page);
      await expect(page.locator('.reel')).toHaveAttribute('data-mode', 'auto'); // hydrated
      await centre(page);
      await expect.poll(() => lines(page), { timeout: 20_000, intervals: [100] }).toBeGreaterThanOrEqual(4);
      const m = await page.evaluate(() => {
        const r = (el: Element) => { const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, w: b.width, h: b.height }; };
        return {
          stage: r(document.querySelector('.reel-stage')!),
          box: r(document.querySelector('.reel-box')!),
          rack: r(document.querySelector('.reel-rack')!),
          lines: [...document.querySelectorAll('.reel-line')].map(r),
          viewport: innerWidth,
          scroll: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
        };
      });
      expect(m.stage.h).toBeGreaterThan(m.stage.w);
      for (const [name, b] of [['stage', m.stage], ['box', m.box], ['rack', m.rack], ...m.lines.map((l, i) => [`line ${i}`, l] as const)] as const) {
        expect(b.left, `${name} left`).toBeGreaterThanOrEqual(-1);
        expect(b.right, `${name} right`).toBeLessThanOrEqual(m.viewport + 1);
      }
      expect(m.scroll).toBeLessThanOrEqual(m.viewport);
    });
  });
});
