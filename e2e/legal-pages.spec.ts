import { test, expect, type Page } from '@playwright/test';

// The footer's pages (Privacy, Terms, Biometric notice, Delete my data) in the landing's look:
// light whatever the stored theme (even with the app's dark palette on), the title in Geist, one readable column, nothing wider than
// the window, and the same five links at the foot of each to go from one to the next.

const PAGES = [
  { path: '/privacy', title: 'Privacy Policy', link: 'Privacy' },
  { path: '/terms', title: 'Terms of Service', link: 'Terms' },
  { path: '/biometric-notice', title: 'Biometric Data Notice And Consent', link: 'Biometric notice' },
  { path: '/delete-my-data', title: 'Delete My Data', link: 'Delete my data' },
];

async function open(page: Page, path: string) {
  // A returning visitor who uses the app dark: these pages stay light all the same.
  await page.addInitScript(() => localStorage.setItem('shapeup_settings', JSON.stringify({ theme: 'dark' })));
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('h1.legal-title')).toBeVisible({ timeout: 25_000 });
}

for (const { path, title, link } of PAGES) {
  test(`${path}: light, in the landing's type, one column, and its own link marked at the foot`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, path);
    await expect(page.locator('h1')).toHaveText(title);
    await expect(page.locator('html')).not.toHaveClass(/dark/); // a light-only route (lib/theme), and its own inks are light too:
    const seen = await page.evaluate(() => {
      const css = (sel: string) => getComputedStyle(document.querySelector(sel)!);
      const lum = (rgb: string) => { const [r, g, b] = rgb.match(/[\d.]+/g)!.map(Number); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
      return {
        titleFont: css('.legal-title').fontFamily, titleStyle: css('.legal-title').fontStyle, titleWeight: css('.legal-title').fontWeight,
        proseFont: css('.legal-prose').fontFamily, proseSize: css('.legal-prose').fontSize,
        paper: lum(css('.legal-page').backgroundColor), ink: lum(css('.legal-prose').color),
        column: document.querySelector('.legal-prose')!.getBoundingClientRect().width,
        sideways: document.documentElement.scrollWidth - innerWidth,
      };
    });
    expect(seen.titleFont).toMatch(/Geist/i);
    expect(seen.titleStyle).toBe('normal');
    expect(Number(seen.titleWeight)).toBeGreaterThanOrEqual(700);
    expect(seen.proseFont).toMatch(/Montserrat/i);
    expect(seen.proseSize).toBe('16px');
    expect(seen.paper).toBeGreaterThan(0.8); // light paper,
    expect(seen.ink).toBeLessThan(0.35); // dark words
    expect(seen.column).toBeLessThanOrEqual(700);
    expect(seen.column).toBeGreaterThan(560);
    expect(seen.sideways).toBeLessThanOrEqual(0);
    await expect(page.locator('.legal-date')).toContainText(/^Last updated [A-Z][a-z]+ \d{1,2}, 20\d\d$/);
    const foot = page.getByRole('navigation', { name: 'Legal' });
    await expect(foot.getByRole('link')).toHaveText(['Privacy', 'Terms', 'Biometric notice', 'Delete my data', 'Contact']);
    await expect(foot.locator('[aria-current="page"]')).toHaveText(link);
  });
}

test('on a phone the text fits the window, nothing scrolls sideways, and the links at the foot are big enough to tap', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const { path } of PAGES) {
    await open(page, path);
    const seen = await page.evaluate(() => ({
      sideways: document.documentElement.scrollWidth - innerWidth,
      column: document.querySelector('.legal-prose')!.getBoundingClientRect().width,
      taps: [...document.querySelectorAll('.legal-foot__links a, .legal-nav a')].map((a) => a.getBoundingClientRect().height),
    }));
    expect(seen.sideways, path).toBeLessThanOrEqual(0);
    expect(seen.column, path).toBeLessThanOrEqual(390);
    expect(seen.column, path).toBeGreaterThan(320);
    for (const tall of seen.taps) expect(tall, path).toBeGreaterThanOrEqual(36);
  }
});

test('the links at the foot go from one page to the next, and the brand goes home', async ({ page }) => {
  await open(page, '/privacy');
  await page.getByRole('navigation', { name: 'Legal' }).getByRole('link', { name: 'Terms' }).click();
  await expect(page).toHaveURL(/\/terms$/);
  await expect(page.locator('h1')).toHaveText('Terms of Service');
  await page.getByRole('navigation', { name: 'Legal' }).getByRole('link', { name: 'Delete my data' }).click();
  await expect(page).toHaveURL(/\/delete-my-data$/);
  await expect(page.getByLabel('Type DELETE to confirm')).toBeVisible();
  // Signed out, the button cannot be pressed (nothing is submitted here).
  await expect(page.getByRole('button', { name: 'Delete my account and data' })).toBeDisabled();
  await page.getByRole('link', { name: 'ShapeUp home' }).click();
  await expect(page).toHaveURL(/\/$/);
});

test('signed out, the delete box has the sign-in card in it: light buttons whatever the theme, inside the box, and the page does not jump to it', async ({ page }) => {
  await open(page, '/delete-my-data');
  const box = page.locator('.legal-delete');
  const google = box.getByRole('button', { name: /Continue with Google/ });
  await expect(google).toBeVisible({ timeout: 25_000 });
  await expect(box.getByText('Sign in first so ShapeUp can identify which account to delete.')).toBeVisible();
  await expect(box.getByPlaceholder(/email/i)).toBeVisible();
  // The card has no paper, edge or shadow of its own in the box, and its buttons are the light ones.
  const card = box.locator('.signup-card');
  expect(await card.evaluate((el) => { const s = getComputedStyle(el); return [s.backgroundColor, s.borderTopWidth, s.boxShadow, s.paddingTop]; })).toEqual(['rgba(0, 0, 0, 0)', '0px', 'none', '0px']);
  await expect(google).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  // It is inside the box, no wider than it.
  const [outer, inner] = await Promise.all([box.boundingBox(), card.boundingBox()]);
  expect(inner!.x).toBeGreaterThanOrEqual(outer!.x);
  expect(inner!.x + inner!.width).toBeLessThanOrEqual(outer!.x + outer!.width + 0.5);
  // Its email box did not take the focus, so the page is still at its top.
  expect(await page.evaluate(() => [scrollY, document.activeElement?.tagName])).toEqual([0, 'BODY']);
  // The rest of the box is as it was: the field is there and the button cannot be pressed.
  await expect(page.getByLabel('Type DELETE to confirm')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delete my account and data' })).toBeDisabled();
});
