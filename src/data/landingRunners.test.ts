import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { join } from 'node:path';

import { LANDING_RUNNERS, LANE_GROUPS } from './landingRunners';
import { HEM, NECK, dressed, specs } from '../../scripts/landing-doodle-wear.mjs';

const ROOT = process.cwd();
const SRC = join(ROOT, 'scripts/landing-doodles');
const FRAME = [270, 375];

/** The row of the first ink in each of a strip's three drawings (the top of his hair). */
async function tops(strip: string): Promise<number[]> {
  const { data, info } = await sharp(join(ROOT, 'public/landing_doodles', `${strip}.webp`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  expect([info.width, info.height]).toEqual([FRAME[0] * 3, FRAME[1]]);
  return [0, 1, 2].map((frame) => {
    for (let y = 0; y < FRAME[1]; y++) for (let x = frame * FRAME[0]; x < (frame + 1) * FRAME[0]; x++) if (data[(y * info.width + x) * 4 + 3] > 40) return y;
    return FRAME[1];
  });
}

describe('the lane\'s walkers, as baked', () => {
  it('each is a strip of three 270x375 drawings, with room over his head for the step up', async () => {
    for (const runner of LANDING_RUNNERS) {
      // (A step lifts him 6 px on the page, about 9 of the frame's: his hair must not meet the frame's top.)
      for (const top of await tops(runner.strip)) expect(top, runner.strip).toBeGreaterThanOrEqual(10);
    }
  });

  it('whoever walks last in a group stands at least as tall as the client: his head is over the words he brings', async () => {
    const client = Math.max(...await tops(LANDING_RUNNERS[0].strip));
    const last = new Set(LANE_GROUPS.map((group) => group[group.length - 1]));
    expect(last.size).toBeGreaterThan(1);
    for (const who of last) {
      for (const top of await tops(LANDING_RUNNERS[who].strip)) expect(top, LANDING_RUNNERS[who].strip).toBeLessThanOrEqual(client + 3);
    }
  });
});

describe('dressing a walker (scripts/landing-doodle-wear.mjs)', () => {
  const SIZE = 1092;
  const walker = () => sharp(join(SRC, 'walker.webp')).removeAlpha().raw().toBuffer();
  const pixels = async (png: Buffer) => sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  /** How much of his chest (a box well inside his body) is within `reach` of a colour. */
  const share = (data: Buffer, colour: number[], reach = 40) => {
    let hit = 0, all = 0;
    for (let y = NECK + 90; y < NECK + 250; y++) for (let x = 400; x < 560; x++) {
      const k = (y * SIZE + x) * 3; all++;
      if (Math.hypot(data[k] - colour[0], data[k + 1] - colour[1], data[k + 2] - colour[2]) < reach) hit++;
    }
    return hit / all;
  };

  it('a torso is as long as asked: shorter stands lower in the frame, longer higher, and drawn as it is, where it was', async () => {
    const base = await walker();
    const length = HEM + 2 - NECK;
    const plain = await dressed(SRC, base, {});
    expect(plain.drop).toBe(0);
    const short = await dressed(SRC, base, { tall: 0.76 });
    expect(short.drop).toBe(length - Math.round(length * 0.76));
    expect(short.drop).toBeGreaterThan(80);
    const long = await dressed(SRC, base, { tall: 1.1 });
    expect(long.drop).toBeLessThan(-30);
    // The picture ends at his hem, wherever that now is; his head is untouched.
    expect((await pixels(short.png)).info.height).toBe(NECK + Math.round(length * 0.76));
    const head = (data: Buffer) => data.subarray(0, NECK * SIZE * 3);
    expect(head((await pixels(short.png)).data).equals(head((await pixels(plain.png)).data))).toBe(true);
  }, 30_000);

  it('a whole garment takes the place of his body, in the colour drawn or another; a colour alone is his T-shirt\'s', async () => {
    const base = await walker();
    const pink = (await pixels((await dressed(SRC, base, { wear: 'sweater' })).png)).data;
    expect(share(pink, [252, 138, 188])).toBeGreaterThan(0.7);
    const blue = (await pixels((await dressed(SRC, base, { wear: 'sweater', colour: [126, 172, 232] })).png)).data;
    expect(share(blue, [126, 172, 232])).toBeGreaterThan(0.7);
    expect(share(blue, [252, 138, 188])).toBeLessThan(0.02);
    const tee = (await pixels((await dressed(SRC, base, { colour: [222, 96, 74] })).png)).data;
    expect(share(tee, [222, 96, 74])).toBeGreaterThan(0.35); // (his arms hang over it, and they keep their skin)
    expect(share((await pixels((await dressed(SRC, base, {})).png)).data, [222, 96, 74])).toBe(0);
  }, 30_000);

  it('glasses are a layer of their own, on his face and nowhere else', async () => {
    for (const name of ['shades', 'frames']) {
      const { data, info } = await sharp(await specs(SRC, name)).raw().toBuffer({ resolveWithObject: true });
      expect([info.width, info.height, info.channels]).toEqual([SIZE, SIZE, 4]);
      let ink = 0, low = 0;
      for (let k = 0; k < SIZE * SIZE; k++) if (data[k * 4 + 3] > 128) { ink++; if (k / SIZE > 560 || k / SIZE < 380) low++; }
      expect(ink, name).toBeGreaterThan(1500);
      expect(low, name).toBe(0); // between his brow and his mouth
    }
  }, 30_000);
});
