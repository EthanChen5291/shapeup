import { expect, test } from '@playwright/test';

test('the "Continue with Google" button is white, brighter than the cream card around it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const google = page.getByRole('button', { name: /Continue with Google/ }).first();
  await expect(google).toBeVisible();
  await expect(google).toHaveCSS('background-color', 'rgb(255, 255, 255)');
});

test('the hero\'s sign-up card is not bold: its buttons are at 400, in the card\'s font', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const card = page.locator('.lp-signup');
  await expect(card.getByRole('button', { name: /Continue with Google/ })).toBeVisible({ timeout: 25_000 });
  for (const name of [/Continue with Google/, /Continue with Apple/, /Continue with email/]) {
    await expect(card.getByRole('button', { name })).toHaveCSS('font-weight', '400');
  }
  // The card's font is Hanken Grotesk: its buttons, the email box and the note under them.
  for (const part of [card.getByRole('button', { name: /Continue with Google/ }), card.locator('input').first(), card.locator('.signup-legal-note')]) {
    expect(await part.evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/^"?Hanken Grotesk/);
  }
  // The font is really there, not a fallback standing in for it.
  expect(await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('16px "Hanken Grotesk"'); })).toBe(true);
});

test('in development a font picked for the sign-up card is the font of all of it (buttons, the email box), and still not bold', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => window.localStorage.setItem('shapeup.heroLab.v3', JSON.stringify({ signupFont: 'geist' })));
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const card = page.locator('.lp-signup');
  const google = card.getByRole('button', { name: /Continue with Google/ });
  await expect.poll(() => google.evaluate((el) => getComputedStyle(el).fontFamily), { timeout: 25_000 }).toMatch(/^Geist/);
  expect(await card.locator('input').first().evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/^Geist/);
  await expect(google).toHaveCSS('font-weight', '400');
  // (There is no switch for it on the page: the pick is a stored one.)
  // (The only switches up are the two for the lane's signs, which are still being chosen.)
  await expect(page.locator('.lab-switch:not([aria-label^="Sign"])')).toHaveCount(0);
});
