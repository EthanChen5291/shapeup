import { expect, test } from '@playwright/test';

test('the "Continue with Google" button is white, brighter than the cream card around it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const google = page.getByRole('button', { name: /Continue with Google/ }).first();
  await expect(google).toBeVisible();
  await expect(google).toHaveCSS('background-color', 'rgb(255, 255, 255)');
});
