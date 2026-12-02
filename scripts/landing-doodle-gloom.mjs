// The blue that comes over the client's face after the thumbs-up (the owner's drawing: streaks
// under his fringe and a wash over his glasses and cheeks), fitted to the drawing of him with
// his hair cut.
//
//   node scripts/landing-doodle-gloom.mjs
//   node scripts/landing-doodles.mjs --only me-gloom
//
// scripts/landing-doodles/gloom-drawn.png is his drawing as he sent it: transparent, drawn over a
// screenshot of the page 350x386 px in which the client's ink ran from x 112 to 312 and began at
// y 74. In scripts/landing-doodles/me-cut.webp that same ink runs from x 213 to 882 and begins at
// y 158: so the drawing is scaled by 669 / 200 and laid there. Written on white as
// scripts/landing-doodles/me-gloom.webp, framed exactly as me-cut.webp is; the bake then bends it
// by the same noise as the client's own strip, frame for frame, so the blue stays on his glasses
// as his lines move, and saves it see-through (public/landing_doodles/me-gloom.webp). (The small
// mouth and the bead of sweat that come with the blue are not in this picture: he drew three of
// each, one a frame (gloom-mouth-0..2.png, gloom-sweat-0..2.png), and the bake lays the right
// one into each frame: gloomParts in scripts/landing-doodles.mjs.)

import sharp from 'sharp';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = join(dirname(fileURLToPath(import.meta.url)), 'landing-doodles');
/** Where the client's ink is in the screenshot he drew over, and in me-cut.webp: [left, right, top]. */
const DRAWN_OVER = [112, 312, 74], IN_SOURCE = [213, 882, 158];

const scale = (IN_SOURCE[1] - IN_SOURCE[0]) / (DRAWN_OVER[1] - DRAWN_OVER[0]);
const frame = await sharp(join(SRC, 'me-cut.webp')).metadata();
const drawn = sharp(join(SRC, 'gloom-drawn.png'));
const { width, height } = await drawn.metadata();
const sized = await drawn.resize(Math.round(width * scale), Math.round(height * scale), { kernel: 'cubic' }).png().toBuffer({ resolveWithObject: true });
const left = Math.round(IN_SOURCE[0] - DRAWN_OVER[0] * scale), top = Math.round(IN_SOURCE[2] - DRAWN_OVER[2] * scale);
// (It hangs off the frame's left and top: cut to what is inside before laying it down.)
const cut = { left: Math.max(0, -left), top: Math.max(0, -top) };
const inside = await sharp(sized.data)
  .extract({ left: cut.left, top: cut.top, width: Math.min(sized.info.width - cut.left, frame.width - Math.max(0, left)), height: Math.min(sized.info.height - cut.top, frame.height - Math.max(0, top)) })
  .png().toBuffer();
await sharp({ create: { width: frame.width, height: frame.height, channels: 3, background: '#fff' } })
  .composite([{ input: inside, left: Math.max(0, left), top: Math.max(0, top) }])
  .webp({ quality: 96 })
  .toFile(join(SRC, 'me-gloom.webp'));
console.log(`me-gloom: ${frame.width}x${frame.height}, drawing x${scale.toFixed(3)} at ${left},${top} → ${join(SRC, 'me-gloom.webp')}`);
