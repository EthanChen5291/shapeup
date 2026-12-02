// The three signs the lane's facts are written on (components/StatLane; public/landing_signs/):
// blank plates in the manner of the owner's three reference pictures, so that the grain, the
// paint and the angle are a real sign's and only the words (set live, over them) are ours.
//
//   node scripts/landing-signs.mjs                       the plates, from the blanks kept in scripts/landing-signs/
//   node scripts/landing-signs.mjs --generate <folder>   the blanks again, from the references (fal; needs FAL_KEY; costs credits)
//
// The references are not kept in the repository (they are other people's pictures). The folder
// holds them as ref-0.jpeg (a grainy print poster: off-white paper, a green band), ref-1.jpeg (a
// green safety sign: cream letters, four holes) and ref-2.jpeg (a red DO NOT ENTER road sign
// photographed from below in warm light, with figures stuck on it). An image model takes the
// words and the figures out of them (BLANKS: what it is asked for), and what it gives back is
// kept (scripts/landing-signs/*.png), so the plates can be made again without it:
//
// - poster.webp: a sheet of the poster's paper with a band of its green ink across the lower half.
// - plate.webp: the safety sign, blank, cut to its rounded edge.
// - road.webp: the road sign, blank, cut out of the flat magenta it was put on.

import sharp from 'sharp';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'scripts/landing-signs'), OUT = join(ROOT, 'public/landing_signs');
const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? null : process.argv[i + 1]; };

/** What the image model is asked for, and of which reference. */
export const BLANKS = {
  paper: { ref: 'ref-0.jpeg', prompt: 'Use the attached poster only as a material reference. Make a blank sheet of the same printed paper: an off-white, very slightly warm grey paper with the same fine speckled grain, tiny dark flecks and fibres, and soft uneven offset-print texture as the white areas of the poster. No text, no letters, no shapes, no figures, no border, no signature: only the empty paper, photographed flat and straight-on in even light, filling the whole frame edge to edge. Landscape, 3:2.' },
  ink: { ref: 'ref-0.jpeg', prompt: 'Use the attached poster only as a material reference. Make a sheet of paper printed all over, edge to edge, with the same solid green ink as the green band in the middle of the poster: the same green, the same fine paper grain showing through the ink, the same tiny lighter speckles and slight unevenness of a risograph or offset print. No text, no letters, no shapes, no figures, no border: only the flat green printed surface, photographed straight-on in even light, filling the whole frame. Landscape, 3:2.' },
  plate: { ref: 'ref-1.jpeg', prompt: 'Edit the attached photo of a green safety sign. Remove the words "STAIRS TO FIRE EXIT" and the stairs pictogram completely, filling those areas with the same green surface so that the sign is blank. Keep everything else exactly as it is: the green plate with its fine printed texture and soft sheen, the pale cream vertical divider bar, the off-white rounded border, the four mounting holes, the straight-on angle, the framing and the white background. Do not add any text, letter or symbol.' },
  road: { ref: 'ref-2.jpeg', prompt: 'Edit the attached photo of a red DO NOT ENTER road sign. Remove the four black stick figures and the small sticker entirely. Remove the words "DO NOT" and "ENTER", filling those areas with the same red, so that the red disc is blank except for its white horizontal bar. Keep the white horizontal bar, the red disc, the cream square plate with the second plate behind it, the bolts, the scratches and weathering of real painted metal, and keep exactly the same camera angle, perspective and framing. Change the light from warm golden hour to neutral overcast daylight: the plate off-white to pale cream instead of yellow, the red a clean traffic red. Remove the post and the whole background (sky, palm trees, buildings) and replace everything that is not the sign with a perfectly flat, uniform, solid magenta (#FF00FF) so that the sign can be cut out. No text, letters or figures anywhere.' },
};
const MODEL = 'fal-ai/nano-banana-pro/edit';

async function generate(refs) {
  for (const file of ['.env.local', '.env']) {
    if (!existsSync(join(ROOT, file))) continue;
    for (const line of readFileSync(join(ROOT, file), 'utf8').split('\n')) { const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/); if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, ''); }
  }
  if (!process.env.FAL_KEY) throw new Error('FAL_KEY not found in the environment or .env.local / .env');
  const only = arg('only')?.split(',');
  await Promise.all(Object.entries(BLANKS).filter(([name]) => !only || only.includes(name)).map(async ([name, { ref, prompt }]) => {
    const image = `data:image/jpeg;base64,${readFileSync(join(refs, ref)).toString('base64')}`;
    const res = await fetch(`https://fal.run/${MODEL}`, { method: 'POST', headers: { Authorization: `Key ${process.env.FAL_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify({ prompt, image_urls: [image], num_images: 1, output_format: 'png' }) });
    if (!res.ok) throw new Error(`${name}: ${res.status} ${(await res.text()).slice(0, 300)}`);
    const url = (await res.json()).images?.[0]?.url;
    if (!url) throw new Error(`${name}: no image came back`);
    writeFileSync(join(SRC, `${name}.png`), Buffer.from(await (await fetch(url)).arrayBuffer()));
    console.log('blank', name);
  }));
}

const raw = async (file) => { const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true }); return { data, w: info.width, h: info.height }; };
const webp = (image) => image.webp({ quality: 88, alphaQuality: 95, effort: 6 });

// ── the poster ──────────────────────────────────────────────────────────────────────────────
/** The sheet (px); where its green band is on it (shares of its width and height); and how much
    the ink is deepened: the caption on it is white, and as the ink came white was 3.8 to 1
    against it (small letters want 4.5). */
export const POSTER = { size: [900, 600], band: { left: 0.028, right: 0.972, top: 0.5, bottom: 0.955 }, deepen: 0.91 };
async function poster() {
  const [w, h] = POSTER.size, { band } = POSTER;
  const box = { left: Math.round(band.left * w), top: Math.round(band.top * h), width: Math.round((band.right - band.left) * w), height: Math.round((band.bottom - band.top) * h) };
  // (The ink came back as a printed sheet on a white table: its middle is taken, well inside its edges.)
  const ink = await sharp(join(SRC, 'ink.png')).extract({ left: 190, top: 150, width: 880, height: 548 }).resize(box.width, box.height, { fit: 'cover' }).linear(POSTER.deepen, 0).toBuffer();
  const paper = await sharp(join(SRC, 'paper.png')).resize(w, h, { fit: 'cover' }).toBuffer();
  await webp(sharp(paper).composite([{ input: ink, left: box.left, top: box.top }])).toFile(join(OUT, 'poster.webp'));
  return { size: POSTER.size, band };
}

// ── the safety plate ────────────────────────────────────────────────────────────────────────
const greenish = (d, i) => d[i + 1] > d[i] + 25 && d[i + 1] > d[i + 2] + 15;
const creamish = (d, i) => d[i] > 200 && d[i + 1] > 200 && d[i + 2] > 120 && d[i + 2] < 215 && d[i] - d[i + 2] > 30;
/** The plate's border, beyond its green, as a share of the green's height; its corner's radius, of
    its own height; and how much its green is darkened: as it came, the cream of its letters was
    2.8 to 1 against it, and large letters want 3 to 1 at the least. */
const PLATE = { border: 0.062, radius: 0.085, deepen: 0.9 };
async function plate() {
  const { data, w, h } = await raw(join(SRC, 'plate.png'));
  let x0 = w, x1 = 0, y0 = h, y1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (greenish(data, (y * w + x) * 3)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const edge = Math.round((y1 - y0) * PLATE.border);
  const box = { left: Math.max(0, x0 - edge), top: Math.max(0, y0 - edge) };
  box.width = Math.min(w, x1 + edge + 1) - box.left; box.height = Math.min(h, y1 + edge + 1) - box.top;
  const r = Math.round(box.height * PLATE.radius);
  const mask = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${box.width}" height="${box.height}"><rect x="0.5" y="0.5" width="${box.width - 1}" height="${box.height - 1}" rx="${r}" fill="#fff"/></svg>`)).extractChannel(0).raw().toBuffer();
  const cut = Buffer.alloc(box.width * box.height * 4);
  for (let y = 0; y < box.height; y++) for (let x = 0; x < box.width; x++) {
    const from = ((box.top + y) * w + box.left + x) * 3, to = (y * box.width + x) * 4;
    const k = greenish(data, from) ? PLATE.deepen : 1;
    cut[to] = data[from] * k; cut[to + 1] = data[from + 1] * k; cut[to + 2] = data[from + 2] * k; cut[to + 3] = mask[y * box.width + x];
  }
  await webp(sharp(cut, { raw: { width: box.width, height: box.height, channels: 4 } }).resize({ width: 1100 })).toFile(join(OUT, 'plate.webp'));
  // The divider: the cream columns along the plate's middle row.
  const mid = Math.round((y0 + y1) / 2), cream = [];
  for (let x = x0; x <= x1; x++) if (creamish(data, (mid * w + x) * 3)) cream.push(x);
  const share = (x) => +((x - box.left) / box.width).toFixed(4);
  return { size: [1100, Math.round((1100 * box.height) / box.width)], green: { left: share(x0), right: share(x1 + 1), top: +((y0 - box.top) / box.height).toFixed(4), bottom: +((y1 + 1 - box.top) / box.height).toFixed(4) }, divider: { left: share(cream[0]), right: share(cream[cream.length - 1] + 1) } };
}

// ── the road sign ───────────────────────────────────────────────────────────────────────────
/** A line through points, least squares: v = a + b u. */
const line = (points) => { const n = points.length, su = points.reduce((s, p) => s + p[0], 0), sv = points.reduce((s, p) => s + p[1], 0), suu = points.reduce((s, p) => s + p[0] * p[0], 0), suv = points.reduce((s, p) => s + p[0] * p[1], 0); const b = (n * suv - su * sv) / (n * suu - su * su); return { a: (sv - b * su) / n, b }; };
/** How much of a pixel is the magenta it was put on (0: none, 1: all): the least of its red and blue, over its green. */
const keyed = (d, i) => Math.max(0, Math.min(1, (Math.min(d[i], d[i + 2]) - d[i + 1] - 24) / 190));
/** The red disc's bar, found on a cut-out road sign (rgba): its edges' middles and leans. (Also what the test measures.) */
export function barOf(data, w, h, channels = 4) {
  const at = (x, y) => (Math.round(y) * w + Math.round(x)) * channels;
  const red = (x, y) => data[at(x, y)] > 120 && data[at(x, y) + 1] < 90 && data[at(x, y) + 2] < 100 && (channels < 4 || data[at(x, y) + 3] > 200);
  const pale = (x, y) => data[at(x, y) + 1] > 150 && data[at(x, y) + 2] > 140;
  // Down each column through the disc: red, then the bar's top edge, the bar, its bottom edge, red again.
  const tops = [], bottoms = [];
  for (let x = Math.round(w * 0.28); x <= w * 0.72; x += Math.max(1, Math.round(w / 60))) {
    let y = Math.round(h * 0.2); while (y < h * 0.6 && !red(x, y)) y++;
    while (y < h * 0.7 && !(pale(x, y) && pale(x, y + 3))) y++;
    const top = y; while (y < h * 0.8 && !(red(x, y) && red(x, y + 3))) y++;
    if (top < h * 0.7 && y < h * 0.8) { tops.push([x, top]); bottoms.push([x, y]); }
  }
  const top = line(tops), bottom = line(bottoms), cx = w / 2;
  return { top: (top.a + top.b * cx) / h, bottom: (bottom.a + bottom.b * cx) / h, lean: (Math.atan(top.b) * 180) / Math.PI, leanBelow: (Math.atan(bottom.b) * 180) / Math.PI };
}
/** The 3x3 map (a homography, its last entry 1) that takes the four `from` points to the four `to` points. */
export function mapOf(from, to) {
  const m = [];
  from.forEach(([x, y], i) => { const [u, v] = to[i]; m.push([x, y, 1, 0, 0, 0, -x * u, -y * u, u], [0, 0, 0, x, y, 1, -x * v, -y * v, v]); });
  for (let i = 0; i < 8; i++) {
    let top = i; for (let k = i + 1; k < 8; k++) if (Math.abs(m[k][i]) > Math.abs(m[top][i])) top = k;
    [m[i], m[top]] = [m[top], m[i]];
    for (let k = 0; k < 8; k++) if (k !== i) { const f = m[k][i] / m[i][i]; for (let j = i; j < 9; j++) m[k][j] -= f * m[i][j]; }
  }
  return m.map((row, i) => row[8] / row[i]);
}
/** Where the map `h` takes a point. */
export const mapped = ([a, b, c, d, e, f, g, k], [x, y]) => { const w = g * x + k * y + 1; return [(a * x + b * y + c) / w, (d * x + e * y + f) / w]; };
/** The plate's four corners (top left, top right, bottom right, bottom left: where its straight
    edges would meet, its rounding left off), found on a cut-out road sign (rgba), as shares of
    the picture's width and height. The plate is a square seen from below and to one side: these
    four are what the words' own square is laid onto. (Also what the test measures.) */
export function cornersOf(data, w, h) {
  const solid = (x, y) => data[(y * w + x) * 4 + 3] > 128;
  const edge = (along, across, first) => { // v = a + b u along each side, from the first solid pixel in from outside
    const points = [];
    for (let u = Math.round(along * 0.25); u <= along * 0.75; u += Math.max(1, Math.round(along / 50))) {
      for (let k = 0; k < across; k++) { const v = first ? k : across - 1 - k; if (solid(...(along === w ? [u, v] : [v, u]))) { points.push([u, v]); break; } }
    }
    return line(points);
  };
  const top = edge(w, h, true), bottom = edge(w, h, false), left = edge(h, w, true), right = edge(h, w, false); // top/bottom: y = a + b x; left/right: x = a + b y
  const meet = (flat, steep) => { const y = (flat.a + flat.b * steep.a) / (1 - flat.b * steep.b); return [(steep.a + steep.b * y) / w, y / h]; };
  return [meet(top, left), meet(top, right), meet(bottom, right), meet(bottom, left)];
}
/** The road sign as the stylesheet draws it: this wide (px; its height by the picture's shape). The
    words are set on a square of that width and laid onto the plate by `matrix` (a CSS matrix3d). */
export const ROAD_WIDE = 215;
export function roadFace(corners, size, bar) {
  const tall = (ROAD_WIDE * size[1]) / size[0], S = ROAD_WIDE;
  const quad = corners.map(([x, y]) => [x * ROAD_WIDE, y * tall]);
  const h = mapOf([[0, 0], [S, 0], [S, S], [0, S]], quad), back = mapOf(quad, [[0, 0], [S, 0], [S, S], [0, S]]);
  const [a, b, c, d, e, f, g, k] = h;
  const n = (v) => +v.toFixed(6);
  // Where the bar's edges are on the words' square (shares of its side), at its middle.
  const mid = ROAD_WIDE / 2, onFace = (y) => +(mapped(back, [mid, y * tall])[1] / S).toFixed(4);
  return { matrix: `matrix3d(${[a, d, 0, g, b, e, 0, k, 0, 0, 1, 0, c, f, 0, 1].map(n).join(', ')})`, barOnFace: { top: onFace(bar.top), bottom: onFace(bar.bottom) } };
}
async function road() {
  const { data, w, h } = await raw(join(SRC, 'road.png'));
  const out = Buffer.alloc(w * h * 4);
  let x0 = w, x1 = 0, y0 = h, y1 = 0;
  for (let i = 0; i < w * h; i++) {
    const k = keyed(data, i * 3), a = 1 - k;
    // (An edge pixel is part sign, part magenta: the magenta is taken back out of its colour.)
    for (let c = 0; c < 3; c++) out[i * 4 + c] = a > 0.04 ? Math.max(0, Math.min(255, Math.round((data[i * 3 + c] - k * (c === 1 ? 0 : 255)) / a))) : 0;
    out[i * 4 + 3] = Math.round(a * 255);
    if (a > 0.5) { const x = i % w, y = (i - x) / w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  const box = { left: Math.max(0, x0 - 2), top: Math.max(0, y0 - 2) };
  box.width = Math.min(w, x1 + 3) - box.left; box.height = Math.min(h, y1 + 3) - box.top;
  const cut = await sharp(out, { raw: { width: w, height: h, channels: 4 } }).extract(box).png().toBuffer();
  await webp(sharp(cut)).toFile(join(OUT, 'road.webp'));
  const made = await sharp(cut).raw().toBuffer();
  const bar = barOf(made, box.width, box.height), corners = cornersOf(made, box.width, box.height);
  return { size: [box.width, box.height], bar: Object.fromEntries(Object.entries(bar).map(([k, v]) => [k, +v.toFixed(4)])), corners: corners.map((p) => p.map((v) => +v.toFixed(4))), face: roadFace(corners, [box.width, box.height], bar) };
}

// ── the mist ────────────────────────────────────────────────────────────────────────────────
/** The edge the first sign can come in by (the stylesheet's mist entrances): a mask, opaque
    where the sign is there and clear where it is not yet, laid with its right edge on the
    middle of the client as he walks. `size`: the picture (px, at a desktop's size). `head`: the
    row his head's top is on. Below that row the sign is there up to `feather` px behind his
    middle (he is in front of the rest). Above it the mist rises from his head: the edge leans
    back, `lean` px for each px above his head. `wobble`: how far the cloud pulls the edge back
    here and there. */
export const MIST = { size: [600, 800], head: 400, feather: 150, lean: 2.2, wobble: 70 };
/** Smooth noise, 0..1, the same every run: a few octaves of a hashed lattice. */
function cloud(x, y) {
  const hash = (i, j) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  let sum = 0, amp = 0.5, all = 0;
  for (let octave = 0, f = 1 / 64; octave < 4; octave++, f *= 2, amp /= 2) {
    const u = x * f, v = y * f, i = Math.floor(u), j = Math.floor(v), s = (t) => t * t * (3 - 2 * t), a = s(u - i), b = s(v - j);
    sum += amp * ((hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b); all += amp;
  }
  return sum / all;
}
/** How much of the sign is there at a place on the mask (0..1). */
export function mistAt(x, y) {
  const [w] = MIST.size, above = Math.max(0, MIST.head - y);
  const edge = w - MIST.lean * above - MIST.wobble * cloud(x * 0.6, y);
  const t = (edge - x) / MIST.feather + 0.55 * (cloud(x + 311, y * 1.7 + 97) - 0.5) * (x < edge ? 1 : 0);
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}
async function mist() {
  const [w, h] = MIST.size, out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[(y * w + x) * 4 + 3] = Math.round(255 * mistAt(x, y));
  await sharp(out, { raw: { width: w, height: h, channels: 4 } }).webp({ quality: 80, alphaQuality: 90, effort: 6 }).toFile(join(OUT, 'mist.webp'));
  return MIST;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  mkdirSync(SRC, { recursive: true }); mkdirSync(OUT, { recursive: true });
  if (arg('generate')) await generate(arg('generate'));
  for (const [name, make] of Object.entries({ poster, plate, road, mist })) console.log(name, JSON.stringify(await make()));
}
