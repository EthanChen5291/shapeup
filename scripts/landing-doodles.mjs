// Bakes the landing page's hand-drawn doodles (the problem section's little story) into
// three-frame strips: public/landing_doodles/<name>.webp, three frames side by side.
//
//   node scripts/landing-doodles.mjs
//
// Each source drawing (scripts/landing-doodles/*.webp) is one pose. The other "drawings" of a
// pose are made here, the way a line boil is: the same picture bent by smooth noise, a
// different noise per frame, so every line lands a few pixels from where it was and the style
// stays exactly the same. The page shows the three in turn (.boil in globals.css).
//
// Where the sources came from: me / want / heard are the owner's drawings. barber (the client
// redrawn as a young barber; then made flat like the client by scripts/landing-doodle-flatten.mjs,
// from barber-crayon.webp) and walker (the owner's walking figure with its hair taken off,
// mirrored here to face right) were drawn from the owner's drawings by Gemini in the browser. The hair-*.webp are hair cut out of photos of real bad haircuts (an outline by
// eye plus a colour test, scratch script, not kept); each is fitted to the runner's head by
// matching the photo wearer's skull (`skull`: centre and radius in the cut-out) to the walker's.
//
// The frames are saved cut out: the white around a drawing becomes transparent (found by
// flooding in from the frame's edges, so the white inside an outline, a face or a shirt or a
// thought bubble, stays white), and the drawing's outer edge keeps a soft ink edge.

import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'scripts/landing-doodles');
const OUT = join(ROOT, 'public/landing_doodles');
const FRAMES = 3;
/** How far the lines move between drawings: the noise's grain and its reach in pixels. */
const BOIL = { frequency: 0.03, reach: 10 };

const uri = (name) => `data:image/webp;base64,${readFileSync(join(SRC, `${name}.webp`)).toString('base64')}`;

/** A drawing cropped to a box of its source: `box` is [left, top, size] in source pixels, shown `into` px wide. */
function crop(name, sourceWidth, [left, top, size], into, light = 1, flip = false) {
  const scale = into / size;
  const picture = `<img src="${uri(name)}" style="position:absolute;left:${-left * scale}px;top:${-top * scale}px;width:${sourceWidth * scale}px;max-width:none;filter:brightness(${light})">`;
  return flip ? `<div style="position:absolute;inset:0;transform:scaleX(-1)">${picture}</div>` : picture;
}

/** A thought bubble `size` px across: the picture in a drawn circle. */
function bubble(picture, size = 220) {
  const k = size / 220;
  return `<div style="position:absolute;left:${8 * k}px;top:${8 * k}px;width:${204 * k}px;height:${204 * k}px;box-sizing:border-box;border:${7 * k}px solid #161616;border-radius:50%;overflow:hidden;background:#fff">${picture}</div>`;
}

/** The walker's bare head in walker.webp (1092 px square): centre and radius. */
const HEAD = { x: 592, y: 402, r: 207 };
/** The part of walker.webp a walker's frame shows (down to where the drawing ends, at the
    waist), and the frame's size. */
const RUN_BOX = { left: 222, top: 0, width: 740 };
const RUN_FRAME = [270, 375];
/** The walkers are not all one colour. The drawing's skin is a pale pink; a walker with a `skin`
    in the HAIR table has it in one of these tones instead (flat, like the rest of the doodle: the
    drawing's own light and dark, which is only the soft edge of its line, is kept). */
const SKINS = { peach: [246, 216, 190], tan: [229, 184, 143], golden: [214, 164, 110], brown: [190, 134, 92], deep: [141, 94, 62], dark: [104, 68, 48] };
const DRAWN_SKIN = 227; // (the green of the drawing's own skin, 239 227 227)
/** Where the walker's eyes are in walker.webp, and how small a patch of skin there is the white of an eye. */
const EYES = { left: 540, right: 800, top: 400, bottom: 520, under: 5000 };
async function skinned(tone) {
  const { data, info } = await sharp(join(SRC, 'walker.webp')).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width, n = w * info.height;
  const skin = (k) => data[k * 3] - data[k * 3 + 1] >= 5 && data[k * 3 + 1] > 150; // (not paper, shirt or line)
  // The drawing has the whites of his eyes partly in the skin's pink: shut in by the eye's line,
  // those patches are not skin. They are found as the small pieces of pink about his eyes and
  // made white; every other piece takes the tone.
  const seen = new Uint8Array(n);
  for (let start = 0; start < n; start++) {
    if (seen[start] || !skin(start)) continue;
    const piece = [start]; seen[start] = 1;
    let sx = 0, sy = 0;
    for (let at = 0; at < piece.length; at++) {
      const k = piece[at], x = k % w;
      sx += x; sy += (k - x) / w;
      for (const m of [x > 0 ? k - 1 : -1, x < w - 1 ? k + 1 : -1, k - w, k + w]) {
        if (m < 0 || m >= n || seen[m] || !skin(m)) continue;
        seen[m] = 1; piece.push(m);
      }
    }
    const cx = sx / piece.length, cy = sy / piece.length;
    const eye = piece.length < EYES.under && cx > EYES.left && cx < EYES.right && cy > EYES.top && cy < EYES.bottom;
    for (const k of piece) {
      const g = data[k * 3 + 1];
      for (let c = 0; c < 3; c++) data[k * 3 + c] = eye ? 255 : Math.min(255, Math.round((tone[c] * g) / DRAWN_SKIN));
    }
  }
  return `data:image/png;base64,${(await sharp(data, { raw: { width: w, height: info.height, channels: 3 } }).png().toBuffer()).toString('base64')}`;
}
const WALKERS = Object.fromEntries(await Promise.all(Object.entries(SKINS).map(async ([name, tone]) => [name, await skinned(tone)])));
/** The hair cut-outs: size, and how the hair sat on its wearer: the skull (centre x, centre y,
    radius) in the cut-out, `turn` (degrees, clockwise) to bring the wearer's head upright like
    the runner's (a head bowed towards the right needs a turn back, anticlockwise), and `flip`
    for a wearer who faced left (the walker faces right, three-quarter view). `framed` names a
    cut-out the owner has since reworked on the walker's own frame (a picture as wide as RUN_BOX,
    the hair already where it sits on him): it is used as it is, in place of the fitted one. Keep
    in step with src/data/landingRunners.ts, which names them for the page. */
const CUTS = {
  bouffant: { width: 670, skull: [354, 416, 236], turn: 0, skin: 'tan', framed: 'hair-bouffant-framed' },   // facing the camera; the owner then cut it in about the face himself
  spiky: { width: 626, skull: [386, 480, 330], turn: -10 },    // three-quarter right, head bowed
  bowl: { width: 468, skull: [240, 252, 222], turn: -4, skin: 'deep' },      // three-quarter right, slightly bowed
  mohawk: { width: 426, height: 406, skull: [68, 524, 295], turn: 0, open: true, skin: 'peach' }, // three-quarter right; strands stand apart
  bob: { width: 684, skull: [347, 337, 318], turn: 0, skin: 'brown' },        // side view, facing right
  // The client after the scissors, as a walker: his cut done over as hair, with his glasses, on
  // the walker in his hoodie (both from scripts/landing-doodle-him.mjs, which prints this skull).
  // (`drop`: how far down the frame he stands, in the walker's pixels: his torso is shorter, and
  // its hem has to reach the frame's foot as the others' do.)
  cut: { width: 668, skull: [314, 356, 300], turn: 0, body: 'walker-him', drop: 115 },
};
/** More people from the same cut-outs: a cut (`of`) on another skin, its hair dyed (`dye`: a CSS
    filter on the cut-out). They come after the ones above, so those keep their strips' numbers. */
const DYED = {
  'bouffant-blonde': { of: 'bouffant', skin: 'deep', dye: 'sepia(0.55) saturate(1.5) brightness(1.75) hue-rotate(-8deg)' },
  'spiky-bleached': { of: 'spiky', skin: 'brown', dye: 'sepia(0.5) saturate(1.3) brightness(1.55)' },
  'bowl-black': { of: 'bowl', skin: 'peach', dye: 'saturate(0.5) brightness(0.36) contrast(1.15)' },
  'mohawk-pink': { of: 'mohawk', skin: 'tan', dye: 'sepia(1) saturate(4.5) brightness(1.7) hue-rotate(285deg)' },
  'bob-auburn': { of: 'bob', dye: 'sepia(1) saturate(3.2) brightness(1.5) hue-rotate(-28deg)' },
  'bowl-ginger': { of: 'bowl', skin: 'golden', dye: 'saturate(2.1) hue-rotate(-14deg) brightness(1.08)' },
  'mohawk-green': { of: 'mohawk', skin: 'dark', dye: 'sepia(1) saturate(4) brightness(1.6) hue-rotate(62deg)' },
  'bob-blue': { of: 'bob', skin: 'peach', dye: 'sepia(1) saturate(3.5) brightness(1.45) hue-rotate(178deg)' },
};
const HAIR = { ...CUTS, ...Object.fromEntries(Object.entries(DYED).map(([name, dyed]) => [name, { ...CUTS[dyed.of], skin: undefined, ...dyed }])) };

/** Where a haircut lands in a walker's frame: [left, top, width] px. */
function hairBox(hair) {
  const view = RUN_FRAME[0] / RUN_BOX.width;
  const { width, skull } = HAIR[hair];
  const fit = HEAD.r / skull[2];
  return [(HEAD.x - skull[0] * fit - RUN_BOX.left) * view, (HEAD.y - skull[1] * fit - RUN_BOX.top) * view, width * fit * view];
}

/** The bald walker wearing one of the cut-out haircuts, skull laid on skull. */
function runner(hair) {
  const view = RUN_FRAME[0] / RUN_BOX.width;
  const { width, skull, turn = 0, flip = false, body = 'walker', drop = 0, skin, framed, of = hair, dye = 'none' } = HAIR[hair];
  const fit = HEAD.r / skull[2];
  const left = (HEAD.x - skull[0] * fit - RUN_BOX.left) * view;
  const top = (HEAD.y + drop - skull[1] * fit - RUN_BOX.top) * view;
  return `<img src="${skin ? WALKERS[skin] : uri(body)}" style="position:absolute;left:${-RUN_BOX.left * view}px;top:${(drop - RUN_BOX.top) * view}px;width:${1092 * view}px;max-width:none">`
    + (framed
      ? `<img src="${uri(framed)}" style="position:absolute;left:0;top:0;width:${RUN_BOX.width * view}px;max-width:none;filter:${dye}">`
      : `<img src="${uri(`hair-${of}`)}" style="position:absolute;left:${left}px;top:${top}px;width:${width * fit * view}px;max-width:none;filter:${dye};transform-origin:${skull[0] * fit * view}px ${skull[1] * fit * view}px;transform:rotate(${turn}deg) scaleX(${flip ? -1 : 1})">`);
}

/** The story's cursors (components/MessageThread), all the owner's own drawings, white with his
    thick line: the pointing hand and the same hand closed to hold (hand-point.webp,
    hand-grab.webp), the scissors open and shut, red-handled, points up and to the left
    (scissors-open.webp, scissors-shut.webp: scripts/landing-doodle-scissors.mjs makes them from
    his drawings, turns them and puts back the shut one's line), and the thumbs-up (thumb.webp),
    in scripts/landing-doodles. Each pair is
    framed the same, so what the two share sits in one place when the page swaps them. */
const HAND_BOX = [-13, 72, 384];
const SCISSORS_BOX = [60, -22, 411];
const CURSORS = {
  'cursor-hand': crop('hand-point', 404, HAND_BOX, 300),
  'cursor-grab': crop('hand-grab', 404, HAND_BOX, 300),
  'cursor-scissors': crop('scissors-open', 564, SCISSORS_BOX, 300),
  'cursor-snip': crop('scissors-shut', 564, SCISSORS_BOX, 300),
  // (Mirrored left to right from how he drew it.)
  'cursor-thumb': crop('thumb', 404, [2, 46, 412], 300, 1, true),
};

/** name → [width, height, html]. `light` lifts an off-white ground to white so it drops out. */
const DOODLES = {
  // The one who sends "you describe it.", and the barber who answers (turned to face him).
  me: [300, 300, crop('me', 1074, [32, 0, 1010], 300, 1.09)],
  // The client after the scissors: the owner's drawing of him with his hair cut, framed as `me` is.
  'me-cut': [300, 300, crop('me-cut', 1074, [32, 0, 1010], 300, 1.09)],
  barber: [300, 300, crop('barber', 1092, [110, 50, 850], 300, 1.09, true)],
  // What the client has in mind and what the barber pictures, and the small circles that lead
  // up to a thought.
  // (Baked at 320 px: the page shows them up to 160 px wide, on screens of two pixels to one.)
  'bubble-want': [320, 320, bubble(crop('want', 1080, [-40, -110, 1160], 276), 320)],
  'bubble-heard': [320, 320, bubble(crop('heard', 496, [70, 34, 340], 276, 1.06), 320)], // (the face sits a little low in its circle: it read as riding high)
  ...Object.fromEntries(Object.entries(CURSORS).map(([name, drawing]) => [name, [300, 300, drawing]])),
  dot: [72, 72, '<div style="position:absolute;left:10px;top:10px;width:52px;height:52px;box-sizing:border-box;border:7px solid #161616;border-radius:50%;background:#fff"></div>'],
  // The ones walking out with a haircut they did not ask for.
  // (A fourth entry: a box [left, top, width, height] inside which white is always ground. A
  // cut whose strands stand apart, `open`, has gaps between them that nothing else would find.)
  ...Object.fromEntries(Object.keys(HAIR).map((hair, k) => {
    const [left, top, width] = hairBox(hair);
    const gaps = HAIR[hair].open ? [left - 4, top - 4, width + 8, (width * HAIR[hair].height) / HAIR[hair].width + 8] : undefined;
    return [`run-${k}`, [...RUN_FRAME, runner(hair), gaps]];
  })),
};

const names = Object.keys(DOODLES);
/** A redraw that came out wrong is drawn again from another seed: for a drawing, which of its
    frames, and how far to move that frame's seed. (The client as a walker: his third redraw pulled
    his chin out to a point.) */
const RESEED = { 'run-5': { 2: 3 } };
const html = `<!doctype html><meta charset="utf-8"><style>
  body { margin: 0; background: #fff; }
  .cell { position: relative; overflow: hidden; margin: 24px; }
</style>
<svg width="0" height="0" style="position:absolute">${names.map((_, k) => `
  <filter id="boil${k}" x="-6%" y="-6%" width="112%" height="112%">
    <feTurbulence type="fractalNoise" baseFrequency="${BOIL.frequency}" numOctaves="2" seed="1" result="noise"/>
    <feDisplacementMap in="SourceGraphic" in2="noise" scale="${BOIL.reach}" xChannelSelector="R" yChannelSelector="G"/>
  </filter>`).join('')}</svg>
${names.map((name, k) => `<div class="cell" id="cell-${name}" style="width:${DOODLES[name][0]}px;height:${DOODLES[name][1]}px"><div style="position:absolute;inset:0;filter:url(#boil${k})">${DOODLES[name][2]}</div></div>`).join('')}`;

/** Cuts a drawing out of its white ground. A figure cropped at the waist runs off the bottom of
    its frame, so there the flood must not start (`footed`): it would pour into the shirt. */
function cutOut(rgb, width, height, footed, gaps) {
  const count = width * height;
  // How much ink a pixel holds: none for white, all for black.
  const ink = new Float32Array(count);
  for (let k = 0; k < count; k++) ink[k] = 1 - Math.min(rgb[k * 3], rgb[k * 3 + 1], rgb[k * 3 + 2]) / 255;
  // Grow a 0/1 map by `by` px in every direction.
  const grow = (map, by) => {
    let from = map;
    for (const stride of [1, width]) {
      const to = new Uint8Array(count);
      for (let k = 0; k < count; k++) {
        if (!from[k]) continue;
        for (let d = -by; d <= by; d++) {
          const n = k + d * stride;
          if (n < 0 || n >= count) continue;
          if (stride === 1 && Math.floor(n / width) !== Math.floor(k / width)) continue;
          to[n] = 1;
        }
      }
      from = to;
    }
    return from;
  };
  // The ground: near-white pixels reachable from the frame's edge. A crayon outline has small
  // breaks in it, so the lines are thickened for the flood (it cannot slip through a gap into a
  // shirt), and what it reached is then grown back out to the real lines.
  const line = new Uint8Array(count);
  for (let k = 0; k < count; k++) line[k] = ink[k] >= 0.1 ? 1 : 0;
  const wall = grow(line, 4);
  const reached = new Uint8Array(count);
  const queue = [];
  const visit = (k) => { if (!reached[k] && !wall[k]) { reached[k] = 1; queue.push(k); } };
  for (let x = 0; x < width; x++) { visit(x); if (!footed) visit((height - 1) * width + x); }
  for (let y = 0; y < (footed ? height * 0.8 : height); y++) { visit(y * width); visit(y * width + width - 1); }
  while (queue.length) {
    const k = queue.pop(), x = k % width;
    if (x > 0) visit(k - 1);
    if (x < width - 1) visit(k + 1);
    if (k >= width) visit(k - width);
    if (k < count - width) visit(k + width);
  }
  const near = grow(reached, 5);
  const outside = new Uint8Array(count);
  for (let k = 0; k < count; k++) outside[k] = near[k] && !line[k] ? 1 : 0;
  // A ragged edge (hair) leaves small pockets of ground the thickened lines sealed off. Any
  // small patch of white that lies right by the outside is ground too; the whites of an eye are
  // small as well, but deep inside the figure.
  const close = grow(reached, 10);
  const seen = new Uint8Array(count);
  for (let start = 0; start < count; start++) {
    if (seen[start] || line[start] || outside[start]) continue;
    const patch = [start]; seen[start] = 1;
    let byOutside = false;
    for (let at = 0; at < patch.length; at++) {
      const k = patch[at], x = k % width;
      if (close[k]) byOutside = true;
      for (const n of [x > 0 ? k - 1 : -1, x < width - 1 ? k + 1 : -1, k - width, k + width]) {
        if (n < 0 || n >= count || seen[n] || line[n] || outside[n]) continue;
        seen[n] = 1; patch.push(n);
      }
    }
    if (byOutside && patch.length < 400) for (const k of patch) outside[k] = 1;
  }
  if (gaps) {
    for (let y = Math.max(0, Math.floor(gaps[1])); y < Math.min(height, gaps[1] + gaps[3]); y++) {
      for (let x = Math.max(0, Math.floor(gaps[0])); x < Math.min(width, gaps[0] + gaps[2]); x++) {
        // (Only true white: the scalp under the hair is a very pale pink.)
        if (ink[y * width + x] < 0.06) outside[y * width + x] = 1;
      }
    }
  }
  const out = Buffer.alloc(count * 4);
  for (let k = 0; k < count; k++) {
    const x = k % width;
    const edge = !outside[k] && ((x > 0 && outside[k - 1]) || (x < width - 1 && outside[k + 1]) || (k >= width && outside[k - width]) || (k < count - width && outside[k + width]));
    // Outside and along the outer edge a pixel is its ink alone; inside it is the pixel as drawn.
    const alpha = outside[k] ? 0 : edge ? ink[k] : 1;
    for (let c = 0; c < 3; c++) {
      const value = rgb[k * 3 + c] / 255;
      out[k * 4 + c] = Math.round(255 * (alpha > 0 && alpha < 1 ? Math.min(1, Math.max(0, (value - (1 - alpha)) / alpha)) : value));
    }
    out[k * 4 + 3] = Math.round(alpha * 255);
  }
  return out;
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1600, height: 5200 }, deviceScaleFactor: 1 })).newPage();
await page.setContent(html, { waitUntil: 'load' });
await page.waitForFunction(() => [...document.images].every((img) => img.complete && img.naturalWidth > 0));

const frames = Object.fromEntries(names.map((name) => [name, []]));
for (let frame = 0; frame < FRAMES; frame++) {
  await page.evaluate((seeds) => {
    document.querySelectorAll('feTurbulence').forEach((noise, k) => noise.setAttribute('seed', String(seeds[k])));
  }, names.map((name, k) => 5 + k * 7 + frame * 13 + (RESEED[name]?.[frame] ?? 0)));
  await page.waitForTimeout(120);
  for (const name of names) frames[name].push(await page.locator(`#cell-${name}`).screenshot({ type: 'png' }));
}
await browser.close();

for (const name of names) {
  const [width, height] = DOODLES[name];
  const cut = await Promise.all(frames[name].map(async (png) => {
    const rgb = await sharp(png).resize(width, height).removeAlpha().raw().toBuffer();
    return sharp(cutOut(rgb, width, height, name === 'me' || name === 'me-cut' || name === 'barber' || name.startsWith('run-'), DOODLES[name][3]), { raw: { width, height, channels: 4 } }).png().toBuffer();
  }));
  const file = join(OUT, `${name}.webp`);
  await sharp({ create: { width: width * FRAMES, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(cut.map((input, k) => ({ input, left: k * width, top: 0 })))
    .webp({ quality: 84, alphaQuality: 92 })
    .toFile(file);
  console.log(`${name}: ${width * FRAMES}x${height} → ${file}`);
}
