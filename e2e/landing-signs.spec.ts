import { test, expect, type Page } from '@playwright/test';

// The lane's facts can be written on signs (components/StatLane's sign looks; globals.css): a
// green safety plate, a grainy print poster, a red road sign seen from below. Every fact is on
// the same kind of sign, the sign's picture is there, the words are on the sign and not off its
// edge, and the source is under it. They are being chosen between: as shipped the words are
// still on the sky, and a sign is picked in development (the switches, or the lab's stored choice).

const SIGNS = ['plate', 'poster', 'road'] as const;
const pick = (page: Page, statText: string) => page.addInitScript((choice) => window.localStorage.setItem('shapeup.heroLab.v3', JSON.stringify(choice)), { statText });

/** Each fact as it would be with nobody walking over it: its sign's box, its words' boxes, its picture. */
const signs = (page: Page) => page.evaluate(async () => {
  const lane = document.querySelector<HTMLElement>('.statlane')!;
  const out = [];
  for (const fact of lane.querySelectorAll<HTMLElement>('.statlane__fact')) {
    const sign = fact.querySelector<HTMLElement>('.statlane__sign')!, style = getComputedStyle(sign);
    const url = style.backgroundImage.match(/url\("?([^")]+)"?\)/)?.[1] ?? '';
    const loaded = url ? await new Promise<boolean>((done) => { const img = new Image(); img.onload = () => done(img.naturalWidth > 0); img.onerror = () => done(false); img.src = url; }) : false;
    const box = sign.getBoundingClientRect();
    const text = (part: string) => { const range = document.createRange(); range.selectNodeContents(fact.querySelector(`.statlane__${part}`)!); const r = range.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, size: parseFloat(getComputedStyle(fact.querySelector(`.statlane__${part}`)!).fontSize) }; };
    out.push({ url: url.replace(location.origin, ''), loaded, box: { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width }, figure: text('figure'), caption: text('caption'), note: text('note'), words: fact.querySelector('.statlane__figure')!.textContent });
  }
  return { sign: lane.dataset.sign, text: lane.dataset.text, wide: innerWidth, facts: out };
});

test.describe('landing: the facts are on signs', () => {
  test('as shipped there is no sign: the words are on the sky, as they were', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.story[data-ready]')).toBeAttached({ timeout: 25_000 });
    await expect(page.locator('.statlane')).toHaveAttribute('data-text', 'stack');
    await expect(page.locator('.statlane')).not.toHaveAttribute('data-sign', /.*/);
    expect(await page.locator('.statlane__sign').first().evaluate((el) => getComputedStyle(el).backgroundImage)).toBe('none');
    expect(await page.locator('.statlane__figure').first().evaluate((el) => getComputedStyle(el).position)).toBe('static');
  });

  test('the green safety plate: all three facts on it, the number left of its divider and the caption right of it', async ({ page }) => {
    await pick(page, 'plate');
    await page.goto('/');
    await expect(page.locator('.story[data-ready]')).toBeAttached({ timeout: 25_000 });
    const seen = await signs(page);
    expect(seen.sign).toBe('plate');
    expect(seen.facts.map((f) => f.words)).toEqual(['1.1B', '6 week', '$56']);
    for (const fact of seen.facts) {
      expect(fact.url).toBe('/landing_signs/plate.webp');
      expect(fact.loaded, 'the plate\'s picture is there').toBe(true);
      const divider = fact.box.left + fact.box.width * 0.315;
      expect(fact.figure.right, `${fact.words}: the number is in the left cell`).toBeLessThanOrEqual(divider);
      expect(fact.caption.left, `${fact.words}: the caption is in the right cell`).toBeGreaterThanOrEqual(divider);
    }
  });

  for (const sign of SIGNS) {
    for (const [name, size] of [['a desktop', { width: 1280, height: 800 }], ['a phone', { width: 390, height: 780 }], ['a small phone', { width: 320, height: 640 }]] as const) {
      test(`${sign}, on ${name}: every fact's words are on the sign, the sign is in the window and in the middle of it, the source is under it`, async ({ page }) => {
        await page.setViewportSize(size);
        await pick(page, sign);
        await page.goto('/');
        await expect(page.locator('.story[data-ready]')).toBeAttached({ timeout: 25_000 });
        const seen = await signs(page);
        expect(seen.sign).toBe(sign);
        for (const fact of seen.facts) {
          const where = `${sign}, ${fact.words}`;
          expect(fact.url, where).toBe(`/landing_signs/${sign}.webp`);
          expect(fact.loaded, where).toBe(true);
          expect(fact.box.left, where).toBeGreaterThanOrEqual(0);
          expect(fact.box.right, where).toBeLessThanOrEqual(seen.wide);
          expect(Math.abs((fact.box.left + fact.box.right) / 2 - seen.wide / 2), where).toBeLessThanOrEqual(1.5);
          for (const part of [fact.figure, fact.caption]) {
            // (A hair's room: a heavy letter's box is a little wider than its ink.)
            expect(part.left, where).toBeGreaterThanOrEqual(fact.box.left - 1);
            expect(part.right, where).toBeLessThanOrEqual(fact.box.right + 1);
            // (Up and down, a line's box is taller than its capitals by about a third of the type's size, half above, half below.)
            expect(part.top, where).toBeGreaterThanOrEqual(fact.box.top - 4 - part.size * 0.15);
            expect(part.bottom, where).toBeLessThanOrEqual(fact.box.bottom + 4 + part.size * 0.15);
          }
          // The number is above or beside its caption, never over it; the source is under the sign.
          expect(fact.figure.bottom <= fact.caption.top + 2 || fact.figure.right <= fact.caption.left + 2, where).toBe(true);
          expect(fact.note.top, where).toBeGreaterThanOrEqual(fact.box.bottom);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing scrolls sideways').toBe(true);
      });
    }
  }

  test('in development two switches are up: one changes the sign every fact is on, one its lettering, and both are remembered', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.story[data-ready]')).toBeAttached({ timeout: 25_000 });
    const sign = page.getByRole('group', { name: 'Sign', exact: true }), font = page.getByRole('group', { name: 'Sign font' });
    await expect(sign.getByRole('button')).toHaveText(['Stack', 'Safety plate', 'Poster', 'Road sign', 'Sentence', 'Card', 'Hand']);
    await expect(sign.getByRole('button', { name: 'Stack' })).toHaveAttribute('aria-pressed', 'true');
    await expect(font.getByRole('button')).toHaveCount(7);
    const face = () => page.locator('.statlane__fact .statlane__caption').first().evaluate((el) => { const s = getComputedStyle(el); return { family: s.fontFamily.split(',')[0].replace(/"/g, ''), weight: s.fontWeight, stretch: s.scale }; });
    expect((await face()).family).toBe('Montserrat');
    await sign.getByRole('button', { name: 'Road sign' }).click();
    await expect(page.locator('.statlane')).toHaveAttribute('data-sign', 'road');
    await font.getByRole('button', { name: 'Anton' }).click();
    await expect.poll(async () => (await face()).family).toBe('Anton');
    expect((await face()).weight).toBe('400');
    // (On the road sign the widening is made on the plate itself, inside its tilt, not over it.)
    expect(await page.locator('.statlane__fact .statlane__caption').first().evaluate((el) => getComputedStyle(el).transform)).toMatch(/^matrix3d\(/);
    await sign.getByRole('button', { name: 'Poster' }).click();
    await expect.poll(async () => (await face()).stretch).toBe('1.1 1');
    await page.reload();
    await expect(page.locator('.statlane')).toHaveAttribute('data-sign', 'poster');
    await expect.poll(async () => (await face()).family).toBe('Anton');
  });

  test('with reduced motion the facts are the plain list they were: no sign', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(page.locator('.statlane[data-mode="still"]')).toBeAttached({ timeout: 25_000 });
    expect(await page.locator('.statlane__sign').first().evaluate((el) => getComputedStyle(el).backgroundImage)).toBe('none');
    await expect(page.locator('.statlane__fact').first().locator('.statlane__figure')).toHaveText('1.1B');
  });
});
