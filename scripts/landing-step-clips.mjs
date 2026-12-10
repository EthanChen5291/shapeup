#!/usr/bin/env node
// Makes the clips for step 3 of the landing page's "how it works" (public/landing_face1): the
// guy from the step 1 selfie turning once around, first with his own hair (face1.mp4), then with
// one catalog cut per chat suggestion (face1a.mp4 … face1h.mp4, same order as FACE1_LOOKS in
// src/data/landingSteps.ts).
//
// Pressing send swaps one clip for the next in the middle of a turn, so every clip is the same
// length, uses the same camera, and turns on the same schedule: frame i of any clip is at the
// same angle. A keyframe every 12 frames keeps the jump to "the same moment in another clip" cheap.
//
// The head is rendered with no background and laid over the paper it sits on in the page (see
// PAPER below). Transparent video was tried and dropped: Safari drew a white rim round the head.
//
// Like scripts/turntable-gif.mjs, it drives the dev-only page /lab/turntable frame by frame.
// Needs: `npm run dev` on :3000, the prebakes in public/prebake, ffmpeg on the PATH, and two heads in public/lab/
// (gitignored), both built from public/face1_selfie.webp: turntable_guy.splat is the selfie given
// the app's buzz cut (the try-on base), turntable_guy_own.splat is the selfie as it is.
// scripts/landing-step-heads.py says how they are made (and why the photo's background has to be
// cut away first).
//
//   node scripts/landing-step-clips.mjs                  # all nine clips
//   node scripts/landing-step-clips.mjs --only face1c    # one clip
//   node scripts/landing-step-clips.mjs --stills dir     # frame 0 of every clip, to check framing
//
// The scroll demo (components/HowItWorksReel) plays its own set, public/landing_reel: the same
// heads turning evenly, made to be played, not picked through frame by frame. Its last cut
// (face1r) is presented slowly at the end, so that one clip is a longer, slower turn:
//   node scripts/landing-step-clips.mjs --out public/landing_reel --slow 0 --turn 2.4 --crf 28
//   node scripts/landing-step-clips.mjs --out public/landing_reel --slow 0 --turn 6 --crf 28 --only face1r
//
// Options: --out public/landing_face1  --turn 1.367 (seconds per turn; 82 frames)  --slow 4 (how much faster the
// back of the head goes by than the face: speed = 1 + slow·sin^round over the clip's time; 0 = an even turn)
// --round 4 (how long the head stays in slow motion past the face: 2 is a short dip, 4 a held glide)
// --front 0.85 (the half of the turn that faces the visitor at this share of the curve's speed; 1 = the
// curve as it is, and what --slow 0 gets unless told otherwise)
// --size 788 (clip height; the frames are rendered at the clip's own size)  --page "fov=44&y=0.05" (framing, see turntable.ts)
// --alpha 1.5 (hair opacity gain; 1 = as the studio draws it; a clip's own `alpha` in CLIPS wins over it;
// a clip's `floor` leaves out its hair below that object z)  --crf 24  --url http://localhost:3000
// --keep dir (keep the PNG frames there; a rerun with the same --turn, --slow, --round, --front and --size resumes from them)

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};

const OWN = '/lab/turntable_guy_own.splat';
const BUZZ = '/lab/turntable_guy.splat';
const CLIPS = [
  { file: 'face1', base: OWN, look: '' },                           // his own hair, before any message
  { file: 'face1a', base: BUZZ, look: 'm-middlepart_darkbrown' },
  { file: 'face1b', base: BUZZ, look: 'm-messytextured_platinum' },
  { file: 'face1c', base: BUZZ, look: 'm-curlymop_lightbrown' },
  // Denser than the others (at 1.5 the scalp showed through the grey), and without the clump of its
  // lowest strands that lay on his back below the nape (hair below object z -0.63; the nape ends at -0.62).
  { file: 'face1d', base: BUZZ, look: 'm-slickedback_silver', alpha: 2, floor: -0.63 },
  { file: 'face1e', base: BUZZ, look: 'm-mullet_jetblack' },
  { file: 'face1f', base: BUZZ, look: 'm-longcurls_darkbrown' },
  { file: 'face1g', base: BUZZ, look: 'm-manbun_jetblack' },
  { file: 'face1h', base: BUZZ, look: 'm-locs_darkbrown' },
  // More cuts for the scroll demo on the landing page (components/HowItWorksReel), which runs
  // through sixteen. Not in FACE1_LOOKS: the step cards only text the first eight.
  { file: 'face1i', base: BUZZ, look: 'm-afro_jetblack' },
  { file: 'face1j', base: BUZZ, look: 'm-wolfcut_ashblonde' },
  { file: 'face1k', base: BUZZ, look: 'm-sidepart_lightbrown' },
  { file: 'face1l', base: BUZZ, look: 'm-twists_darkbrown' },
  { file: 'face1m', base: BUZZ, look: 'm-surferwaves_ashblonde' },
  { file: 'face1n', base: BUZZ, look: 'm-kpopperm_jetblack' },
  { file: 'face1o', base: BUZZ, look: 'm-shag_lightbrown' },
  { file: 'face1p', base: BUZZ, look: 'm-eboy_silver' },
  { file: 'face1q', base: BUZZ, look: 'm-broflow_lightbrown' },
  // Eight more, so the demo's rack can run longer before it quickens (twenty-four in all).
  { file: 'face1r', base: BUZZ, look: 'm-wavymiddlepart_darkbrown' },
  { file: 'face1s', base: BUZZ, look: 'm-wavyfringe_lightbrown' },
  { file: 'face1t', base: BUZZ, look: 'm-sidefringe_jetblack' },
  { file: 'face1u', base: BUZZ, look: 'm-tuckedcurtains_ashblonde' },
  { file: 'face1v', base: BUZZ, look: 'm-longstraight_jetblack' },
  { file: 'face1w', base: BUZZ, look: 'm-longlayers_lightbrown' },
  { file: 'face1x', base: BUZZ, look: 'm-halfupbun_darkbrown' },
  { file: 'face1y', base: BUZZ, look: '' },                          // the buzz cut itself (it was a low ponytail, which read as long loose hair)
  // A blonde curly middle part, in the demo's place for the platinum (face1b, kept for the step cards).
  { file: 'face1z', base: BUZZ, look: 'm-wavymiddlepart_ashblonde' },
];

// One turn, at 60 fps. The head whips round the back and goes past the face in slow motion: it
// keeps moving there, at a steady slow pace, and never looks as if it has stopped. The speed is
// set over the clip's TIME, 1 + SLOW·sin^ROUND(pi·t), so it is smooth and level at the face, and
// the half of the turn that faces the visitor is then taken at FRONT of that speed (eased back to
// the whole of it between a quarter and three eighths of a turn from the face). With the
// defaults: 102 degrees a second for about a quarter of a second at the face, 600 round the back.
// What was tried before, all set over the ANGLE (1 + k·sin of how far round the head is), which
// has the head slowing all the way into the face and speeding up again the instant it is past:
// k = 15 and k = 5 over 1.2 s both read as stopping at the face, k = 2 over 1.8 s as too gentle.
// The curve without FRONT, over 1.2 s, was "good" but a little quick coming round to the face.
// src/lib/landing/demoScript.ts (CLIP_SLOW, CLIP_ROUND, CLIP_FRONT) has the same curve: change both together.
const FPS = 60;
const FRAMES = Math.round(Number(opt('turn', String(82 / 60))) * FPS);
const SLOW = Number(opt('slow', '4'));
const ROUND = Number(opt('round', '4'));
const FRONT = Number(opt('front', SLOW ? '0.85' : '1'));
const TURN = (() => {
  const steps = 20_000;
  // How far round the head is through the curve: its speed added up.
  const turned = [0];
  for (let k = 1; k <= steps; k++) turned.push(turned[k - 1] + 1 + SLOW * Math.sin((Math.PI * (k - 0.5)) / steps) ** ROUND);
  // The time each step of the curve takes: longer while the head faces the visitor.
  const gear = (angle) => {
    const u = Math.min(1, Math.max(0, (Math.min(angle, 1 - angle) - 0.25) / 0.125));
    return FRONT + (1 - FRONT) * u * u * (3 - 2 * u);
  };
  const time = [0];
  for (let k = 1; k <= steps; k++) time.push(time[k - 1] + 1 / gear((turned[k - 1] + turned[k]) / 2 / turned[steps]));
  // Then how far round it is at each frame.
  const turn = [];
  for (let i = 0, k = 0; i < FRAMES; i++) {
    const at = (time[steps] * i) / FRAMES;
    while (time[k + 1] <= at) k++;
    turn.push((turned[k] + (turned[k + 1] - turned[k]) * ((at - time[k]) / (time[k + 1] - time[k]))) / turned[steps]);
  }
  return turn;
})();
const angleAt = (i) => -2 * Math.PI * TURN[i];

// The clip sits on the paper blob (public/blob.webp, 619x677) at 85% of its box, so it has the
// blob's shape and is laid over that same patch of the paper's grain. The patch is tinted to the
// tan the earlier clips had behind them: browsers show video a touch lighter than a picture, so
// the blob's own values would come out paler than the blob around them.
const BLOB = { w: 619, h: 677, inset: 0.85 };
const PAPER_TINT = 'rr=0.992:gg=0.975:bb=0.957'; // so the encoded clip's paper decodes to the earlier clips' (233, 210, 181); the blob is (238, 218, 191)

const origin = opt('url', 'http://localhost:3000');
const size = Number(opt('size', '788'));
const outDir = resolve(opt('out', 'public/landing_face1'));
const stillsDir = opt('stills', null);
const keepDir = opt('keep', null);
const only = (opt('only', '') || '').split(',').filter(Boolean);
const clips = CLIPS.filter((c) => !only.length || only.includes(c.file));
if (!clips.length) throw new Error(`--only is any of: ${CLIPS.map((c) => c.file).join(', ')}`);
const pageQuery = ['bg=transparent', opt('page', 'fov=44&y=0.05')].join('&');
/** The stage's hair settings for a clip, as query parameters. */
const hairOf = (clip) => `alpha=${clip.alpha ?? opt('alpha', '1.5')}${clip.floor === undefined ? '' : `&floor=${clip.floor}`}`;

const work = keepDir ? resolve(keepDir) : mkdtempSync(join(tmpdir(), 'step-clips-'));
mkdirSync(work, { recursive: true });
mkdirSync(outDir, { recursive: true });

// The render is square and has no background; the clip is the blob's shape, cut from its middle
// and laid on the paper. Its last tenth fades out, so the shoulders run into the paper instead of
// ending on the clip's flat edge.
const cropW = 2 * Math.round((size * BLOB.w) / BLOB.h / 2);
const paper = join(work, 'paper.png');
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=0xeddabe:s=${BLOB.w}x${BLOB.h}`, '-i', 'public/blob.webp',
  '-filter_complex', `[0][1]overlay,crop=iw*${BLOB.inset}:ih*${BLOB.inset},scale=${cropW}:${size}:flags=lanczos,colorchannelmixer=${PAPER_TINT}`, '-frames:v', '1', paper]);
const onPaper = `[1:v]format=rgba,crop=${cropW}:${size},geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='alpha(X,Y)*clip((H-Y)/(H*0.1),0,1)'[head];[0:v][head]overlay=format=rgb:shortest=1`;

const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: size + 64, height: size + 96 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.error('[page]', e.message));
  let blank = '';
  let openBase = '';
  /** Load the stage with one head and learn what an empty canvas looks like. Also how a capture recovers when the dev server reloads the page under it. */
  const open = async (base, hair) => {
    openBase = '';
    await page.goto(`${origin}/lab/turntable?size=${size}&base=${base}&meta=&${hair}&${pageQuery}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__turntable || /^failed/.test(document.querySelector('[data-testid="turntable-status"]')?.textContent ?? ''), null, { timeout: 180_000 });
    const status = await page.textContent('[data-testid="turntable-status"]');
    if (status?.startsWith('failed')) throw new Error(status);
    await page.waitForFunction(() => window.__turntable.png().length > 100);
    await page.waitForTimeout(300);
    blank = await page.evaluate(() => window.__turntable.png());
    openBase = `${base}|${hair}`;
  };
  /** Pose the head, then wait until the picture has stopped changing (splat loaded and re-sorted). */
  const settle = async (look, angle) => {
    await page.evaluate(([v, a]) => window.__turntable.show(v, a), [look, angle]);
    let last = '';
    let same = 0;
    for (let tries = 0; tries < 300; tries++) {
      await page.waitForTimeout(90);
      const cur = await page.evaluate(() => window.__turntable.png());
      if (cur !== blank && cur === last) { if (++same >= 2) return Buffer.from(cur.split(',')[1], 'base64'); }
      else same = 0;
      last = cur;
    }
    throw new Error(`frame never settled: ${look} @ ${angle}`);
  };
  /** One frame, surviving a page that reloaded mid-capture (a dev server recompiling does that). */
  const shoot = async (clip, angle) => {
    for (let attempt = 1; ; attempt++) {
      try {
        if (openBase !== `${clip.base}|${hairOf(clip)}`) await open(clip.base, hairOf(clip));
        return await settle(clip.look, angle);
      } catch (err) {
        if (attempt >= 4) throw err;
        console.warn(`retrying ${clip.file} after: ${String(err.message ?? err).split('\n')[0]}`);
        openBase = '';
        await page.waitForTimeout(2000);
      }
    }
  };

  for (const clip of clips) {
    if (stillsDir) {
      mkdirSync(resolve(stillsDir), { recursive: true });
      const png = join(work, `${clip.file}_still.png`);
      writeFileSync(png, await shoot(clip, 0));
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', paper, '-i', png, '-filter_complex', onPaper, '-frames:v', '1', join(resolve(stillsDir), `${clip.file}.png`)]);
      console.log('still', clip.file);
      continue;
    }
    const dir = join(work, clip.file);
    mkdirSync(dir, { recursive: true });
    for (let i = 0; i < FRAMES; i++) {
      const file = join(dir, `f${String(i).padStart(4, '0')}.png`);
      if (keepDir && existsSync(file)) continue; // resume a kept run where it stopped
      writeFileSync(file, await shoot(clip, angleAt(i)));
    }
    const out = join(outDir, `${clip.file}.mp4`);
    // Tagged bt709 like the clips before these, so the tan behaves as theirs did. yuv420p +
    // faststart: plays everywhere and starts before the file has fully arrived.
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-loop', '1', '-framerate', String(FPS), '-i', paper, '-framerate', String(FPS), '-i', join(dir, 'f%04d.png'),
      '-filter_complex', `${onPaper},scale=out_color_matrix=bt709:out_range=tv,format=yuv420p`,
      '-c:v', 'libx264', '-preset', 'slow', '-crf', opt('crf', '24'), '-g', '12', '-keyint_min', '12', '-sc_threshold', '0',
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
      '-movflags', '+faststart', '-an', out], { stdio: 'inherit' });
    console.log('wrote', out);
  }
} finally {
  await browser.close();
  if (!keepDir) rmSync(work, { recursive: true, force: true });
}
