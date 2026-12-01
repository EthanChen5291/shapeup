// Makes the client as one of the walkers (the first one out of the landing's problem lane, after
// the scissors): the walking doodle wearing his new haircut, his glasses and his hoodie.
//
//   node scripts/landing-doodle-him.mjs     then     node scripts/landing-doodles.mjs
//
// From the owner's drawing of him after the cut (scripts/landing-doodles/me-cut.webp) it writes:
//   hair-cut.webp       his cut and, under it, his glasses, both as he drew them: the hair flat
//                       black inside its heavy charcoal line, the same hair the client wears in
//                       the thread (not strands like the photographed hair on the other walkers).
//                       It is mirrored: he faces left in the drawing, the walker faces right.
//   walker-him.webp     the walker made more like him: his T-shirt made into the hoodie (coloured
//                       its grey-blue, the short sleeves run down his arms, a hood drawn behind
//                       his neck), his eyes taken out (the glasses are his eyes) and his mouth too, his neck a
//                       little thicker, the turn of his cheek into his chin a little flatter, his skin the
//                       paper white of the client's, his line the client's (charcoal, heavier),
//                       and his torso shorter. Over that torso goes the owner's own drawing of
//                       it (torso-him-drawn.png): a bigger hood, thicker arms, folded sleeves.
// It prints the hair's skull (centre and radius in hair-cut.webp) for the HAIR table in
// scripts/landing-doodles.mjs.

import sharp from 'sharp';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = join(dirname(fileURLToPath(import.meta.url)), 'landing-doodles');
/** His skull in the drawing (centre x, centre y, radius), by eye: face edge to the back of the head, crown under the hair. */
const SKULL = [565, 510, 300];
/** Hair is ink above this row; his glasses are ink in this box (and, right of GLASSES_ARM, only above the ear).
    The box starts a little above the hair's last row: where his hair runs down into the line of his
    head the two are one stroke, and a box that began below the hair left a clear sliver across it. */
const HAIR_ABOVE = 500;
const GLASSES = { left: 205, right: 886, top: 486, bottom: 674, arm: 700, armBottom: 626 };
const HOODIE = [150, 155, 170];

// A small steady random number source, so a rerun draws the same lines.
let seed = 20261201;
const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const between = (a, b) => a + (b - a) * random();

const { data, info } = await sharp(join(SRC, 'me-cut.webp')).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const { width, height } = info, count = width * height;
const lum = (k) => data[k * 3 + 1];

/** The pieces of a 0/1 map, largest first: each a list of pixel indices. */
function pieces(map) {
  const seen = new Uint8Array(count), out = [];
  for (let start = 0; start < count; start++) {
    if (!map[start] || seen[start]) continue;
    const piece = [start]; seen[start] = 1;
    for (let at = 0; at < piece.length; at++) {
      const k = piece[at], x = k % width;
      for (const n of [x > 0 ? k - 1 : -1, x < width - 1 ? k + 1 : -1, k - width, k + width]) {
        if (n < 0 || n >= count || !map[n] || seen[n]) continue;
        seen[n] = 1; piece.push(n);
      }
    }
    out.push(piece);
  }
  return out.sort((a, b) => b.length - a.length);
}

// ── His hair: the one big dark mass above the glasses, with the soft edge of its line (the mass
// is spread a few pixels to take that in).
const dark = new Uint8Array(count);
for (let k = 0; k < HAIR_ABOVE * width; k++) dark[k] = lum(k) < 80 ? 1 : 0;
const mass = new Uint8Array(count);
for (const k of pieces(dark)[0]) mass[k] = 255;
const shape = await sharp(Buffer.from(mass), { raw: { width, height, channels: 1 } }).blur(3).threshold(30).extractChannel(0).raw().toBuffer();

// ── His hair and his glasses: the ink of the drawing, as drawn. How dark a pixel is says how
// much ink is on it; the hair's soft edge is given the line's charcoal under its clearness (and
// what is left clear a dark colour), so no pale rim shows when the picture is scaled.
const CHARCOAL = [28, 33, 34];
const out = Buffer.alloc(count * 4);
for (let k = 0; k < count; k++) {
  const x = k % width, y = Math.floor(k / width);
  const inBox = x >= GLASSES.left && x <= GLASSES.right && y >= GLASSES.top && y <= (x > GLASSES.arm ? GLASSES.armBottom : GLASSES.bottom);
  const inHair = y < HAIR_ABOVE && shape[k] > 0;
  const ink = inHair || inBox ? Math.max(0, Math.min(1, (200 - lum(k)) / 120)) : 0;
  for (let c = 0; c < 3; c++) out[k * 4 + c] = ink === 0 ? 24 : inHair ? (lum(k) < 70 ? data[k * 3 + c] : CHARCOAL[c]) : data[k * 3 + c];
  out[k * 4 + 3] = Math.round(255 * ink);
}
// Behind his head, between the back tuft of his hair and the arm of his glasses, the line of his
// head is given a wedge of charcoal on its outer side (wide under the tuft, down to nothing at the
// arm). The walker's own head is a little wider there than the head he drew, and without the
// wedge a sliver of its white shows between its line and his.
{
  const BACK = { top: 488, bottom: 568, left: 780, right: 850, wide: 40 };
  for (let y = BACK.top; y <= BACK.bottom; y++) {
    let edge = BACK.right;
    while (edge > BACK.left && lum(y * width + edge) >= 120) edge--;
    if (edge === BACK.left) continue;
    const reach = edge + BACK.wide * (1 - (y - BACK.top) / (BACK.bottom - BACK.top)) ** 0.8;
    for (let x = edge - 3; x <= reach; x++) { const k = y * width + x; out[k * 4] = CHARCOAL[0]; out[k * 4 + 1] = CHARCOAL[1]; out[k * 4 + 2] = CHARCOAL[2]; out[k * 4 + 3] = 255; }
  }
}
// Cut to what is there, and mirror.
let x0 = width, x1 = 0, y0 = height, y1 = 0;
for (let k = 0; k < count; k++) if (out[k * 4 + 3] > 8) { const x = k % width, y = Math.floor(k / width); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
const box = { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
await sharp(out, { raw: { width, height, channels: 4 } }).extract(box).flop().webp({ quality: 90, alphaQuality: 95 }).toFile(join(SRC, 'hair-cut.webp'));
console.log(`hair-cut.webp: ${box.width}x${box.height}, skull [${box.width - (SKULL[0] - box.left)}, ${SKULL[1] - box.top}, ${SKULL[2]}]`);

// ── His hoodie: the walker's shirt coloured. His outline is open in places (a crayon line has
// breaks), so the shirt is found by flooding from points inside it with the lines thickened to
// shut the breaks, stopped at the hem (the drawing ends at the waist, open); the skin of his
// arms and neck, which is pink, is left alone.
{
  const SHIRT_SEEDS = [[400, 820], [330, 930], [530, 800], [590, 720], [475, 770], [600, 900]];
  const walker = await sharp(join(SRC, 'walker.webp')).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = walker.info.width, h = walker.info.height, px = walker.data, n = w * h;
  let hem = 0;
  for (let k = 0; k < n; k++) if (px[k * 3 + 1] < 90) hem = Math.floor(k / w);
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
  const shirt = new Uint8Array(n);
  for (const [sx, sy] of SHIRT_SEEDS) {
    const start = sy * w + sx;
    if (wall[start] || shirt[start] || !cloth(start)) { console.log(`shirt seed ${sx},${sy}: not on cloth, skipped`); continue; }
    const piece = [start], seen = new Uint8Array(n); seen[start] = 1;
    let leaked = false;
    for (let at = 0; at < piece.length && !leaked; at++) {
      const k = piece[at], x = k % w, y = Math.floor(k / w);
      if (x < 180 || x > 760 || y < 520) leaked = true; // out of his body: the flood got through a break
      for (const m of [k - 1, k + 1, k - w, k + w]) {
        if (m < 0 || m >= n || seen[m] || wall[m] || !cloth(m) || Math.floor(m / w) >= hem) continue;
        seen[m] = 1; piece.push(m);
      }
    }
    console.log(`shirt seed ${sx},${sy}: ${leaked ? 'leaked, skipped' : `${piece.length} px`}`);
    if (!leaked) for (const k of piece) shirt[k] = 1;
  }
  // Back out to the real lines (the thickened ones kept the flood off them), then the colour is
  // laid on like a wash, so the line shows through it.
  const near = grow(shirt, 9);
  const done = Buffer.from(px);
  for (let k = 0; k < n; k++) if (near[k] && (cloth(k) || line[k] || px[k * 3 + 1] < 200) && Math.floor(k / w) <= hem + 4 && !(px[k * 3] - px[k * 3 + 1] >= 6 && px[k * 3 + 1] > 150)) for (let c = 0; c < 3; c++) done[k * 3 + c] = Math.round((px[k * 3 + c] / 255) * HOODIE[c] + (px[k * 3 + c] < 150 ? 0 : 0));
  // His eyes go: the loose pieces of ink inside his head, above his mouth (the glasses sit there).
  // His mouth goes too (the small piece under them): out of the lane he has no expression but
  // the mark over his head.
  const HEAD = [592, 402, 207], EYES_ABOVE = 520; // (the walker's head, as in landing-doodles.mjs)
  const MOUTH = { left: 610, right: 700, above: 590, under: 1500 }; // (where it is, and how few pixels it has)
  const SKIN = [239, 227, 227];
  {
    const dark = new Uint8Array(n);
    for (let k = 0; k < n; k++) dark[k] = px[k * 3 + 1] < 150 ? 1 : 0;
    const seen = new Uint8Array(n);
    for (let start = 0; start < n; start++) {
      if (!dark[start] || seen[start]) continue;
      const piece = [start]; seen[start] = 1;
      let sx = 0, sy = 0;
      for (let at = 0; at < piece.length; at++) {
        const k = piece[at], x = k % w, y = Math.floor(k / w);
        sx += x; sy += y;
        for (const m of [x > 0 ? k - 1 : -1, x < w - 1 ? k + 1 : -1, k - w, k + w]) {
          if (m < 0 || m >= n || !dark[m] || seen[m]) continue;
          seen[m] = 1; piece.push(m);
        }
      }
      const cx = sx / piece.length, cy = sy / piece.length;
      const eye = piece.length < 9000 && Math.hypot(cx - HEAD[0], cy - HEAD[1]) < HEAD[2] * 0.85 && cy < EYES_ABOVE;
      const mouth = !eye && piece.length < MOUTH.under && cx > MOUTH.left && cx < MOUTH.right && cy >= EYES_ABOVE && cy < MOUTH.above;
      if (eye || mouth) {
        console.log(`${eye ? 'eye' : 'mouth'} removed: ${piece.length} px at ${Math.round(cx)}, ${Math.round(cy)}`);
        const gone = new Uint8Array(n);
        for (const k of piece) gone[k] = 1;
        const wide = grow(gone, 5);
        for (let k = 0; k < n; k++) if (wide[k]) for (let c = 0; c < 3; c++) done[k * 3 + c] = SKIN[c];
      }
    }
  }
  // His skin is the client's paper white, and his line the client's: charcoal, and a little heavier.
  const LINE = [34, 38, 40];
  const ink = new Uint8Array(n);
  for (let k = 0; k < n; k++) ink[k] = done[k * 3 + 1] < 120 ? 1 : 0;
  const heavy = grow(ink, 2);
  for (let k = 0; k < n; k++) {
    if (heavy[k]) { for (let c = 0; c < 3; c++) done[k * 3 + c] = LINE[c]; continue; }
    const r = done[k * 3], g = done[k * 3 + 1];
    if (r - g >= 5 && g > 150) { const v = Math.min(255, Math.round((g * 255) / SKIN[1])); done[k * 3] = v; done[k * 3 + 1] = v; done[k * 3 + 2] = v; }
  }
  // His torso is shorter: everything below his neck is squeezed up towards it.
  const NECK = 640, SQUEEZE = 0.7;
  const tall = await sharp(done, { raw: { width: w, height: h, channels: 3 } }).blur(0.7).png().toBuffer();
  const lowerHeight = hem + 2 - NECK, newLower = Math.round(lowerHeight * SQUEEZE);
  const upper = await sharp(tall).extract({ left: 0, top: 0, width: w, height: NECK }).toBuffer();
  const lower = await sharp(tall).extract({ left: 0, top: NECK, width: w, height: lowerHeight }).resize(w, newLower, { fit: 'fill' }).toBuffer();
  const him = await sharp({ create: { width: w, height: h, channels: 3, background: '#fff' } })
    .composite([{ input: upper, left: 0, top: 0 }, { input: lower, left: 0, top: NECK }])
    .removeAlpha().raw().toBuffer();

  // ── His neck a little thicker, and his lower cheek a little flatter: the picture is pulled
  // about, gently, where those are. (`bend` moves what is at a point by the shift given for it.)
  {
    const bend = (shift) => {
      const from = Buffer.from(him);
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const [dx, dy] = shift(x, y);
          if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) continue;
          const sx = Math.max(0, Math.min(w - 1.001, x - dx)), sy = Math.max(0, Math.min(h - 1.001, y - dy));
          const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0;
          for (let c = 0; c < 3; c++) {
            const at = (xx, yy) => from[(yy * w + xx) * 3 + c];
            him[(y * w + x) * 3 + c] = Math.round(at(x0, y0) * (1 - fx) * (1 - fy) + at(x0 + 1, y0) * fx * (1 - fy) + at(x0, y0 + 1) * (1 - fx) * fy + at(x0 + 1, y0 + 1) * fx * fy);
          }
        }
      }
    };
    const ease = (t) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };
    // The neck: its two lines moved apart, each by WIDER, about the middle of the neck (which
    // leans); the skin between them stretches, and the pull dies away above, below and to the sides.
    const WIDER = 4;
    bend((x, y) => {
      const u = x - (564 - (y - 590) / 3);
      const tall = Math.min(ease((y - 572) / 18), ease((650 - y) / 24));
      const side = Math.abs(u) < 8 ? u / 8 : Math.sign(u) * (1 - ease((Math.abs(u) - 30) / 45));
      return [WIDER * tall * side, 0];
    });
    // The cheek: where it turns into the chin it bulged; that turn is pushed in towards his head.
    const TURN = [762, 578], IN = 9, REACH = 46;
    bend((x, y) => {
      const pull = IN * Math.exp(-((x - TURN[0]) ** 2 + (y - TURN[1]) ** 2) / (2 * REACH * REACH));
      return [-pull * 0.72, -pull * 0.69];
    });
  }

  // ── The rest of the hoodie. The walker was drawn in a T-shirt: short sleeves with a hem across
  // each arm, bare arms below, nothing behind the neck. So the hems come off, the arms take the
  // hoodie's colour down to where the drawing ends, the far sleeve (a flared triangle) is drawn
  // again as one tube from the shoulder, and a hood lies behind his neck on his back. The new
  // lines are laid as a run of uneven dots, so their edge is as rough as the crayon's.
  // (All in the finished picture's pixels, after the squeeze.)
  {
    const bottom = NECK + newLower - 2;
    const WHITE = [255, 255, 255];
    const light = (k) => him[k * 3 + 1] > 172; // (paler than the hoodie: paper, skin, and the pale edge of the wash)
    const within = (poly, x, y) => {
      let hit = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i], [xj, yj] = poly[j];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
      }
      return hit;
    };
    const fill = (poly, colour, when = () => true) => {
      const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
      for (let y = Math.floor(Math.min(...ys)); y <= Math.min(bottom, Math.ceil(Math.max(...ys))); y++) {
        for (let x = Math.floor(Math.min(...xs)); x <= Math.ceil(Math.max(...xs)); x++) {
          const k = y * w + x;
          if (within(poly, x + 0.5, y + 0.5) && when(k)) for (let c = 0; c < 3; c++) him[k * 3 + c] = colour[c];
        }
      }
    };
    const dot = (cx, cy, r) => {
      for (let y = Math.floor(cy - r); y <= Math.min(bottom, Math.ceil(cy + r)); y++) {
        for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
          if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) for (let c = 0; c < 3; c++) him[(y * w + x) * 3 + c] = LINE[c];
        }
      }
    };
    /** A crayon line through the points (a smooth curve through all of them), about PEN thick. */
    const PEN = 8;
    const draw = (points) => {
      const at = (i) => points[Math.max(0, Math.min(points.length - 1, i))];
      let rough = 0, lean = 0;
      for (let i = 0; i < points.length - 1; i++) {
        const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
        const steps = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const spline = (n) => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t * t * t);
          rough += (between(-1.5, 1.5) - rough) * 0.2; lean += (between(-1.2, 1.2) - lean) * 0.12;
          dot(spline(0) + lean, spline(1) - lean * 0.6, PEN + rough);
        }
      }
    };

    // Long sleeves: the bare arm between each arm's two lines, and the sliver the wash missed
    // between his chest and the far arm.
    fill([[452, 752], [500, 752], [527, 914], [478, 914]], HOODIE, light);
    fill([[548, 745], [589, 745], [633, 914], [560, 914]], HOODIE, light);
    // The near sleeve's hem: painted out, and the arm's line, which hung from it, given an end.
    fill([[428, 733], [490, 733], [490, 759], [428, 759]], HOODIE);
    dot(453, 763, PEN);
    // The far sleeve: the flared triangle and its hem go (down to the paper), and the sleeve is
    // one line from the shoulder into the arm's own front line, filled between it and his chest.
    fill([[584, 630], [602, 636], [652, 722], [644, 757], [556, 757], [553, 745], [563, 700], [576, 668], [583, 650]], WHITE);
    const sleeve = [[585, 641], [601, 668], [606, 700], [600, 730], [592, 760]];
    fill([[583, 648], ...sleeve, [556, 760], [553, 745], [563, 700], [576, 668]], HOODIE, light);
    draw(sleeve);
    // The hood, down: a soft pouch from the nape out over the top of his back. The line of his
    // back stays where it runs under it, as the fold the hood lies along.
    const hood = [[536, 612], [512, 590], [480, 583], [449, 594], [425, 620], [411, 656], [405, 694]];
    fill([...hood, [400, 702], [445, 662], [480, 637], [525, 624]], HOODIE, light);
    draw(hood);
  }

  // ── His torso as the owner drew it. He drew over the picture made above (a bigger hood, thicker
  // arms with the folds of sleeves), so his drawing (torso-him-drawn.png: that picture's torso,
  // enlarged) is laid back over it where it came from: DRAWN is where its corner sits and how much
  // smaller it is here, found by matching its neck and chin, which he left alone, to this
  // picture's. It fades in over its top and right edges, where it meets the head. A smear of darker
  // grey he left under the hood is made the hoodie's flat grey (the edges of lines are kept).
  {
    const DRAWN = { left: 299, top: 559, scale: 0.89 }, FEATHER = 6;
    const source = sharp(join(SRC, 'torso-him-drawn.png')).removeAlpha();
    const size = await source.metadata();
    const dw = Math.round(size.width * DRAWN.scale), dh = Math.min(h - DRAWN.top, Math.round(size.height * DRAWN.scale));
    const drawn = await source.resize(dw, Math.round(size.height * DRAWN.scale), { fit: 'fill' }).raw().toBuffer();
    const green = (x, y) => drawn[(y * dw + x) * 3 + 1];
    const ease = (t) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };
    for (let y = 0; y < dh; y++) {
      for (let x = 0; x < dw; x++) {
        const g = green(x, y);
        let flat = g >= 100 && g <= 160 && drawn[(y * dw + x) * 3] < 200;
        for (let dy = -3; flat && dy <= 3; dy++) for (let dx = -3; flat && dx <= 3; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx >= 0 && xx < dw && yy >= 0 && yy < dh && green(xx, yy) < 90) flat = false;
        }
        const much = Math.min(ease(y / FEATHER), ease((dw - 5 - x) / FEATHER)); // (its last columns are the edge of his screenshot)
        const k = (DRAWN.top + y) * w + DRAWN.left + x;
        for (let c = 0; c < 3; c++) him[k * 3 + c] = Math.round(him[k * 3 + c] * (1 - much) + (flat ? HOODIE[c] : drawn[(y * dw + x) * 3 + c]) * much);
      }
    }
  }
  await sharp(him, { raw: { width: w, height: h, channels: 3 } }).blur(0.5).webp({ quality: 92 }).toFile(join(SRC, 'walker-him.webp'));
  console.log(`walker-him.webp: ${w}x${h}, hem at ${NECK + newLower} (was ${hem}): drop ${hem - (NECK + newLower)}`);
}
