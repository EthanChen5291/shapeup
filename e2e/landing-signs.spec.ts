import { test, expect, type Page } from '@playwright/test';

// The lane's facts are written on signs (components/StatLane's sign looks; globals.css): a
// green safety plate (the one shipped, lettered in Overpass), a grainy print poster, a red road
// sign seen from below. Every fact is on the same kind of sign, the sign's picture is there, the
// words are on the sign and not off its edge, and the source is under it. The first sign comes
// in as a long mist behind the client. The others can still be picked in development, by the
// lab's stored choice; the switches that were up while they were being chosen are gone.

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
  test('as shipped the facts are on the green safety plate, lettered in the page\'s own Overpass, and the first comes in as a long mist; on the sky (picked) there is no sign', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.story[data-ready]')).toBeAttached({ timeout: 25_000 });
    await expect(page.locator('.statlane')).toHaveAttribute('data-sign', 'plate');
    await expect(page.locator('.problem')).toHaveAttribute('data-sign-enter', 'mist-long');
    expect(await page.locator('.statlane__sign').first().evaluate((el) => getComputedStyle(el).backgroundImage)).toContain('/landing_signs/plate.webp');
    const caption = page.locator('.statlane__fact .statlane__caption').first();
    expect(await caption.evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/^"?[^,]*Overpass/i);
    expect(await caption.evaluate((el) => getComputedStyle(el).fontWeight)).toBe('800');
    // The face is there (the page's own file, not one asked of another site), at the weight the signs are set in.
    expect(await page.evaluate(async () => { await document.fonts.ready; const family = getComputedStyle(document.querySelector('.statlane__caption')!).fontFamily.split(',')[0]; await document.fonts.load(`800 20px ${family}`); return [...document.fonts].some((f) => /overpass/i.test(f.family) && f.status === 'loaded'); })).toBe(true);
    // On the sky: the words as they were, no sign.
    await page.evaluate(() => window.localStorage.setItem('shapeup.heroLab.v3', JSON.stringify({ statText: 'stack' })));
    await page.reload();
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
    expect(seen.facts.map((f) => f.words)).toEqual(['2/3', '6 week', '$56']);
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
          // (A line's box is taller than its letters: a fifth of the type's size is allowed for under the number.)
          expect(fact.figure.bottom - fact.figure.size * 0.2 <= fact.caption.top + 2 || fact.figure.right <= fact.caption.left + 2, where).toBe(true);
          expect(fact.note.top, where).toBeGreaterThanOrEqual(fact.box.bottom);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing scrolls sideways').toBe(true);
      });
    }
  }

  test('the choosing is over: no switch is on the page; another sign or lettering is still a stored pick away, in development', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.story[data-ready]')).toBeAttached({ timeout: 25_000 });
    await expect(page.locator('.lab-switch')).toHaveCount(0);
    await expect(page.getByRole('group', { name: /^Sign/ })).toHaveCount(0);
    const face = () => page.locator('.statlane__fact .statlane__caption').first().evaluate((el) => { const s = getComputedStyle(el); return { family: s.fontFamily.split(',')[0].replace(/"/g, ''), weight: s.fontWeight }; });
    expect((await face()).family).toMatch(/Overpass/i);
    await page.evaluate(() => window.localStorage.setItem('shapeup.heroLab.v3', JSON.stringify({ statText: 'road', signFont: 'montserrat' })));
    await page.reload();
    await expect(page.locator('.statlane')).toHaveAttribute('data-sign', 'road');
    await expect.poll(async () => (await face()).family).toBe('Montserrat');
    // (On the road sign the words are laid on the plate itself, inside its tilt.)
    expect(await page.locator('.statlane__fact .statlane__caption').first().evaluate((el) => getComputedStyle(el).transform)).toMatch(/^matrix3d\(/);
  });

  test('how the first sign comes in: a mist that trails the client and ends on him (the long one shipped; the shorter and the cut are stored picks)', async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(() => window.localStorage.setItem('shapeup.heroLab.v3', JSON.stringify({ statText: 'plate', signEnter: 'mist' })));
    await page.goto('/');
    await expect(page.locator('.story[data-ready]')).toBeAttached({ timeout: 25_000 });
    await expect(page.locator('.problem')).toHaveAttribute('data-sign-enter', 'mist');
    // Scroll the story on until the client is about half way over the sign.
    const fresh = page.locator('.statlane__fact[data-fresh="true"]');
    await page.mouse.move(640, 400);
    await expect.poll(async () => { await page.mouse.wheel(0, 90); return fresh.count().then(async (n) => (n ? parseFloat(await fresh.evaluate((el) => (el as HTMLElement).style.getPropertyValue('--lead'))) : 0)); }, { timeout: 90_000, intervals: [30] }).toBeGreaterThanOrEqual(0.45);
    const seen = await fresh.evaluate((el) => {
      const style = getComputedStyle(el), client = document.querySelector('.runner[data-out="true"]')!.getBoundingClientRect(), box = el.getBoundingClientRect();
      const [x] = (style.maskPosition || style.webkitMaskPosition).split(',')[0].trim().split(' ');
      return { image: style.maskImage || style.webkitMaskImage, size: (style.maskSize || style.webkitMaskSize).split(',')[0].trim(), right: box.left + parseFloat(x) + 600, middle: client.left + client.width / 2, words: el.querySelector('.statlane__figure')!.textContent };
    });
    expect(seen.words).toBe('2/3');
    expect(seen.image).toContain('/landing_signs/mist.webp');
    expect(seen.size).toBe('600px 800px');
    expect(Math.abs(seen.right - seen.middle), 'the mist ends on the middle of the client').toBeLessThanOrEqual(8); // (he leans from foot to foot)
    // The cut, picked: no mask on it. And with nothing picked, the long mist: the same picture drawn out a tenth.
    const pickEntrance = async (signEnter?: string) => {
      await page.evaluate((choice) => window.localStorage.setItem('shapeup.heroLab.v3', JSON.stringify(choice)), signEnter ? { statText: 'plate', signEnter } : { statText: 'plate' });
      // (The lab looks at its stored choice again when told it has changed, as the switches used to tell it.)
      await page.evaluate(() => window.dispatchEvent(new Event('shapeup:herolab')));
    };
    await pickEntrance('cut');
    await expect(page.locator('.problem')).toHaveAttribute('data-sign-enter', 'cut');
    expect(await fresh.evaluate((el) => { const s = getComputedStyle(el); return s.maskImage || s.webkitMaskImage; })).toBe('none');
    await pickEntrance();
    await expect(page.locator('.problem')).toHaveAttribute('data-sign-enter', 'mist-long');
    expect(await fresh.evaluate((el) => { const s = getComputedStyle(el); return (s.maskSize || s.webkitMaskSize).split(',')[0].trim(); })).toBe('660px 800px');
    // It is laid ahead of him: its right edge a fifth of the picture's width past his middle.
    const ahead = await fresh.evaluate((el) => { const s = getComputedStyle(el), box = el.getBoundingClientRect(), client = document.querySelector('.runner[data-out="true"]')!.getBoundingClientRect(); return box.left + parseFloat((s.maskPosition || s.webkitMaskPosition).split(',')[0].trim().split(' ')[0]) + 660 - (client.left + client.width / 2); });
    expect(Math.abs(ahead - 120)).toBeLessThanOrEqual(8);
  });

  test('with reduced motion the facts are the plain list they were: no sign', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(page.locator('.statlane[data-mode="still"]')).toBeAttached({ timeout: 25_000 });
    expect(await page.locator('.statlane__sign').first().evaluate((el) => getComputedStyle(el).backgroundImage)).toBe('none');
    await expect(page.locator('.statlane__fact').first().locator('.statlane__figure')).toHaveText('2/3');
  });
});
