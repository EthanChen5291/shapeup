import { expect, test } from '@playwright/test';

// The clips carry a faint curved line in each corner (the edge of the card they were rendered
// on). It is blurred away by a film over the window that is there only at the four corners; the
// window itself keeps its own hard edge against the white sheet.
test('the video window blurs its four corners (hiding the clips\' corner line) and keeps its own edge', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const video = page.locator('.reel-window').first();
  // (The dev server compiles the page on first load, which can take a while.)
  await expect(video).toBeAttached({ timeout: 25_000 });
  const seen = await video.evaluate((el) => {
    const film = getComputedStyle(el, '::after');
    const own = getComputedStyle(el);
    return { blur: film.backdropFilter, mask: film.maskImage, events: film.pointerEvents, ownMask: own.maskImage, ownRadius: parseFloat(own.borderTopLeftRadius) };
  });
  expect(Number(seen.blur.match(/^blur\(([\d.]+)px\)$/)![1])).toBeGreaterThan(8);
  // One round patch per corner, solid at the corner and clear well before the middle.
  expect(seen.mask.match(/radial-gradient\(/g)).toHaveLength(4);
  for (const corner of ['0px 0px', '100% 0px', '0px 100%', '100% 100%']) expect(seen.mask).toContain(`circle at ${corner}`);
  expect(seen.mask).toMatch(/rgba\(0, 0, 0, 0\) [\d.]+px\)/);
  expect(seen.events).toBe('none');
  expect(seen.ownMask).toBe('none');
  expect(seen.ownRadius).toBeGreaterThan(10);
});
