import { expect, test, type Page } from '@playwright/test';

// What a stress test of the landing page found, kept from coming back: the header's "how it
// works" lands on its section although the story above it gives its scroll back on the way; a
// phone does not draw the laptop hero first and then jump; a reload below a played-out story
// stays where it was; a window that crosses the phone breakpoint is not thrown to the top; and
// the hero's video stops when it is scrolled away.

const ready = (page: Page) => expect(page.locator('.story')).toHaveAttribute('data-ready', 'true', { timeout: 20_000 });
const played = async (page: Page) => {
  await expect(async () => {
    await page.evaluate(() => window.scrollBy(0, innerHeight * 0.5));
    expect(await page.locator('.story').getAttribute('data-mode')).toBe('settled');
  }).toPass({ timeout: 40_000, intervals: [80] });
};

test('the header\'s "how it works", from a fresh page, lands with the section a tenth of the window down and stays there', async ({ page }) => {
  await page.setViewportSize({ width: 1512, height: 893 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await ready(page);
  await expect(page.locator('.story')).toHaveAttribute('data-mode', 'scroll');
  await page.getByRole('button', { name: 'how it works' }).click();
  const top = () => page.evaluate(() => document.getElementById('how-it-works')!.getBoundingClientRect().top);
  await expect.poll(top, { timeout: 8000 }).toBeCloseTo(89.3, 0);
  await page.waitForTimeout(700);
  expect(Math.abs((await top()) - 89.3)).toBeLessThanOrEqual(2);
  await expect(page.locator('.story')).toHaveAttribute('data-mode', 'settled');
});

for (const [name, width, height] of [['a phone', 390, 844], ['a tablet', 768, 1024]] as const) {
  test(`on ${name} the page does not jump as it loads: the hero is laid out for the window before any script runs`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => {
      const w = window as unknown as { __cls: number };
      w.__cls = 0;
      new PerformanceObserver((list) => { for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
    });
    // Held back, the page's scripts change nothing: the server's HTML is already the phone layout.
    await page.route(/\/_next\/static\/chunks\//, (route) => route.abort());
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const early = await page.evaluate(() => ({
      columns: getComputedStyle(document.querySelector('.lp-hero')!).gridTemplateColumns.split(' ').length,
      art: document.querySelector('.lp-hero-art')!.getBoundingClientRect().height,
      link: getComputedStyle(document.querySelector('.lp-nav-desk')!).display,
      over: document.documentElement.scrollWidth - innerWidth,
    }));
    expect(early.columns).toBe(1);
    expect(early.art).toBeLessThan(500);
    expect(early.link).toBe('none');
    expect(early.over).toBeLessThanOrEqual(0);
    await page.unroute(/\/_next\/static\/chunks\//);
    await page.reload({ waitUntil: 'load' });
    await ready(page);
    await page.waitForTimeout(2500);
    expect(await page.evaluate(() => (window as unknown as { __cls: number }).__cls)).toBeLessThan(0.1);
  });
}

test('a reload below a story already played out stays there: the story comes back played out, the scroll and the demo where they were', async ({ page }) => {
  await page.setViewportSize({ width: 1512, height: 893 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await ready(page);
  await played(page);
  await page.locator('.reel').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(300);
  const before = await page.evaluate(() => ({ y: Math.round(scrollY), demo: Math.round(document.querySelector('.reel')!.getBoundingClientRect().top) }));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await ready(page);
  await expect(page.locator('.story')).toHaveAttribute('data-mode', 'settled');
  await page.waitForTimeout(600);
  const after = await page.evaluate(() => ({ y: Math.round(scrollY), demo: Math.round(document.querySelector('.reel')!.getBoundingClientRect().top) }));
  expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(4);
  expect(Math.abs(after.demo - before.demo)).toBeLessThanOrEqual(6);
  // Back at the top and reloaded, it plays again.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(200);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await ready(page);
  await expect(page.locator('.story')).toHaveAttribute('data-mode', 'scroll');
});

test('a window that crosses the phone breakpoint part-way down keeps its place, both ways', async ({ page }) => {
  await page.setViewportSize({ width: 1512, height: 893 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await ready(page);
  await page.evaluate(() => window.scrollTo(0, 4600));
  await page.waitForTimeout(300);
  const share = () => page.evaluate(() => {
    const body = document.body, doc = document.documentElement;
    const inBody = body.scrollTop > 0;
    return (inBody ? body.scrollTop : scrollY) / (inBody ? body.scrollHeight - body.clientHeight : doc.scrollHeight - innerHeight);
  });
  const was = await share();
  expect(was).toBeGreaterThan(0.2);
  await page.setViewportSize({ width: 700, height: 893 });
  await expect.poll(share, { timeout: 5000 }).toBeGreaterThan(was - 0.08);
  expect(await share()).toBeLessThan(was + 0.08);
  await page.setViewportSize({ width: 1100, height: 893 });
  await expect.poll(share, { timeout: 5000 }).toBeGreaterThan(was - 0.1);
});

test('the hero\'s video stops once it is scrolled out of the window, and plays again back at the top', async ({ page }) => {
  await page.setViewportSize({ width: 1512, height: 893 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await ready(page);
  const paused = () => page.locator('.hero-turntable video').evaluate((v: HTMLVideoElement) => v.paused);
  await expect.poll(paused, { timeout: 15_000 }).toBe(false);
  await page.evaluate(() => window.scrollTo(0, 2600));
  await expect.poll(paused, { timeout: 5000 }).toBe(true);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(paused, { timeout: 5000 }).toBe(false);
});
