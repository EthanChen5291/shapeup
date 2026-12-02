// Dresses the landing's walkers (scripts/landing-doodles.mjs): the owner's drawings of clothes,
// a made-up face and glasses, laid on the bald walking doodle, and its torso made a little
// shorter or longer so the walkers are not all one height.
//
// The owner drew the pieces over a screenshot of one walker on the page (the bowl cut, mid-step:
// the page shows a walker a little larger than his frame and leaning six degrees). WORN is that
// screenshot's place in the walker's drawing, found by laying the screenshot's lines on the
// frame's (96% of them land); every piece is put back through it, so it sits on any walker where
// he drew it on that one.
//
// The pieces, in scripts/landing-doodles (each 310x462, clear where nothing is drawn):
//   wear-suit.png      a navy jacket, white shirt, red tie          (all of the body)
//   wear-sweater.png   a pink V-neck, long sleeves                  (all of the body)
//   wear-knit.png      a navy knit, white ribbed collar and cuffs   (all of the body)
//   wear-polo.png      a collar, placket and sleeve hem             (lines over the walker's own T-shirt)
//   face-lashes.png    lashes at the corners of the eyes, red lips
//   specs-shades.png   sunglasses
//   specs-frames.png   glasses

import sharp from 'sharp';
import { join } from 'node:path';

/** The walker's drawing (walker.webp) is this many px square; a frame shows FRAME_BOX of it at VIEW. */
const SIZE = 1092;
const FRAME = [270, 375], FRAME_BOX = { left: 222, top: 0, width: 740 };
const VIEW = FRAME[0] / FRAME_BOX.width;
/** His screenshot on the frame: the frame's foot (middle of its bottom edge) is at `foot` in the
    screenshot, the frame is `scale` times its size there and turned `lean` degrees (the walker's
    lean on that step). */
const WORN = { scale: 1.275, lean: -6, foot: [207.5, 463], width: 310, height: 462 };
/** Below this row of the walker's drawing is his body (his chin ends just above it, his
    shoulders start just below); the drawing ends, open, at HEM. */
export const NECK = 640, HEM = 1027;
/** The pieces' own colours, as he drew them: his line, the skin of the walker he drew on (it
    shows at an open collar), and each garment's cloth. */
const LINE = [22, 22, 24], DRAWN_SKIN = [142, 95, 58];
const CLOTH = { suit: [44, 44, 68], sweater: [252, 138, 188], knit: [44, 44, 68] };
/** The walker's own skin where no tone is given him (the drawing's pale pink). */
const PALE = [239, 227, 227];
/** Where the walker's mouth is in his drawing, and a point on his cheek beside it. */
const MOUTH = { left: 622, right: 692, top: 544, bottom: 580, skin: [700, 532] };
/** The pieces that are all of the body: the walker's own body is taken out from under them. */
const WHOLE = new Set(['suit', 'sweater', 'knit']);

const clamp = (v, lo = 0, hi = 255) => Math.max(lo, Math.min(hi, v));
const far = (data, k, c) => Math.hypot(data[k] - c[0], data[k + 1] - c[1], data[k + 2] - c[2]);

/** One of his pieces as he drew it: RGBA. `skin`: the tone the skin in it should be; `dye`: the
    colour its cloth should be, in place of the one he gave it; `wash`: a colour laid over what
    is white or grey in it (a collar drawn for a white shirt, on a shirt that is not white). */
async function piece(src, name, { skin, dye, wash } = {}) {
  const { data, info } = await sharp(join(src, `${name}.png`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== WORN.width || info.height !== WORN.height) throw new Error(`${name}.png is ${info.width}x${info.height}, not ${WORN.width}x${WORN.height}: it has to be drawn on the same screenshot`);
  const cloth = CLOTH[name.replace(/^wear-/, '')];
  for (let k = 0; k < data.length; k += 4) {
    if (data[k + 3] === 0) continue;
    if (far(data, k, LINE) < 26) continue; // his line stays his line
    if (skin && far(data, k, DRAWN_SKIN) < 46) {
      // (Shade for shade: the little light and dark there is in it is kept.)
      const shade = (data[k] + data[k + 1] + data[k + 2]) / (DRAWN_SKIN[0] + DRAWN_SKIN[1] + DRAWN_SKIN[2]);
      for (let c = 0; c < 3; c++) data[k + c] = clamp(Math.round(skin[c] * shade));
    } else if (wash && Math.min(data[k], data[k + 1], data[k + 2]) > 150 && Math.max(data[k], data[k + 1], data[k + 2]) - Math.min(data[k], data[k + 1], data[k + 2]) < 30) {
      for (let c = 0; c < 3; c++) data[k + c] = Math.round((data[k + c] * wash[c]) / 255);
    } else if (dye && cloth) {
      // How much of the pixel is cloth (the rest of it, at an edge, is line): that much takes the dye.
      const part = clamp((data[k] * cloth[0] + data[k + 1] * cloth[1] + data[k + 2] * cloth[2]) / (cloth[0] ** 2 + cloth[1] ** 2 + cloth[2] ** 2), 0, 1);
      const off = Math.hypot(data[k] - part * cloth[0], data[k + 1] - part * cloth[1], data[k + 2] - part * cloth[2]);
      if (off < 34 && part > 0.45) for (let c = 0; c < 3; c++) data[k + c] = clamp(Math.round(part * dye[c] + (1 - part) * LINE[c]));
    }
  }
  return data;
}

/** A piece put where it sits in the walker's drawing: RGBA, SIZE square. Below the foot of his
    screenshot (it was level; the frame leans in it) the piece is carried on straight down, so
    clothes reach the hem all the way across. */
function placed(data, { carry = false } = {}) {
  const out = Buffer.alloc(SIZE * SIZE * 4);
  const turn = (WORN.lean * Math.PI) / 180, cos = Math.cos(turn), sin = Math.sin(turn);
  const at = (x, y, c) => data[(y * WORN.width + x) * 4 + c];
  for (let Y = 0; Y < SIZE; Y++) {
    for (let X = 0; X < SIZE; X++) {
      const px = (X - FRAME_BOX.left) * VIEW - FRAME[0] / 2, py = (Y - FRAME_BOX.top) * VIEW - FRAME[1];
      const qx = WORN.scale * (cos * px - sin * py) + WORN.foot[0] - 0.5;
      let qy = WORN.scale * (sin * px + cos * py) + WORN.foot[1] - 0.5;
      if (carry && qy > WORN.height - 1.01 && Y > NECK) qy = WORN.height - 1.01;
      if (qx < 0 || qy < 0 || qx > WORN.width - 1.01 || qy > WORN.height - 1.01) continue;
      const x0 = Math.floor(qx), y0 = Math.floor(qy), fx = qx - x0, fy = qy - y0;
      // (Colour is weighed by how much of each pixel is there, so nothing clear bleeds in.)
      let alpha = 0; const sum = [0, 0, 0];
      for (const [dx, dy, w] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) {
        const a = (at(x0 + dx, y0 + dy, 3) / 255) * w;
        alpha += a;
        for (let c = 0; c < 3; c++) sum[c] += at(x0 + dx, y0 + dy, c) * a;
      }
      if (alpha < 0.004) continue;
      const k = (Y * SIZE + X) * 4;
      for (let c = 0; c < 3; c++) out[k + c] = Math.round(sum[c] / alpha);
      out[k + 3] = Math.round(alpha * 255);
    }
  }
  return out;
}

/** `over` (RGBA) laid on `under` (RGB), in place. */
function lay(under, over) {
  for (let k = 0; k < SIZE * SIZE; k++) {
    const a = over[k * 4 + 3] / 255;
    if (a === 0) continue;
    for (let c = 0; c < 3; c++) under[k * 3 + c] = Math.round(over[k * 4 + c] * a + under[k * 3 + c] * (1 - a));
  }
}

/** The walker's own T-shirt in the drawing: 1 where it is cloth, found by flooding from points
    on it with his line thickened to shut its breaks (a crayon line has them), stopped at the
    hem. Found once, on the drawing as it is (the pale skin is how cloth is told from arm). */
let shirt = null;
async function shirtOf(src) {
  if (shirt) return shirt;
  const { data: px } = await sharp(join(src, 'walker.webp')).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = SIZE, n = SIZE * SIZE;
  const grow = (map, by) => {
    let from = map;
    for (const stride of [1, w]) {
      const to = new Uint8Array(from);
      for (let k = 0; k < n; k++) if (from[k]) for (let d = -by; d <= by; d++) { const m = k + d * stride; if (m >= 0 && m < n && (stride !== 1 || Math.floor(m / w) === Math.floor(k / w))) to[m] = 1; }
      from = to;
    }
    return from;
  };
  const line = new Uint8Array(n);
  for (let k = 0; k < n; k++) line[k] = px[k * 3 + 1] < 150 ? 1 : 0;
  const wall = grow(line, 6);
  const cloth = (k) => px[k * 3 + 1] > 200 && px[k * 3] - px[k * 3 + 1] < 6; // light, and not the pink of skin
  const found = new Uint8Array(n);
  for (const [sx, sy] of [[400, 820], [590, 720], [470, 700], [540, 690]]) {
    const start = sy * w + sx;
    if (wall[start] || found[start] || !cloth(start)) continue;
    const patch = [start], seen = new Uint8Array(n); seen[start] = 1;
    let leaked = false;
    for (let at = 0; at < patch.length && !leaked; at++) {
      const k = patch[at], x = k % w, y = Math.floor(k / w);
      if (x < 180 || x > 760 || y < 520) leaked = true; // out of his body: the flood got through a break
      for (const m of [k - 1, k + 1, k - w, k + w]) {
        if (m < 0 || m >= n || seen[m] || wall[m] || !cloth(m) || Math.floor(m / w) >= HEM) continue;
        seen[m] = 1; patch.push(m);
      }
    }
    if (!leaked) for (const k of patch) found[k] = 1;
  }
  // Back out to the real lines (the thickened ones kept the flood off them); the skin stays out.
  const near = grow(found, 9);
  shirt = new Uint8Array(n);
  for (let k = 0; k < n; k++) shirt[k] = near[k] && Math.floor(k / w) <= HEM + 4 && !(px[k * 3] - px[k * 3 + 1] >= 5 && px[k * 3 + 1] > 150) ? 1 : 0;
  return shirt;
}

/**
 * A walker's body, dressed: PNG, SIZE wide, on white.
 *   base   the walker's drawing with his skin on (RGB, SIZE square)
 *   skin   that skin's tone, or nothing for the drawing's own pale pink
 *   wear   'suit' | 'sweater' | 'knit' (all of the body) or 'polo' (a collar on his own T-shirt)
 *   colour a colour for the cloth in place of the one drawn: the garment's, or with a polo or
 *          nothing worn, his own T-shirt's (a wash: his line shows through it)
 *   face   'lashes' (lashes and red lips; his own mouth is taken out from under the lips)
 *   tall   how long his torso is beside the drawing's (1): 0.7 is the client's, short
 * Returns { png, drop }: `drop` is how far down the frame the picture goes (walker px) for his
 * hem to be at the frame's foot, which is also how far down his head is.
 */
export async function dressed(src, base, { skin, wear, colour, face, tall = 1 } = {}) {
  const body = Buffer.from(base);
  const tone = skin ?? PALE;
  const whole = WHOLE.has(wear);
  if (colour && !whole) {
    const cloth = await shirtOf(src);
    for (let k = 0; k < SIZE * SIZE; k++) if (cloth[k]) for (let c = 0; c < 3; c++) body[k * 3 + c] = Math.round((body[k * 3 + c] * colour[c]) / 255);
  }
  if (wear) {
    if (whole) body.fill(255, NECK * SIZE * 3);
    lay(body, placed(await piece(src, `wear-${wear}`, { skin: tone, dye: whole ? colour : undefined, wash: whole ? undefined : colour }), { carry: whole }));
  }
  if (face) {
    // His own mouth, a small dark mark, would show through the lips: it is painted out in his skin.
    const at = (x, y) => (y * SIZE + x) * 3, cheek = at(MOUTH.skin[0], MOUTH.skin[1]);
    for (let y = MOUTH.top; y <= MOUTH.bottom; y++) for (let x = MOUTH.left; x <= MOUTH.right; x++) {
      if (body[at(x, y) + 1] < body[cheek + 1] - 24) for (let c = 0; c < 3; c++) body[at(x, y) + c] = body[cheek + c];
    }
    lay(body, placed(await piece(src, `face-${face}`)));
  }
  // His torso, shorter or longer: everything below his neck is drawn out or squeezed up to it.
  const long = Math.round((HEM + 2 - NECK) * tall);
  const upper = await sharp(body, { raw: { width: SIZE, height: SIZE, channels: 3 } }).extract({ left: 0, top: 0, width: SIZE, height: NECK }).png().toBuffer();
  const lower = await sharp(body, { raw: { width: SIZE, height: SIZE, channels: 3 } }).extract({ left: 0, top: NECK, width: SIZE, height: HEM + 2 - NECK }).resize(SIZE, long, { fit: 'fill' }).png().toBuffer();
  const png = await sharp({ create: { width: SIZE, height: NECK + long, channels: 3, background: '#fff' } })
    .composite([{ input: upper, left: 0, top: 0 }, { input: lower, left: 0, top: NECK }]).png().toBuffer();
  return { png, drop: HEM + 2 - NECK - long };
}

/** Glasses, where they sit in the walker's drawing (over his hair): PNG with clear ground, SIZE square. */
export async function specs(src, name) {
  return sharp(placed(await piece(src, `specs-${name}`)), { raw: { width: SIZE, height: SIZE, channels: 4 } }).png().toBuffer();
}
