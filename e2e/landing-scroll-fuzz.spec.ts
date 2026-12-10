import { expect, test, type Page } from '@playwright/test';
import { fuzzRuns, rng, type Rng } from '../test/fuzz';

// Fuzzing the landing page's scrolling in a real browser: each run is a random visitor (a window
// size, a script that may arrive late, wheel nudges and flings, jumps, keys, pauses, resizes,
// reloads), and a recorder in the page notes every frame. What is checked:
//   - nothing that should move with the page leaps across the window on a frame the scroll does
//     not account for (the wavy paper edges: a held edge stays, a scrolled one moves with the page,
//     a rising one at most RISE_SPEED times as fast; a jump with no scroll is a "cut"). Moving
//     while faded right out is not a leap: nobody sees it;
//   - the story's script takes the story up (data-ready) after every load;
//   - the page never scrolls sideways, and throws no errors.
// The slow script is the case that once lost the edge: scrolled straight down after a reload,
// before the story's script was up, it was left behind and cut back in when the script came.
//
//   FUZZ_RUNS=20 npx playwright test e2e/landing-scroll-fuzz.spec.ts --workers=1   # look harder
//   FUZZ_SEED=123 npx playwright test e2e/landing-scroll-fuzz.spec.ts -g "FUZZ_SEED=123"   # replay
//
// The base seed is chosen once in playwright.config.ts (so every worker agrees on the runs);
// run i uses seed + i, and its title names it.

const SEED = Number(process.env.FUZZ_SEED);
const RUNS = fuzzRuns(3);
/** Window sizes a visitor might have (wide layouts: on a phone the page scrolls inside an element, not the window). */
const VIEWPORTS = [
  { width: 1440, height: 900 }, { width: 1512, height: 949 }, { width: 1280, height: 720 },
  { width: 1920, height: 1080 }, { width: 1024, height: 768 }, { width: 851, height: 375 },
];
/** How much faster than the scroll a tracked thing may move in one frame (the story rises at
    RISE_SPEED, lib/landing/doodleStory), and the slack on top. The slack is what tells a glide
    from a cut: a glide of a few hundred px over a few hundred ms moves well under it in any one
    frame (the edge's own glide into place peaks around 40), while a cut moves the whole way at once. */
// (The rise is eased, riseAt: quickest halfway, 1.875 times its RISE_SPEED of 1.6 there.)
const SPEED = 3, SLACK = 80;
/** What is tracked, frame by frame. */
const TRACKED = { edge: '.problem-band > .wave-cut:not(.wave-cut--flip)', foot: '.problem-band > .wave-cut--flip' } as const;
type Name = keyof typeof TRACKED;
type Frame = { t: number; y: number; vw: number; vh: number; ready: boolean; mode: string | null; vars: string } & Record<Name, [number, number, number] | null>;

/** Notes every frame of every page this test opens (window.__fuzz), from before the page's own scripts run. */
async function record(page: Page) {
  await page.addInitScript((tracked) => {
    const frames: unknown[] = [];
    (window as unknown as { __fuzz: unknown[] }).__fuzz = frames;
    // [top, bottom, opacity]: something faded right out is not seen, wherever it is.
    const rect = (selector: string) => { const el = document.querySelector(selector); if (!el) return null; const r = el.getBoundingClientRect(); return [r.top, r.bottom, Number(getComputedStyle(el).opacity)]; };
    // (Timed by the frame, not by when its callback happened to run: a glide moves by frame time.)
    const loop = (frameTime: number) => {
      const story = document.querySelector('.story');
      // (How far the page is scrolled, read from the same layout as the things tracked: not scrollY,
      // which during a smooth scroll can be a step out from what the layout was drawn at.)
      const frame: Record<string, unknown> = { t: frameTime, y: -document.documentElement.getBoundingClientRect().top, vw: innerWidth, vh: innerHeight, ready: !!story?.hasAttribute('data-ready'), mode: story?.getAttribute('data-mode') ?? null };
      for (const [name, selector] of Object.entries(tracked)) frame[name] = rect(selector);
      // (What the story had set, for the report: the edge's follow, where it is held, the pin.)
      const band = document.querySelector<HTMLElement>('.problem-band');
      const edge = band?.querySelector(':scope > .wave-cut:not(.wave-cut--flip)');
      const drawn = edge ? getComputedStyle(edge) : null;
      frame.vars = `follow ${band?.style.getPropertyValue('--follow') || '-'}, held at ${band?.style.getPropertyValue('--wave-top') || '-'}, pin ${story instanceof HTMLElement ? story.style.getPropertyValue('--pin-top') || '-' : '-'}; edge top ${drawn?.top} translate ${drawn?.translate} opacity ${drawn?.opacity}${band ? ` [${[...band.attributes].map((x) => x.name).filter((n) => n.startsWith('data-wave')).join(' ')}]` : ''}`;
      frames.push(frame);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }, TRACKED);
}
/** The frames noted since the last call (and forget them). */
const drain = (page: Page) => page.evaluate(() => { const w = window as unknown as { __fuzz?: unknown[] }; const out = w.__fuzz?.splice(0) ?? []; return out; }) as Promise<Frame[]>;

/** Check one stretch of frames (all from one page load) for leaps: `prev` is the last frame checked before it.
    What a thing may move in a frame is set by the scroll of the last few frames (the story reads
    the scroll on a frame of its own, so a thing it moves can follow the scroll a frame or two
    late); and for a moment after the window changes size nothing is held to it (the page is laid
    out afresh then, and the story measures itself again: things move with no scroll, rightly). */
const LAG_FRAMES = 3, AFTER_RESIZE_MS = 400, FRAME_MS = 1000 / 60;
/** Where the checking has got to in one page load: the last frame, the scroll of the frames before it, and how long the window's last change of size is still settling. Carried from one stretch of frames to the next. */
type Watch = { prev: Frame | null; recent: number[]; quietUntil: number };
const watch = (): Watch => ({ prev: null, recent: [], quietUntil: -Infinity });
function leaps(frames: Frame[], w: Watch, where: string): string[] {
  const found: string[] = [];
  for (const b of frames) {
    const a = w.prev;
    if (a && (a.vw !== b.vw || a.vh !== b.vh)) w.quietUntil = b.t + AFTER_RESIZE_MS;
    if (a && b.t >= w.quietUntil) {
      const dy = b.y - a.y;
      w.recent.push(Math.abs(dy));
      if (w.recent.length > LAG_FRAMES) w.recent.shift();
      // (The slack is a frame's worth: a frame that took longer, the page busy, may show more of a glide go by.)
      const allowed = SPEED * Math.max(...w.recent) + SLACK * Math.max(1, (b.t - a.t) / FRAME_MS);
      for (const name of Object.keys(TRACKED) as Name[]) {
        const from = a[name], to = b[name];
        if (!from || !to) continue;
        const seen = (r: [number, number, number]) => r[1] > 0 && r[0] < b.vh && r[2] > 0.05;
        if (!seen(from) && !seen(to)) continue;
        const moved = to[0] - from[0];
        if (Math.abs(moved) > allowed) found.push(`${where}: the ${name} leapt ${Math.round(moved)}px in one frame in ${Math.round(b.t - a.t)} ms while the page scrolled ${Math.round(dy)}px (allowed ${Math.round(allowed)}); from top ${Math.round(from[0])} to ${Math.round(to[0])}, story ${b.ready ? b.mode : 'not ready'} (${a.vars} → ${b.vars})`);
      }
    }
    w.prev = b;
  }
  return found;
}

/** One random thing a visitor does. */
async function act(page: Page, r: Rng): Promise<string> {
  const kind = r.pick(['wheel', 'wheel', 'wheel', 'fling', 'jump', 'key', 'pause', 'resize', 'reload'] as const);
  if (kind === 'wheel') { const dy = r.range(-300, 900); await page.mouse.wheel(0, dy); await page.waitForTimeout(r.int(16, 250)); return `wheel ${Math.round(dy)}`; }
  if (kind === 'fling') {
    const n = r.int(4, 20), dy = r.range(80, 400) * (r.chance(0.8) ? 1 : -1);
    for (let i = 0; i < n; i++) { await page.mouse.wheel(0, dy); await page.waitForTimeout(r.int(8, 40)); }
    return `fling ${n}x${Math.round(dy)}`;
  }
  if (kind === 'jump') { const share = r.next(); await page.evaluate((s) => window.scrollTo(0, s * (document.documentElement.scrollHeight - innerHeight)), share); return `jump to ${share.toFixed(2)}`; }
  if (kind === 'key') { const key = r.pick(['PageDown', 'PageDown', 'Space', 'PageUp', 'ArrowDown', 'End', 'Home'] as const); await page.keyboard.press(key); await page.waitForTimeout(r.int(50, 400)); return `key ${key}`; }
  if (kind === 'pause') { const ms = r.int(100, 1500); await page.waitForTimeout(ms); return `pause ${ms}`; }
  if (kind === 'resize') { const v = r.pick(VIEWPORTS); await page.setViewportSize(v); await page.waitForTimeout(150); return `resize ${v.width}x${v.height}`; }
  await page.reload({ waitUntil: 'domcontentloaded' });
  return 'reload';
}

for (let run = 0; run < RUNS; run++) {
  const seed = SEED + run;
  test(`a random visitor scrolls the landing page: FUZZ_SEED=${seed}`, async ({ page }) => {
    test.setTimeout(120_000);
    const r = rng(seed);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // The page's scripts arrive late (as on a slow connection, or a cold dev server) on most runs: up to 4 s.
    const lateBy = r.chance(0.65) ? r.int(300, 4000) : 0;
    if (lateBy) await page.route('**/_next/static/chunks/**', async (route) => { await new Promise((done) => setTimeout(done, lateBy)); await route.continue(); });
    const viewport = r.pick(VIEWPORTS);
    await page.setViewportSize(viewport);
    await record(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.mouse.move(viewport.width / 2, viewport.height / 2);

    const problems: string[] = [];
    const done: string[] = [`${viewport.width}x${viewport.height}, scripts ${lateBy} ms late`];
    // Half the visitors go straight down into the story the moment the page is there (before its
    // script, if that is late): where a story run by script and a page held by the stylesheet meet.
    if (r.chance(0.5)) {
      const into = r.range(-0.5, 4);
      await page.evaluate((k) => { const story = document.querySelector('.story'); if (story) window.scrollTo(0, story.getBoundingClientRect().top + scrollY + k * innerHeight); }, into);
      // (And often stays there while the script arrives: what the visitor then sees is the hand-over.)
      const stay = r.chance(0.6) ? r.int(0, lateBy + 1500) : 0;
      if (stay) await page.waitForTimeout(stay);
      done.push(`straight into the story (${into.toFixed(2)} windows), stays ${stay} ms`);
    }
    let w = watch();
    const steps = r.int(8, 16);
    for (let i = 0; i < steps; i++) {
      const what = await act(page, r);
      done.push(what);
      // (A reload starts a new page and a new recorder: what the old one noted went with it.)
      if (what === 'reload') w = watch();
      else problems.push(...leaps(await drain(page), w, `FUZZ_SEED=${seed}, after ${done.join(' → ')}`));
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (sideways > 1) problems.push(`FUZZ_SEED=${seed}, after ${done.join(' → ')}: the page scrolls ${sideways}px sideways`);
    }
    // However it got here, the story's script takes the story up.
    await expect(page.locator('.story'), `FUZZ_SEED=${seed}: the story is taken up by its script`).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
    problems.push(...leaps(await drain(page), w, `FUZZ_SEED=${seed}, after ${done.join(' → ')} and settling`));
    expect(errors, `FUZZ_SEED=${seed}: errors in the page`).toEqual([]);
    expect(problems.slice(0, 5), `FUZZ_SEED=${seed}: ${problems.length} problem(s); replay with FUZZ_SEED=${seed}`).toEqual([]);
  });
}
