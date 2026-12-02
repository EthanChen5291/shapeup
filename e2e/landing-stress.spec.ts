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

test('on a phone the sky is a picture across the whole band, held to the window, and both wavy edges are tall enough to be waves', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await ready(page);
  const band = await page.evaluate(() => {
    const el = document.querySelector('.problem-band')!;
    const sky = el.querySelector('.problem-band__sky')!, layer = sky.firstElementChild!;
    const box = el.getBoundingClientRect(), hold = sky.getBoundingClientRect(), fixed = layer.getBoundingClientRect();
    return {
      // Not background-attachment: fixed (iPhones do not do it: the picture went flat and patchy).
      attachment: getComputedStyle(el).backgroundAttachment, own: getComputedStyle(el).backgroundImage,
      position: getComputedStyle(layer).position, picture: getComputedStyle(layer).backgroundImage, clip: getComputedStyle(sky).clipPath,
      holdCovers: Math.abs(hold.top - box.top) <= 1 && Math.abs(hold.height - box.height) <= 1 && Math.abs(hold.width - box.width) <= 1,
      layer: { top: fixed.top, width: fixed.width, height: fixed.height, vw: innerWidth, vh: innerHeight },
      waves: [...document.querySelectorAll('.wave-cut')].map((w) => w.getBoundingClientRect().height),
      sideways: document.documentElement.scrollWidth - innerWidth,
    };
  });
  expect(band.attachment).not.toContain('fixed');
  expect(band.own).toBe('none');
  expect(band.position).toBe('fixed');
  expect(band.picture).toContain('/landing_grounds/sky.webp');
  expect(band.clip).toContain('inset');
  expect(band.holdCovers).toBe(true);
  expect(band.layer.top).toBe(0);
  expect(band.layer.width).toBeGreaterThanOrEqual(band.layer.vw);
  expect(band.layer.height).toBeGreaterThanOrEqual(band.layer.vh);
  expect(band.waves).toHaveLength(2);
  for (const tall of band.waves) expect(tall).toBeGreaterThanOrEqual(100);
  expect(band.sideways).toBeLessThanOrEqual(0);
  // The picture loads.
  expect(await page.evaluate(async () => { const p = new Image(); p.src = '/landing_grounds/sky.webp'; await p.decode(); return p.naturalWidth; })).toBeGreaterThan(500);
});

test.describe('on a phone', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 390, height: 844 }); });

  /** Send one request, keep it, and wait for the demo's last words. */
  const finale = async (page: Page) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await ready(page);
    await page.locator('.reel-stage').evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.locator('button.reel-send:not(.reel-keep)').click();
    await page.locator('button.reel-keep').click();
    await expect(page.locator('.reel-stage')).toHaveAttribute('data-sent', '', { timeout: 8000 });
    await expect.poll(() => page.locator('.reel-again').evaluate((el) => getComputedStyle(el).opacity), { timeout: 8000 }).toBe('1');
    await page.waitForTimeout(600);
    return page.evaluate(() => {
      const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      const bubble = box('.reel-canvas'), saved = box('.reel-finale__saved'), again = box('.reel-again'), line = box('.reel-finale__line');
      return { bubble: [bubble.left, bubble.right], row: [saved.left, again.right], line: [line.left, line.right], align: getComputedStyle(document.querySelector('.reel-finale__line')!).textAlign };
    });
  };

  test('the line over the mid-page button is not shown (the button is enough), though a laptop has it', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await ready(page);
    await expect(page.getByText('Explore your limitless possibilities.')).toBeHidden();
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(page.getByText('Explore your limitless possibilities.')).toBeVisible();
  });

  test('the demo\'s last words stand centred under the sent bubble', async ({ page }) => {
    const seen = await finale(page);
    const middle = (seen.bubble[0] + seen.bubble[1]) / 2;
    expect(Math.abs((seen.row[0] + seen.row[1]) / 2 - middle)).toBeLessThanOrEqual(2);
    expect(Math.abs((seen.line[0] + seen.line[1]) / 2 - middle)).toBeLessThanOrEqual(2);
    expect(seen.align).toBe('center');
  });

  test('the mid-page button lights up, as if hovered, when it comes to the middle of the screen (a phone cannot hover), not at the screen\'s edge, and once lit it stays lit', async ({ browser, baseURL }) => {
    // A touch phone: the browser then answers (hover: none), which is what the button asks.
    const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    expect(await page.evaluate(() => matchMedia('(hover: none)').matches)).toBe(true);
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await ready(page);
    const button = page.locator('.trace-cta').first();
    // (Getting down to it plays the story out, which gives its scroll back: so each place is
    // asked for until the button is there.)
    const put = async (block: ScrollLogicalPosition, lit: boolean) => {
      await expect(async () => {
        await button.evaluate((el, b) => el.scrollIntoView({ block: b }), block);
        await page.waitForTimeout(250);
        expect(await button.evaluate((el) => el.hasAttribute('data-lit'))).toBe(lit);
      }).toPass({ timeout: 10_000 });
    };
    await put('end', false);
    await put('center', true);
    const at = await button.evaluate((el) => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, vh: innerHeight }; });
    expect(at.top).toBeGreaterThan(at.vh * 0.15);
    expect(at.bottom).toBeLessThan(at.vh * 0.85);
    // Lit all the way, it stays lit wherever the page is scrolled after: back to the top, and
    // down to it again at the screen's edge.
    await page.waitForTimeout(700);
    await page.evaluate(() => { document.body.scrollTop = 0; window.scrollTo(0, 0); });
    await page.waitForTimeout(600);
    expect(await button.evaluate((el) => el.hasAttribute('data-lit'))).toBe(true);
    await button.evaluate((el) => el.scrollIntoView({ block: 'end' }));
    await page.waitForTimeout(600);
    expect(await button.evaluate((el) => el.hasAttribute('data-lit'))).toBe(true);
    // (On a phone it does not grow: it is lit, not pointed at.)
    expect(await button.evaluate((el) => getComputedStyle(el).transform)).toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
    await context.close();
  });

  test('with a mouse the same button waits for the pointer', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await ready(page);
    const button = page.locator('.trace-cta').first();
    await button.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(600);
    await expect(button).not.toHaveAttribute('data-lit', /.*/);
    await button.hover();
    await expect(button).toHaveAttribute('data-lit', '');
    // Under the pointer it grows a little, smoothly: part of the way there soon after, 1.08 in the end, never past it.
    const scale = () => button.evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).a);
    const sizes: number[] = [];
    for (let i = 0; i < 12; i++) { sizes.push(await scale()); await page.waitForTimeout(40); }
    await expect.poll(scale, { timeout: 3000 }).toBeCloseTo(1.08, 2);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(1.081); // no bounce past its size
    for (let i = 1; i < sizes.length; i++) expect(sizes[i]).toBeGreaterThanOrEqual(sizes[i - 1] - 0.001);
    await page.mouse.move(5, 5);
    await expect.poll(scale, { timeout: 3000 }).toBeCloseTo(1, 2);
  });
});

test('the wave into the dark foot has no seam: its dark fades out over the dark section, which runs up under it', async ({ page }) => {
  for (const [width, height] of [[1512, 893], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await ready(page);
    const seen = await page.evaluate(() => {
      const wave = document.querySelector('.foot-wave') as HTMLElement, dark = document.querySelector('.foot-dark') as HTMLElement;
      const w = wave.getBoundingClientRect(), d = dark.getBoundingClientRect(), style = getComputedStyle(wave);
      return { mask: style.maskImage || style.webkitMaskImage, under: w.bottom - d.top, tall: w.height, room: parseFloat(getComputedStyle(dark).paddingTop), over: getComputedStyle(wave).zIndex, sideways: document.documentElement.scrollWidth - innerWidth };
    });
    expect(seen.mask).toContain('linear-gradient');
    // The dark section starts a quarter of the wave's height above the wave's foot (40 of its 160 rows) ...
    expect(seen.under / seen.tall).toBeGreaterThan(0.22);
    expect(seen.under / seen.tall).toBeLessThan(0.28);
    // ... and has that much more room at its top, so what is in it has not moved up.
    expect(Math.abs(seen.room - seen.under)).toBeLessThanOrEqual(1);
    expect(seen.over).toBe('1');
    expect(seen.sideways).toBeLessThanOrEqual(0);
  }
});

// The paper behind the light section (the hero and all under it) is a 1536x1024 picture with a
// faint mottling. Stretched to cover the whole section (many windows tall, the pinned story in
// it) it was drawn about nine times its size, and the mottling showed as grey smudges behind
// the hero. It is drawn at the section's width and repeated instead.
for (const [name, width, height] of [['a laptop', 1440, 820], ['a phone', 390, 844]] as const) {
  test(`on ${name} the paper behind the hero is drawn near its own size, not blown up to the section's height`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const paper = page.locator('.lp-paper');
    await expect(paper).toBeAttached({ timeout: 25_000 });
    const seen = await paper.evaluate((el) => {
      const style = getComputedStyle(el), box = el.getBoundingClientRect();
      return { size: style.backgroundSize, image: style.backgroundImage, wide: box.width, tall: box.height };
    });
    expect(seen.image).toContain('offwhitebg.webp');
    expect(seen.size).not.toBe('cover');
    expect(seen.size).toMatch(/^max\(100%, 1100px\)( auto)?$/); // (browsers differ on writing the `auto` out)
    // How much the picture is enlarged: by its width alone, whatever the section's height.
    const drawn = Math.max(seen.wide, 1100);
    expect(drawn / 1536).toBeLessThan(1.5);
    // (Covering the section would have needed this much, which is what made the smudges.)
    expect(seen.tall / 1024).toBeGreaterThan(4);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}
