import { expect, test } from '@playwright/test';

// Two things Safari showed (measured in Safari itself; these keep the cause from coming back):
// 1. With `overflow-x: clip` on .problem-band, an ancestor of the pinned story, Safari moved
//    everything pinned up and down by a pixel about twenty times a second while scrolling. The
//    page (main.landing) clips sideways, so the band does not have to.
// 2. Pulled past its end the page stretched on and sprang back, showing its paper colour under
//    the dark footer.
test('the story\'s band does not clip sideways (the page does), and nothing scrolls sideways', async ({ page }) => {
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.problem-band')).toBeAttached({ timeout: 25_000 });
    const clips = await page.evaluate(() => {
      const story = document.querySelector('.story__pin')!;
      const between: string[] = [];
      for (let up = story.parentElement; up && !up.matches('main.landing'); up = up.parentElement) if (getComputedStyle(up).overflowX !== 'visible') between.push(up.className);
      return { between, page: getComputedStyle(document.querySelector('main.landing')!).overflowX };
    });
    expect(clips.between, `${width}px: nothing between the pinned story and the page clips sideways`).toEqual([]);
    expect(clips.page).toBe('clip');
    // The lane is as wide as the window; down the whole page nothing can be scrolled sideways.
    const total = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < total; y += Math.round(height * 0.75)) {
      const sideways = await page.evaluate((to) => { window.scrollTo(0, to); window.scrollBy(60, 0); const x = window.scrollX; window.scrollTo(0, to); return Math.max(x, document.documentElement.scrollWidth - document.documentElement.clientWidth); }, y);
      expect(sideways, `${width}px wide, ${y}px down`).toBe(0);
    }
  }
});

test('the landing page does not stretch past its ends; other pages are left as they are', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('main.landing')).toBeAttached({ timeout: 25_000 });
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overscrollBehaviorY)).toBe('none');
  // (The contact page wears the landing's look, main.landing, and ends the same way.)
  await page.goto('/privacy', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('h1').first()).toBeVisible({ timeout: 25_000 });
  await expect(page.locator('main.landing')).toHaveCount(0);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overscrollBehaviorY)).toBe('auto');
});
