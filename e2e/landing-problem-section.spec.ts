import { expect, test, type Page } from '@playwright/test';
import { riseAt, GLOOM_AT, CROSS_STEPS, CURSOR_GONE, DRAG, DROP_AT, FLOAT, GRAB_AT, HAND_COMES, MEMBER_GAP, RISE_AT, RISE_SPEED, SCISSORS_AT, SETTLE_HOLD_STEPS, SETTLE_STEP, SHINE_AT, SNIP_AT, THUMB_AT, STORY_BEATS, STEPS_PER_SCREEN, groupStart } from '../src/lib/landing/doodleStory';
import { LANE_GROUPS } from '../src/data/landingRunners';

/** Remember dev-corner picks before the page loads. */
const seed = (page: Page, choice: Record<string, string>) => page.addInitScript((c) => window.localStorage.setItem('shapeup.heroLab.v3', JSON.stringify(c)), choice);

/** Where to put the story: at its time `t` (see lib/doodleStory), or where the walking has gone `step` steps. */
type Place = { t: number } | { step: number };

/**
 * Scroll the story to a place. Its time `t`: below 0 it is still rising to its pinned place
 * (-1: just entering the window), 0..1 it is pinned and `extra` px of scroll play it. A `step` of
 * the walk: they are counted from where the rise to the lane ends (from RISE_AT the story goes up
 * the window, RISE_SPEED px for each px scrolled, until the lane is in the middle of the window),
 * STEPS_PER_SCREEN to a window's height. Scrolls with the mouse wheel (it works whichever element scrolls: the window on a
 * desktop, the body on a phone), re-measuring until the story's top is where the place puts it.
 * Only while the scroll plays the story: once it has settled nothing here means anything.
 */
async function scrollStory(page: Page, place: Place) {
  // (The server already sends the story in scroll mode: it has measured itself once it is data-ready.)
  await expect(page.locator('.story')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('.story')).toHaveAttribute('data-mode', 'scroll');
  await page.mouse.move(5, 5);
  const delta = () => page.evaluate(({ place, rise, speed, perScreen }) => {
    const story = document.querySelector('.story') as HTMLElement;
    const lane = story.querySelector('.statlane') as HTMLElement;
    const vh = innerHeight;
    // Where it pins (ProblemStory's pinTop; not --pin-top: after RISE_AT that one moves up with
    // the scroll). What is pinned in the middle of the window is the "stage": the pinned box down
    // to where the lane would begin without the gap that keeps it below the window (--lane-gap).
    const gap = parseFloat(story.style.getPropertyValue('--lane-gap')) || 0;
    const stage = lane.offsetTop - gap;
    const pin = Math.min(Math.max(12, (vh - stage) / 2), vh - stage);
    const extra = parseFloat(story.style.getPropertyValue('--story-extra'));
    let want: number;
    if ('step' in place) {
      // The rise ends with the lane's middle at the window's.
      const centred = Math.min(pin, vh / 2 - (stage + gap + lane.offsetHeight / 2));
      want = pin - rise * extra - (pin - centred) / speed - ((place.step + 0.5) / perScreen) * vh;
    } else {
      want = place.t < 0 ? pin + -place.t * (vh * 0.9 - pin) : pin - place.t * extra;
    }
    return story.getBoundingClientRect().top - want;
  }, { place, rise: RISE_AT, speed: RISE_SPEED, perScreen: STEPS_PER_SCREEN });
  for (let i = 0; i < 60; i++) {
    const d = await delta();
    if (Math.abs(d) < 3) { await page.waitForTimeout(200); return; }
    await page.mouse.wheel(0, d);
    await page.waitForTimeout(120);
  }
  throw new Error(`could not scroll the story to ${JSON.stringify(place)}`);
}
const storyAt = (page: Page, t: number) => scrollStory(page, { t });
/** Scroll on until the walking has gone `step` steps (the middle of that step, so a pixel either way is the same step). */
const walkAt = (page: Page, step: number) => scrollStory(page, { step });

/** The story's measures as ProblemStory takes them, and where its pieces are in the window. */
const layout = (page: Page) => page.evaluate(() => {
  const story = document.querySelector('.story') as HTMLElement;
  const laneEl = story.querySelector('.statlane') as HTMLElement;
  const vh = innerHeight;
  const gap = parseFloat(story.style.getPropertyValue('--lane-gap')) || 0;
  const stage = laneEl.offsetTop - gap;
  const pin = Math.min(Math.max(12, (vh - stage) / 2), vh - stage);
  const centred = Math.min(pin, vh / 2 - (stage + gap + laneEl.offsetHeight / 2));
  const l = laneEl.getBoundingClientRect();
  return {
    vh, gap, stage, pin, rise: pin - centred, extra: parseFloat(story.style.getPropertyValue('--story-extra')),
    pinVar: parseFloat(story.style.getPropertyValue('--pin-top')),
    boxTop: story.querySelector('.story__pin')!.getBoundingClientRect().top,
    laneTop: l.top, laneBottom: l.bottom, laneMiddle: l.top + l.height / 2,
    groundTop: story.querySelector('.statlane__ground')!.getBoundingClientRect().top,
  };
});

const stageOf = (page: Page) => page.locator('.msg-thread').getAttribute('data-stage').then((v) => Number(v));
const lane = (page: Page) => page.locator('.statlane');
/** How far ahead of the client's middle the first fact's mist is laid on a desktop: a fifth of its picture's width (globals.css: --mist-lead on the long mist). */
const MIST_LEAD = 600 * 0.2;
/** Every place in the lane's groups, in the order the lane draws them (a walker can be in more than one group). */
const SLOTS = LANE_GROUPS.flatMap((group, g) => group.map((_, member) => ({ g, member })));
/** The step on which the last walker of group `g` sets out: the next fact comes in behind him. */
const sets = (g: number) => groupStart(g) + (LANE_GROUPS[g].length - 1) * MEMBER_GAP;
/** The runner that is the last walker of group `g`: the edge the words are wiped at. */
const lastOf = (g: number) => SLOTS.findIndex((slot) => slot.g === g && slot.member === LANE_GROUPS[g].length - 1);
/** How the lane's runners stand: out or not, how far across (--p), whether the browser shows them, and where they are in the window. */
const runners = (page: Page) => page.locator('.runner').evaluateAll((els) => els.map((el) => {
  const box = el.getBoundingClientRect();
  return { out: (el as HTMLElement).dataset.out, p: parseFloat((el as HTMLElement).style.getPropertyValue('--p')), visibility: getComputedStyle(el).visibility, left: box.left, right: box.right, middle: box.left + box.width / 2 };
}));
/**
 * What is to be seen of each fact. A fact is as wide as the lane, its words centred in it, and
 * the stylesheet clips it between two edges: `from` (the walker wiping it away) and `to` (the
 * walker bringing it), both in px across the window. `left`..`right` is where its words are;
 * `seen`: whether none, part or all of them is inside the clip.
 */
const words = (page: Page) => page.locator('.statlane__fact').evaluateAll((els) => els.map((el) => {
  const style = getComputedStyle(el), box = el.getBoundingClientRect();
  // (As the browser writes it: `inset(-60px calc(100% - 403.5px) -60px 420.4px)`, the right edge with a plus while its walker is still off the window's left.)
  const clip = style.clipPath.match(/^inset\(-?[\d.]+px calc\(100% ([-+]) ([\d.]+)px\) -?[\d.]+px (-?[\d.]+)px\)$/);
  const parts = [el.querySelector('.statlane__figure')!, el.querySelector('.statlane__caption')!, el.querySelector('.statlane__note')!];
  const rects = parts.map((part) => { const range = document.createRange(); range.selectNodeContents(part); return range.getBoundingClientRect(); });
  // (On a sign, the sign is part of the fact: its edges count as the words' do.)
  if (el.closest('.statlane')!.hasAttribute('data-sign')) rects.push(el.querySelector('.statlane__sign')!.getBoundingClientRect());
  const left = Math.min(...rects.map((r) => r.left)), right = Math.max(...rects.map((r) => r.right));
  const on = (el as HTMLElement).dataset.on === 'true' && style.visibility === 'visible';
  const to = clip ? box.left + (clip[1] === '-' ? 1 : -1) * parseFloat(clip[2]) : NaN, from = clip ? box.left + parseFloat(clip[3]) : NaN;
  const seen = !clip ? `unread: ${style.clipPath}` : !on || to <= left || from >= right ? 'none' : from <= left && to >= right ? 'all' : 'part';
  return { on, clip: style.clipPath, figure: el.querySelector('.statlane__figure')!.textContent, left, right, from, to, seen };
}));
/** Which pieces of the thread are on. */
const pieces = (page: Page) => page.evaluate(() => {
  const on = (sel: string) => document.querySelector(sel)!.getAttribute('data-on');
  const count = (sel: string) => document.querySelectorAll(`${sel}[data-on="true"]`).length;
  return {
    sent: on('.msg-row--sent'),
    received: on('.msg-row--received'),
    meDots: count('.doodle--me .doodle__dot'),
    want: on('.doodle--me .doodle__bubble'),
    barber: on('.doodle--barber .doodle__who'),
    barberDots: count('.doodle--barber .doodle__dot'),
    heard: on('.doodle--barber .doodle__bubble'),
  };
});
/** A time with the whole thread played and the lane's lines not yet coming up. */
const THREAD_DONE = (STORY_BEATS[STORY_BEATS.length - 1] + HAND_COMES[0]) / 2;

test.describe('landing: problem section and how-it-works heading', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
  });

  // The headline is two Apple-Messages bubbles: "you describe it." sent (blue, right) and the
  // reply that comes back wrong (grey, left).
  const SENT = 'you describe it.';
  const RECEIVED = 'your barber hears something different...';

  /** Pin the story with the whole thread played, and wait for the bubbles to finish popping in. */
  async function showThread(page: Page) {
    await storyAt(page, THREAD_DONE);
    const thread = page.locator('.msg-thread');
    await expect.poll(() => thread.evaluate((el) => [...el.querySelectorAll('.msg-row')].every((r) => getComputedStyle(r).opacity === '1')
      && el.getAnimations({ subtree: true }).every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity)), { timeout: 10_000 }).toBe(true);
  }

  test('the headline is lowercase: two message bubbles, the sent one then the reply that comes back wrong', async ({ page }) => {
    const sent = page.locator('.msg-thread .msg--sent');
    const received = page.locator('.msg-thread .msg--received');
    await showThread(page);
    await expect(sent).toBeVisible();
    await expect(received).toBeVisible();
    await expect(sent).toHaveText(SENT);
    await expect(received).toHaveText(RECEIVED);
    const headline = page.locator('h2:has(.msg-thread)');
    await expect(headline).not.toContainText('You describe it.');

    const m = await page.evaluate(() => {
      const box = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
      const s = box('.msg--sent'), r = box('.msg--received');
      return { sCenter: s.left + s.width / 2, rCenter: r.left + r.width / 2, sTop: s.top, rTop: r.top, sBottom: s.bottom };
    });
    expect(m.sCenter, 'the sent bubble sits to the right').toBeGreaterThan(m.rCenter);
    expect(m.sTop, 'and above').toBeLessThan(m.rTop);
    expect(m.sBottom, 'without overlapping the reply by more than the tilt').toBeLessThanOrEqual(m.rTop + 6);
  });

  test('the bubbles are Messages blue and grey, with white and black text', async ({ page }) => {
    await seed(page, { ground: 'paper' }); // on the sky the reply is white, below
    await page.goto('/');
    await showThread(page);
    const style = (sel: string) => page.locator(sel).evaluate((el) => {
      const s = getComputedStyle(el);
      return { bgImage: s.backgroundImage, bgColor: s.backgroundColor, color: s.color, family: s.fontFamily };
    });
    const sent = await style('.msg--sent');
    expect(sent.bgImage).toContain('linear-gradient');
    expect(sent.bgImage).toContain('rgb(41, 149, 255)');
    expect(sent.bgImage).toContain('rgb(7, 143, 255)');
    expect(sent.color).toBe('rgb(255, 255, 255)');
    const received = await style('.msg--received');
    expect(received.bgColor).toBe('rgb(233, 233, 235)');
    expect(received.bgImage).toBe('none');
    expect(received.color).toBe('rgb(0, 0, 0)');
    // No Comic Sans, no paper behind the reply.
    expect(received.family).not.toMatch(/Comic Sans/);
    expect(sent.family).not.toMatch(/Comic Sans/);
  });

  test('the sky stays put behind the pinned story: fixed to the window, not sliding past with the page', async ({ page }) => {
    await page.goto('/');
    // (A layer of its own, fixed and cut to the band, not background-attachment: fixed, which
    // iPhones do not do: e2e/landing-stress.spec.ts has the phone's side of it.)
    const layer = page.locator('.problem-band__sky > div');
    expect(await layer.evaluate((el) => getComputedStyle(el).position)).toBe('fixed');
    expect(await page.locator('.problem-band').evaluate((el) => getComputedStyle(el).backgroundAttachment)).not.toContain('fixed');
    const top = () => layer.evaluate((el) => el.getBoundingClientRect().top);
    expect(await top()).toBe(0);
    await page.evaluate(() => window.scrollTo(0, document.querySelector('.problem-band')!.getBoundingClientRect().top + scrollY + 900));
    expect(await top()).toBe(0);
  });

  test('on the sky default the reply bubble is white (the grey would sink into the clouds), the sent one still blue', async ({ page }) => {
    await showThread(page);
    expect(await page.locator('.msg--received').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)');
    expect(await page.locator('.msg--sent').evaluate((el) => getComputedStyle(el).backgroundImage)).toContain('rgb(7, 143, 255)');
  });

  test('the reply is plain text: exactly the sentence, visible, in black', async ({ page }) => {
    await showThread(page);
    const reply = page.locator('.msg--received');
    await expect(reply).toBeVisible();
    await expect(reply).toHaveText(RECEIVED);
    const look = await reply.evaluate((el) => {
      const s = getComputedStyle(el), r = el.getBoundingClientRect();
      return { opacity: s.opacity, visibility: s.visibility, color: s.color, w: r.width, h: r.height, children: el.children.length };
    });
    expect(look).toMatchObject({ opacity: '1', visibility: 'visible', color: 'rgb(0, 0, 0)', children: 0 });
    expect(look.w).toBeGreaterThan(0);
    expect(look.h).toBeGreaterThan(0);
  });

  test('both bubbles stay inside the screen, on a desktop and on a phone', async ({ page }) => {
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      await showThread(page);
      const m = await page.evaluate(() => ['.msg--sent', '.msg--received'].map((sel) => {
        const r = document.querySelector(sel)!.getBoundingClientRect();
        return { sel, left: r.left, right: r.right, viewport: window.innerWidth, scroll: document.documentElement.scrollWidth };
      }));
      for (const b of m) {
        expect(b.left, `${b.sel} left at ${width}`).toBeGreaterThanOrEqual(0);
        expect(b.right, `${b.sel} right at ${width}`).toBeLessThanOrEqual(b.viewport);
        expect(b.scroll, `page width at ${width}`).toBeLessThanOrEqual(b.viewport);
      }
    }
  });

  test('the figure lane starts at least 24px below the reply, on a desktop and on a phone', async ({ page }) => {
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      await showThread(page);
      const gap = await page.evaluate(() => document.querySelector('.statlane')!.getBoundingClientRect().top - document.querySelector('.msg--received')!.getBoundingClientRect().bottom);
      expect(gap, `gap at ${width}`).toBeGreaterThanOrEqual(24);
    }
  });

  test('the story arrives beat by beat as it is scrolled, and goes back as it is scrolled the other way', async ({ page }) => {
    await page.goto('/');
    // Far below nothing has come yet; just past the first beat the sent text and the sender are there, the reply is not.
    await storyAt(page, -0.95);
    expect(await stageOf(page)).toBe(0);
    await expect.poll(() => page.locator('.msg-row--sent').evaluate((el) => getComputedStyle(el).opacity)).toBe('0');
    // (The first beat arrives on the way up, before it pins: well clear of it, the rest just past:
    // by 0.004 of the story, about 30px, since the nearest two beats are under 0.01 apart.)
    const justPast = STORY_BEATS.map((beat) => (beat < 0 ? beat + 0.05 : beat + 0.004));
    const forward: number[] = [];
    for (const t of justPast) { await storyAt(page, t); forward.push(await stageOf(page)); }
    expect(forward).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);

    // Back the other way it only goes down.
    const back: number[] = [];
    for (const t of [justPast[6], justPast[4], justPast[2], justPast[1]]) { await storyAt(page, t); back.push(await stageOf(page)); }
    expect(back).toEqual([7, 5, 3, 2]);

    await storyAt(page, justPast[1]); // stage 2: his first small circle and nothing after it
    expect(await pieces(page)).toEqual({ sent: 'true', received: 'false', meDots: 1, want: 'false', barber: 'false', barberDots: 0, heard: 'false' });
    await storyAt(page, justPast[4]); // stage 5: the reply and the barber, none of his circles yet
    expect(await pieces(page)).toEqual({ sent: 'true', received: 'true', meDots: 2, want: 'true', barber: 'true', barberDots: 0, heard: 'false' });
    await storyAt(page, justPast[6]); // stage 7: both of the barber's circles, not yet what he pictured
    expect(await pieces(page)).toEqual({ sent: 'true', received: 'true', meDots: 2, want: 'true', barber: 'true', barberDots: 2, heard: 'false' });
    await storyAt(page, THREAD_DONE);
    expect(await pieces(page)).toEqual({ sent: 'true', received: 'true', meDots: 2, want: 'true', barber: 'true', barberDots: 2, heard: 'true' });
  });

  test('the story stays pinned in its place while the scroll plays it', async ({ page }) => {
    await page.goto('/');
    const pinned = (t: number) => storyAt(page, t).then(() => page.evaluate(() => {
      const story = document.querySelector('.story') as HTMLElement;
      return { top: document.querySelector('.story__pin')!.getBoundingClientRect().top, pin: parseFloat(story.style.getPropertyValue('--pin-top')) };
    }));
    for (const t of [0.1, 0.4, 0.8]) {
      const m = await pinned(t);
      expect(Math.abs(m.top - m.pin), `pinned at ${t}`).toBeLessThanOrEqual(2);
    }
  });

  test('after a pull of scroll with nothing new a hand comes; as it starts to drag him down and to the left his thought shrinks away; and scissors snip where it held him', async ({ page }) => {
    await page.goto('/');
    const now = () => page.evaluate(() => {
      const box = (sel: string) => { const b = document.querySelector(sel)!.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, top: b.top, width: b.width }; };
      const cursor = document.querySelector('.doodle__cursor') as HTMLElement;
      const shown = [...cursor.querySelectorAll<HTMLElement>('.cursor')].filter((face) => getComputedStyle(face).visibility === 'visible').map((face) => face.dataset.face);
      return {
        kind: cursor.dataset.kind, shown,
        cut: (document.querySelector('.doodle__drag') as HTMLElement).dataset.cut,
        // His thought stays (it is carried along with him once the drag starts); its two circles go (they shrink to nothing in a few held poses).
        thought: (() => { const b = document.querySelector('.doodle--me .doodle__bubble') as HTMLElement; const d = document.querySelector('.doodle--me .doodle__dot--2') as HTMLElement; return { gone: d.dataset.gone, carried: b.dataset.carried, size: b.getBoundingClientRect().width, opacity: parseFloat(getComputedStyle(b).opacity) }; })(),
        circle: (() => { const d = document.querySelector('.doodle--me .doodle__dot--2') as HTMLElement; const s = getComputedStyle(d); return { size: d.getBoundingClientRect().width, opacity: parseFloat(s.opacity), animation: s.animationName, timing: s.animationTimingFunction }; })(),
        him: box('.doodle--me .doodle__who'), cursor: box('.doodle__cursor'), reply: box('.msg--received'),
        replyBottom: document.querySelector('.msg--received')!.getBoundingClientRect().bottom,
        tilt: parseFloat((document.querySelector('.story') as HTMLElement).style.getPropertyValue('--drag-tilt')),
      };
    });
    // The grace: the barber's thought is up and nothing else moves.
    await storyAt(page, (STORY_BEATS[STORY_BEATS.length - 1] + HAND_COMES[0]) / 2);
    // (Put there in one go, his thought is still popping in for a quarter of a second: looked at once that is over.)
    await expect.poll(async () => (await now()).thought.opacity, { timeout: 5000 }).toBe(1);
    const rest = await now();
    expect(rest).toMatchObject({ kind: 'none', shown: [], cut: 'false' });
    expect(rest.thought).toMatchObject({ gone: 'false', carried: 'false', opacity: 1 });
    expect(rest.thought.size).toBeGreaterThan(100);

    await storyAt(page, (HAND_COMES[0] + HAND_COMES[1]) / 2); // the hand on its way in, from the lower right
    const coming = await now();
    expect(coming.shown).toEqual(['hand']);
    expect(coming.thought, 'his thought is still there as the hand comes in').toMatchObject({ gone: 'false', opacity: 1 });
    expect(coming.cursor.x).toBeGreaterThan(coming.him.x);
    expect(coming.cursor.y).toBeGreaterThan(coming.him.y);

    await storyAt(page, GRAB_AT + 0.002); // it has hold of him, on his body, and he has not moved yet
    const held = await now();
    expect(held.shown).toEqual(['grab']);
    expect(held.thought, 'and while it has hold of him, before he moves').toMatchObject({ gone: 'false', opacity: 1 });
    expect(held.thought.size).toBeCloseTo(rest.thought.size, 0);
    expect(Math.abs(held.him.x - rest.him.x)).toBeLessThan(2);
    expect(Math.abs(held.cursor.x - held.him.x)).toBeLessThan(30);
    expect(held.cursor.y).toBeGreaterThan(held.him.y); // the body, not the hair

    await storyAt(page, DRAG[0] + (DRAG[1] - DRAG[0]) * 0.35); // part of the way, leaning, and off the straight line between the two ends
    await page.waitForTimeout(700); // longer than the shrink takes
    const going = await now();
    expect(going.tilt).toBeGreaterThan(3);
    // His two circles have shrunk to nothing, in held poses, not a fade; his thought is still there, carried with him.
    expect(going.circle).toMatchObject({ opacity: 0, animation: 'doodle-shrink' });
    expect(going.circle.timing).toContain('steps');
    expect(going.circle.size).toBeLessThan(2);
    expect(going.thought).toMatchObject({ gone: 'true', carried: 'true', opacity: 1 });
    expect(going.thought.size).toBeCloseTo(rest.thought.size, 0);
    await storyAt(page, DROP_AT + 0.002);
    const put = await now();
    expect(put.shown).toEqual(['hand']);
    expect(put.him.x, 'to the left').toBeLessThan(rest.him.x - 80);
    expect(put.him.y, 'and down').toBeGreaterThan(rest.him.y + 50);
    expect(Math.abs(put.him.x - put.reply.x), 'to about the middle of the thread').toBeLessThanOrEqual(120);
    expect(put.him.top, 'below the reply bubble').toBeGreaterThan(put.replyBottom);
    expect(put.cursor.width, 'the cursor is small').toBeLessThan(put.him.width / 2);
    const share = (going.him.x - rest.him.x) / (put.him.x - rest.him.x);
    const onTheLine = rest.him.y + share * (put.him.y - rest.him.y);
    expect(Math.abs(going.him.y - onTheLine), 'the way is bowed').toBeGreaterThan(6);
    // The cursor went with him: it is where it held him.
    expect(Math.abs((put.cursor.x - put.him.x) - (held.cursor.x - held.him.x))).toBeLessThan(2);

    // Which drawing of him shows: as he was until the snip, with his hair cut from then on.
    const hair = () => page.evaluate(() => ({
      before: getComputedStyle(document.querySelector('.doodle__before')!).visibility,
      after: getComputedStyle(document.querySelector('.doodle__after')!).visibility,
      strip: getComputedStyle(document.querySelector('.doodle__after')!).backgroundImage,
    }));
    await storyAt(page, SCISSORS_AT + 0.002);
    expect(await now()).toMatchObject({ shown: ['scissors'], cut: 'false' });
    expect(await hair()).toMatchObject({ before: 'visible', after: 'hidden' });
    await storyAt(page, SNIP_AT + 0.002);
    const snip = await now();
    expect(snip).toMatchObject({ shown: ['scissors'], cut: 'true' });
    // The snip is where the hand held him, but for the nudge it gave before it was scissors
    // (lib/landing/doodleStory's NUDGE): a little to the left and a little down, no more.
    const nudged = { x: snip.cursor.x - put.cursor.x, y: snip.cursor.y - put.cursor.y };
    expect(nudged.x, 'nudged a little to the left').toBeLessThan(-3);
    expect(nudged.x, 'only a little').toBeGreaterThan(-25);
    expect(nudged.y, 'and a little down').toBeGreaterThan(2);
    expect(nudged.y, 'only a little').toBeLessThan(25);
    const cutHair = await hair();
    expect(cutHair).toMatchObject({ before: 'hidden', after: 'visible' });
    expect(cutHair.strip).toContain('/landing_doodles/me-cut.webp');
    await storyAt(page, THUMB_AT + 0.004); // a while after the cut the scissors are a thumbs-up, where they were
    const thumb = await now();
    expect(thumb).toMatchObject({ shown: ['thumb'], cut: 'true' });
    // It moved off him first: a little to the left, and a touch up.
    expect(put.cursor.x - thumb.cursor.x).toBeGreaterThan(25);
    expect(put.cursor.y - thumb.cursor.y).toBeGreaterThan(3);
    expect(put.cursor.y - thumb.cursor.y).toBeLessThan(put.cursor.x - thumb.cursor.x);
    // It stays up for a good half screen of scroll, he where the hand put him (nothing pulls him into the lane)...
    await storyAt(page, (THUMB_AT + CURSOR_GONE) / 2);
    const stillUp = await now();
    expect(stillUp).toMatchObject({ kind: 'thumb', shown: ['thumb'], cut: 'true' });
    expect(Math.abs(stillUp.him.x - put.him.x)).toBeLessThan(2);
    expect(Math.abs(stillUp.him.y - put.him.y)).toBeLessThan(2);
    await storyAt(page, CURSOR_GONE - 0.003);
    expect(await now()).toMatchObject({ kind: 'thumb', shown: ['thumb'] });
    // ...and does not go: just before the story starts up the window (where it used to shrink away) it is still up.
    await storyAt(page, (CURSOR_GONE + RISE_AT) / 2);
    await page.waitForTimeout(700);
    const after = await now();
    expect(after).toMatchObject({ kind: 'thumb', shown: ['thumb'], cut: 'true' });
    expect(Math.abs(after.him.x - put.him.x), 'and he is still where he was put').toBeLessThan(2);

    await storyAt(page, (STORY_BEATS[STORY_BEATS.length - 1] + HAND_COMES[0]) / 2); // scrolled back, all undone
    const back = await now();
    expect(back).toMatchObject({ kind: 'none', cut: 'false' });
    expect(back.thought).toMatchObject({ gone: 'false', carried: 'false', opacity: 1 });
    expect(Math.abs(back.him.x - rest.him.x)).toBeLessThan(2);
  });

  /** Where the pieces of the client's drawing are in the window, and how his two circles and his thought look. */
  const thoughtNow = (page: Page) => page.evaluate(() => {
    const box = (el: Element) => { const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width, height: b.height }; };
    const q = (sel: string) => document.querySelector(sel) as HTMLElement;
    const bubble = q('.doodle--me .doodle__bubble'), shine = q('.doodle--me .doodle__bubble .doodle__shine');
    const circle = (sel: string) => { const s = getComputedStyle(q(sel)); return { opacity: parseFloat(s.opacity), size: q(sel).getBoundingClientRect().width, animation: s.animationName }; };
    return {
      bubble: box(bubble), opacity: parseFloat(getComputedStyle(bubble).opacity), carried: bubble.dataset.carried, shineOn: bubble.dataset.shine,
      shine: { animation: getComputedStyle(shine).animationName, opacity: getComputedStyle(shine).opacity },
      him: box(q('.doodle--me .doodle__who')), reply: box(q('.msg--received')), barber: box(q('.doodle--barber .doodle__bubble')),
      dots: [circle('.doodle--me .doodle__dot--1'), circle('.doodle--me .doodle__dot--2')],
      vw: innerWidth,
    };
  });
  const overlap = (a: { left: number; right: number; top: number; bottom: number }, b: { left: number; right: number; top: number; bottom: number }) =>
    ({ x: Math.min(a.right, b.right) - Math.max(a.left, b.left), y: Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) });

  for (const [name, width, height] of [['a desktop', 1280, 900], ['a phone', 390, 844]] as const) {
    test(`on ${name}, his thought floats after him at its own pace (visible, lagging him, then at rest beside him) while his two circles are gone, clear of the reply and the barber's thought`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width, height });
      await page.goto('/');
      await storyAt(page, THREAD_DONE);
      const rest = await thoughtNow(page);
      expect(rest.dots.map((d) => d.opacity)).toEqual([1, 1]);

      // In the middle of the drag: his thought is showing and on its way, but it lags him (it sets out after him and is slower).
      await storyAt(page, (DRAG[0] + DRAG[1]) / 2);
      await expect.poll(async () => (await thoughtNow(page)).dots.map((d) => d.opacity === 0 || d.size < 1), { timeout: 3000, message: 'both circles are gone' }).toEqual([true, true]);
      const mid = await thoughtNow(page);
      expect(mid.carried).toBe('true');
      expect(mid.opacity, 'his thought is still showing').toBe(1);
      expect(mid.bubble.width).toBeGreaterThan(50);
      expect(mid.bubble.height).toBeGreaterThan(20);
      const himLen = Math.hypot(mid.him.x - rest.him.x, mid.him.y - rest.him.y);
      const itLen = Math.hypot(mid.bubble.x - rest.bubble.x, mid.bubble.y - rest.bubble.y);
      expect(himLen, 'he has moved').toBeGreaterThan(20);
      expect(itLen, `it lags him (he moved ${himLen.toFixed(0)}px, it ${itLen.toFixed(0)}px)`).toBeLessThan(himLen * 0.6);

      // On a phone, half way through its float the thought is not over the words: what is at the centre of the reply is the reply.
      if (width < 768) {
        await storyAt(page, (FLOAT[0] + FLOAT[1]) / 2);
        const hit = await page.evaluate(() => {
          const reply = document.querySelector('.msg--received') as HTMLElement, r = reply.getBoundingClientRect();
          const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return { onReply: !!el && reply.contains(el), tag: el ? `${el.tagName}.${el.className}` : 'none' };
        });
        expect(hit.onReply, `at the centre of the reply there is ${hit.tag}`).toBe(true);
      }

      // Shortly after it arrives it is at rest beside him (only its small bob), clear of the reply, the barber's thought and him, inside the window.
      await storyAt(page, FLOAT[1] + 0.01);
      const put = await thoughtNow(page);
      await page.waitForTimeout(150);
      const later = await thoughtNow(page);
      expect(Math.hypot(later.bubble.x - put.bubble.x, later.bubble.y - put.bubble.y), 'at rest but for the bob').toBeLessThanOrEqual(6);
      for (const [other, box] of [['the reply bubble', put.reply], ['the barber\'s thought', put.barber], ['him', put.him]] as const) {
        const o = overlap(put.bubble, box);
        expect(o.x > 4 && o.y > 4, `${other}: overlap ${o.x.toFixed(1)} x ${o.y.toFixed(1)}`).toBe(false);
      }
      expect(put.bubble.left, 'inside the window on the left').toBeGreaterThanOrEqual(0);
      expect(put.bubble.right, 'and on the right').toBeLessThanOrEqual(put.vw);
      expect(put.carried).toBe('true');
    });

    test(`on ${name}, a little after the thumbs-up the blue fades on over the client's face: by scrolling on, or by itself with the page left standing; it is his own size, and stays once the story has settled`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width, height });
      await page.goto('/');
      const blue = () => page.locator('.doodle--me .doodle__drag').evaluate((el) => {
        const g = el.querySelector('.doodle__gloom') as HTMLElement, who = el.querySelector('.doodle__who') as HTMLElement;
        const a = g.getBoundingClientRect(), b = who.getBoundingClientRect();
        return { on: (el as HTMLElement).dataset.gloom, opacity: Number(getComputedStyle(g).opacity), strip: getComputedStyle(g).backgroundImage, fits: Math.abs(a.left - b.left) < 1.5 && Math.abs(a.top - b.top) < 1.5 && Math.abs(a.width - b.width) < 1.5 };
      });
      // By itself: the scroll stops just after the thumbs-up, well short of GLOOM_AT.
      await storyAt(page, THUMB_AT + 0.003);
      const early = await blue();
      expect(early.on).toBe('false');
      expect(early.opacity).toBe(0);
      await expect.poll(async () => (await blue()).on, { timeout: 4000 }).toBe('true');
      await expect.poll(async () => (await blue()).opacity, { timeout: 4000 }).toBe(1);
      const on = await blue();
      expect(on.strip).toContain('/landing_doodles/me-gloom.webp');
      expect(on.fits).toBe(true);
      // Scrolled back before the thumbs-up it goes; scrolled on past GLOOM_AT it is there without waiting.
      await storyAt(page, THUMB_AT - 0.01);
      await expect.poll(async () => (await blue()).on, { timeout: 3000 }).toBe('false');
      await storyAt(page, GLOOM_AT + 0.003);
      expect((await blue()).on).toBe('true');
      await expect.poll(async () => (await blue()).opacity, { timeout: 4000 }).toBe(1);
      expect(await page.evaluate(async () => { const p = new Image(); p.src = '/landing_doodles/me-gloom.webp'; await p.decode(); return [p.naturalWidth, p.naturalHeight]; })).toEqual([900, 300]);
    });

    test(`on ${name}, the barber's eyes shut in a smile once the cut is on the client, and are his dot eyes again when scrolled back before it`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto('/');
      const barber = () => page.locator('.doodle--barber .doodle__who').evaluate((el) => {
        const show = (sel: string) => { const b = el.querySelector(sel) as HTMLElement; const s = getComputedStyle(b); return { shown: s.visibility === 'visible', strip: s.backgroundImage, box: b.getBoundingClientRect().width }; };
        return { glad: (el as HTMLElement).dataset.glad, before: show('.doodle__before'), after: show('.doodle__after') };
      });
      await storyAt(page, SNIP_AT - 0.01);
      let now = await barber();
      expect(now.glad).toBe('false');
      expect(now.before.shown).toBe(true);
      expect(now.after.shown).toBe(false);
      await storyAt(page, SNIP_AT + 0.004);
      now = await barber();
      expect(now.glad).toBe('true');
      expect(now.before.shown).toBe(false);
      expect(now.after.shown).toBe(true);
      expect(now.after.strip).toContain('/landing_doodles/barber-happy.webp');
      expect(now.after.box).toBeCloseTo(now.before.box, 1); // the same size, in the same place
      // The picture is there: three frames, the barber's own strip's size.
      const sizes = await page.evaluate(async () => Promise.all(['barber', 'barber-happy'].map(async (name) => { const p = new Image(); p.src = `/landing_doodles/${name}.webp`; await p.decode(); return [p.naturalWidth, p.naturalHeight]; })));
      expect(sizes[1]).toEqual(sizes[0]);
      expect(sizes[1]).toEqual([900, 300]);
      await storyAt(page, SNIP_AT - 0.01);
      expect((await barber()).glad).toBe('false');
    });

    test(`on ${name}, the thought flashes white a little after the thumbs-up (streaks, in a short step animation that ends clear) and not before it`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width, height });
      await page.goto('/');
      await storyAt(page, SHINE_AT - 0.01);
      expect((await thoughtNow(page)).shineOn).toBe('false');
      // Scroll across SHINE_AT without waiting for the page to settle, so the start of the flash is seen.
      await page.evaluate(() => { (window as unknown as { __shine: string[] }).__shine = []; });
      await page.evaluate(() => {
        const w = window as unknown as { __shine: string[]; __stop: boolean };
        const shine = document.querySelector('.doodle--me .doodle__shine') as HTMLElement;
        w.__stop = false;
        const tick = () => { w.__shine.push(getComputedStyle(shine).opacity); if (!w.__stop) requestAnimationFrame(tick); };
        tick();
      });
      await storyAt(page, SHINE_AT + 0.004);
      const lit = await thoughtNow(page);
      expect(lit.shineOn).toBe('true');
      expect(lit.shine.animation).toBe('doodle-shine');
      await page.waitForTimeout(1500);
      const seen = await page.evaluate(() => { const w = window as unknown as { __shine: string[]; __stop: boolean }; w.__stop = true; return w.__shine; });
      expect(seen, 'it was fully white at some frame').toContain('1');
      expect(seen[seen.length - 1], 'and has ended clear').toBe('0');
      await expect.poll(async () => (await thoughtNow(page)).shine.opacity, { timeout: 2000 }).toBe('0');
      await storyAt(page, THUMB_AT + 0.004); // the thumbs-up is up but it is not lit yet
      expect((await thoughtNow(page)).shineOn).toBe('false');
      await storyAt(page, THUMB_AT - 0.01); // scrolled back: no shine
      expect((await thoughtNow(page)).shineOn).toBe('false');
    });

    test(`on ${name}, once the story has settled his thought is back where it was beside him, and both circles are showing again`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height });
      await page.goto('/');
      await storyAt(page, THREAD_DONE);
      const began = await thoughtNow(page);
      await walkAt(page, SETTLE_STEP + SETTLE_HOLD_STEPS - 3);
      await page.mouse.wheel(0, (6 / STEPS_PER_SCREEN) * height);
      await expect(page.locator('.story')).toHaveAttribute('data-mode', 'settled');
      await expect.poll(async () => {
        const now = await thoughtNow(page);
        return Math.max(Math.abs((now.bubble.x - now.him.x) - (began.bubble.x - began.him.x)), Math.abs((now.bubble.y - now.him.y) - (began.bubble.y - began.him.y)));
      }, { timeout: 5000 }).toBeLessThanOrEqual(2);
      await expect.poll(async () => (await thoughtNow(page)).dots.map((d) => d.opacity), { timeout: 5000 }).toEqual([1, 1]);
      const ended = await thoughtNow(page);
      expect([ended.carried, ended.shineOn, ended.opacity]).toEqual(['false', 'false', 1]);
    });
  }

  test('the lane\'s line is one still stroke, there from the start: inline svg, no animation, nothing boiling; and there is no post and no door', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.statlane__lines svg')).toHaveCount(1);
    await expect(page.locator('.statlane__lines svg.statlane__ground path')).toHaveCount(1);
    await expect(page.locator('.statlane__post, .statlane__door, .doodle__suck, .doodle__put')).toHaveCount(0);
    await expect(page.locator('.statlane__lines .boil')).toHaveCount(0);
    const names = await page.locator('.statlane__lines, .statlane__lines *').evaluateAll((els) => els.map((el) => getComputedStyle(el).animationName));
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) expect(name).toBe('none');
    expect(await page.locator('.statlane__ground path').evaluate((el) => getComputedStyle(el).strokeWidth)).toBe('4px');
    // Nothing draws it in or slides it up any more: it is whole, in its place, whatever the scroll.
    const ground = () => page.locator('.statlane__ground').evaluate((el) => { const s = getComputedStyle(el), b = el.getBoundingClientRect(), l = el.closest('.statlane')!.getBoundingClientRect(); return { clip: s.clipPath, transform: s.transform, opacity: s.opacity, fromLaneBottom: l.bottom - b.bottom, left: b.left, width: b.width, vw: innerWidth }; });
    const early = await ground();
    expect(early).toMatchObject({ clip: 'none', transform: 'none', opacity: '1' });
    expect(Math.abs(early.fromLaneBottom), 'on the lane\'s bottom edge').toBeLessThanOrEqual(1);
    expect(early.left).toBeLessThanOrEqual(0);
    expect(early.width, 'as wide as the window, at least').toBeGreaterThanOrEqual(early.vw);
    await storyAt(page, THREAD_DONE);
    expect(await ground()).toEqual(early);
    for (const attr of ['data-lines', 'data-drawn', 'data-standing']) await expect(lane(page)).not.toHaveAttribute(attr, /.*/);
    for (const name of ['--lines', '--lines-drop', '--suck', '--suck-seen']) expect(await page.locator('.story').evaluate((el, n) => (el as HTMLElement).style.getPropertyValue(n), name), name).toBe('');
  });

  test('the corner tool can set the figure\'s words on a card; a pick remembered from when the lines could come in another way is passed over', async ({ page }) => {
    await seed(page, { lines: 'rise', statText: 'card' });
    await page.goto('/');
    await expect(lane(page)).toHaveAttribute('data-text', 'card');
    await expect(lane(page)).not.toHaveAttribute('data-lines', /.*/);
    expect(await page.locator('.statlane__fact').first().evaluate((el) => getComputedStyle(el, '::before').backgroundColor)).toBe('rgb(255, 255, 255)');
    await page.evaluate(() => window.localStorage.setItem('shapeup.heroLab.v3', JSON.stringify({ lines: 'rise' })));
    await page.reload();
    await expect(lane(page)).toHaveAttribute('data-text', 'plate'); // (the one shipped: the words on the safety plate)
    await expect(lane(page)).not.toHaveAttribute('data-lines', /.*/);
  });

  test('an option can make the lane\'s ground the thin pen line, white or black: the drawn stroke is still there to be measured by, unseen', async ({ page, request }) => {
    await expect(lane(page)).toHaveAttribute('data-line', 'drawn');
    await expect(page.locator('.statlane__brush')).toHaveCount(0);
    expect(await page.locator('.statlane__ground').evaluate((el) => getComputedStyle(el).visibility)).toBe('visible');
    const res = await request.get('/landing_doodles/line-thin.webp');
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('image/webp');
    // White as drawn...
    await seed(page, { laneLine: 'thin' });
    await page.goto('/');
    await expect(lane(page)).toHaveAttribute('data-line', 'thin');
    expect(await page.locator('.statlane__brush').evaluate((el) => getComputedStyle(el).filter)).not.toContain('brightness(0)');
    // ...or the same stroke in black.
    await seed(page, { laneLine: 'thin-black' });
    await page.goto('/');
    await expect(lane(page)).toHaveAttribute('data-line', 'thin-black');
    expect(await page.locator('.statlane__brush').evaluate((el) => getComputedStyle(el).filter)).toContain('brightness(0)');
    await expect(page.locator('.statlane__lines .statlane__brush')).toHaveCount(1);
    const look = await page.evaluate(() => {
      const brush = document.querySelector('.statlane__brush')!, ground = document.querySelector('.statlane__ground')!, l = document.querySelector('.statlane')!.getBoundingClientRect();
      const b = brush.getBoundingClientRect(), g = ground.getBoundingClientRect();
      return { image: getComputedStyle(brush).backgroundImage, animation: getComputedStyle(brush).animationName, ground: getComputedStyle(ground).visibility, brushMiddle: b.top + b.height / 2, groundMiddle: g.top + g.height / 2, tall: b.height, width: b.width, vw: innerWidth, underLane: b.bottom - l.bottom };
    });
    expect(look.image).toContain('/landing_doodles/line-thin.webp');
    expect(look.animation).toBe('none');
    expect(look.ground, 'the drawn stroke is unseen').toBe('hidden');
    expect(look.tall).toBeGreaterThan(8);
    expect(look.tall).toBeLessThan(40);
    expect(look.width).toBeGreaterThanOrEqual(look.vw);
    expect(Math.abs(look.brushMiddle - look.groundMiddle), 'the brush lies where the drawn line is').toBeLessThanOrEqual(3);
  });

  test('while the thread plays the lane is out of sight below the window, and what is pinned in the middle of the window is the thread with the room under it', async ({ page }) => {
    for (const [width, height] of [[1280, 900], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await page.goto('/');
      for (const t of [STORY_BEATS[1] + 0.01, THREAD_DONE, CURSOR_GONE]) {
        await storyAt(page, t);
        const m = await layout(page);
        const at = `at ${t.toFixed(3)}, ${width} wide`;
        expect(m.gap, `a gap is open above the lane ${at}`).toBeGreaterThan(0);
        expect(m.laneTop, `the lane is below the window ${at}`).toBeGreaterThanOrEqual(m.vh + 7);
        // (The gap is the larger of what puts the lane under the window and what will clear the thread off the top once the lane is in the middle.)
        expect(m.gap, `the gap ${at}`).toBeGreaterThanOrEqual(Math.max(m.vh - m.pin - m.stage, m.vh / 2 - (m.laneBottom - m.laneTop) / 2) + 7);
        expect(m.gap).toBeLessThanOrEqual(Math.max(m.vh - m.pin - m.stage, m.vh / 2 - (m.laneBottom - m.laneTop) / 2) + 9);
        expect(m.groundTop).toBeGreaterThan(m.vh);
        expect(Math.abs(m.boxTop - m.pin), `held where it pins ${at}`).toBeLessThanOrEqual(2);
        expect(Math.abs(m.pinVar - m.pin)).toBeLessThanOrEqual(1);
        // In the middle: as much window above the stage as below it.
        expect(m.stage).toBeLessThan(m.vh - 24);
        expect(Math.abs(m.boxTop - (m.vh - (m.boxTop + m.stage))), `the stage is in the middle ${at}`).toBeLessThanOrEqual(3);
        expect((await runners(page)).every((r) => r.out === 'false')).toBe(true);
      }
    }
  });

  test('from RISE_AT the story goes up the window with the scroll, a little quicker than the page, until the lane is in the middle of the window and the thread is off the top; there it is held while they walk', async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto('/');
    await storyAt(page, RISE_AT - 0.004);
    const before = await layout(page);
    expect(Math.abs(before.boxTop - before.pin), 'held at its pin before').toBeLessThanOrEqual(2);
    expect(before.laneTop).toBeGreaterThanOrEqual(before.vh);
    expect(before.rise, 'there is a way to go').toBeGreaterThan(before.vh / 3);

    for (const share of [0.25, 0.6]) { // part of the scroll it takes: it has gone up as far as lib/doodleStory's riseAt says (slowly at first, quickest halfway)
      await storyAt(page, RISE_AT + (before.rise * share) / RISE_SPEED / before.extra);
      const part = await layout(page);
      const up = riseAt((before.rise * share) / RISE_SPEED, before.rise);
      expect(Math.abs(part.boxTop - (before.pin - up)), `${share} of the scroll up`).toBeLessThanOrEqual(5);
      expect(Math.abs(part.laneTop - (before.laneTop - up))).toBeLessThanOrEqual(5);
      expect(part.laneMiddle, 'not there yet').toBeGreaterThan(part.vh / 2 + 20);
      expect((await runners(page)).every((r) => r.out === 'false'), 'nobody walks on the way up').toBe(true);
    }

    await walkAt(page, 0); // the end of the rise: no step taken yet
    const there = await layout(page);
    expect(Math.abs(there.laneMiddle - there.vh / 2), 'the lane is in the middle of the window').toBeLessThanOrEqual(3);
    expect(there.laneTop).toBeGreaterThan(0);
    expect(there.laneBottom).toBeLessThan(there.vh);
    expect(Math.abs(before.boxTop - there.boxTop - before.rise)).toBeLessThanOrEqual(3);
    expect((await runners(page)).every((r) => r.out === 'false')).toBe(true);
    // The whole of the thread, and the client where the hand put him down under it, are above the window's top.
    const above = await page.evaluate(() => ({ him: document.querySelector('.doodle--me .doodle__who')!.getBoundingClientRect().bottom, thread: document.querySelector('.msg-thread')!.getBoundingClientRect().bottom, reply: document.querySelector('.msg--received')!.getBoundingClientRect().bottom }));
    expect(above.him, 'the client is fully above the window').toBeLessThanOrEqual(0);
    expect(above.reply, 'and so is the reply').toBeLessThanOrEqual(0);
    expect(above.thread).toBeLessThanOrEqual(0);

    for (const step of [30, SETTLE_STEP + SETTLE_HOLD_STEPS - 4]) { // and held there while they walk (to just short of where it lets go)
      await walkAt(page, step);
      const later = await layout(page);
      expect(Math.abs(later.laneMiddle - there.laneMiddle), `held at step ${step}`).toBeLessThanOrEqual(1);
      expect(Math.abs(later.boxTop - later.pinVar)).toBeLessThanOrEqual(2);
      expect(await page.evaluate(() => document.querySelector('.doodle--me .doodle__who')!.getBoundingClientRect().bottom)).toBeLessThanOrEqual(0);
    }
    await storyAt(page, RISE_AT - 0.004); // scrolled back, it is down where it was
    const back = await layout(page);
    expect(Math.abs(back.boxTop - before.boxTop)).toBeLessThanOrEqual(2);
    expect(back.laneTop).toBeGreaterThanOrEqual(back.vh);
  });

  test('then they walk in from the window\'s left edge and off its right: the client first and alone, the next group side by side while he is still out; a step for every so much scroll, and still when it stops', async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto('/');
    const vw = 1280;
    await walkAt(page, 0);
    await expect(lane(page)).toHaveAttribute('data-mode', 'scroll');
    await expect(lane(page)).toHaveAttribute('data-auto', 'false');
    expect((await runners(page)).map((r) => r.out)).toEqual(SLOTS.map(() => 'false'));

    // His first step: the client (strip run-5) is just off the left edge, his right side on it.
    await walkAt(page, groupStart(0));
    const first = await runners(page);
    expect(first.map((r) => r.out)).toEqual(SLOTS.map((_, i) => String(i === 0)));
    expect(first[0].visibility).toBe('visible');
    expect(first[1].visibility).toBe('hidden');
    expect(Math.abs(first[0].right), 'he comes in from the window\'s left edge').toBeLessThanOrEqual(2);
    expect(await page.locator('.runner').first().locator('.boil').evaluate((el) => (el as HTMLElement).style.getPropertyValue('--strip'))).toContain('run-5.webp');
    await expect(page.locator('.runner').first().locator('.runner__anger')).toHaveCount(1);
    await expect(page.locator('.runner .runner__anger')).toHaveCount(SLOTS.length); // (every walker wears it, as he does)
    await expect(page.locator('.runner[data-client]')).toHaveCount(1);

    await walkAt(page, groupStart(0) + 6); // a few steps on he is part of the way in
    const coming = (await runners(page))[0];
    expect(coming.left).toBeLessThan(0);
    expect(coming.right).toBeGreaterThan(40);

    await walkAt(page, groupStart(0) + CROSS_STEPS / 2); // half his steps: the middle of the window
    const half = await runners(page);
    expect(Math.abs(half[0].middle - vw / 2)).toBeLessThanOrEqual(3);
    await page.waitForTimeout(1500); // nothing scrolls: nothing walks
    expect(await runners(page)).toEqual(half);

    // The second group: two of them, the second a few steps behind the first and overlapping him, while the client is still out ahead.
    // (The second of them sets out as the lane takes over: from there they walk by its own time, the page held where it is.)
    await walkAt(page, SETTLE_STEP + 2);
    let two = await runners(page);
    await expect.poll(async () => { two = await runners(page); return two[2].right > 0 ? two[2].out : 'not yet'; }, { timeout: 10_000, intervals: [60] }).toBe('true');
    expect(two.slice(0, 4).map((r) => r.out)).toEqual(['true', 'true', 'true', 'false']);
    expect(two[0].left).toBeGreaterThan(two[1].right);
    expect(two[1].left).toBeGreaterThan(two[2].left);
    expect(two[2].right, 'side by side: they overlap a little').toBeGreaterThan(two[1].left);
    expect(two[2].right).toBeGreaterThan(0);

    // And he walks on off the window's right edge by himself, and is gone.
    let furthest = 0;
    await expect.poll(async () => { const now = (await runners(page))[0]; if (now.out === 'true') furthest = Math.max(furthest, now.left); return now.out; }, { timeout: 15_000, intervals: [50] }).toBe('false');
    expect(furthest, 'he goes off the window\'s right edge').toBeGreaterThanOrEqual(vw - 60); // (the last reading before he had gone: a few steps short of it at most)
    expect((await runners(page))[0]).toMatchObject({ out: 'false', visibility: 'hidden' });

    await walkAt(page, groupStart(0) + CROSS_STEPS / 2); // and scrolled back he is back in the middle
    expect(Math.abs((await runners(page))[0].middle - vw / 2)).toBeLessThanOrEqual(3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing scrolls sideways').toBe(true);
  });

  test('the words are in the middle of the lane: nothing until the client walks over them, leaving the first fact behind him; each group after wipes it over with the next, the last of the group the edge', async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto('/');
    const vw = 1280;
    await walkAt(page, 0);
    const none = await words(page);
    expect(none.map((w) => w.on)).toEqual([false, false, false]);
    expect(none.map((w) => w.seen)).toEqual(['none', 'none', 'none']);
    for (const w of none) {
      expect(w.clip, 'each fact is clipped by an inset').toMatch(/^inset\(/);
      expect(Math.abs((w.left + w.right) / 2 - vw / 2), 'its words are centred in the lane').toBeLessThanOrEqual(2);
      expect(w.right - w.left).toBeLessThanOrEqual(620);
    }
    // The first figure is plain text, 2/3 from the start (unseen for now): nothing counts up to it.
    expect(none.map((w) => w.figure)).toEqual(['2/3', '6 week', '$56']);
    await expect(page.locator('.statlane .count-up, .statlane [data-count], .statlane .sr-only')).toHaveCount(0);

    // The client is out but short of the words: the first fact is on, shown only up to him, so nothing of it yet.
    await walkAt(page, groupStart(0) + 14);
    const early = await words(page), earlyRunners = await runners(page);
    expect(early.map((w) => w.on)).toEqual([true, false, false]);
    expect(earlyRunners[0].middle).toBeLessThan(early[0].left);
    // (The first fact comes in as a mist that runs a little ahead of him: its edge is MIST_LEAD px past his middle.)
    expect(Math.abs(early[0].to - earlyRunners[0].middle - MIST_LEAD), 'the edge is just ahead of his middle').toBeLessThanOrEqual(3);
    expect(early.map((w) => w.seen)).toEqual(['none', 'none', 'none']);
    expect(early[0].figure).toBe('2/3');

    // Over the words: part of the first fact, on his left. What shows of the figure is already 2/3: it is wiped in, not counted up.
    await walkAt(page, groupStart(0) + CROSS_STEPS / 2);
    const over = await words(page), overRunners = await runners(page);
    expect(over.map((w) => w.seen)).toEqual(['part', 'none', 'none']);
    expect(Math.abs(over[0].to - overRunners[0].middle - MIST_LEAD)).toBeLessThanOrEqual(3);
    expect(Math.abs(overRunners[0].middle - vw / 2)).toBeLessThanOrEqual(4);
    expect(over[0].figure).toBe('2/3');
    await page.waitForTimeout(600);
    expect((await words(page))[0].figure, 'and it does not change while he stands there').toBe('2/3');

    // Past them: all of it, with where it comes from. (Just short of where the lane takes over: still the scroll's.)
    await walkAt(page, SETTLE_STEP - 2);
    const whole = await words(page);
    expect(whole.map((w) => w.seen)).toEqual(['all', 'none', 'none']);
    await expect(page.locator('.statlane__fact').first().locator('.statlane__figure')).toHaveText('2/3');
    await expect(page.locator('.statlane .count-up, .statlane [data-count], .statlane .sr-only')).toHaveCount(0);
    await expect(page.locator('.statlane__fact').first().locator('.statlane__note')).toHaveText('Salon Promotions survey, UK, 2023');
    await page.waitForTimeout(2500); // with the scroll where it is, nothing changes by itself
    expect((await words(page)).map((w) => [w.seen, w.from, w.to])).toEqual(whole.map((w) => [w.seen, w.from, w.to]));

    // That is as far as the scroll takes them. Held a little past where the lane takes over (the
    // page still pinned), the rest comes by itself, a few steps a second, with no scrolling.
    await walkAt(page, SETTLE_STEP + 2);
    await expect(lane(page)).toHaveAttribute('data-auto', 'true');
    await expect(page.locator('.story')).toHaveAttribute('data-mode', 'scroll');
    /** A step of the walking, in px: what a walker moves between one reading of the page and the next, at most. */
    const stride = (vw + 173) / CROSS_STEPS;
    // The second group wipes the first fact over with the second. Its last walker is the edge: the new words on his left, the old still on his right.
    expect(LANE_GROUPS[1].length).toBeGreaterThan(1);
    await expect.poll(async () => (await words(page)).slice(0, 2).map((w) => w.seen), { timeout: 20_000, intervals: [60] }).toEqual(['part', 'part']);
    const wipe = await words(page), wipeRunners = await runners(page);
    const edge = wipeRunners[lastOf(1)];
    expect(edge.out).toBe('true');
    expect(wipe.slice(0, 2).map((w) => w.on)).toEqual([true, true]);
    expect(Math.abs(wipe[1].to - edge.middle), 'the new fact is shown up to the middle of the last walker of the group').toBeLessThanOrEqual(3 * stride + 3);
    expect(Math.abs(wipe[0].from - wipe[1].to), 'and the old one is clipped from that same place').toBeLessThanOrEqual(1);
    expect(wipeRunners[lastOf(1) - 1].middle, 'the first of the group is ahead of the edge').toBeGreaterThan(edge.middle + 40);

    // He has gone past the words: all of the second fact, none of the first.
    await expect.poll(async () => (await words(page)).map((w) => w.seen), { timeout: 20_000, intervals: [60] }).toEqual(['none', 'all', 'none']);
    expect((await words(page))[1].figure).toBe('6 week');

    // And the next group to bring one (left to itself, every second group does) brings the third.
    await expect.poll(async () => (await words(page))[2].on, { timeout: 25_000, intervals: [200] }).toBe(true);
    const third = await words(page);
    expect(third[0].seen).toBe('none');
    expect(third[2].figure).toBe('$56');
    expect(Math.abs(third[1].from - third[2].to), 'the second is clipped from where the third ends').toBeLessThanOrEqual(1);
    await expect(page.locator('.story')).toHaveAttribute('data-mode', 'scroll'); // (nothing was scrolled: it is still pinned)

    await walkAt(page, SETTLE_STEP - 2); // scrolled back before it let go, the walk is the scroll's again: the first fact
    await expect(lane(page)).toHaveAttribute('data-auto', 'false');
    expect((await words(page)).map((w) => w.seen)).toEqual(['all', 'none', 'none']);
  });

  for (const [name, width, height] of [['a desktop', 1280, 900], ['a phone', 390, 844]] as const) {
    test(`on ${name}, once the client is over the words and the page has been held on them the story settles for good: unpinned without the ground line jumping, the client back beside the sent bubble with his cut, and the lane walking by itself`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height });
      await page.goto('/');
      const story = page.locator('.story');
      /** Where he is beside what he sent, and what there is of the cut. */
      const client = () => page.evaluate(() => {
        const him = document.querySelector('.doodle--me .doodle__who')!.getBoundingClientRect(), sent = document.querySelector('.msg--sent')!.getBoundingClientRect();
        const cursor = document.querySelector('.doodle__cursor') as HTMLElement;
        const bubble = document.querySelector('.doodle--me .doodle__bubble') as HTMLElement;
        const circle = document.querySelector('.doodle--me .doodle__dot--2') as HTMLElement;
        return {
          dx: him.left - sent.right, dy: him.top - sent.top, width: him.width,
          cut: (document.querySelector('.doodle__drag') as HTMLElement).dataset.cut,
          before: getComputedStyle(document.querySelector('.doodle__before')!).visibility, after: getComputedStyle(document.querySelector('.doodle__after')!).visibility,
          cursor: cursor.dataset.kind, faces: [...cursor.querySelectorAll<HTMLElement>('.cursor')].filter((face) => getComputedStyle(face).visibility === 'visible').length,
          thought: { gone: circle.dataset.gone, opacity: getComputedStyle(bubble).opacity, width: Math.round(bubble.getBoundingClientRect().width) },
        };
      });
      await showThread(page);
      const began = await client();
      expect(began).toMatchObject({ cut: 'false', before: 'visible', after: 'hidden', cursor: 'none', faces: 0, thought: { gone: 'false', opacity: '1' } });

      // Just short of where the lane takes over: still the scroll's, pinned with the lane in the middle.
      await walkAt(page, SETTLE_STEP - 3);
      await expect(story).toHaveAttribute('data-mode', 'scroll');
      await expect(lane(page)).toHaveAttribute('data-auto', 'false');
      // Past it, a short hold: the lane walks on by itself, and the page is still pinned.
      await walkAt(page, SETTLE_STEP + SETTLE_HOLD_STEPS - 3);
      await expect(story).toHaveAttribute('data-mode', 'scroll');
      await expect(lane(page)).toHaveAttribute('data-auto', 'true');
      const pinned = await layout(page);
      expect(Math.abs(pinned.laneMiddle - pinned.vh / 2)).toBeLessThanOrEqual(3);
      expect((await client()).cut).toBe('true');

      // Watch the ground line on every frame as the last few steps are scrolled.
      await page.evaluate(() => {
        const w = window as unknown as { __ground: number[]; __watch: number };
        const ground = document.querySelector('.statlane__ground')!;
        w.__ground = [];
        const tick = () => { w.__ground.push(ground.getBoundingClientRect().top); w.__watch = requestAnimationFrame(tick); };
        tick();
      });
      await page.mouse.wheel(0, (6 / STEPS_PER_SCREEN) * height);
      await expect(story).toHaveAttribute('data-mode', 'settled');
      await page.waitForTimeout(400);
      const frames = await page.evaluate(() => { const w = window as unknown as { __ground: number[]; __watch: number }; cancelAnimationFrame(w.__watch); return w.__ground; });
      expect(frames.length).toBeGreaterThan(5);
      const jump = Math.max(...frames.map((top) => Math.abs(top - pinned.groundTop)));
      expect(jump, `the ground line stays where it was in the window as it settles (frames: ${frames.length})`).toBeLessThanOrEqual(2);

      // Nothing is pinned and the extra scroll is gone.
      const settled = await page.evaluate(() => {
        const s = document.querySelector('.story') as HTMLElement, pin = s.querySelector('.story__pin') as HTMLElement, l = s.querySelector('.statlane')!.getBoundingClientRect();
        return { position: getComputedStyle(pin).position, spare: s.offsetHeight - pin.offsetHeight, vh: innerHeight, laneTop: l.top, laneBottom: l.bottom, groundTop: s.querySelector('.statlane__ground')!.getBoundingClientRect().top };
      });
      expect(settled.position).not.toBe('sticky');
      expect(settled.spare, 'no spacer after the story').toBeLessThanOrEqual(2);
      // Where the gap above the lane was there is now the room of a line between the thread and the lane
      // (as shipped no line is drawn in it: 11px tall with no picture; the pen and brush lines are lab options).
      const rule = await page.locator('.story__headline').evaluate((el) => { const s = getComputedStyle(el, '::after'), h = el.getBoundingClientRect(), l = el.closest('.story')!.querySelector('.statlane')!.getBoundingClientRect(); return { height: s.height, picture: s.backgroundImage + s.maskImage + s.webkitMaskImage, width: parseFloat(s.width), headline: h.width, fromLane: l.top - h.bottom }; });
      expect(await page.locator('.story').getAttribute('data-rule')).toBe('none');
      expect(rule.height).toBe('11px');
      expect(rule.picture).not.toContain('/landing_doodles/');
      // It runs right across the window (and a little past both edges, which the page clips: nothing scrolls sideways).
      const across = await page.evaluate(() => ({ vw: innerWidth, sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
      expect(rule.width).toBeGreaterThanOrEqual(across.vw);
      expect(across.sideways).toBeLessThanOrEqual(1);
      expect(rule.fromLane, 'the lane is under the thread, not on it').toBeGreaterThan(0);
      expect(Math.abs(settled.groundTop - pinned.groundTop)).toBeLessThanOrEqual(2);
      expect(settled.laneBottom).toBeLessThanOrEqual(settled.vh);

      // The thread is a picture of the whole of it: every beat there, the client back where he began with the cut he got.
      await expect(page.locator('.msg-thread')).toHaveAttribute('data-stage', '8');
      expect(await pieces(page)).toEqual({ sent: 'true', received: 'true', meDots: 2, want: 'true', barber: 'true', barberDots: 2, heard: 'true' });
      await expect.poll(async () => { const now = await client(); return Math.max(Math.abs(now.dx - began.dx), Math.abs(now.dy - began.dy)); }, { timeout: 5000 }).toBeLessThanOrEqual(2);
      await expect.poll(async () => (await client()).thought.opacity, { timeout: 5000 }).toBe('1');
      const ended = await client();
      expect(ended).toMatchObject({ cut: 'true', before: 'hidden', after: 'visible', cursor: 'thumb', faces: 1 }); // the thumbs-up is still held up to him
      expect(ended.thought).toMatchObject({ gone: 'false', width: began.thought.width });
      expect(Math.abs(ended.width - began.width)).toBeLessThanOrEqual(1);

      // The lane keeps its own time now: with no scrolling at all, they walk on and the words go on being wiped.
      await expect(lane(page)).toHaveAttribute('data-auto', 'true');
      await expect(lane(page)).toHaveAttribute('data-mode', 'scroll');
      // (Looked at once somebody is in the left half of the lane, and again under a second on: groups
      // are across in three to five seconds with nobody between them for a moment, so two looks
      // at fixed times could both fall where nobody they have in common is out.)
      await expect.poll(async () => (await runners(page)).some((r) => r.out === 'true' && r.left > 0 && r.left < width / 2), { timeout: 15_000 }).toBe(true);
      const walkers = await runners(page), wordsThen = await words(page);
      await page.waitForTimeout(800);
      const walkersLater = await runners(page);
      await page.waitForTimeout(2200);
      const wordsLater = await words(page);
      const still = walkers.filter((r, i) => r.out === 'true' && walkersLater[i].out === 'true');
      expect(still.length).toBeGreaterThan(0);
      walkers.forEach((r, i) => { if (r.out === 'true' && walkersLater[i].out === 'true') expect(walkersLater[i].left, `walker ${i} has gone on to the right`).toBeGreaterThan(r.left + 40); });
      expect(wordsLater.map((w) => [w.from, w.to])).not.toEqual(wordsThen.map((w) => [w.from, w.to]));
      expect(Math.abs((await layout(page)).groundTop - settled.groundTop), 'and the page has not moved').toBeLessThanOrEqual(1);

      // Settled for good: scrolled back up the page it stays as it is, and simply scrolls with the page.
      await page.mouse.wheel(0, -300);
      await page.waitForTimeout(400);
      await expect(story).toHaveAttribute('data-mode', 'settled');
      expect(Math.abs((await layout(page)).groundTop - (settled.groundTop + 300)), 'the lane goes with the page: nothing holds it').toBeLessThanOrEqual(3);
      await page.mouse.wheel(0, -3000);
      await page.waitForTimeout(600);
      await expect(story).toHaveAttribute('data-mode', 'settled');
      await expect(page.locator('.msg-thread')).toHaveAttribute('data-stage', '8');
      expect((await client()).cut).toBe('true');
      await page.mouse.wheel(0, 3000);
      await page.waitForTimeout(600);
      await expect(story).toHaveAttribute('data-mode', 'settled');
      await expect(lane(page)).toHaveAttribute('data-auto', 'true');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth), 'nothing scrolls sideways').toBe(true);
    });
  }

  test('the bridge line stands close under the walkers, is not shown while the story plays, and the sky band has room below it', async ({ page }) => {
    await page.goto('/');
    // (5vh + 48px at this window, 1280x900: a quarter of the 20vh + 193px it used to stand off by.)
    expect(await page.locator('p.problem-bridge').evaluate((el) => getComputedStyle(el).marginTop)).toBe('93px');
    // While the story is pinned and playing it is not there (it comes once the story has let go: e2e/landing-lane-line).
    await expect(page.locator('.story[data-ready]')).toHaveAttribute('data-mode', 'scroll');
    await expect(page.locator('p.problem-bridge')).toHaveCSS('opacity', '0');
    expect(await page.locator('.problem-band__inner').evaluate((el) => getComputedStyle(el).paddingBottom)).toBe('130px');
  });

  test('both thought bubbles are big (the same size, at least 140px wide), and nothing overflows the window sideways', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await showThread(page);
    const m = await page.evaluate(() => {
      const box = (sel: string) => { const r = document.querySelector(sel)!.getBoundingClientRect(); return { w: r.width, h: r.height, left: r.left, right: r.right }; };
      return { want: box('.doodle--me .doodle__bubble'), heard: box('.doodle--barber .doodle__bubble'), scroll: document.documentElement.scrollWidth, vw: innerWidth };
    });
    expect(m.want.w).toBeGreaterThanOrEqual(140);
    expect(m.heard.w).toBeGreaterThanOrEqual(140);
    expect(Math.abs(m.want.w - m.heard.w)).toBeLessThanOrEqual(1);
    expect(Math.abs(m.want.h - m.heard.h)).toBeLessThanOrEqual(1);
    for (const b of [m.want, m.heard]) { expect(b.left).toBeGreaterThanOrEqual(0); expect(b.right).toBeLessThanOrEqual(m.vw); }
    expect(m.scroll).toBeLessThanOrEqual(m.vw);
  });

  test('with reduced motion the story, the lane and the runners all stand still, nothing boils', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(page.locator('.story')).toHaveAttribute('data-mode', 'still');
    await expect(lane(page)).toHaveAttribute('data-mode', 'still');
    await expect(lane(page)).toHaveAttribute('data-auto', 'false');
    await expect(page.locator('.statlane__fact[data-on="true"]')).toHaveCount(3);
    await expect(page.locator('.runner')).toHaveCount(6); // each walker once, in a row
    for (const clip of await page.locator('.statlane__fact').evaluateAll((els) => els.map((el) => getComputedStyle(el).clipPath))) expect(clip).toBe('none'); // every fact whole
    await expect(page.locator('.msg-thread')).toHaveAttribute('data-stage', '8');
    await expect(page.locator('.statlane__fact .statlane__figure')).toHaveText(['2/3', '6 week', '$56']);
    await expect(page.locator('.statlane .count-up, .statlane [data-count]')).toHaveCount(0);
    for (const name of await page.locator('.boil').evaluateAll((els) => els.map((el) => getComputedStyle(el).animationName))) expect(name).toBe('none');
    for (const name of await page.locator('.runner').evaluateAll((els) => els.map((el) => getComputedStyle(el).animationName))) expect(name).toBe('none');
  });

  test('the doodles and runners are there, animate, and their drawings load', async ({ page, request }) => {
    await page.goto('/');
    await expect(page.locator('.msg-thread.msg-thread--doodles')).toHaveCount(1);
    await expect(page.locator('.msg-thread .doodle .boil')).toHaveCount(16); // the client twice (as he was, and after the cut), the cursor's five faces, the barber twice (and glad)
    await expect(page.locator('.runner')).toHaveCount(SLOTS.length); // one for every place in the lane's groups
    const looks = await page.locator('.boil').evaluateAll((els) => els.map((el) => { const s = getComputedStyle(el); return { name: s.animationName, image: s.backgroundImage }; }));
    expect(looks).toHaveLength(16 + SLOTS.length);
    for (const l of looks) { expect(l.name).toBe('boil'); expect(l.image).toMatch(/landing_doodles\/[\w-]+\.webp/); }
    for (const name of ['me', 'me-cut', 'barber', 'bubble-want', 'bubble-heard', 'dot', 'cursor-hand', 'cursor-grab', 'cursor-scissors', 'cursor-snip', 'cursor-thumb', 'run-0', 'run-1', 'run-2', 'run-3', 'run-4', 'run-5']) {
      const res = await request.get(`/landing_doodles/${name}.webp`);
      expect(res.status(), name).toBe(200);
      expect(res.headers()['content-type'], name).toContain('image/webp');
    }
  });

  test('the old comparison cards and the 67% figure are gone, and the bridge line is a card on the denim', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.compare')).toHaveCount(0);
    await expect(page.locator('.problem-stat')).toHaveCount(0);
    await expect(page.getByText('Not because the barber was bad')).toHaveCount(0);
    await expect(page.getByText('67%', { exact: true })).toHaveCount(0);
    const bridge = page.locator('p.problem-bridge');
    await expect(bridge).toHaveCount(1);
    expect(await bridge.evaluate((el) => getComputedStyle(el).backgroundImage)).toContain('landing_grounds/denim.webp');
    expect(await bridge.evaluate((el) => getComputedStyle(el).color)).toBe('rgb(255, 255, 255)');
  });

  test('the sky is the default ground: the whole band, with wave cuts top and bottom', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.problem-band')).toHaveAttribute('data-ground', 'sky');
    await expect(page.locator('.problem')).toHaveAttribute('data-ground', 'sky');
    const waves = page.locator('.problem-band img.wave-cut');
    await expect(waves).toHaveCount(2);
    for (const img of await waves.all()) await expect(img).toHaveAttribute('src', '/landing_grounds/wave-cut.webp');
    await expect(page.locator('.problem-band img.wave-cut--flip')).toHaveCount(1);
    expect(await page.locator('.problem-band__sky > div').evaluate((el) => getComputedStyle(el).backgroundImage)).toContain('landing_grounds/sky.webp');
  });

  test('the paper ground has no picture and the old wave images', async ({ page }) => {
    await seed(page, { ground: 'paper' });
    await page.goto('/');
    await expect(page.locator('.problem-band')).toHaveAttribute('data-ground', 'paper');
    await expect(page.locator('.problem-band img.wave-cut')).toHaveCount(0);
    await expect(page.locator('.problem-band img[src="/transition2.webp"]')).toHaveCount(2);
    expect(await page.locator('.problem-band').evaluate((el) => getComputedStyle(el).backgroundImage)).not.toContain('sky.webp');
    await expect(page.locator('.problem-band__sky')).toHaveCount(0);
  });

  test('the tapestry ground reaches the section, and a ground that is no longer offered falls back to the sky', async ({ page }) => {
    await seed(page, { ground: 'tapestry' });
    await page.goto('/');
    await expect(page.locator('.problem')).toHaveAttribute('data-ground', 'tapestry');
    await expect.poll(() => page.locator('.problem').evaluate((el) => getComputedStyle(el).backgroundImage)).toContain('landing_grounds/tapestry.webp');
    const again = await page.context().newPage();
    await again.addInitScript(() => window.localStorage.setItem('shapeup.heroLab.v3', JSON.stringify({ ground: 'denim' })));
    await again.goto('/');
    await expect(again.locator('.problem')).toHaveAttribute('data-ground', 'sky');
    await again.close();
  });

  test('on a phone nothing scrolls sideways, the drawing sits between the bubbles, the story and the lane follow the body\'s scroll, and every runner is in the lane', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const sideways = () => page.evaluate(() => document.documentElement.scrollWidth > innerWidth || document.body.scrollWidth > innerWidth);
    await storyAt(page, THREAD_DONE);
    expect(await stageOf(page)).toBe(8);
    const box = (sel: string) => page.evaluate((q) => { const r = document.querySelector(q)!.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; }, sel);
    const [sent, me, received] = [await box('.msg--sent'), await box('.doodle--me'), await box('.msg--received')];
    const overlaps = (a: typeof me, b: typeof me) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    expect(overlaps(me, sent), 'drawing over the sent bubble').toBe(false);
    expect(overlaps(me, received), 'drawing over the reply').toBe(false);
    expect(await sideways()).toBe(false);

    await storyAt(page, RISE_AT - 0.004);
    expect((await runners(page)).every((r) => r.out === 'false')).toBe(true);
    await expect(page.locator('.statlane .count-up')).toHaveCount(0);
    // The second group over the words (they come by the lane's own time, the page held where it takes over): its two walkers are held
    // further apart than their steps alone would put them on so narrow a window, and the words' edge is still the middle of the last of them.
    await walkAt(page, SETTLE_STEP + 2);
    await expect.poll(async () => { const second = (await words(page))[1]; return second.on && second.to > 150 && second.to < 300; }, { timeout: 20_000, intervals: [60] }).toBe(true);
    const group = await runners(page), facts = await words(page);
    expect(facts.map((w) => w.figure)).toEqual(['2/3', '6 week', '$56']);
    const edge = group[lastOf(1)], ahead = group[lastOf(1) - 1];
    expect(edge.out).toBe('true');
    expect(ahead.left - edge.left, 'not on top of each other').toBeGreaterThan((edge.right - edge.left) * 0.6);
    expect(facts.slice(0, 2).map((w) => w.on)).toEqual([true, true]);
    expect(Math.abs(facts[1].to - edge.middle)).toBeLessThanOrEqual(32); // (a few steps of the walking between the two readings, at most)
    expect(Math.abs(facts[0].from - facts[1].to)).toBeLessThanOrEqual(1);
    for (const w of facts) { expect(w.left).toBeGreaterThanOrEqual(0); expect(w.right).toBeLessThanOrEqual(390); }
    expect(await sideways()).toBe(false);
    expect(await page.locator('.runner').evaluateAll((els) => els.filter((el) => getComputedStyle(el).display !== 'none').length)).toBe(SLOTS.length);
  });

  test('on a wide screen the drawing of him starts beside the sent bubble, to its right and no higher than its top', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await showThread(page);
    const m = await page.evaluate(() => {
      const sent = document.querySelector('.msg--sent')!.getBoundingClientRect();
      const me = document.querySelector('.doodle--me')!.getBoundingClientRect();
      return { sentRight: sent.right, sentTop: sent.top, meLeft: me.left, meTop: me.top };
    });
    expect(m.meLeft).toBeGreaterThanOrEqual(m.sentRight);
    expect(m.meTop).toBeGreaterThan(m.sentTop);
  });

  test('with the plain story there are no drawings beside the bubbles, but the thread still plays and the figure lane stays', async ({ page }) => {
    await seed(page, { story: 'plain' });
    await page.goto('/');
    await expect(page.locator('.doodle')).toHaveCount(0);
    await expect(page.locator('.msg-thread--doodles')).toHaveCount(0);
    await expect(page.locator('.msg-thread')).toHaveCount(1);
    await expect(lane(page)).toHaveCount(1);
    await storyAt(page, STORY_BEATS[1] + 0.004);
    expect(await stageOf(page)).toBe(2);
    await walkAt(page, groupStart(0) + 60);
    expect((await runners(page))[0].out).toBe('true');
    const shown = (await words(page))[0];
    expect(shown).toMatchObject({ on: true, figure: '2/3' });
    expect(shown.seen, 'the client has brought some of the first fact in').not.toBe('none');
    await expect(page.locator('.statlane .count-up')).toHaveCount(0);
  });

  test('the dev-only doodle lab page lists every runner twice (moving and standing) and the rest of the cast', async ({ page }) => {
    const res = await page.goto('/lab/doodles');
    expect(res!.status()).toBe(200);
    await expect(page.locator('.doodle-lab__runner')).toHaveCount(12);
    await expect(page.locator('.doodle-lab__other')).toHaveCount(11);
  });

  test('the four ground pictures are served', async ({ request }) => {
    for (const name of ['sky', 'tapestry', 'denim', 'wave-cut']) {
      const res = await request.get(`/landing_grounds/${name}.webp`);
      expect(res.status(), name).toBe(200);
      expect(res.headers()['content-type']).toContain('image/webp');
    }
  });

  test('scrolled back up before the story is done, the pieces that go do not blink out: the drawings shrink away and the reply slides back, and nothing is marked as left on a fresh page', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.story')).toHaveAttribute('data-ready', 'true', { timeout: 20_000 });
    expect(await page.locator('.msg-thread [data-left]').count()).toBe(0);
    await storyAt(page, STORY_BEATS[7] + 0.01); // the whole thread is there, before the hand comes
    await expect(page.locator('.doodle--barber .doodle__bubble')).toHaveAttribute('data-on', 'true');
    await page.waitForTimeout(500);
    // Watch three of the pieces, frame by frame, as the page goes back to just after it pinned.
    await page.evaluate(() => {
      const w = window as unknown as { __left: Record<string, [number, number][]>; __stop: boolean };
      const watch: Record<string, string> = { reply: '.msg-row--received', barber: '.doodle--barber .doodle__who', heard: '.doodle--barber .doodle__bubble' };
      w.__left = { reply: [], barber: [], heard: [] }; w.__stop = false;
      const look = () => { if (w.__stop) return; for (const k in watch) { const c = getComputedStyle(document.querySelector(watch[k])!); w.__left[k].push([Number(c.opacity), c.scale === 'none' ? 1 : parseFloat(c.scale)]); } requestAnimationFrame(look); };
      requestAnimationFrame(look);
    });
    await storyAt(page, STORY_BEATS[1] + 0.002);
    await page.waitForTimeout(700);
    const seen = await page.evaluate(() => { const w = window as unknown as { __left: Record<string, [number, number][]>; __stop: boolean }; w.__stop = true; return w.__left; });
    for (const piece of ['barber', 'heard']) {
      const sizes = seen[piece].map((f) => f[1]);
      expect(sizes.filter((v) => v > 0.05 && v < 0.95).length, `${piece} is seen part-way shrunk`).toBeGreaterThan(3);
      for (let i = 1; i < sizes.length; i++) expect(sizes[i], `${piece} only shrinks`).toBeLessThanOrEqual(sizes[i - 1] + 0.001);
      expect(seen[piece][seen[piece].length - 1][0]).toBe(0);
    }
    const fade = seen.reply.map((f) => f[0]);
    expect(fade.filter((v) => v > 0.05 && v < 0.95).length, 'the reply is seen part-way faded').toBeGreaterThan(3);
    expect(fade[fade.length - 1]).toBe(0);
    await expect(page.locator('.doodle--barber .doodle__who')).toHaveAttribute('data-left', '');
    // Scrolled on again they come back as they first did, with no mark left on them.
    await storyAt(page, STORY_BEATS[7] + 0.01);
    await expect(page.locator('.msg-thread [data-left]')).toHaveCount(0);
    expect(await page.locator('.doodle--barber .doodle__who').evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
  });

  test('"try it yourself:" (the heading over the demo) is one plain phrase: one colour, upright, ending in a colon', async ({ page }) => {
    const heading = page.locator('#how-it-works h2');
    await expect(heading).toHaveText('try it yourself:');
    await expect(heading.locator('em')).toHaveCount(0);
    expect(await heading.evaluate((el) => getComputedStyle(el).fontStyle)).toBe('normal');
  });
});
