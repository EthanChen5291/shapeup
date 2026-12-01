// The story's scissors cursor, from the owner's two drawings (red handles): open, and shut.
//
//   node scripts/landing-doodle-scissors.mjs     then     node scripts/landing-doodles.mjs
//
// scripts/landing-doodles/scissors-open-drawn.png is used as drawn. In scissors-shut-drawn.png
// the dark outline had been rubbed out by accident (only the fills were left: the red handle,
// the two blades, a small dark dot in each finger hole), so it is put back here to match the
// open one: every gap shut in by the drawing (the finger holes, the pin) is filled dark, and a
// dark line as heavy as the open one's is laid round the whole shape, which also closes the slit
// between the blades. The specks of white left by the handle where the line was rubbed away are
// painted the handle's red, and so is the handle's tip where a blade's white lies over it (it is
// red in the open drawing, and the two are shown one after the other). He drew them pointing up and to the right; they are turned a quarter turn
// here to point up and to the left, where the cursor acts. Both are written on white
// (scissors-open.webp, scissors-shut.webp) for the bake, which frames them the same.
// (A corrected drawing of the shut one's fills only has to replace scissors-shut-drawn.png.)

import sharp from 'sharp';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = join(dirname(fileURLToPath(import.meta.url)), 'landing-doodles');
const LINE = [31, 38, 40];

const open = await sharp(join(SRC, 'scissors-open-drawn.png')).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const shut = await sharp(join(SRC, 'scissors-shut-drawn.png')).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { width, height } = shut.info, count = width * height;
const isLine = (px, k) => px[k * 4 + 3] > 128 && px[k * 4] < 90 && px[k * 4 + 1] < 90;
const isRed = (px, k) => px[k * 4 + 3] > 128 && px[k * 4] > 200 && px[k * 4 + 1] < 140;

// How heavy the open one's line is, and how far it stands out past the red: measured along the
// row through the middle of its upper finger loop, from the left.
let outside = 11, weight = 22;
{
  const px = open.data;
  let top = height, bottom = 0;
  for (let k = 0; k < count; k++) if (isRed(px, k) && k % width < width * 0.45) { const y = Math.floor(k / width); top = Math.min(top, y); bottom = Math.max(bottom, y); }
  const y = Math.round(top + (bottom - top) * 0.3);
  let first = -1, red = -1;
  for (let x = 0; x < width && red < 0; x++) { const k = y * width + x; if (first < 0 && isLine(px, k)) first = x; if (first >= 0 && isRed(px, k)) red = x; }
  if (first >= 0 && red > first) weight = red - first;
  // In the shut drawing the red is whole (its edge was not under the line), so the line sat
  // across that edge: find how far out by comparing where each drawing starts on that row.
  let shutRed = -1;
  for (let x = 0; x < width && shutRed < 0; x++) if (isRed(shut.data, y * width + x)) shutRed = x;
  if (shutRed > first) outside = shutRed - first;
  console.log(`open line: ${weight} px heavy on row ${y}; it stands ${outside} px outside the shut drawing's red`);
}

const grow = (map, by, shrink = false) => {
  // A round brush, near enough: every pixel within `by` of the shape (or, shrinking, of its outside).
  const want = shrink ? 0 : 1, out = new Uint8Array(map);
  for (let k = 0; k < count; k++) {
    if (map[k] !== want) continue;
    const x = k % width, y = Math.floor(k / width);
    for (let dy = -by; dy <= by; dy++) for (let dx = -by; dx <= by; dx++) {
      if (dx * dx + dy * dy > by * by) continue;
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && nx < width && ny >= 0 && ny < height) out[ny * width + nx] = want;
    }
  }
  return out;
};

const px = shut.data;
const painted = new Uint8Array(count);
for (let k = 0; k < count; k++) painted[k] = px[k * 4 + 3] > 100 ? 1 : 0;
// What is clear and reachable from the picture's edge is outside; clear and not reachable is a
// gap shut in by the drawing: a finger hole, or the pin.
const outsideMap = new Uint8Array(count), queue = [];
const visit = (k) => { if (!outsideMap[k] && !painted[k]) { outsideMap[k] = 1; queue.push(k); } };
for (let x = 0; x < width; x++) { visit(x); visit((height - 1) * width + x); }
for (let y = 0; y < height; y++) { visit(y * width); visit(y * width + width - 1); }
while (queue.length) { const k = queue.pop(), x = k % width; if (x > 0) visit(k - 1); if (x < width - 1) visit(k + 1); if (k >= width) visit(k - width); if (k < count - width) visit(k + width); }
const whole = new Uint8Array(count), gap = new Uint8Array(count);
for (let k = 0; k < count; k++) { whole[k] = outsideMap[k] ? 0 : 1; gap[k] = !outsideMap[k] && !painted[k] ? 1 : 0; }
// The line: from `outside` px beyond the shape to (weight - outside) px inside it.
const outer = grow(whole, outside), inner = grow(whole, Math.max(1, weight - outside), true);
// The finger holes are dark right across, as in the open drawing: the gap, the dot left in it, and a little of the red's rim.
const holes = grow(gap, 3);

// The specks: small pieces of white paint (the blades are large ones) are the handle's red.
const RED = [249, 82, 88];
const speck = new Uint8Array(count);
{
  const white = new Uint8Array(count), seen = new Uint8Array(count);
  for (let k = 0; k < count; k++) white[k] = px[k * 4 + 3] > 100 && px[k * 4] > 225 && px[k * 4 + 1] > 225 && px[k * 4 + 2] > 225 ? 1 : 0;
  for (let start = 0; start < count; start++) {
    if (!white[start] || seen[start]) continue;
    const piece = [start]; seen[start] = 1;
    for (let at = 0; at < piece.length; at++) {
      const k = piece[at], x = k % width;
      for (const n of [x > 0 ? k - 1 : -1, x < width - 1 ? k + 1 : -1, k - width, k + width]) {
        if (n < 0 || n >= count || !white[n] || seen[n]) continue;
        seen[n] = 1; piece.push(n);
      }
    }
    // (A speck lies against the red; a piece of blade that small does not count unless most of its edge does.)
    let edge = 0, onRed = 0, sx = 0, sy = 0;
    for (const k of piece) {
      const x = k % width; sx += x; sy += Math.floor(k / width);
      for (const n of [x > 0 ? k - 1 : -1, x < width - 1 ? k + 1 : -1, k - width, k + width]) {
        if (n < 0 || n >= count || white[n]) continue;
        // (Reddish counts: where the white meets the red the pixels between are a pink blend of the two.)
        edge++; if (px[n * 4 + 3] > 100 && px[n * 4] - px[n * 4 + 1] > 50) onRed++;
      }
    }
    const against = edge ? onRed / edge : 0;
    console.log(`white piece: ${piece.length} px at ${Math.round(sx / piece.length)}, ${Math.round(sy / piece.length)}, ${Math.round(against * 100)}% of its edge on red`);
    if (piece.length < 700 && against > 0.1) for (const k of piece) speck[k] = 1;
  }
}

const out = Buffer.alloc(count * 3, 255);
for (let k = 0; k < count; k++) {
  const dark = (outer[k] && !inner[k]) || holes[k] || isLine(px, k);
  const a = px[k * 4 + 3] / 255;
  // The handle keeps its red tip, up to where the blades leave it, as in the open drawing: where
  // that one is red and this one's fill is the white of a blade laid over it, it is red here too.
  const tip = isRed(open.data, k) && px[k * 4 + 3] > 100 && px[k * 4] > 200 && px[k * 4 + 1] > 200;
  for (let c = 0; c < 3; c++) out[k * 3 + c] = dark ? LINE[c] : speck[k] || tip ? RED[c] : Math.round(px[k * 4 + c] * a + 255 * (1 - a));
}
// (rotate(270): a quarter turn anticlockwise.)
await sharp(out, { raw: { width, height, channels: 3 } }).blur(0.6).rotate(270).webp({ quality: 95 }).toFile(join(SRC, 'scissors-shut.webp'));
await sharp(join(SRC, 'scissors-open-drawn.png')).flatten({ background: '#fff' }).rotate(270).webp({ quality: 95 }).toFile(join(SRC, 'scissors-open.webp'));

// One frame for both, for CURSORS in landing-doodles.mjs, in the turned pictures (which are
// `height` wide): a point (x, y) is at (y, width - 1 - x) there.
let x0 = 1e9, x1 = 0, y0 = 1e9, y1 = 0;
for (let k = 0; k < count; k++) if (outer[k] || open.data[k * 4 + 3] > 100) {
  const x = Math.floor(k / width), y = width - 1 - (k % width);
  x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
}
const size = Math.max(x1 - x0, y1 - y0) + 64;
console.log(`turned pictures are ${height} px wide; frame for both: [${Math.round((x0 + x1) / 2 - size / 2)}, ${Math.round((y0 + y1) / 2 - size / 2)}, ${size}]`);
