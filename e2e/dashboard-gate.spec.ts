import { expect, test } from '@playwright/test';

// The dashboard is for people who are signed in. A visitor who is not and asks for it is sent
// to the landing page (the middleware), where the sign-in card is; and the landing's own two
// ways to the dashboard (the nav's button, the closing "Try It") bring that card into view with
// the cursor in its email box. (The dashboard used to open for anyone and ask for a sign-in at
// "Scan now": its popup is no longer reachable signed out.)

test('signed out, /dashboard goes to the landing page, keeping the query', async ({ page }) => {
  await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('main.landing')).toBeVisible();
  await page.goto('/dashboard?ref=abc', { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(/\/\?ref=abc$/);
  // The server says so itself (a redirect, not a page that then sends the browser on).
  const answer = await page.request.get('/dashboard', { maxRedirects: 0 });
  expect(answer.status()).toBe(307);
  expect(new URL(answer.headers().location, 'http://localhost').pathname).toBe('/');
});

for (const [name, size] of [['a desktop', { width: 1440, height: 900 }], ['a phone', { width: 390, height: 780 }]] as const) {
  test(`on ${name}, the landing's ways to the dashboard bring the sign-in card into view and put the cursor in its email box`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize(size);
    await page.goto('/', { waitUntil: 'load' });
    const email = page.locator('.signup-card input[type="email"]').first();
    await expect(email).toBeVisible({ timeout: 25_000 });
    const focused = () => page.evaluate(() => document.activeElement === document.querySelector('.signup-card input[type="email"]'));
    const inView = () => email.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });

    // The nav's button (where the nav shows one).
    const nav = page.locator('nav').getByRole('button', { name: 'dashboard' });
    if (await nav.isVisible()) {
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await expect(async () => { await nav.click(); expect(await focused()).toBe(true); }).toPass({ timeout: 20_000 }); // (pressed until the page has woken up)
      expect(page.url()).toMatch(/\/$/);
    }

    // The closing "Try It", at the foot of the page: back up to the card.
    await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); window.scrollTo(0, document.documentElement.scrollHeight); });
    const tryIt = page.getByRole('button', { name: /Try It \(It's Free\)/ }).last();
    await tryIt.scrollIntoViewIfNeeded();
    await tryIt.click();
    await expect.poll(focused, { timeout: 10_000 }).toBe(true);
    await expect.poll(inView, { timeout: 10_000 }).toBe(true);
    expect(page.url()).toMatch(/\/$/);
  });
}
