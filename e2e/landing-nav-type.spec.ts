import { expect, test } from '@playwright/test';

test('the top bar links and the dashboard button share Geist', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const nav = page.locator('main.landing nav').first();
  const type = (name: string, role: 'button' | 'link') =>
    nav.getByRole(role, { name, exact: true }).evaluate((el) => {
      const s = getComputedStyle(el);
      return { family: s.fontFamily, size: s.fontSize };
    });

  const howItWorks = await type('how it works', 'button');
  const contact = await type('contact us', 'link');
  const dashboard = await type('dashboard', 'button');

  expect(howItWorks.family).toMatch(/geist/i);
  expect(contact.family).toBe(howItWorks.family);
  expect(dashboard.family).toBe(howItWorks.family);
  expect(dashboard.size).toBe('15px');
});
