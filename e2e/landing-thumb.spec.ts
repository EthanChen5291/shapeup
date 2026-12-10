import { test, expect } from '@playwright/test';

// Once the problem story has played out, the thumbs-up is the barber's: held up on his right,
// by his shoulder (while the story plays it is at the client's side, where the cut was made).
// Nothing else in the thread is anywhere else for it.

for (const [name, size] of [['a desktop', { width: 1280, height: 800 }], ['a phone', { width: 390, height: 780 }]] as const) {
  test(`on ${name}, with the story over the thumbs-up is to the right of the barber, and the client has none`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(size);
    await page.goto('/');
    const story = page.locator('.story');
    await expect(story).toHaveAttribute('data-ready', 'true', { timeout: 25_000 });
    // While it plays the cursor is the client's.
    await expect(page.locator('.doodle--me .doodle__cursor')).toHaveCount(1);
    await expect(page.locator('.doodle--barber .doodle__cursor')).toHaveCount(0);
    await page.mouse.move(size.width / 2, size.height / 2);
    await expect.poll(async () => { await page.mouse.wheel(0, 240); return story.getAttribute('data-mode'); }, { timeout: 90_000, intervals: [40] }).toBe('settled');
    await expect(page.locator('.doodle--me .doodle__cursor')).toHaveCount(0);
    const seen = await page.evaluate(() => {
      const box = (q: string) => { const r = document.querySelector(q)!.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, middle: r.left + r.width / 2 }; };
      const cursor = document.querySelector<HTMLElement>('.doodle--barber .doodle__cursor')!;
      const shown = [...cursor.querySelectorAll<HTMLElement>('.cursor')].filter((face) => getComputedStyle(face).visibility === 'visible').map((face) => face.dataset.face);
      return { kind: cursor.dataset.kind, shown, thumb: box('.doodle--barber .doodle__cursor'), barber: box('.doodle--barber .doodle__who'), reply: box('.msg--received'), me: box('.doodle--me .doodle__who'), wide: innerWidth };
    });
    expect(seen.kind).toBe('thumb');
    expect(seen.shown).toEqual(['thumb']);
    expect(seen.thumb.middle, 'to the right of the barber').toBeGreaterThan(seen.barber.middle + (seen.barber.right - seen.barber.left) * 0.2);
    expect(seen.thumb.left, 'and beside him, not across the thread').toBeLessThan(seen.barber.right + 8);
    expect(seen.thumb.top, 'by his shoulder, under his face').toBeGreaterThan(seen.barber.top + (seen.barber.bottom - seen.barber.top) * 0.45);
    expect(seen.thumb.bottom).toBeLessThanOrEqual(seen.barber.bottom + 8);
    expect(seen.thumb.right, 'nowhere near the client').toBeLessThan(seen.me.left);
    expect(seen.thumb.left).toBeGreaterThanOrEqual(0);
    // Its size beside him: two fifths of his box, on a desktop and on a phone (1.75em beside his
    // 4.25em there: it was 2.5em, and the owner asked for it 30% smaller, 2026-12-02).
    const share = (seen.thumb.right - seen.thumb.left) / (seen.barber.right - seen.barber.left);
    expect(share).toBeCloseTo(size.width > 768 ? 0.4 : 1.75 / 4.25, 1);
  });
}
