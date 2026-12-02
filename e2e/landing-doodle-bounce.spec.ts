import { expect, test } from '@playwright/test';

// At the snip he bounces up out of the top of his own box. A mask clips to the box it is on, so
// the fade at his foot must be on the picture (which moves with the bounce), not on the box:
// on the box it cut the top of his hair off at the top of every bounce.
test('the client\'s bounce at the snip does not cut the top of his head off', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const who = page.locator('.doodle--me .doodle__who');
  // (The dev server compiles the page on first load, which can take a while.)
  await expect(who).toBeAttached({ timeout: 25_000 });

  const masks = await who.evaluate((el) => ({
    box: getComputedStyle(el).maskImage,
    bounce: getComputedStyle(el.querySelector('.doodle__bounce')!).maskImage,
    pictures: [...el.querySelectorAll('.boil')].map((p) => getComputedStyle(p).maskImage),
  }));
  expect(masks.box).toBe('none');
  expect(masks.bounce).toBe('none');
  expect(masks.pictures).toHaveLength(3); // before the cut, after it, and the blue that comes over his face (it fades at his foot as he does)
  for (const picture of masks.pictures) expect(picture).toMatch(/^linear-gradient\(rgb\(0, 0, 0\) 86%, rgba\(0, 0, 0, 0\)\)$/);

  // Held at its highest pose (34% to 54% of the 520 ms), the picture stands above the box's top.
  await page.addStyleTag({ content: '.doodle--me .doodle__drag .doodle__bounce { animation: doodle-bounce 520ms step-end both paused !important; animation-delay: -200ms !important; }' });
  await page.locator('.doodle--me .doodle__drag').evaluate((el) => el.setAttribute('data-cut', 'true'));
  await expect.poll(() => who.evaluate((el) => el.getBoundingClientRect().top - el.querySelector('.doodle__bounce')!.getBoundingClientRect().top)).toBeGreaterThan(20);
  // And nothing between him and the story's pin clips what goes out of its box.
  const clipped = await who.evaluate((el) => {
    const found: string[] = [];
    for (let up = el.parentElement; up && !up.classList.contains('story__pin'); up = up.parentElement) {
      const s = getComputedStyle(up);
      if (s.overflowY !== 'visible' || s.maskImage !== 'none' || s.clipPath !== 'none') found.push(up.className);
    }
    return found;
  });
  expect(clipped).toEqual([]);
});
