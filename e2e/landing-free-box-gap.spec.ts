import { expect, test } from '@playwright/test';

test('the "completely free" box stands clear of the wavy edge above it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const box = page.locator('.free-box');
  await box.scrollIntoViewIfNeeded();
  // Read from the layout, not the box's place on screen: the box slides up into place as it is revealed.
  const room = await page.evaluate(() => {
    const pricing = document.querySelector('#pricing')!;
    const wave = document.querySelector('img[src="/transition.webp"]')!.getBoundingClientRect();
    return { under: Math.round(pricing.getBoundingClientRect().top - wave.bottom), top: getComputedStyle(pricing).paddingTop, first: pricing.querySelector('.free-box') !== null };
  });
  expect(room).toEqual({ under: 0, top: '64px', first: true });
});
