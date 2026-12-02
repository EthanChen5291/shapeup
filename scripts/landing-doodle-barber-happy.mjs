// The barber, pleased with the cut he has given: the same drawing as scripts/landing-doodles/
// barber.webp with his two dot eyes taken out and the owner's drawing of his eyes shut in a smile
// (two arches, the nearer eye's the wider) laid in their place.
//
//   node scripts/landing-doodle-barber-happy.mjs
//   node scripts/landing-doodles.mjs --only barber-happy
//
// scripts/landing-doodles/barber-eyes-drawn.png is his drawing as he sent it: see-through, drawn
// over a screenshot of the page 386x334 px in which the barber's ink ran from x 128 to 340 and
// began at y 45. On the page the barber is the strip's 300 px frame (his ink from x 46 to 254,
// from y 34), which is barber.webp's box [110, 50, 850] turned left to right: so the drawing is
// turned back, scaled, and laid where that puts it. Writes scripts/landing-doodles/
// barber-happy.webp; the bake then makes the three-frame strip public/landing_doodles/
// barber-happy.webp, bent by the same noise as the barber's own strip (so the two can be swapped
// on the page without his outline moving: only the eyes change, and like every other line they
// are drawn a little differently in each of the three frames).

import sharp from 'sharp';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = join(dirname(fileURLToPath(import.meta.url)), 'landing-doodles');
/** The drawing's face (and ground) colour. */
const FACE = 'rgb(236,241,235)';
/** His dot eyes in barber.webp, as boxes [left, top, right, bottom]. */
const EYES = [[352, 489, 396, 551], [550, 489, 594, 555]];
/** The barber's ink in the screenshot the eyes were drawn over ([left, right, top]), in the
    page's frame of him ([left, right, top], of 300), and that frame's box in barber.webp. */
const DRAWN_OVER = [128, 340, 45], ON_PAGE = [46, 254, 34], BOX = [110, 50, 850], FRAME = 300;

const { width, height } = await sharp(join(SRC, 'barber.webp')).metadata();
const drawn = sharp(join(SRC, 'barber-eyes-drawn.png'));
const shot = await drawn.metadata();
const perFrame = (DRAWN_OVER[1] - DRAWN_OVER[0]) / (ON_PAGE[1] - ON_PAGE[0]); // screenshot px for a frame px
const perSource = BOX[2] / FRAME; // source px for a frame px
const scale = perSource / perFrame;
// Where the screenshot's right edge and top lie in the source (its right edge is the turned picture's left).
const left = Math.round(BOX[0] + (FRAME - (ON_PAGE[0] + (shot.width - DRAWN_OVER[0]) / perFrame)) * perSource);
const top = Math.round(BOX[1] + (ON_PAGE[2] + (0 - DRAWN_OVER[2]) / perFrame) * perSource);
const eyes = await drawn.flop().resize(Math.round(shot.width * scale), Math.round(shot.height * scale), { kernel: 'cubic' }).png().toBuffer({ resolveWithObject: true });
const cut = { left: Math.max(0, -left), top: Math.max(0, -top) };
const inside = await sharp(eyes.data)
  .extract({ left: cut.left, top: cut.top, width: Math.min(eyes.info.width - cut.left, width - Math.max(0, left)), height: Math.min(eyes.info.height - cut.top, height - Math.max(0, top)) })
  .png().toBuffer();
const cover = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${EYES.map(([l, t, r, b]) => `<rect x="${l - 8}" y="${t - 8}" width="${r - l + 16}" height="${b - t + 16}" fill="${FACE}"/>`).join('')}</svg>`);
await sharp(join(SRC, 'barber.webp')).composite([{ input: cover }, { input: inside, left: Math.max(0, left), top: Math.max(0, top) }]).webp({ quality: 96 }).toFile(join(SRC, 'barber-happy.webp'));
console.log(`barber-happy: ${width}x${height}, eyes x${scale.toFixed(3)} at ${left},${top} → ${join(SRC, 'barber-happy.webp')}`);
