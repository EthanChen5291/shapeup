import { expect, test, type Page } from '@playwright/test';

const lum = (rgb: number[]) => {
  const f = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
};
const ratio = (a: number[], b: number[]) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const parse = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);

async function open(page: Page, w: number, h: number) {
  await page.addInitScript(() => localStorage.setItem('shapeup_settings', JSON.stringify({ theme: 'dark' })));
  await page.setViewportSize({ width: w, height: h });
  await page.goto('/contact', { waitUntil: 'domcontentloaded' });
  await page.locator('main.landing h1').waitFor();
}

for (const [w, h] of [[1440, 900], [390, 844]]) {
  test.describe(`contact page ${w}x${h}`, () => {
    test('is light, gradient-free, in Geist, accessible and fits', async ({ page }) => {
      await open(page, w, h);
      expect(await page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(false);

      const bg = await page.locator('main.landing').evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(parse(bg).every((c) => c > 200)).toBe(true);

      const gradients = await page.locator('main.landing').evaluate((el) =>
        [getComputedStyle(el).backgroundImage, getComputedStyle(el, '::before').backgroundImage, getComputedStyle(el, '::after').backgroundImage].join('|'));
      expect(gradients).not.toMatch(/107,\s*153,\s*191|90,\s*123,\s*160/);
      // no radial gradient with a blue dominant colour anywhere
      const blue = await page.evaluate(() => [...document.querySelectorAll('*')].some((el) => {
        const g = getComputedStyle(el).backgroundImage;
        return /radial-gradient/.test(g) && /rgba?\(\s*\d+,\s*\d+,\s*(1[5-9]\d|2\d\d)/.test(g) && /rgba?\(\s*(\d{1,2}|1[0-2]\d),/.test(g);
      }));
      expect(blue).toBe(false);

      const h1 = await page.locator('h1').evaluate((el) => getComputedStyle(el).fontFamily);
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      const landingH1 = await page.locator('main.landing h1').first().evaluate((el) => getComputedStyle(el).fontFamily);
      expect(h1).toBe(landingH1);
      await open(page, w, h);

      // contrast of a form label on the card
      const { fg, card } = await page.locator('.contact-label').first().evaluate((el) => ({
        fg: getComputedStyle(el).color,
        card: getComputedStyle(el.closest('.contact-card') as Element).backgroundColor,
      }));
      expect(ratio(parse(fg), parse(card))).toBeGreaterThanOrEqual(4.5);
      const muted = await page.locator('.contact-eyebrow').first().evaluate((el) => getComputedStyle(el).color);
      expect(ratio(parse(muted), parse(card))).toBeGreaterThanOrEqual(4.5);

      // targets
      for (const r of await page.getByRole('radio').all()) expect((await r.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      for (const l of ['.contact-input', '.contact-submit']) {
        for (const e of await page.locator(l).all()) expect((await e.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }

      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  });
}

test('single column on a phone, two on desktop', async ({ page }) => {
  await open(page, 390, 844);
  const form = await page.locator('.contact-card').first().boundingBox();
  const aside = await page.locator('.contact-aside').boundingBox();
  expect(aside!.y).toBeGreaterThan(form!.y + form!.height - 1);
  await open(page, 1440, 900);
  const f2 = await page.locator('.contact-card').first().boundingBox();
  const a2 = await page.locator('.contact-aside').boundingBox();
  expect(a2!.x).toBeGreaterThan(f2!.x + f2!.width - 1);
});
