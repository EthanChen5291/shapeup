import { expect, test } from '@playwright/test';

test('the trust strip is gone from the page\'s foot: no cards, and none of its three titles', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  // (The page is there: wait for something of its foot before saying what is not.)
  await expect(page.getByRole('button', { name: /Try It \(It's Free\)/ }).first()).toBeAttached({ timeout: 25_000 });
  await expect(page.locator('.trust-card')).toHaveCount(0);
  for (const title of ['Your photo stays private', 'AI trained on real cuts', 'Free to try']) {
    await expect(page.getByText(title, { exact: true }), title).toHaveCount(0);
  }
  await expect(page.getByText(/no risk/i)).toHaveCount(0);
});

test('the line over the mid-page button invites a glimpse of the possibilities', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const line = page.getByText('Get a glimpse of the limitless possibilities.', { exact: true });
  await line.scrollIntoViewIfNeeded();
  await expect(line).toBeVisible();
  await expect(page.getByText('Ready to see your next cut?')).toHaveCount(0);
  // It sits right over the button it introduces.
  const button = page.getByRole('button', { name: /Try It \(It's Free\)/ }).first();
  const [above, below] = [await line.boundingBox(), await button.boundingBox()];
  expect(above!.y + above!.height).toBeLessThanOrEqual(below!.y);
  expect(below!.y - (above!.y + above!.height)).toBeLessThan(80);
});

test('the big button has no "takes about 60 seconds" line under it', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('button', { name: /Try It \(It's Free\)/ }).first()).toBeAttached({ timeout: 25_000 });
  await expect(page.getByText(/60 seconds/i)).toHaveCount(0);
});

// While everything is free there is no pricing: the dark section under the wave is only the footer.
test('the "completely free" box and the "Pick your style" button are gone; the footer follows the wave', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const footer = page.getByRole('link', { name: '@tryshapeup' });
  await expect(footer).toBeAttached({ timeout: 25_000 });
  await expect(page.getByText(/completely free/i)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Pick your style/ })).toHaveCount(0);
  await expect(page.locator('#pricing')).toHaveCount(0);
  await footer.scrollIntoViewIfNeeded();
  const gap = await page.evaluate(() => {
    const wave = document.querySelector('img[src="/transition.webp"]')!.getBoundingClientRect();
    const link = [...document.querySelectorAll('a')].find((a) => a.textContent?.includes('@tryshapeup'))!.getBoundingClientRect();
    return link.top - wave.bottom;
  });
  expect(gap).toBeGreaterThanOrEqual(20);
  expect(gap).toBeLessThan(80);
});
