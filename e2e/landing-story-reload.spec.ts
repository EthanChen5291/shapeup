import { expect, test } from '@playwright/test';

// Reloading the page with the problem story on screen (after it had been played out and the
// page scrolled back up to it): the server sends the story in its pinned layout, hidden until the
// script has read where the scroll is, so the still (no-scroll) layout never shows, and the
// browser restores the scroll against a page of the right height.

test.describe('problem story across a reload', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1512, height: 893 }); });

  test('scrolled to the end, back up and reloaded: never the still layout, never shown before it is ready, the scroll kept', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const story = page.locator('.story');
    await expect(story).toHaveAttribute('data-ready', 'true', { timeout: 20_000 });
    await expect(async () => {
      await page.evaluate(() => window.scrollBy(0, innerHeight * 0.5));
      expect(await story.getAttribute('data-mode')).toBe('settled');
    }).toPass({ timeout: 40_000, intervals: [80] });
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const y = await page.evaluate(() => { const at = Math.round(document.querySelector('.story')!.getBoundingClientRect().top + scrollY + 300); scrollTo(0, at); return at; });
    await page.waitForTimeout(300);

    // Watch the story from the first moment of the new page.
    await page.addInitScript(() => {
      const seen: { mode: string | null; ready: boolean; shown: boolean }[] = [];
      (window as unknown as { __story: typeof seen }).__story = seen;
      const look = () => {
        const box = document.querySelector('.story');
        const pin = box?.querySelector('.story__pin');
        if (box && pin) seen.push({ mode: box.getAttribute('data-mode'), ready: box.hasAttribute('data-ready'), shown: getComputedStyle(pin).visibility === 'visible' });
        if (seen.length < 4000) requestAnimationFrame(look);
      };
      new MutationObserver(() => look()).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-mode', 'data-ready'] });
      requestAnimationFrame(look);
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(story).toHaveAttribute('data-ready', 'true', { timeout: 20_000 });
    await page.waitForTimeout(500);
    const seen = await page.evaluate(() => (window as unknown as { __story: { mode: string | null; ready: boolean; shown: boolean }[] }).__story);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.filter((s) => s.mode === 'still'), 'the still layout never shows').toHaveLength(0);
    expect(seen.filter((s) => s.shown && !s.ready), 'the story is never shown before its first reading').toHaveLength(0);
    expect(await story.getAttribute('data-mode')).toBe('scroll');
    expect(Math.abs((await page.evaluate(() => scrollY)) - y), 'the scroll is where it was').toBeLessThanOrEqual(4);
  });

  test('before the script runs, the page is already as tall as the playing story makes it', async ({ page, browser }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.story')).toHaveAttribute('data-ready', 'true', { timeout: 20_000 });
    const live = await page.evaluate(() => document.querySelector('.story')!.getBoundingClientRect().height);

    // The same page with its scripts held back (still a scripting browser: the story is hidden).
    const held = await browser.newPage({ viewport: { width: 1512, height: 893 } });
    await held.route(/\/_next\/static\/chunks\//, (route) => route.abort());
    await held.goto(page.url(), { waitUntil: 'domcontentloaded' });
    const early = await held.evaluate(() => {
      const box = document.querySelector('.story')!;
      return { mode: box.getAttribute('data-mode'), ready: box.hasAttribute('data-ready'), shown: getComputedStyle(box.querySelector('.story__pin')!).visibility, height: box.getBoundingClientRect().height };
    });
    await held.close();
    expect(early).toMatchObject({ mode: 'scroll', ready: false, shown: 'hidden' });
    expect(Math.abs(early.height - live) / live, `held ${early.height} vs live ${live}`).toBeLessThan(0.03);
  });

  test('with scripting off it is the still layout: nothing pinned, no empty scroll', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1512, height: 893 } });
    const page = await context.newPage();
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const look = await page.evaluate(() => {
      const box = document.querySelector('.story')!;
      const pin = box.querySelector('.story__pin')!;
      return { position: getComputedStyle(pin).position, shown: getComputedStyle(pin).visibility, spare: box.getBoundingClientRect().height - pin.getBoundingClientRect().height };
    });
    await context.close();
    expect(look.position).not.toBe('sticky');
    expect(look.shown).toBe('visible');
    expect(look.spare).toBeLessThanOrEqual(2);
  });
});
