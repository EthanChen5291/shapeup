#!/usr/bin/env node
// Makes the brush strokes the problem story's lane can use for its ground line
// (public/landing_doodles/line-*.webp; picked with StatLane's `line`): white, on nothing, wide and
// short, to be stretched along the lane.
//
//   thin  from scripts/landing-doodles/line-thin.png: a plain tapered pen line (drawn upright,
//         laid on its side here).
//   ink   from scripts/landing-doodles/line-ink.png: an ink stroke, heavy in the middle and
//         breaking up toward both ends.
//   dry   drawn here, not taken from a picture: a dry brush dragged left to right, solid where it
//         lands and scratchier as the paint runs out. (The reference for this one was a
//         watermarked stock preview, which is not ours to use, so its look is rebuilt from
//         noise: see `dry` below.)
//
// A source picture is black on white. Its darkness becomes the stroke's opacity, the colour
// becomes white, and the empty margin is trimmed.
//
//   node scripts/landing-lane-lines.mjs

import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';

const SRC = resolve('scripts/landing-doodles');
const OUT = resolve('public/landing_doodles');
const WIDE = 2400;
mkdirSync(OUT, { recursive: true });

/** White pixels with the given opacities, cut to where there is any, as a webp WIDE across. */
async function write(name, alpha, width, height) {
  let x0 = width, x1 = -1, y0 = height, y1 = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (alpha[y * width + x] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const rgba = Buffer.alloc(w * h * 4, 255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rgba[(y * w + x) * 4 + 3] = alpha[(y + y0) * width + x + x0];
  const tall = Math.max(8, Math.round((h * WIDE) / w));
  await sharp(rgba, { raw: { width: w, height: h, channels: 4 } }).resize(WIDE, tall, { fit: 'fill', kernel: 'lanczos3' }).webp({ quality: 90, alphaQuality: 92 }).toFile(resolve(OUT, `${name}.webp`));
  console.log(`${name}.webp ${WIDE}x${tall}`);
}

/** A black-on-white picture's darkness as opacity (the paper's grey cast and soft halo dropped). */
async function fromPicture(name, file, { turn = 0 } = {}) {
  const { data, info } = await sharp(resolve(SRC, file)).flatten({ background: '#fff' }).rotate(turn).greyscale().raw().toBuffer({ resolveWithObject: true });
  const alpha = new Uint8Array(info.width * info.height);
  for (let i = 0; i < alpha.length; i++) alpha[i] = Math.max(0, Math.min(255, Math.round((255 - data[i * info.channels] - 26) * 1.3)));
  await write(name, alpha, info.width, info.height);
}

/** Repeatable noise: a hash of whole numbers, and a smooth walk between its values. */
const hash = (a, b = 0) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
const walk = (at, seed) => { const k = Math.floor(at), u = at - k, s = u * u * (3 - 2 * u); return hash(k, seed) * (1 - s) + hash(k + 1, seed) * s; };

/** A dry brush dragged from the left: a band with a slightly wandering middle and uneven edges,
    made of bristle tracks that each run solid at first and break into dashes as the paint thins,
    the outer bristles first; it lands blunt and leaves ragged. */
async function dry(name) {
  const width = WIDE, height = 110;
  const alpha = new Uint8Array(width * height);
  for (let x = 0; x < width; x++) {
    const along = x / width;
    const mid = height / 2 + (walk(x / 310, 1) - 0.5) * 9;
    const half = 23 + (walk(x / 170, 2) - 0.5) * 7 - Math.max(0, along - 0.86) * 60;
    const thin = 0.07 + 0.5 * along ** 2.6; // how far the paint has run out: little until late
    for (let y = 0; y < height; y++) {
      const off = (y - mid) / Math.max(1, half); // -1 to 1 across the band
      const edge = Math.abs(off);
      if (edge > 1.25) continue;
      const track = Math.floor(y / 1.6 + (walk(x / 900, 3) - 0.5) * 3); // the bristle this row belongs to
      const load = hash(track, 7) * 0.75 + 0.25; // how much paint that bristle carries
      const skip = walk(x / (26 + 60 * hash(track, 11)), 20 + track); // its dashes along the stroke
      let on = skip * load > thin * (0.55 + 0.9 * edge ** 2) ? 1 : 0;
      // The edge itself is torn, not ruled.
      if (edge > 0.8) on *= walk(x / 7, 40 + track) > (edge - 0.8) / 0.45 ? 1 : 0;
      // It lands blunt: a rounded, solid start. It leaves in bristle ends.
      if (x < 26) on = Math.hypot((26 - x) / 26, off) < 1 ? 1 : 0;
      if (along > 0.955) on *= hash(track, 13) > (along - 0.955) / 0.045 ? 1 : 0;
      alpha[y * width + x] = on ? 255 : 0;
    }
  }
  // A touch of blur so the bristle ends are not stair-stepped once it is scaled.
  // (Kept to one channel: sharp hands a blurred grey picture back as three otherwise.)
  const soft = await sharp(Buffer.from(alpha), { raw: { width, height, channels: 1 } }).blur(0.6).toColourspace('b-w').raw().toBuffer();
  await write(name, soft, width, height);
}

await fromPicture('line-thin', 'line-thin.png', { turn: 90 });
await fromPicture('line-ink', 'line-ink.png');
await dry('line-dry');
