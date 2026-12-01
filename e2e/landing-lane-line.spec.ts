import { expect, test, type Page } from '@playwright/test';

// The lines of the problem story once it has settled: the white line between the thread and the
// walkers (ProblemStory's `rule`: none as shipped, its room kept; a pen line or brush strokes as lab options) and the lane's ground line under
// the walkers (StatLane's `line`: the drawn black stroke as shipped, or that same pen line, white
// or black, picked with the development-only switch in the window's top corner, "Ground line").
// Also how far apart the thread, the line, the walkers and the box under them stand.

/** Open the page with picks stored (or none), and scroll the story through until it settles. */
async function settled(page: Page, choice: Record<string, string> = {}) {
  await page.addInitScript((picks) => { if (!sessionStorage.getItem('set')) { localStorage.setItem('shapeup.heroLab.v3', JSON.stringify(picks)); sessionStorage.setItem('set', '1'); } }, choice);
  await page.setViewportSize({ width: 1512, height: 893 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const story = page.locator('.story');
  await expect(story).toHaveAttribute('data-mode', 'scroll', { timeout: 20_000 });
  await expect(async () => {
    await page.evaluate(() => window.scrollBy(0, innerHeight * 0.4));
    expect(await story.getAttribute('data-mode')).toBe('settled');
  }).toPass({ timeout: 40_000, intervals: [80] });
  await page.locator('.story__headline').evaluate((el) => el.scrollIntoView({ block: 'start' }));
}

/** The line over the lane as it is drawn (the headline's ::after), and the distances about it. */
const rule = (page: Page) => page.locator('.story__headline').evaluate(async (el) => {
  const style = getComputedStyle(el, '::after');
  const url = /url\("?([^")]+)"?\)/.exec(style.backgroundImage)?.[1] ?? '';
  let wide = 0;
  if (url) { const picture = new Image(); picture.src = url; await picture.decode(); wide = picture.naturalWidth; }
  const boxes = (sel: string, from: ParentNode = document) => [...from.querySelectorAll(sel)].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
  // (The line is the last thing in the headline, and its bottom margin folds into the headline's
  // own, so the headline's box ends where the line does.)
  const middle = el.getBoundingClientRect().bottom - parseFloat(style.height) / 2;
  const thread = Math.max(...boxes('.msg, .doodle__item', el).map((r) => r.bottom));
  const heads = Math.min(...boxes('.statlane .runner').map((r) => r.top));
  const ground = document.querySelector('.statlane__ground')!.getBoundingClientRect().top + 14;
  return {
    url, wide, color: style.backgroundColor, tall: parseFloat(style.height), long: parseFloat(style.width),
    over: middle - thread, under: heads - middle, box: document.querySelector('.problem-bridge')!.getBoundingClientRect().top - ground,
    lane: document.querySelector('.statlane')!.getBoundingClientRect().top + scrollY,
  };
});

test('there is no line over the lane (its room is kept), and the thread, the walkers and the box under them stand well apart', async ({ page }) => {
  await settled(page);
  await expect(page.locator('.story')).toHaveAttribute('data-rule', 'none');
  const seen = await rule(page);
  expect(seen.url).toBe('');
  expect(seen.color).toBe('rgba(0, 0, 0, 0)');
  expect(seen.tall).toBe(11);
  // About 170px from the foot of the thread's drawings to the line, about 195 on to the walkers'
  // heads (it sits below the middle by measure), and about 260 from the ground to the box.
  expect(seen.over).toBeGreaterThan(140);
  expect(seen.under).toBeGreaterThan(170);
  expect(seen.under).toBeGreaterThan(seen.over);
  expect(seen.over + seen.under).toBeGreaterThan(330);
  expect(seen.box).toBeGreaterThan(220);
});

for (const id of ['thin', 'plain', 'dry', 'ink']) {
  test(`the ${id} line, picked, takes the empty line's place: as long, and the lane stays where it was`, async ({ page }) => {
    await settled(page);
    const shipped = await rule(page);
    await page.evaluate((pick) => localStorage.setItem('shapeup.heroLab.v3', JSON.stringify({ rule: pick })), id);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('.story')).toHaveAttribute('data-rule', id);
    await expect(page.locator('.story')).toHaveAttribute('data-mode', 'settled', { timeout: 20_000 }).catch(async () => { await settled(page, { rule: id }); });
    await page.locator('.story__headline').evaluate((el) => el.scrollIntoView({ block: 'start' }));
    const seen = await rule(page);
    if (id === 'plain') { expect(seen.url).toBe(''); expect(seen.tall).toBe(2); }
    else { expect(seen.url).toContain(`/landing_doodles/line-${id}.webp`); expect(seen.wide).toBe(2400); expect(seen.tall).toBeLessThanOrEqual(24); }
    expect(seen.long).toBe(shipped.long);
    expect(Math.abs(seen.under - shipped.under)).toBeLessThanOrEqual(1.5); // its middle is where the empty line's was
  });
}

test('the ground is the drawn stroke as shipped; the switch lays the pen line in its place, white or black, across the whole window, and the pick outlasts a reload', async ({ page }) => {
  await settled(page);
  const lane = page.locator('.statlane');
  const options = page.locator('.lab-switch__option');
  await expect(options).toHaveText(['Drawn', 'Thin white', 'Thin black']);
  await expect(options.nth(0)).toHaveAttribute('aria-pressed', 'true');
  await expect(lane).toHaveAttribute('data-line', 'drawn');
  await expect(page.locator('.statlane__brush')).toHaveCount(0);
  expect(await page.locator('.statlane__ground').evaluate((el) => getComputedStyle(el).visibility)).toBe('visible');

  for (const [name, id] of [['Thin white', 'thin'], ['Thin black', 'thin-black']] as const) {
    await options.filter({ hasText: new RegExp(`^${name}$`) }).click();
    await expect(lane).toHaveAttribute('data-line', id);
    const seen = await page.locator('.statlane__brush').evaluate((el) => {
      const [a, g] = [el.getBoundingClientRect(), document.querySelector('.statlane__ground')!.getBoundingClientRect()];
      const style = getComputedStyle(el);
      return { off: a.top + a.height / 2 - (g.top + 14), left: a.left, right: a.right, wide: innerWidth, picture: style.backgroundImage, filter: style.filter, drawn: getComputedStyle(document.querySelector('.statlane__ground')!).visibility, page: document.documentElement.scrollWidth };
    });
    expect(seen.picture).toContain('/landing_doodles/line-thin.webp');
    expect(Math.abs(seen.off)).toBeLessThanOrEqual(1.5); // where the drawn line was
    expect(seen.left).toBeLessThan(-40); // its tapered ends are past both sides of the window
    expect(seen.right).toBeGreaterThan(seen.wide + 40);
    expect(seen.page).toBeLessThanOrEqual(seen.wide); // and the page does not scroll sideways for it
    expect(seen.drawn).toBe('hidden'); // still there for the story to measure by, only unseen
    if (id === 'thin-black') expect(seen.filter).toContain('brightness(0)'); else expect(seen.filter).not.toContain('brightness(0)');
  }
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('shapeup.heroLab.v3')!).laneLine)).toBe('thin-black');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(lane).toHaveAttribute('data-line', 'thin-black');
  await expect(options.filter({ hasText: /^Thin black$/ })).toHaveAttribute('aria-pressed', 'true');
  await options.filter({ hasText: /^Drawn$/ }).click();
  await expect(lane).toHaveAttribute('data-line', 'drawn');
});
