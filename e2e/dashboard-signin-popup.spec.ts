import { expect, test } from '@playwright/test';

// The dashboard's sign-in popup (signed out: "Scan now" asks you to sign in first): a plain heading over the card.
test('the sign-in popup: "Start exploring." in Geist, light on the dark wash, no "sign in to continue" over it, and the card no wider than 540px', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/dashboard', { waitUntil: 'load' });
  const heading = page.getByRole('heading', { name: 'Start exploring.' });
  // (Pressed until it opens: a press before the page has woken up does nothing.)
  await expect(async () => {
    await page.getByRole('button', { name: /Scan now/ }).first().click();
    await expect(heading).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.getByText(/sign in to continue/i)).toHaveCount(0);
  await expect(heading).toHaveCSS('color', 'rgb(255, 248, 234)');
  expect(await heading.evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/Geist/);
  const google = page.getByRole('button', { name: /Continue with Google/ }).last();
  await expect(google).toBeVisible();
  const card = await google.evaluate((el) => { let c: HTMLElement | null = el as HTMLElement; while (c && getComputedStyle(c).maxWidth === 'none') c = c.parentElement; return c ? c.getBoundingClientRect().width : 0; });
  expect(card).toBeGreaterThan(300);
  expect(card).toBeLessThanOrEqual(540);
  // The dashboard is dark: the Google and Apple buttons have no outline and a fill lighter than the card,
  // and the tomato button's words are white, with a quiet hover (no scale, a hair of lift).
  for (const name of [/Continue with Google/, /Continue with Apple/]) {
    const b = page.getByRole('button', { name }).last();
    await expect(b).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
    await expect(b).toHaveCSS('background-color', 'rgb(59, 59, 64)');
  }
  await page.getByPlaceholder(/email/i).last().fill('someone@example.com');
  const go = page.locator('.signup-card button[type="submit"]').last();
  await expect(go).toHaveCSS('color', 'rgb(255, 255, 255)');
  const pw = page.getByPlaceholder(/password/i);
  if (await pw.count()) await pw.last().fill('not-a-real-password');
  await go.hover();
  await expect.poll(() => go.evaluate((el) => getComputedStyle(el).transform)).toMatch(/^(none|matrix\(1, 0, 0, 1, 0, -1\))$/);
});
