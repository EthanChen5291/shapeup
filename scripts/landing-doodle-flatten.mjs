// Redraws a crayon doodle in the style of the owner's own drawings (scripts/landing-doodles/me.webp):
// flat fills and a thick, even outline, no crayon grain and no shading.
//
//   node scripts/landing-doodle-flatten.mjs scripts/landing-doodles/barber-crayon.webp scripts/landing-doodles/barber.webp
//
// It was written for the barber (drawn in crayon by Gemini from the owner's drawings), and what it
// does is tuned to that picture: everything inked becomes one flat line colour, the client's
// charcoal (the hair, with its grey "fade" patch and its speckle, comes out a single shape, black
// inside its outline as the client's is), the lines are thickened to the weight of the client's,
// the apron below the neck is filled a flat grey inside its outline, the grey shadow on the neck
// goes, and the mouth is taken off (the client has none). Then
// `node scripts/landing-doodles.mjs` bakes the result into the page's strips.

import sharp from 'sharp';

const [from, to] = process.argv.slice(2);
if (!from || !to) { console.error('usage: node scripts/landing-doodle-flatten.mjs <in> <out>'); process.exit(1); }

const GROUND = [236, 241, 235]; // the paper of the source drawings
// The client's line and the fill of his hair, measured from me.webp (medians over his outlines
// and over the middle of his hair).
const INK = [34, 38, 40];
const HAIR = [10, 10, 10];
/** The hair is filled this far in from its edge, which leaves its outline in the line colour. */
const HAIR_LINE = 16;
const APRON = [86, 88, 96];
/** Lighter than this is paper (the neck's shadow is 207, the faintest crayon about 150). */
const INK_BELOW = 185;
/** How much the lines are thickened (px each side): the barber's 14 px line to the client's weight. */
const THICKEN = 4;
/** The apron: dark below this row, and filled this far in from its edge (so, its outline's width). */
const APRON_FROM = 800;
const APRON_LINE = 20;
/** The mouth is the loose piece of ink whose middle falls in this box [left, top, right, bottom]. */
const MOUTH = [400, 585, 580, 675];

const { data, info } = await sharp(from).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const { width, height } = info, count = width * height;

// Grow (or, with `shrink`, shrink) a 0/1 map by `by` px, as a disc near enough: two passes each way.
function grow(map, by, shrink = false) {
  let at = map;
  const want = shrink ? 0 : 1;
  for (const stride of [1, width]) {
    const next = new Uint8Array(at);
    for (let k = 0; k < count; k++) {
      if (at[k] !== want) continue;
      for (let d = -by; d <= by; d++) {
        const n = k + d * stride;
        if (n < 0 || n >= count) continue;
        if (stride === 1 && Math.floor(n / width) !== Math.floor(k / width)) continue;
        next[n] = want;
      }
    }
    at = next;
  }
  return at;
}

let ink = new Uint8Array(count);
for (let k = 0; k < count; k++) ink[k] = data[k * 3 + 1] < INK_BELOW ? 1 : 0;

// Loose pieces of ink: specks go, and so does the mouth; the eyes stay.
const seen = new Uint8Array(count);
for (let start = 0; start < count; start++) {
  if (!ink[start] || seen[start]) continue;
  const piece = [start]; seen[start] = 1;
  let sumX = 0, sumY = 0;
  for (let at = 0; at < piece.length; at++) {
    const k = piece[at], x = k % width;
    sumX += x; sumY += Math.floor(k / width);
    for (const n of [x > 0 ? k - 1 : -1, x < width - 1 ? k + 1 : -1, k - width, k + width]) {
      if (n < 0 || n >= count || !ink[n] || seen[n]) continue;
      seen[n] = 1; piece.push(n);
    }
  }
  const x = sumX / piece.length, y = sumY / piece.length;
  const mouth = piece.length < 20000 && x > MOUTH[0] && x < MOUTH[2] && y > MOUTH[1] && y < MOUTH[3];
  if (piece.length < 60 || mouth) { for (const k of piece) ink[k] = 0; if (mouth) console.log(`mouth removed (${piece.length} px at ${Math.round(x)}, ${Math.round(y)})`); }
}

// Close the grain (the speckle in the hair and its grey patch), knock off the stray whiskers,
// then put on the weight.
ink = grow(grow(ink, 5), 5, true);
ink = grow(grow(ink, 2, true), 2);
ink = grow(ink, THICKEN);

// The apron's fill: the dark mass below the neck, in from its edge by the width of a line.
const low = new Uint8Array(count);
for (let k = APRON_FROM * width; k < count; k++) low[k] = ink[k];
// (So the fill runs off the bottom of the picture as the drawing does, the last rows count as dark.)
const fill = grow(low, APRON_LINE, true);
for (let k = 0; k < APRON_FROM * width + APRON_LINE * width; k++) fill[k] = 0;

// The hair's fill: the one big mass of ink above the neck, in from its edge by the width of a
// line. (The eyes are masses too, but small: they stay the line's colour.)
const high = new Uint8Array(count);
for (let k = 0; k < APRON_FROM * width; k++) high[k] = ink[k];
const hair = grow(high, HAIR_LINE, true);
{
  const done = new Uint8Array(count);
  for (let start = 0; start < count; start++) {
    if (!hair[start] || done[start]) continue;
    const piece = [start]; done[start] = 1;
    for (let at = 0; at < piece.length; at++) {
      const k = piece[at], x = k % width;
      for (const n of [x > 0 ? k - 1 : -1, x < width - 1 ? k + 1 : -1, k - width, k + width]) {
        if (n < 0 || n >= count || !hair[n] || done[n]) continue;
        done[n] = 1; piece.push(n);
      }
    }
    if (piece.length < 5000) for (const k of piece) hair[k] = 0;
  }
}

// The cut-off leaves stair-steps and square corners. Blurring a shape and cutting it off again
// half way rounds them, the way a marker's tip does; a last slight blur gives the edge its softness.
async function rounded(map) {
  const grey = Buffer.from(map.map((v) => v * 255));
  const round = await sharp(grey, { raw: { width, height, channels: 1 } }).blur(4).threshold(128).blur(1).extractChannel(0).raw().toBuffer();
  return round; // 0 to 255: how much of the pixel the shape covers
}
const inkCover = await rounded(ink), fillCover = await rounded(fill), hairCover = await rounded(hair);

const out = Buffer.alloc(count * 3);
for (let k = 0; k < count; k++) {
  const a = inkCover[k] / 255, f = fillCover[k] / 255, d = hairCover[k] / 255;
  for (let c = 0; c < 3; c++) {
    // Inside an outline the line gives way to the fill: the apron's grey, the hair's black.
    const line = INK[c] + (APRON[c] - INK[c]) * f + (HAIR[c] - INK[c]) * d;
    out[k * 3 + c] = Math.round(GROUND[c] + (line - GROUND[c]) * a);
  }
}
await sharp(out, { raw: { width, height, channels: 3 } }).webp({ quality: 92 }).toFile(to);
console.log(`${from} → ${to} (${width}x${height})`);
