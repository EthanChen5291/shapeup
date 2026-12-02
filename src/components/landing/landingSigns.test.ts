import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { MIST, POSTER, ROAD_WIDE, barOf, cornersOf, mapOf, mapped, mistAt, roadFace } from '../../../scripts/landing-signs.mjs';

// The signs the lane's facts are written on: the pictures (public/landing_signs/, baked by
// scripts/landing-signs.mjs) and what the stylesheet says about them have to agree, since the
// words are set over the pictures by numbers (where the band is, how the plate lies).

const ROOT = process.cwd();
const CSS = readFileSync(join(ROOT, 'src/app/globals.css'), 'utf8');
const picture = async (name: string) => {
  const { data, info } = await sharp(join(ROOT, 'public/landing_signs', `${name}.webp`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
};
/** The stylesheet's rule for `part` of the `sign` look. */
const rule = (sign: string, part: string) => {
  const found = CSS.match(new RegExp(`\\.statlane\\[data-mode="scroll"\\]\\[data-sign="${sign}"\\] \\.statlane__${part} \\{([^}]*)\\}`));
  expect(found, `${sign} ${part}`).not.toBeNull();
  return found![1];
};
/** Contrast of two colours (WCAG). */
const lum = ([r, g, b]: number[]) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const contrast = (a: number[], b: number[]) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const hex = (colour: string) => [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));
const colourOf = (css: string) => hex(css.match(/[^-]color: (#[0-9a-f]{6})/)![1]);
/** The mean colour of a box of a picture (shares of its width and height). */
const mean = ({ data, w, h }: { data: Buffer; w: number; h: number }, [x0, y0, x1, y1]: number[]) => {
  const sum = [0, 0, 0]; let n = 0;
  for (let y = Math.round(y0 * h); y < y1 * h; y++) for (let x = Math.round(x0 * w); x < x1 * w; x++) { n++; for (let c = 0; c < 3; c++) sum[c] += data[(y * w + x) * 4 + c]; }
  return sum.map((v) => v / n);
};

describe('the signs\' pictures and the stylesheet', () => {
  it('each picture is the shape the stylesheet gives its sign', async () => {
    for (const sign of ['plate', 'poster', 'road']) {
      const { w, h } = await picture(sign);
      const [, a, b] = rule(sign, 'sign').match(/--sign-ar: (\d+) \/ (\d+);/)!;
      expect([w, h], sign).toEqual([+a, +b]);
      expect(rule(sign, 'sign')).toContain(`background-image: url(/landing_signs/${sign}.webp)`); // (written out: no variable, see .boil)
    }
  });

  it('the poster\'s caption is on its green band, in white that can be read on it', async () => {
    const poster = await picture('poster'), { band } = POSTER;
    const caption = rule('poster', 'caption');
    const [left, right, top, bottom] = ['left', 'right', 'top', 'bottom'].map((side) => +caption.match(new RegExp(`[; ]${side}: ([\\d.]+)%`))![1] / 100);
    expect(left).toBeGreaterThanOrEqual(band.left); expect(1 - right).toBeLessThanOrEqual(band.right);
    expect(top).toBeGreaterThanOrEqual(band.top); expect(1 - bottom).toBeLessThanOrEqual(band.bottom);
    const ink = mean(poster, [band.left + 0.02, band.top + 0.02, band.right - 0.02, band.bottom - 0.02]);
    expect(ink[1]).toBeGreaterThan(ink[0] + 60); // green
    expect(contrast(colourOf(caption), ink)).toBeGreaterThanOrEqual(4.5);
    // The number is on the paper above the band, in black.
    const paper = mean(poster, [0.05, 0.05, 0.95, band.top - 0.05]);
    expect(Math.min(...paper)).toBeGreaterThan(200);
    expect(contrast(colourOf(rule('poster', 'figure')), paper)).toBeGreaterThanOrEqual(7);
  });

  it('the plate\'s cream letters stand out from its green as large letters must (3 to 1)', async () => {
    const plate = await picture('plate');
    const green = mean(plate, [0.4, 0.2, 0.9, 0.8]);
    expect(contrast(colourOf(rule('plate', 'caption')), green)).toBeGreaterThanOrEqual(3);
    expect(contrast(colourOf(rule('plate', 'figure')), green)).toBeGreaterThanOrEqual(3);
    // (Large: the caption at its smallest, on the narrowest phone the plate is on, is still 18.66px bold or more.)
    const smallest = +CSS.match(/\[data-sign="plate"\] \.statlane__caption\[data-size="l"\] \{ font-size: calc\(var\(--sign-cap, 1\) \* ([\d.]+)em\); \}/)![1];
    expect((smallest * (360 - 32)) / 30).toBeGreaterThanOrEqual(17.5);
    // Its corners are cut round, and the divider is where the number's cell ends.
    expect(plate.data[3]).toBe(0);
    const figure = rule('plate', 'figure');
    expect(+figure.match(/left: ([\d.]+)%/)![1] + +figure.match(/width: ([\d.]+)%/)![1]).toBeLessThanOrEqual(30.4);
    expect(+rule('plate', 'caption').match(/left: ([\d.]+)%/)![1]).toBeGreaterThanOrEqual(32.7);
  });

  it('the road sign\'s words are laid on its plate: the stylesheet\'s matrix is the one its four corners give', async () => {
    const road = await picture('road');
    const corners = cornersOf(road.data, road.w, road.h), bar = barOf(road.data, road.w, road.h);
    // Seen from below and to one side: the top edge falls to the right, the right edge is the longer one's far side.
    expect(corners[1][1]).toBeGreaterThan(corners[0][1] + 0.08);
    const face = roadFace(corners, [road.w, road.h], bar);
    const inCss = CSS.match(/\[data-sign="road"\] \.statlane__caption \{[^}]*matrix3d\(([^)]*)\)/)![1].split(',').map(Number);
    const made = face.matrix.slice(9, -1).split(',').map(Number);
    expect(inCss).toHaveLength(16);
    made.forEach((v: number, i: number) => expect(inCss[i], `entry ${i}`).toBeCloseTo(v, 4));
    // The words' square is the sign's width, as the stylesheet sets them.
    expect(rule('road', 'sign')).toContain(`--sign-w: ${ROAD_WIDE}px;`);
    expect(CSS).toMatch(new RegExp(`left: 0; top: 0; box-sizing: border-box; width: ${ROAD_WIDE}px; height: ${ROAD_WIDE}px;`));
    // The number ends above the bar and the caption begins under it (the paddings, on the square).
    // (Its top and its bottom padding: the first and the last of the three.)
    const pad = (part: string) => CSS.match(new RegExp(`\\[data-sign="road"\\] \\.statlane__${part} \\{ padding: (\\d+)px [^;]* (\\d+)px;`))!.slice(1).map(Number);
    expect((ROAD_WIDE - pad('figure')[1]) / ROAD_WIDE).toBeLessThanOrEqual(face.barOnFace.top);
    expect(pad('caption')[0] / ROAD_WIDE).toBeGreaterThanOrEqual(face.barOnFace.bottom);
    // And they can be read on its red.
    const red = mean(road, [0.35, 0.18, 0.65, 0.34]);
    expect(red[0]).toBeGreaterThan(red[1] + 80);
    expect(contrast(colourOf(CSS.match(/\[data-sign="road"\] \.statlane__caption \{([^}]*)\}/)![1]), red)).toBeGreaterThanOrEqual(4.5);
  });

  it('the mist the first sign can come in by: there behind the client, clear at his middle, and above his head leaning back from it', async () => {
    const { data, w, h } = await picture('mist');
    expect([w, h]).toEqual(MIST.size);
    const there = (x: number, y: number) => data[(y * w + x) * 4 + 3] / 255;
    for (const below of [20, 120, 300]) {
      const y = MIST.head + below;
      expect(there(w - 1, y), `at his middle, ${below}px under his head's top`).toBeLessThan(0.03);
      // (All there by the feather and the cloud's pull behind him, and from there back to the picture's left edge.)
      for (const x of [0, 100, w - MIST.feather - MIST.wobble - 60]) expect(there(x, y)).toBeGreaterThan(0.97);
    }
    // Above his head the edge is `lean` px further back for each px up: nothing there ahead of that line.
    for (const above of [20, 50, 90]) {
      const y = MIST.head - above, edge = w - MIST.lean * above;
      for (let x = Math.ceil(edge); x < w; x += 7) expect(there(x, y), `${above}px over his head, ${w - x}px behind his middle`).toBeLessThan(0.03);
      expect(there(0, y)).toBeGreaterThan(0.97); // (and the sign is all there far behind him, as high as any sign goes)
      expect(mistAt(edge - MIST.feather - MIST.wobble - 60, y)).toBeGreaterThan(0.97);
    }
    // The stylesheet lays it by these numbers: its width, its 4:3 shape with his head's row half way down,
    // and how high the client's hair is in a walker's frame (his strip's first inked row).
    expect(CSS).toMatch(new RegExp(`--mist-w: ${w}px;`));
    expect(h / w).toBeCloseTo(4 / 3, 9); expect(MIST.head / h).toBe(0.5);
    expect(CSS).toContain('mask-size: var(--mist-wide) calc(var(--mist-w) * 4 / 3),');
    expect(CSS).toContain('bottom calc(var(--head-y) - var(--mist-w) * 2 / 3), 0 0;');
    const strip = await sharp(join(ROOT, 'public/landing_doodles/run-5.webp')).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let top = 0; scan: for (; top < 375; top++) for (let x = 0; x < 270; x++) if (strip.data[(top * strip.info.width + x) * 4 + 3] > 40) break scan;
    const up = +CSS.match(/--head-y: calc\(\(var\(--lane\) - 36px\) \* ([\d.]+) - 17px\);/)![1];
    expect(Math.abs(up - (1 - top / 375))).toBeLessThan(0.01);
  });

  it('a map through four points takes each to its own, and a square\'s middle to where the diagonals cross', () => {
    const quad = [[10, 0], [200, 30], [220, 210], [0, 215]];
    const h = mapOf([[0, 0], [1, 0], [1, 1], [0, 1]], quad);
    [[0, 0], [1, 0], [1, 1], [0, 1]].forEach((p, i) => mapped(h, p).forEach((v: number, k: number) => expect(v).toBeCloseTo(quad[i][k], 6)));
    const [x, y] = mapped(h, [0.5, 0.5]);
    // (On the diagonal from the first corner to the third, and on the other.)
    const cross = (a: number[], b: number[]) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
    expect(cross(quad[0], quad[2])).toBeCloseTo(0, 6);
    expect(cross(quad[1], quad[3])).toBeCloseTo(0, 6);
  });
});
