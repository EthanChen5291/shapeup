import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  followAt,
  liftAt,
  liftStretch,
  FLOAT_DELAY,
  LIFT_SHARE,
  GLOOM_AT, GLOOM_WAIT_MS, gloomy,
  AUTO_STEPS_PER_SECOND, CROSS_STEPS, CURSOR_GONE, DRAG, DROP_AT, FIRST_PASSIVE_GROUP, FLOAT, FLOAT_BOW, GRAB_AT, GROUP_GAP, PASSER_AHEAD, PASSER_EVERY, PASSIVE_FACT_EVERY, PASSIVE_GROUP_GAP, HAND_COMES, MEMBER_GAP, RISE_AT, RISE_SPEED, SCISSORS_AT, SECOND_WAIT, SETTLE_STEP, SHINE_AT, SNIP_AT, STEPS_ASIDE, THIRD_WAIT, THUMB_AT, STEPS_PER_SCREEN, STORY_BEATS, STORY_SCREENS,
  SCRUB_MS, scrubTo, riseAt,
  cursorAt, dragAt, nudgeAt, NUDGE, factBringer, factWipes, groupStart, passerBehind, passerStart, handComing, shining, snipped, stepAside, storyStage, storyTime, thoughtFloat, thoughtGone, walkStep, walkerAt, wiperAt, SETTLE_HOLD_STEPS,
  SECOND_LATE, SIGN_ACROSS, secondPace, setsOut,
} from './doodleStory';
import { LANE_GROUPS } from '@/data/landingRunners';

const sweep = (n: number, from = 0, to = 1) => Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);

describe('storyTime', () => {
  const pinTop = 100, extra = 2000, viewport = 900;
  it('is -1 with the story 90% of the way down the window and runs up to 0 as it reaches its pin', () => {
    expect(storyTime(viewport * 0.9, pinTop, extra, viewport)).toBeCloseTo(-1, 9);
    expect(storyTime(pinTop + 1e-9, pinTop, extra, viewport)).toBeCloseTo(0, 6);
    const halfway = pinTop + (viewport * 0.9 - pinTop) / 2;
    expect(storyTime(halfway, pinTop, extra, viewport)).toBeCloseTo(-0.5, 9);
  });
  it('is 0 at the pin and runs 0..1 across `extra` px of pinned scroll', () => {
    expect(storyTime(pinTop, pinTop, extra, viewport)).toBe(0);
    expect(storyTime(pinTop - extra / 2, pinTop, extra, viewport)).toBeCloseTo(0.5, 9);
    expect(storyTime(pinTop - extra, pinTop, extra, viewport)).toBe(1);
  });
  it('clamps at both ends', () => {
    expect(storyTime(99999, pinTop, extra, viewport)).toBe(-1);
    expect(storyTime(-99999, pinTop, extra, viewport)).toBe(1);
  });
  it('is -1 below the pin when there is no room to approach, and 1 when there is no extra scroll', () => {
    expect(storyTime(1000, 900, extra, 900)).toBe(-1);
    expect(storyTime(0, pinTop, 0, viewport)).toBe(1);
  });
  it('never decreases as the page scrolls on (the story\'s top falls)', () => {
    let last = -2;
    for (const top of sweep(400, pinTop + 1000, pinTop - extra - 500).sort((a, b) => b - a)) {
      const t = storyTime(top, pinTop, extra, viewport);
      expect(t).toBeGreaterThanOrEqual(last);
      last = t;
    }
  });
});

describe('STORY_BEATS and storyStage', () => {
  it('has eight beats in strictly increasing order, the first on the way up and the rest while pinned', () => {
    expect(STORY_BEATS).toHaveLength(8);
    expect(STORY_BEATS[0]).toBeLessThan(0);
    STORY_BEATS.slice(1).forEach((b) => expect(b).toBeGreaterThan(0));
    STORY_BEATS.slice(1).forEach((b, i) => expect(b).toBeGreaterThan(STORY_BEATS[i]));
  });
  it('a thought arrives a longer pull after the second circle than the circles are apart, and is then left alone longer still', () => {
    const gap = (i: number) => STORY_BEATS[i + 1] - STORY_BEATS[i];
    // beats: 0 text, 1-2 his circles, 3 his thought, 4 reply, 5-6 barber circles, 7 barber thought
    expect(gap(2)).toBeGreaterThan(gap(1)); // his thought vs his circles
    expect(gap(6)).toBeGreaterThan(gap(5)); // the barber's thought vs his circles
    expect(gap(3)).toBeGreaterThan(gap(2)); // the next beat after his thought is further away still
    expect(gap(3)).toBeGreaterThan(gap(6));
  });
  it('the first small circle over the client comes 0.16 of a screen after the story pins (it was 0.27: 40% less scroll)', () => {
    expect(STORY_BEATS[1] * STORY_SCREENS).toBeCloseTo(0.16, 9);
    expect(0.16 / 0.27).toBeLessThanOrEqual(0.6);
  });
  it('his two circles and the thought after them come about 15% quicker than they did: 0.08 then 0.11 of a screen apart (they were 0.09 and 0.13)', () => {
    const [, dot1, dot2, thought] = STORY_BEATS.map((b) => b * STORY_SCREENS);
    expect(dot2 - dot1).toBeCloseTo(0.08, 9);
    expect(thought - dot2).toBeCloseTo(0.11, 9);
    const quicker = (0.09 + 0.13) / (thought - dot1);
    expect(quicker).toBeGreaterThan(1.12);
    expect(quicker).toBeLessThan(1.18);
  });
  it('is 0 before the first beat, steps up by one at each beat, and is 8 from the last', () => {
    expect(storyStage(-1)).toBe(0);
    expect(storyStage(STORY_BEATS[0] - 0.001)).toBe(0);
    STORY_BEATS.forEach((b, i) => {
      expect(storyStage(b)).toBe(i + 1);
      expect(storyStage(b - 0.001)).toBe(i);
    });
    expect(storyStage(1)).toBe(8);
  });
  it('never decreases as time grows', () => {
    let last = 0;
    for (const t of sweep(1000, -1, 1)) { const s = storyStage(t); expect(s).toBeGreaterThanOrEqual(last); last = s; }
  });
});

describe('the order of the story', () => {
  it('thread beats, the cut, the thumbs-up, the cursor gone, then the rise to the lane, all before the story lets go', () => {
    const order = [STORY_BEATS[STORY_BEATS.length - 1], HAND_COMES[0], HAND_COMES[1], GRAB_AT, DRAG[0], DRAG[1], DROP_AT, SCISSORS_AT, SNIP_AT, STEPS_ASIDE[0], STEPS_ASIDE[1], THUMB_AT, CURSOR_GONE, RISE_AT, 1];
    for (let i = 1; i < order.length; i++) expect(order[i], `step ${i}`).toBeGreaterThan(order[i - 1]);
    expect(HAND_COMES[0]).toBeLessThan(GRAB_AT);
  });
  it('the cursor goes just before the rise: 5.97 screens in, the rise at 6.02; the thumbs-up is up for half a window of scroll longer than it was (it went by too quickly, the owner, 2026-12-02)', () => {
    expect(CURSOR_GONE * STORY_SCREENS).toBeCloseTo(5.97, 9);
    expect(RISE_AT * STORY_SCREENS).toBeCloseTo(6.02, 9);
    expect((RISE_AT - THUMB_AT) * STORY_SCREENS).toBeCloseTo(1.16 * 0.85 + 0.5, 1);
    expect((CURSOR_GONE - SHINE_AT) * STORY_SCREENS).toBeCloseTo(0.72 + 0.5, 9);
    expect(cursorAt(RISE_AT)).toBe('thumb'); // the thumb is still up as the story goes up the window
  });
  it('the story is 9.1 window heights long: 7.62 as it was, half a window more for the thumbs-up, and about one more for the slower way down to the lane', () => {
    expect(STORY_SCREENS).toBe(9.1);
    expect(STORY_SCREENS - 7.62 - 0.5).toBeCloseTo(1, 0);
    expect(SETTLE_HOLD_STEPS).toBeGreaterThan(20);
    // The stylesheet holds the page that tall before the script has run (its fallback for --story-extra).
    expect(readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8')).toContain(`height: var(--story-extra, ${Math.round(STORY_SCREENS * 100)}vh);`);
  });
  it('the barber and his reply take 15% more scroll to come after the client\'s thought than they did (0.54 of a screen, now 0.62)', () => {
    expect((STORY_BEATS[4] - STORY_BEATS[3]) * STORY_SCREENS).toBeCloseTo(0.62, 9);
  });
  it('the barber waits a beat after his reply before he pictures anything: his first circle 0.34 of a screen after it (it was 0.19)', () => {
    expect((STORY_BEATS[5] - STORY_BEATS[4]) * STORY_SCREENS).toBeCloseTo(0.34, 9);
    expect((STORY_BEATS[6] - STORY_BEATS[5]) * STORY_SCREENS).toBeCloseTo(0.09, 9);
    expect((STORY_BEATS[7] - STORY_BEATS[6]) * STORY_SCREENS).toBeCloseTo(0.13, 9);
  });
  it('goes up to the lane slower than the page itself would: over more scroll than the way is long (it was quicker, 1.6, and "still too fast", the owner)', () => {
    expect(RISE_SPEED).toBe(0.7);
    expect(RISE_SPEED).toBeLessThan(1);
  });
  it('leaves room after the rise begins for the walk to its end, with half a screen and more over for the rise itself', () => {
    const left = (1 - RISE_AT) * STORY_SCREENS; // screens of pinned scroll from the start of the rise
    expect(left - (SETTLE_STEP + SETTLE_HOLD_STEPS) / STEPS_PER_SCREEN).toBeGreaterThanOrEqual(0.5);
  });
});

describe('the blue over his face', () => {
  it('comes a little after the thumbs-up, just after the shine begins and well before the cursor goes; by itself, after under a second', () => {
    expect((GLOOM_AT - THUMB_AT) * STORY_SCREENS).toBeCloseTo(0.28, 9);
    expect(GLOOM_AT).toBeGreaterThan(SHINE_AT);
    expect((CURSOR_GONE - GLOOM_AT) * STORY_SCREENS).toBeGreaterThanOrEqual(0.5);
    expect(GLOOM_WAIT_MS).toBe(700);
  });
  it('is on from then for good', () => {
    expect(gloomy(THUMB_AT)).toBe(false);
    expect(gloomy(GLOOM_AT - 0.0001)).toBe(false);
    for (const t of [GLOOM_AT, CURSOR_GONE, RISE_AT, 1]) expect(gloomy(t)).toBe(true);
  });
});

describe('walkStep', () => {
  it('counts from where the lane reached the middle of the window: 0 there and before, then a step for every 1/STEPS_PER_SCREEN of a window of scroll', () => {
    expect(STEPS_PER_SCREEN).toBe(62);
    for (const screens of [-5, -0.01, 0]) expect(walkStep(screens)).toBe(0);
    expect(walkStep(1)).toBe(STEPS_PER_SCREEN);
    expect(walkStep(0.5)).toBe(STEPS_PER_SCREEN / 2);
    expect(walkStep(1.5 / STEPS_PER_SCREEN)).toBe(1);
    expect(walkStep(0.9 / STEPS_PER_SCREEN)).toBe(0);
  });
  it('whole steps, never going backwards, and it is not held to the story\'s length', () => {
    let last = 0;
    for (const screens of sweep(800, -1, STORY_SCREENS + 3)) {
      const n = walkStep(screens);
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(last);
      last = n;
    }
    expect(walkStep(STORY_SCREENS + 2)).toBeGreaterThan(walkStep(STORY_SCREENS));
    expect(walkStep(STORY_SCREENS + 2)).toBe(Math.floor((STORY_SCREENS + 2) * STEPS_PER_SCREEN));
  });
});

describe('groupStart', () => {
  it('the client (group 0) sets out on step 1 and the second group a quarter more than GROUP_GAP steps after him', () => {
    expect(GROUP_GAP).toBe(44);
    expect(SECOND_WAIT).toBe(11);
    expect(groupStart(0)).toBe(1);
    expect(groupStart(1)).toBe(1 + GROUP_GAP + SECOND_WAIT);
    expect((groupStart(1) - groupStart(0)) / GROUP_GAP).toBeCloseTo(1.25, 9);
  });
  it('the third group waits THIRD_WAIT steps more (the second fact is up for longer), and so does everyone after it: from there on GROUP_GAP apart again', () => {
    expect(THIRD_WAIT).toBe(26);
    expect(groupStart(2)).toBe(1 + 2 * GROUP_GAP + SECOND_WAIT + THIRD_WAIT);
    expect(groupStart(2) - groupStart(1)).toBe(GROUP_GAP + THIRD_WAIT);
    expect(groupStart(5)).toBe(1 + 5 * GROUP_GAP + SECOND_WAIT + THIRD_WAIT);
    for (let g = 3; g < 12; g++) expect(groupStart(g) - groupStart(g - 1), `group ${g}`).toBe(GROUP_GAP);
  });
  it('is never before the first step, and each group sets out after the one before', () => {
    expect(groupStart(-3)).toBe(1);
    for (let g = 1; g < 12; g++) expect(groupStart(g)).toBeGreaterThan(groupStart(g - 1));
  });
});

describe('the second group (the first after the client)', () => {
  const size = LANE_GROUPS[1].length;
  const onTime = (member: number, step: number) => (step - groupStart(1) - member * MEMBER_GAP) / CROSS_STEPS; // where it would be, setting out on its turn
  it('sets out a little over a second later on the lane\'s own time (SECOND_LATE steps after its turn)', () => {
    expect(SECOND_LATE / AUTO_STEPS_PER_SECOND).toBeGreaterThan(1.2); // (it was a second; the owner asked for a bit later still)
    expect(SECOND_LATE / AUTO_STEPS_PER_SECOND).toBeLessThan(1.6);
    const s = groupStart(1) + SECOND_LATE;
    expect(walkerAt(s - 1, 1, 0, LANE_GROUPS.length, false, size)).toBeNull();
    expect(walkerAt(s, 1, 0, LANE_GROUPS.length, false, size)).toBe(0);
    // (It sets out after the lane has gone on by itself: a second of its own time, not of scrolling.)
    expect(s).toBeGreaterThan(SETTLE_STEP);
  });
  it('walks a bit quicker than everyone, so that its last walker is over the middle of the lane, where the sign is, on the same step as before: the sign changes when it did', () => {
    const pace = secondPace(size);
    expect(pace).toBeGreaterThan(1.5); // (quicker than it was, 1.47, to make up the later start)
    expect(pace).toBeLessThan(2);
    const signStep = groupStart(1) + (size - 1) * MEMBER_GAP + SIGN_ACROSS * CROSS_STEPS;
    expect(onTime(size - 1, signStep)).toBeCloseTo(SIGN_ACROSS, 9);
    expect(wiperAt(signStep, 1, size)).toBeCloseTo(SIGN_ACROSS, 9);
    expect(walkerAt(signStep, 1, size - 1, LANE_GROUPS.length, false, size)).toBeCloseTo(SIGN_ACROSS, 9);
    // The words it brings are in up to there on that step, as they were.
    const wipes = factWipes(signStep, LANE_GROUPS.map((g) => g.length), 4);
    expect(wipes[1]!.to).toBeCloseTo(SIGN_ACROSS, 9);
    expect(wipes[0]!.from).toBeCloseTo(SIGN_ACROSS, 9);
  });
  it('keeps its walkers in their places in the group, and only ever walks on', () => {
    let last = -1;
    // (While both are on the lane: the front one is across in CROSS_STEPS / secondPace steps.)
    for (let step = groupStart(1) + SECOND_LATE + MEMBER_GAP; step < groupStart(1) + SECOND_LATE + Math.floor(CROSS_STEPS / secondPace(size)) - 1; step++) {
      const [front, back] = [0, 1].map((m) => walkerAt(step, 1, m, LANE_GROUPS.length, false, size)!);
      expect(front - back).toBeCloseTo(MEMBER_GAP / CROSS_STEPS, 9);
      expect(front).toBeGreaterThan(last);
      last = front;
    }
  });
  it('only the first time: a round later the same group walks as everyone does', () => {
    const groups = LANE_GROUPS.length;
    const again = groupStart(1 + groups);
    expect(walkerAt(again, 1, 0, groups, false, size)).toBe(0);
    expect(walkerAt(again + CROSS_STEPS / 2, 1, 0, groups, false, size)).toBeCloseTo(0.5, 9);
  });
});

describe('walkerAt', () => {
  const GROUPS = 6;
  const ROUND = GROUPS * GROUP_GAP;
  it('is null before he sets out, 0 as he does, runs to 1 across CROSS_STEPS steps, and is null once he has gone', () => {
    expect(CROSS_STEPS).toBe(86);
    for (const g of [0, 4]) { // (the second group, 1, sets out late: see below)
      const s = groupStart(g);
      expect(walkerAt(s - 1, g, 0, GROUPS)).toBeNull();
      expect(walkerAt(s, g, 0, GROUPS)).toBe(0);
      expect(walkerAt(s + CROSS_STEPS / 2, g, 0, GROUPS)).toBeCloseTo(0.5, 9);
      expect(walkerAt(s + CROSS_STEPS, g, 0, GROUPS)).toBe(1);
      expect(walkerAt(s + CROSS_STEPS + 1, g, 0, GROUPS)).toBeNull();
    }
    expect(walkerAt(0, 0, 0, GROUPS)).toBeNull();
    expect(walkerAt(-50, 0, 0, GROUPS)).toBeNull();
  });
  it('never leaves 0..1 while he is out, and only goes on across within one crossing', () => {
    let last = -1;
    for (let step = groupStart(0); step <= groupStart(0) + CROSS_STEPS; step++) {
      const p = walkerAt(step, 0, 0, GROUPS)!;
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThanOrEqual(1);
      expect(p).toBeGreaterThan(last);
      last = p;
    }
  });
  it('the walkers of a group set out MEMBER_GAP steps apart, each that far behind the one beside him', () => {
    expect(MEMBER_GAP).toBe(7);
    const s = groupStart(3);
    expect(walkerAt(s, 3, 0, GROUPS)).toBe(0);
    expect(walkerAt(s, 3, 1, GROUPS)).toBeNull();
    expect(walkerAt(s + MEMBER_GAP - 1, 3, 1, GROUPS)).toBeNull();
    expect(walkerAt(s + MEMBER_GAP, 3, 1, GROUPS)).toBe(0);
    expect(walkerAt(s + 2 * MEMBER_GAP - 1, 3, 2, GROUPS)).toBeNull();
    expect(walkerAt(s + 2 * MEMBER_GAP, 3, 2, GROUPS)).toBe(0);
    const step = s + 30;
    const [front, middle, back] = [0, 1, 2].map((m) => walkerAt(step, 3, m, GROUPS)!);
    expect(front - middle).toBeCloseTo(MEMBER_GAP / CROSS_STEPS, 9);
    expect(middle - back).toBeCloseTo(MEMBER_GAP / CROSS_STEPS, 9);
    // The last of them is still out after the first has gone.
    expect(walkerAt(s + CROSS_STEPS + 1, 3, 0, GROUPS)).toBeNull();
    expect(walkerAt(s + CROSS_STEPS + 1, 3, 2, GROUPS)).not.toBeNull();
  });
  it('a later group is out while the one before it is still crossing, behind it', () => {
    expect(GROUP_GAP).toBeLessThan(CROSS_STEPS);
    const step = groupStart(1) + SECOND_LATE + 3;
    expect(walkerAt(step, 0, 0, GROUPS)).not.toBeNull();
    expect(walkerAt(step, 1, 0, GROUPS, false, 2)).not.toBeNull();
    expect(walkerAt(step, 0, 0, GROUPS)!).toBeGreaterThan(walkerAt(step, 1, 0, GROUPS, false, 2)!);
    expect(walkerAt(groupStart(1) + SECOND_LATE - 1, 1, 0, GROUPS, false, 2)).toBeNull();
  });
  it('comes round again: a round later he is group g + groups of the groups counted on and on, setting out when that group does, and null between his crossings', () => {
    for (const [g, m] of [[0, 0], [2, 0], [3, 2]]) {
      const s = groupStart(g) + m * MEMBER_GAP;
      for (const rounds of [1, 3]) {
        // (Not simply a round of steps later: the third group's wait pushes every group after it back, the first two of a later round included.)
        const again = groupStart(g + rounds * GROUPS) + m * MEMBER_GAP;
        for (const into of [0, 20, CROSS_STEPS]) expect(walkerAt(again + into, g, m, GROUPS)).toBe(walkerAt(s + into, g, m, GROUPS));
        expect(walkerAt(again, g, m, GROUPS)).toBe(0);
        expect(walkerAt(again - 1, g, m, GROUPS)).toBeNull();
      }
      expect(walkerAt(s + CROSS_STEPS + 1, g, m, GROUPS)).toBeNull();
    }
    // From the second round on the groups are evenly apart, the client after the last group too.
    expect(groupStart(GROUPS) - groupStart(GROUPS - 1)).toBe(GROUP_GAP);
    expect(groupStart(2 * GROUPS) - groupStart(GROUPS)).toBe(ROUND);
  });
  it('the round is as long as the number of groups: with fewer groups he is back sooner', () => {
    expect(walkerAt(groupStart(3), 0, 0, 3)).toBe(0);
    expect(walkerAt(groupStart(3), 0, 0, GROUPS)).toBeNull();
  });
  it('with the lane\'s own groups nobody is out twice at once: a walker in two groups has left before he sets out again', () => {
    const groups = LANE_GROUPS.length;
    expect(LANE_GROUPS[0]).toEqual([0]); // the client, alone and first
    for (let step = 0; step < 3 * groups * GROUP_GAP; step++) {
      const out: number[] = [];
      LANE_GROUPS.forEach((group, g) => group.forEach((who, m) => { if (walkerAt(step, g, m, groups, false, group.length) !== null) out.push(who); }));
      expect(new Set(out).size, `step ${step}: ${out.join(',')}`).toBe(out.length);
    }
  });
});

describe('wiperAt', () => {
  it('is how far across the last walker of a group is: 0 as he sets out, 1 as he goes, and not held between them', () => {
    for (const [g, size] of [[0, 1], [3, 3]]) { // (the second group, 1, walks quicker: see 'the second group')
      const s = groupStart(g) + (size - 1) * MEMBER_GAP; // the step on which the last of them sets out
      expect(wiperAt(s, g, size)).toBe(0);
      expect(wiperAt(s + CROSS_STEPS / 2, g, size)).toBeCloseTo(0.5, 9);
      expect(wiperAt(s + CROSS_STEPS, g, size)).toBe(1);
      expect(wiperAt(s - 10, g, size)).toBeLessThan(0); // not come in yet
      expect(wiperAt(s + CROSS_STEPS + 10, g, size)).toBeGreaterThan(1); // gone
    }
  });
  it('is the same place walkerAt gives that walker while he is out', () => {
    const groups = LANE_GROUPS.length;
    LANE_GROUPS.forEach((group, g) => {
      const last = group.length - 1;
      for (let step = setsOut(g) + last * MEMBER_GAP; step <= setsOut(g) + last * MEMBER_GAP + CROSS_STEPS; step += 5) {
        const there = walkerAt(step, g, last, groups, false, group.length);
        if (there === null) continue; // (the quicker second group is over before the others would be)
        expect(wiperAt(step, g, group.length), `group ${g} step ${step}`).toBeCloseTo(there, 9);
      }
    });
  });
  it('counts the groups on and on: it does not come round, so a later group is simply further back, by as many steps as it set out later', () => {
    const step = 500;
    for (let g = 3; g < 20; g++) expect(wiperAt(step, g, 1)).toBeCloseTo(wiperAt(step, g - 1, 1) - (groupStart(g) - groupStart(g - 1)) / CROSS_STEPS, 9); // (from the third: the second walks at its own pace)
    expect(wiperAt(groupStart(13) + CROSS_STEPS / 2, 13, 1)).toBeCloseTo(0.5, 9);
  });
  it('is still that walker when the groups have come round: group g + n is group g, a round (or more) later', () => {
    const groups = LANE_GROUPS.length;
    for (const rounds of [1, 2]) {
      LANE_GROUPS.forEach((group, g) => {
        const last = group.length - 1;
        const step = groupStart(g + rounds * groups) + last * MEMBER_GAP + CROSS_STEPS / 2; // he is half way over again
        expect(walkerAt(step, g, last, groups), `group ${g}, round ${rounds + 1}: the walker`).toBeCloseTo(0.5, 9);
        expect(wiperAt(step, g + rounds * groups, group.length), `group ${g}, round ${rounds + 1}: the edge of the words`).toBeCloseTo(0.5, 9);
      });
    }
  });
  it('a bigger group\'s last walker is further back, MEMBER_GAP steps for each one ahead of him', () => {
    const step = groupStart(2) + 40;
    expect(wiperAt(step, 2, 1) - wiperAt(step, 2, 2)).toBeCloseTo(MEMBER_GAP / CROSS_STEPS, 9);
    expect(wiperAt(step, 2, 1) - wiperAt(step, 2, 3)).toBeCloseTo((2 * MEMBER_GAP) / CROSS_STEPS, 9);
  });
});

describe('factWipes', () => {
  const SIZES = LANE_GROUPS.map((group) => group.length);
  const COUNT = 3;
  /** The steps on which the last walker of group `g` (counted on and on) sets out, and goes. */
  // The first step on which group g's last walker is out, and on which he has gone (the second group walks at its own pace: counted, not worked out).
  const sets = (g: number) => { let s = groupStart(g); while (wiperAt(s + 1, g, SIZES[g % SIZES.length]) <= 0) s++; return s; };
  const gone = (g: number) => { let s = sets(g); while (wiperAt(s, g, SIZES[g % SIZES.length]) < 1) s++; return s; };
  const wipes = (step: number) => factWipes(step, SIZES, COUNT);

  it('the lane\'s round is a whole number of rounds of the facts, so a group always brings the same fact', () => {
    expect(SIZES.length % COUNT).toBe(0);
  });
  it('is nothing, for every fact, until the client is out', () => {
    for (const step of [-20, 0, groupStart(0)]) expect(wipes(step)).toEqual([null, null, null]);
    expect(wipes(0)).toHaveLength(COUNT);
    expect(factWipes(0, SIZES, 5)).toHaveLength(5);
  });
  it('the client brings the first fact: shown from the left up to where he is, nobody wiping it, the others not there', () => {
    for (const into of [1, 20, CROSS_STEPS / 2, sets(1) - groupStart(0)]) {
      const step = groupStart(0) + into;
      expect(wipes(step), `step ${step}`).toEqual([{ to: into / CROSS_STEPS, toLag: 0, from: null, fromLag: SIZES[1] - 1 }, null, null]);
    }
  });
  it('once he has gone all of it is there (`to` is null)', () => {
    expect(wipes(gone(0) - 1)[0]!.to).toBeCloseTo(1 - 1 / CROSS_STEPS, 9);
    expect(wipes(gone(0))[0]!.to).toBeNull();
    expect(wipes(gone(0) + 5)[0]!.to).toBeNull();
  });
  it('the next group wipes it over with the next fact: its LAST walker is the edge, the old words from him on, the new up to him', () => {
    expect(SIZES[1]).toBeGreaterThan(1); // the second group is more than one: the edge is not its first walker
    expect(wipes(groupStart(1) + 3)[1]).toBeNull(); // its first walker is out, its last is not: nothing is wiped yet
    expect(wipes(sets(1))[1]).toBeNull();
    const step = sets(1) + 30;
    const [first, second, third] = wipes(step);
    const edge = wiperAt(step, 1, SIZES[1]);
    expect(edge).toBeGreaterThanOrEqual(30 / CROSS_STEPS); // (30 steps out: at least that far, the second group being quicker)
    expect(first!.from).toBe(edge);
    expect(first!.fromLag).toBe(SIZES[1] - 1);
    expect(second).toEqual({ to: edge, toLag: SIZES[1] - 1, from: null, fromLag: SIZES[2] - 1 });
    expect(third).toBeNull();
    expect(edge).toBeCloseTo(walkerAt(step, 1, SIZES[1] - 1, SIZES.length, false, SIZES[1])!, 9);
  });
  it('a fact is gone once the walker wiping it has gone', () => {
    expect(wipes(gone(1) - 1)[0]).not.toBeNull();
    expect(wipes(gone(1) - 1)[0]!.from).toBeGreaterThan(1 - 2 / CROSS_STEPS); // (his last step before he goes)
    expect(wipes(gone(1))[0]).toBeNull();
    expect(wipes(gone(1))[1]).toMatchObject({ to: null }); // and the one he brought is all there
  });
  it('wherever a fact is being wiped away, the next fact is being brought in to the same edge; and its own bringer is ahead of its wiper', () => {
    for (let step = 0; step < 3 * SIZES.length * GROUP_GAP; step++) {
      const now = wipes(step);
      now.forEach((wipe, k) => {
        if (!wipe) return;
        if (wipe.to !== null) { expect(wipe.to).toBeGreaterThan(0); expect(wipe.to).toBeLessThan(1); }
        if (wipe.from === null) return;
        expect(wipe.from).toBeGreaterThan(0);
        expect(wipe.from).toBeLessThan(1);
        if (wipe.to !== null) expect(wipe.to, `step ${step}`).toBeGreaterThan(wipe.from);
        const next = now[(k + 1) % COUNT];
        expect(next, `step ${step}: fact ${k} is wiped by the one after it`).not.toBeNull();
        expect(next!.to).toBe(wipe.from);
        expect(next!.toLag).toBe(wipe.fromLag);
      });
    }
  });
  it('from the first fact on there is always something to read: at least one fact there, and never all of two at once', () => {
    for (let step = groupStart(0) + 1; step < 3 * SIZES.length * GROUP_GAP; step++) {
      const there = wipes(step).filter((wipe) => wipe !== null);
      expect(there.length, `step ${step}`).toBeGreaterThanOrEqual(1);
      expect(there.filter((wipe) => wipe!.to === null && wipe!.from === null).length, `step ${step}`).toBeLessThanOrEqual(1);
    }
  });
  it('the facts come in turn, round and round: group g brings fact g % count', () => {
    for (let g = 0; g < 14; g++) {
      const step = sets(g) + 1;
      const now = wipes(step);
      // (A step in: 1 / CROSS_STEPS of the way, or part of a quicker step for the second group.)
      expect(now[g % COUNT], `group ${g}`).toMatchObject({ to: wiperAt(step, g, SIZES[g % SIZES.length]), toLag: SIZES[g % SIZES.length] - 1 });
      expect(now[g % COUNT]!.to).toBeGreaterThan(0);
      expect(now[g % COUNT]!.to).toBeLessThan(2 / CROSS_STEPS);
    }
  });
  it('from the second round on, a whole round of the groups later the words are as they were', () => {
    const round = SIZES.length * GROUP_GAP;
    for (let step = round + groupStart(2); step < 2 * round + groupStart(2); step++) expect(wipes(step + round), `step ${step}`).toEqual(wipes(step));
  });
  it('until the client comes round again (the first round) every edge of the words is a walker: the last of some group is at exactly that place', () => {
    const groups = LANE_GROUPS.length;
    for (let step = 0; step < groupStart(0) + groups * GROUP_GAP; step++) {
      const lasts = LANE_GROUPS.map((group, g) => walkerAt(step, g, group.length - 1, groups));
      for (const wipe of wipes(step)) {
        for (const edge of [wipe?.to, wipe?.from]) {
          if (edge === null || edge === undefined) continue;
          expect(lasts.some((p) => p !== null && Math.abs(p - edge) < 1e-9), `step ${step}: an edge at ${edge.toFixed(3)}, last walkers at ${lasts.map((p) => p?.toFixed(3) ?? '-').join(' ')}`).toBe(true);
        }
      }
    }
  });
  it('goes back as the step does', () => {
    const step = sets(2) + 20;
    const there = wipes(step);
    wipes(step + 200);
    expect(wipes(step)).toEqual(there);
    expect(wipes(0)).toEqual([null, null, null]);
  });
  it('with one fact, each group brings it again', () => {
    const one = factWipes(sets(1) + 10, SIZES, 1);
    expect(one).toHaveLength(1);
    expect(one[0]).toMatchObject({ to: wiperAt(sets(1) + 10, 1, SIZES[1]), toLag: SIZES[1] - 1 });
  });
});

describe('SETTLE_HOLD_STEPS', () => {
  it('is a pause on the first fact that can be felt: two fifths of a screen of scroll (30% less than the 35 steps it was, to a whole step: the owner, 2026-12-02)', () => {
    expect(SETTLE_HOLD_STEPS).toBe(25);
    expect(Math.abs(SETTLE_HOLD_STEPS - 35 * 0.7)).toBeLessThanOrEqual(0.5);
    expect(SETTLE_HOLD_STEPS / STEPS_PER_SCREEN).toBeGreaterThan(0.4);
    expect(SETTLE_HOLD_STEPS / STEPS_PER_SCREEN).toBeLessThan(0.6);
  });
});

describe('SETTLE_STEP', () => {
  const SIZES = LANE_GROUPS.map((group) => group.length);
  it('is a little after the client is over the middle of the lane: the first fact is there behind him, well past the middle, and nothing has begun to wipe it', () => {
    const middle = groupStart(0) + CROSS_STEPS / 2;
    expect(SETTLE_STEP).toBe(63);
    expect(SETTLE_STEP - middle).toBeGreaterThanOrEqual(10);
    expect(Number.isInteger(SETTLE_STEP)).toBe(true);
    const [first, second, third] = factWipes(SETTLE_STEP, SIZES, 3);
    expect(first).not.toBeNull();
    expect(first!.to).toBeGreaterThan(0.6); // its edge is past the middle, where the words are
    expect(first!.from).toBeNull(); // and the second group's last walker has not come in to wipe it
    // Only his fact is the scroll's: the second and the third are brought on the lane's own time.
    expect([second, third]).toEqual([null, null]);
  });

  it('is two screens of scroll sooner than it was: the walking is a screen and two thirds of scroll, the hold counted', () => {
    expect((SETTLE_STEP + SETTLE_HOLD_STEPS) / STEPS_PER_SCREEN).toBeLessThan(1.7);
    expect((183 - SETTLE_STEP) / STEPS_PER_SCREEN).toBeGreaterThan(1.9);
  });
  it('by then the client is still out, most of the way over, and nobody else is: the second group comes in a little later, on the lane\'s own time', () => {
    const groups = LANE_GROUPS.length;
    expect(walkerAt(SETTLE_STEP, 0, 0, groups)).toBeGreaterThan(0.7);
    expect(walkerAt(SETTLE_STEP, 0, 0, groups)).toBeLessThan(0.8);
    expect(walkerAt(SETTLE_STEP, 1, 0, groups, false, LANE_GROUPS[1].length)).toBeNull();
    expect(setsOut(1)).toBeGreaterThan(SETTLE_STEP);
    expect(walkerAt(SETTLE_STEP, 2, 0, groups)).toBeNull();
    expect(walkerAt(SETTLE_STEP, 3, 0, groups)).toBeNull();
  });
  it('left to itself the lane walks a few steps a second', () => {
    expect(AUTO_STEPS_PER_SECOND).toBe(16);
    // Left to itself a fact comes every second group: that often, 44% sooner than at the 9 steps a second it was.
    const every = (PASSIVE_FACT_EVERY * PASSIVE_GROUP_GAP) / AUTO_STEPS_PER_SECOND;
    expect(every).toBeCloseTo(3.875, 9);
    expect(1 - every / ((PASSIVE_FACT_EVERY * PASSIVE_GROUP_GAP) / 9)).toBeCloseTo(0.4375, 9);
  });
});

describe('the client\'s thought', () => {
  it('waits a pull of scroll after the story pins, then its circles and the thought come close together', () => {
    const [, dot1, dot2, thought, reply] = STORY_BEATS;
    expect(dot1 * STORY_SCREENS).toBeGreaterThanOrEqual(0.15); // a good pull of the wheel: not the moment it pins
    expect((thought - dot1) * STORY_SCREENS).toBeLessThan(0.25); // the three arrive within a quarter of a screen
    expect(reply - thought).toBeGreaterThan(thought - dot1); // and the thought is then left alone for longer
  });
});

describe('the cut', () => {
  const lastBeat = STORY_BEATS[STORY_BEATS.length - 1];
  it('comes in order after the barber\'s thought, with a pull of scroll in which nothing happens first, and the thumbs-up is up for a good half screen before it goes, just ahead of the rise', () => {
    expect((HAND_COMES[0] - lastBeat) * STORY_SCREENS).toBeCloseTo(0.4, 9); // the wait before the cursor: 0.4 of a screen of scroll (it was 0.66; cut by about 40%)
    const order = [lastBeat, HAND_COMES[0], HAND_COMES[1], GRAB_AT, DRAG[0], DRAG[1], DROP_AT, SCISSORS_AT, SNIP_AT, STEPS_ASIDE[0], THUMB_AT, CURSOR_GONE, RISE_AT];
    for (let i = 1; i < order.length; i++) expect(order[i], `step ${i}`).toBeGreaterThan(order[i - 1]);
    expect((SCISSORS_AT - DROP_AT) * STORY_SCREENS).toBeGreaterThanOrEqual(0.15); // "after a bit of delay"
    expect((CURSOR_GONE - THUMB_AT) * STORY_SCREENS).toBeGreaterThanOrEqual(0.5); // the thumbs-up stays up a good half screen
    expect((RISE_AT - CURSOR_GONE) * STORY_SCREENS).toBeLessThanOrEqual(0.1); // and goes just before the rise
    expect(SNIP_AT - SCISSORS_AT).toBeGreaterThanOrEqual(0.4 / STORY_SCREENS); // the scissors hang a good while (about 0.47 screens) before the snip
  });
  it('nothing of it has begun through the grace', () => {
    for (const t of sweep(50, lastBeat, HAND_COMES[0] - 0.0005)) {
      expect(thoughtGone(t)).toBe(false);
      expect(cursorAt(t)).toBe('none');
      expect(dragAt(t)).toEqual({ along: 0, off: 0, tilt: 0 });
      expect(snipped(t)).toBe(false);
    }
  });
  it('his thought stays through the wait, the hand\'s way in and the grab, and goes the moment the hand starts to move him', () => {
    for (const t of [lastBeat, HAND_COMES[0], HAND_COMES[1], GRAB_AT, DRAG[0] - 0.0001]) expect(thoughtGone(t), String(t)).toBe(false);
    expect(thoughtGone(DRAG[0])).toBe(true);
    expect(thoughtGone((DRAG[0] + DRAG[1]) / 2)).toBe(true);
    expect(thoughtGone(1)).toBe(true);
    expect(dragAt(DRAG[0]).along).toBe(0); // he has not moved yet when it starts to go
  });
  it('the cursor is an open hand on its way in, a hand with hold of him through the drag, open again, then scissors, then gone', () => {
    expect(cursorAt(HAND_COMES[0] - 0.001)).toBe('none');
    expect(cursorAt(HAND_COMES[0])).toBe('hand');
    expect(cursorAt(GRAB_AT)).toBe('grab');
    expect(cursorAt((DRAG[0] + DRAG[1]) / 2)).toBe('grab');
    expect(cursorAt(DROP_AT)).toBe('hand');
    expect(cursorAt(SCISSORS_AT)).toBe('scissors');
    expect(cursorAt(SNIP_AT)).toBe('scissors');
    expect(cursorAt(THUMB_AT - 0.001)).toBe('scissors');
    expect(cursorAt(THUMB_AT)).toBe('thumb'); // a thumbs-up, a while after the cut
    expect(cursorAt(CURSOR_GONE - 0.001)).toBe('thumb');
    expect(CURSOR_GONE).toBeLessThan(RISE_AT); // (the moment it used to go, just before the story starts up the window)
    expect(THUMB_AT - SNIP_AT).toBeGreaterThanOrEqual(0.03);
    expect(CURSOR_GONE - THUMB_AT).toBeGreaterThanOrEqual(0.04);
    // Once up, the thumbs-up never goes: past that moment, through the rise, to the story's end.
    expect(cursorAt(CURSOR_GONE)).toBe('thumb');
    expect(cursorAt(1)).toBe('thumb');
    for (const t of sweep(40, THUMB_AT, 1)) expect(cursorAt(t), String(t)).toBe('thumb');
    expect(snipped(SNIP_AT - 0.001)).toBe(false);
    expect(snipped(SNIP_AT)).toBe(true);
    expect(snipped(1)).toBe(true);
  });
  it('the hand comes all the way in before it takes hold, on an arc, running a hair past and back', () => {
    expect(handComing(HAND_COMES[0])).toEqual({ along: 1, off: 0 });
    const there = handComing(HAND_COMES[1]);
    expect(there.along).toBeCloseTo(0, 9);
    expect(there.off).toBeCloseTo(0, 9);
    const way = sweep(400, HAND_COMES[0], HAND_COMES[1]).map(handComing);
    expect(Math.max(...way.map((p) => p.off))).toBeGreaterThan(0.05); // bowed, not ruled
    expect(Math.min(...way.map((p) => p.along))).toBeLessThan(0); // past where it is going
    expect(Math.min(...way.map((p) => p.along))).toBeGreaterThan(-0.06);
  });
  describe('the drag moves as a hand does', () => {
    const steps = sweep(1000, DRAG[0], DRAG[1]);
    const way = steps.map(dragAt);
    it('starts where he stood and ends where he is put, at rest and upright at both ends', () => {
      expect(dragAt(DRAG[0])).toEqual({ along: 0, off: 0, tilt: 0 });
      const end = dragAt(DRAG[1]);
      expect(end.along).toBeCloseTo(1, 9);
      expect(end.off).toBeCloseTo(0, 9);
      expect(end.tilt).toBe(0);
      expect(dragAt(1)).toEqual(end);
    });
    it('gathers speed and sheds it with no jolt: slow at both ends, quickest in between, and sooner than half way', () => {
      const speed = way.map((p, i) => (i ? p.along - way[i - 1].along : 0));
      const peak = speed.indexOf(Math.max(...speed));
      expect(speed[1]).toBeLessThan(speed[peak] / 50);
      expect(speed[speed.length - 1]).toBeLessThan(speed[peak] / 50);
      expect(peak / speed.length).toBeGreaterThan(0.2);
      expect(peak / speed.length).toBeLessThan(0.5);
      // No jolt: the speed never changes by much from one small step to the next.
      for (let i = 2; i < speed.length; i++) expect(Math.abs(speed[i] - speed[i - 1])).toBeLessThan(speed[peak] / 40);
    });
    it('runs a little past the mark and comes back in a second, smaller movement', () => {
      const furthest = Math.max(...way.map((p) => p.along));
      // (2% past the mark: it was 4.5%, which read as too much of a swing.)
      expect(furthest).toBeGreaterThan(1.015);
      expect(furthest).toBeLessThan(1.03);
      const at = way.findIndex((p) => p.along === furthest);
      expect(at / way.length).toBeGreaterThan(0.6);
      for (let i = at + 1; i < way.length; i++) expect(way[i].along).toBeLessThanOrEqual(way[i - 1].along + 1e-12);
    });
    it('goes by a bowed way, never a ruled line, and the hand is not quite steady', () => {
      expect(Math.max(...way.map((p) => p.off))).toBeGreaterThan(0.1);
      expect(Math.max(...way.map((p) => p.off))).toBeLessThan(0.2);
      // Not a clean arc either: taken off the arc, what is left wavers both ways.
      const waver = way.map((p) => p.off - 0.14 * Math.sin(Math.PI * Math.min(1, p.along)));
      expect(Math.max(...waver)).toBeGreaterThan(0.004);
      expect(Math.min(...waver)).toBeLessThan(-0.004);
    });
    it('he leans away from the way he is going, most when quickest, and the other way as the hand comes back', () => {
      const lean = way.map((p) => p.tilt);
      expect(Math.max(...lean)).toBeGreaterThan(7);
      expect(Math.max(...lean)).toBeLessThanOrEqual(11);
      expect(Math.min(...lean)).toBeLessThan(-0.2); // the swing back
      expect(Math.min(...lean)).toBeGreaterThan(-4);
    });
  });
});

describe('the move aside before the thumbs-up', () => {
  it('comes a while after the cut and is done before the thumbs-up pops', () => {
    expect(STEPS_ASIDE[0]).toBeGreaterThan(SNIP_AT);
    expect((STEPS_ASIDE[0] - SNIP_AT) * STORY_SCREENS).toBeCloseTo(0.53, 9); // the delay before it moves (it was 0.43)
    expect((THUMB_AT - STEPS_ASIDE[1]) * STORY_SCREENS).toBeCloseTo(0.15, 9); // still after its move before the thumbs-up (it was 0.03)
    expect((THUMB_AT - SNIP_AT) * STORY_SCREENS).toBeCloseTo(0.9, 9); // snip to thumbs-up: it was 0.52, then 0.68
    expect(STEPS_ASIDE[1]).toBeGreaterThan(STEPS_ASIDE[0]);
    expect(THUMB_AT).toBeGreaterThan(STEPS_ASIDE[1]);
    expect(cursorAt(STEPS_ASIDE[1])).toBe('scissors'); // it moves as scissors, then is a thumbs-up
  });
  it('goes from where it cut to its new place as a hand does: at rest at both ends, a hair past and back, bowed', () => {
    expect(stepAside(STEPS_ASIDE[0])).toEqual({ along: 0, off: 0 });
    expect(stepAside(SNIP_AT)).toEqual({ along: 0, off: 0 });
    const end = stepAside(STEPS_ASIDE[1]);
    expect(end.along).toBeCloseTo(1, 9);
    expect(end.off).toBeCloseTo(0, 9);
    expect(stepAside(1)).toEqual(end); // and stays there
    const way = sweep(400, STEPS_ASIDE[0], STEPS_ASIDE[1]).map(stepAside);
    const furthest = Math.max(...way.map((p) => p.along));
    expect(furthest).toBeGreaterThan(1.02);
    expect(furthest).toBeLessThan(1.08);
    expect(Math.max(...way.map((p) => p.off))).toBeGreaterThan(0.08);
    const speed = way.map((p, i) => (i ? p.along - way[i - 1].along : 0));
    expect(speed[1]).toBeLessThan(Math.max(...speed) / 20);
  });
});

describe('his thought floating after him', () => {
  it('is at the start until FLOAT[0] and has arrived from FLOAT[1], and it sets out after him and arrives before the snip', () => {
    expect(thoughtFloat(FLOAT[0] - 0.01)).toEqual({ along: 0, off: 0 });
    expect(thoughtFloat(0)).toEqual({ along: 0, off: 0 });
    expect(thoughtFloat(FLOAT[1]).along).toBe(1);
    expect(thoughtFloat(FLOAT[1]).off).toBeCloseTo(0, 9);
    expect(thoughtFloat(1).along).toBe(1);
    expect(thoughtFloat(1).off).toBeCloseTo(0, 9);
    expect(FLOAT[0]).toBeGreaterThan(DRAG[0]);
    expect(FLOAT[1]).toBeGreaterThan(DROP_AT);
    expect(FLOAT[1]).toBeLessThan(SNIP_AT);
  });
  it('never goes back on its way, and lags him: when he is put down it is clearly short of where it is going', () => {
    const along = sweep(1000, 0, 1).map((t) => thoughtFloat(t).along);
    along.forEach((a, i) => { if (i) expect(a).toBeGreaterThanOrEqual(along[i - 1]); });
    expect(thoughtFloat(DROP_AT).along).toBeLessThan(0.9);
    expect(dragAt(DROP_AT).along).toBeGreaterThan(0.99);
    expect(dragAt(DROP_AT).along).toBeCloseTo(1, 1);
  });
  it('comes to rest smoothly: at the end of its way it is all but still, sideways as well as along (no stop dead)', () => {
    const span = FLOAT[1] - FLOAT[0], dt = span / 1000;
    const speed = (t: number) => { const a = thoughtFloat(t), b = thoughtFloat(t + dt); return Math.hypot(b.along - a.along, b.off - a.off) / dt; };
    const peak = Math.max(...sweep(400, FLOAT[0], FLOAT[1] - dt).map(speed));
    // The last hundredth of the way, and the first: under a hundredth of its top speed.
    for (const t of [FLOAT[1] - 2 * dt, FLOAT[1] - 5 * dt, FLOAT[0] + dt]) expect(speed(t), `at ${((t - FLOAT[0]) / span).toFixed(3)}`).toBeLessThan(peak * 0.01);
  });

  it('goes round by a bow of its own to one side: never negative, 0 at both ends, about FLOAT_BOW half way', () => {
    const offs = sweep(1000, FLOAT[0], FLOAT[1]).map((t) => thoughtFloat(t).off);
    expect(Math.min(...offs)).toBeGreaterThanOrEqual(0);
    expect(offs[0]).toBe(0);
    expect(Math.abs(offs[offs.length - 1])).toBeLessThan(1e-9);
    expect(Math.max(...offs)).toBeCloseTo(FLOAT_BOW, 2);
    expect(thoughtFloat((FLOAT[0] + FLOAT[1]) / 2).off).toBeCloseTo(FLOAT_BOW, 6);
  });
});

describe('the shine at the thumbs-up', () => {
  it('comes 0.22 of a screen after the thumbs-up, before the cursor goes, with at least half a screen of thumb left after it', () => {
    expect((SHINE_AT - THUMB_AT) * STORY_SCREENS).toBeCloseTo(0.22, 9);
    expect(SHINE_AT).toBeLessThan(CURSOR_GONE);
    expect((CURSOR_GONE - SHINE_AT) * STORY_SCREENS).toBeGreaterThanOrEqual(0.5);
  });
  it('is on from SHINE_AT until the cursor goes, and not before or after', () => {
    expect(shining(THUMB_AT)).toBe(false);
    expect(shining(SHINE_AT - 0.0001)).toBe(false);
    expect(shining(SHINE_AT)).toBe(true);
    expect(shining(CURSOR_GONE - 0.0001)).toBe(true);
    expect(shining(CURSOR_GONE)).toBe(false);
    expect(shining(1)).toBe(false);
    expect(shining(0)).toBe(false);
  });
});

describe('the lane left to itself (`passive`)', () => {
  const GROUPS = LANE_GROUPS.length;
  const SIZES = LANE_GROUPS.map((group) => group.length);
  const FACTS = 3;

  it('the groups set out further apart, one to a fact, from the first that is not out yet when the lane takes over', () => {
    expect(PASSIVE_GROUP_GAP).toBe(62);
    expect(PASSIVE_GROUP_GAP).toBeGreaterThan(GROUP_GAP);
    // (A fact comes as often as it did when they walked 31 apart and every second one brought it: 3.9 s at the lane's 16 steps a second.)
    expect(PASSIVE_FACT_EVERY * PASSIVE_GROUP_GAP).toBe(62);
    for (let g = 0; g < FIRST_PASSIVE_GROUP; g++) expect(groupStart(g, true), `group ${g}`).toBe(groupStart(g));
    expect(FIRST_PASSIVE_GROUP).toBe(2);
    // (The third group still waits its THIRD_WAIT more, as it does scrolled: the second fact is up for longer.)
    for (let g = FIRST_PASSIVE_GROUP; g < 40; g++) expect(groupStart(g, true) - groupStart(g - 1, true), `group ${g}`).toBe(PASSIVE_GROUP_GAP + (g === 2 ? THIRD_WAIT : 0));
    expect(groupStart(FIRST_PASSIVE_GROUP - 1)).toBeLessThanOrEqual(SETTLE_STEP);
    expect(groupStart(FIRST_PASSIVE_GROUP, true)).toBeGreaterThan(SETTLE_STEP);
    expect(groupStart(FIRST_PASSIVE_GROUP)).toBeGreaterThan(SETTLE_STEP);
  });

  it('taking over moves nobody: up to SETTLE_STEP every walker and every fact is where the scroll has it', () => {
    for (let step = -3; step <= SETTLE_STEP; step++) {
      for (let g = 0; g < GROUPS; g++) for (let m = 0; m < SIZES[g]; m++) expect(walkerAt(step, g, m, GROUPS, true), `step ${step}, group ${g}`).toBe(walkerAt(step, g, m, GROUPS));
      // (An edge that is not live, null, has no walker yet: whose place in his group it would be is not compared.)
      const live = (passive: boolean) => factWipes(step, SIZES, FACTS, passive).map((w) => w && { to: w.to, toLag: w.toLag, from: w.from, fromLag: w.from === null ? null : w.fromLag });
      expect(live(true), `step ${step}`).toEqual(live(false));
    }
  });

  it('a walker crosses as before (CROSS_STEPS steps), and his group comes round again a round of the closer gaps later', () => {
    for (let g = 0; g < GROUPS; g++) {
      for (const turn of [g + 2 * GROUPS, g + 5 * GROUPS]) {
        const s = groupStart(turn, true);
        expect(walkerAt(s - 1, g, 0, GROUPS, true)).toBeNull();
        expect(walkerAt(s, g, 0, GROUPS, true)).toBe(0);
        expect(walkerAt(s + CROSS_STEPS / 2, g, 0, GROUPS, true)).toBeCloseTo(0.5, 9);
        expect(walkerAt(s + CROSS_STEPS, g, 0, GROUPS, true)).toBe(1);
        expect(walkerAt(s + CROSS_STEPS + 1, g, 0, GROUPS, true)).toBeNull();
        expect(groupStart(turn + GROUPS, true) - s).toBe(GROUPS * PASSIVE_GROUP_GAP);
      }
    }
  });

  it('one group to a fact, and a second only now and then: mostly one or two groups are on the lane, three only while a second group walks by', () => {
    /** The groups with somebody on the lane (as the lane has them: a place in the round, whoever of it is out). */
    const out = (step: number) => LANE_GROUPS.filter((group, g) => group.some((_, m) => walkerAt(step, g, m, GROUPS, true) !== null)).length;
    const from = groupStart(8, true), steps = Array.from({ length: 12 * PASSIVE_GROUP_GAP }, (_, i) => from + i);
    const counts = steps.map(out);
    expect(Math.max(...counts)).toBe(3);
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(1);
    // Three at once is under a quarter of the time (a second group walks behind every PASSER_EVERY-th: here every fourth).
    expect(counts.filter((n) => n === 3).length / counts.length).toBeLessThan(0.25);
    expect(counts.filter((n) => n <= 2).length / counts.length).toBeGreaterThan(0.75);
    // With no second group behind it, a group and the next are all there is: never three.
    for (let g = 8; g < 20; g++) if (!passerBehind(g) && !passerBehind(g - 1) && !passerBehind(g - 2)) {
      for (let step = groupStart(g, true); step < groupStart(g + 1, true); step++) expect(out(step), `step ${step}`).toBeLessThanOrEqual(2);
    }
  });

  it('the second group, when there is one, sets out half a gap behind the group it follows, brings no fact, and is a group whose own turn is two gaps off', () => {
    expect(PASSER_EVERY).toBe(4);
    expect(PASSER_AHEAD).toBe(2);
    expect([2, 3, 4, 5, 6, 7, 8, 11, 15].map((g) => passerBehind(g))).toEqual([false, true, false, false, false, true, false, true, true]);
    expect(passerBehind(1)).toBe(false); // (nobody by the scroll: only left to itself)
    for (const g of [3, 7, 11, 15, 19, 23]) {
      const place = (g + PASSER_AHEAD) % GROUPS, s = passerStart(g);
      expect(s - groupStart(g, true)).toBe(PASSIVE_GROUP_GAP / 2);
      expect(walkerAt(s - 1, place, 0, GROUPS, true), `group ${g}`).toBeNull();
      expect(walkerAt(s, place, 0, GROUPS, true)).toBe(0);
      expect(walkerAt(s + CROSS_STEPS / 2, place, 0, GROUPS, true)).toBeCloseTo(0.5, 9);
      // He brings nothing: the facts are as they would be without him, edge for edge.
      const wipes = factWipes(s + CROSS_STEPS / 2, SIZES, FACTS, true);
      for (const wipe of wipes) if (wipe) for (const edge of [wipe.to, wipe.from]) if (edge !== null) expect(edge).not.toBeCloseTo(0.5, 6);
    }
    // In a round and its next, the second group is three different groups in turn.
    expect(new Set([3, 7, 11].map((g) => (g + PASSER_AHEAD) % GROUPS)).size).toBe(3);
  });

  it('every group brings a fact, and each fact is up for longer than a scrolled one, not shorter', () => {
    expect(PASSIVE_FACT_EVERY).toBe(1);
    expect([0, 1, 2, 3, 4, 5, 6].map((k) => factBringer(k))).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect([0, 1, 2, 3, 4, 5, 6].map((k) => factBringer(k, true))).toEqual([0, 1, 2, 3, 4, 5, 6]);
    for (let k = FIRST_PASSIVE_GROUP - 1; k < 30; k++) {
      const up = groupStart(factBringer(k + 1, true), true) - groupStart(factBringer(k, true), true);
      // (The second fact, the first that is brought on the lane's time, has the third group's wait as well.)
      expect(up, `fact ${k}`).toBe(PASSIVE_FACT_EVERY * PASSIVE_GROUP_GAP + (k === 1 ? THIRD_WAIT : 0));
      expect(up).toBeGreaterThanOrEqual(GROUP_GAP);
    }
  });

  it('a second group walks past the words: the fact that is up keeps its far edge until the next group to bring one comes in', () => {
    const g = 7; // (a second group walks behind this one)
    expect(passerBehind(g)).toBe(true);
    const up = g % FACTS, last = (h: number) => groupStart(h, true) + (SIZES[h % GROUPS] - 1) * MEMBER_GAP;
    for (let step = last(g) + CROSS_STEPS + 1; step <= last(g + 1); step++) expect(factWipes(step, SIZES, FACTS, true)[up]?.from ?? null, `step ${step}`).toBeNull();
    // (He is on the lane for part of that: over the words, and they are whole.)
    expect(walkerAt(passerStart(g) + CROSS_STEPS / 2, (g + PASSER_AHEAD) % GROUPS, 0, GROUPS, true)).toBeCloseTo(0.5, 9);
    const first = last(g + 1) + 1;
    expect(factWipes(first, SIZES, FACTS, true)[up]!.from).toBeCloseTo(1 / CROSS_STEPS, 9);
    expect(factWipes(first, SIZES, FACTS, true)[(g + 1) % FACTS]!.to).toBeCloseTo(1 / CROSS_STEPS, 9);
  });

  it('there are always words on the lane once the client has brought the first, however long it is left walking', () => {
    // (Left to itself the facts fall behind the groups, one for every two: the fact that is up
    // has a much smaller number than the last group out. They used to be looked for only among
    // the last few groups' numbers, and so, half a minute after the story, there were none.)
    for (const passive of [false, true]) {
      for (let step = groupStart(0) + 1; step < 9000; step++) {
        const up = factWipes(step, SIZES, FACTS, passive).filter(Boolean);
        expect(up.length, `step ${step}, passive ${passive}`).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('the facts still come in turn, and a group always brings the same one, round after round', () => {
    const fact = new Map<number, number>();
    for (let k = FIRST_PASSIVE_GROUP; k < 60; k++) {
      const place = factBringer(k, true) % GROUPS;
      if (fact.has(place)) expect(fact.get(place), `place ${place}`).toBe(k % FACTS);
      fact.set(place, k % FACTS);
    }
    expect(new Set(fact.values()).size).toBe(FACTS);
  });

  it('scrolled, no walker is on the lane twice at once; left to itself nobody is either (seven walk a round, and were one twice out, only at its two ends)', () => {
    const slots = LANE_GROUPS.flatMap((group, g) => group.map((who, member) => ({ who, g, member })));
    /** Where each walker is on the lane (strictly inside it) after `step` steps: one place each, unless he is out twice. */
    const inside = (step: number, passive: boolean) => {
      const at = new Map<number, number[]>();
      for (const slot of slots) {
        const p = walkerAt(step, slot.g, slot.member, GROUPS, passive);
        if (p !== null && p > 0 && p < 1) at.set(slot.who, [...(at.get(slot.who) ?? []), p]);
      }
      return at;
    };
    for (let step = 0; step < groupStart(5 * GROUPS); step++) {
      for (const [who, places] of inside(step, false)) expect(places, `walker ${who} at step ${step}`).toHaveLength(1);
    }
    const twice = new Set<number>();
    let longest = 0, run = 0;
    for (let step = 0; step < groupStart(5 * GROUPS, true); step++) {
      let any = false;
      for (const [who, places] of inside(step, true)) {
        expect(places.length, `walker ${who} at step ${step}`).toBeLessThanOrEqual(2);
        if (places.length < 2) continue;
        any = true; twice.add(who);
        // One has all but gone off the right, the other has only just come in on the left.
        expect(Math.max(...places), `walker ${who} at step ${step}`).toBeGreaterThan(0.75);
        expect(Math.min(...places), `walker ${who} at step ${step}`).toBeLessThan(0.25);
      }
      run = any ? run + 1 : 0;
      longest = Math.max(longest, run);
    }
    // The walker in two groups (2) has three groups between his walks, both ways round.
    expect(LANE_GROUPS.flat()).toHaveLength(7);
    expect([...twice].sort()).toEqual([]);
    expect(longest / AUTO_STEPS_PER_SECOND).toBeLessThan(2); // (under two seconds at a time)
  });
});

describe('followAt', () => {
  it('goes from 0 to 1 over the drag, never back and never past, and stays there', () => {
    expect(followAt(DRAG[0] - 0.01)).toBe(0);
    expect(followAt(DRAG[0])).toBe(0);
    expect(followAt(DRAG[1])).toBe(1);
    expect(followAt(DROP_AT + 0.2)).toBe(1);
    let last = 0;
    for (let i = 0; i <= 100; i++) {
      const f = followAt(DRAG[0] + ((DRAG[1] - DRAG[0]) * i) / 100);
      expect(f).toBeGreaterThanOrEqual(last);
      expect(f).toBeLessThanOrEqual(1);
      last = f;
    }
    // Slow to start and slow to arrive.
    const step = (DRAG[1] - DRAG[0]) / 20;
    const mid = followAt((DRAG[0] + DRAG[1]) / 2 + step) - followAt((DRAG[0] + DRAG[1]) / 2);
    expect(followAt(DRAG[0] + step)).toBeLessThan(mid);
    expect(1 - followAt(DRAG[1] - step)).toBeLessThan(mid);
  });
});

describe('liftAt', () => {
  it('goes from 0 to 1 like followAt but quicker: ahead of it all the way, and done by LIFT_SHARE of the drag', () => {
    expect(liftAt(DRAG[0])).toBe(0);
    expect(liftAt(DRAG[0] + LIFT_SHARE * (DRAG[1] - DRAG[0]))).toBe(1);
    expect(liftAt(DRAG[1])).toBe(1);
    let last = 0;
    for (let i = 1; i < 100; i++) {
      const t = DRAG[0] + ((DRAG[1] - DRAG[0]) * i) / 100;
      expect(liftAt(t)).toBeGreaterThanOrEqual(last);
      expect(liftAt(t)).toBeGreaterThanOrEqual(followAt(t));
      last = liftAt(t);
    }
  });
});

describe('nudgeAt', () => {
  it('moves the hand a little after it lets go and is done before it is scissors: a hair past and back, on a slight arc', () => {
    expect(NUDGE[0]).toBeGreaterThan(DROP_AT);
    expect(NUDGE[1]).toBeLessThan(SCISSORS_AT);
    expect(cursorAt((NUDGE[0] + NUDGE[1]) / 2)).toBe('hand');
    expect(nudgeAt(NUDGE[0])).toEqual({ along: 0, off: 0 });
    expect(nudgeAt(NUDGE[1]).along).toBeCloseTo(1, 6);
    expect(nudgeAt(NUDGE[1]).off).toBeCloseTo(0, 6);
    expect(nudgeAt(SNIP_AT)).toEqual(nudgeAt(NUDGE[1]));
    const samples = Array.from({ length: 101 }, (_, i) => nudgeAt(NUDGE[0] + ((NUDGE[1] - NUDGE[0]) * i) / 100));
    expect(Math.max(...samples.map((p) => p.along))).toBeGreaterThan(1);
    expect(Math.max(...samples.map((p) => Math.abs(p.off)))).toBeGreaterThan(0.05);
    expect(Math.max(...samples.map((p) => Math.abs(p.off)))).toBeLessThan(0.3);
  });
});

describe('liftStretch', () => {
  it('is none at rest, most when the lift is quickest, and back to none as it stops', () => {
    const end = DRAG[0] + LIFT_SHARE * (DRAG[1] - DRAG[0]);
    expect(liftStretch(DRAG[0] - 0.01)).toBe(0);
    expect(liftStretch(DRAG[0])).toBe(0);
    expect(liftStretch((DRAG[0] + end) / 2)).toBeCloseTo(1, 6);
    expect(liftStretch(end)).toBe(0);
    expect(liftStretch(DROP_AT)).toBe(0);
    const third = DRAG[0] + (end - DRAG[0]) / 3;
    expect(liftStretch(third)).toBeGreaterThan(0.3);
    expect(liftStretch(third)).toBeLessThan(1);
  });
});

describe('FLOAT_DELAY', () => {
  it('has the thought set out after him by 0.05 of a screen (it was 0.084: just a bit sooner, the owner)', () => {
    expect(FLOAT_DELAY).toBeCloseTo(0.05 / STORY_SCREENS, 9);
    expect(FLOAT[0]).toBeCloseTo(DRAG[0] + FLOAT_DELAY, 9);
  });
});

describe('scrubTo (the story coming after the scroll on a touch screen)', () => {
  it('closes a share of the distance each frame, more of it the longer the frame, and never passes the scroll', () => {
    const a = scrubTo(0, -400, 16), b = scrubTo(0, -400, 33);
    expect(a).toBeLessThan(0);
    expect(a).toBeGreaterThan(-400);
    expect(b).toBeLessThan(a);
    expect(b).toBeGreaterThan(-400);
    expect(scrubTo(-400, 0, 16)).toBeCloseTo(-400 - a, 6); // the same going back up
  });

  it('gets there the same whether the time comes in many short frames or a few long ones', () => {
    let fine = 0, coarse = 0;
    for (let i = 0; i < 12; i++) fine = scrubTo(fine, 300, 10);
    for (let i = 0; i < 3; i++) coarse = scrubTo(coarse, 300, 40);
    expect(fine).toBeCloseTo(coarse, 6);
  });

  it('is nearly there in three SCRUB_MS, and exactly there once within half a pixel', () => {
    expect(Math.abs(300 - scrubTo(0, 300, 3 * SCRUB_MS))).toBeLessThan(300 * 0.06);
    let shown = 0, frames = 0;
    while (shown !== 300 && frames < 200) { shown = scrubTo(shown, 300, 16); frames++; }
    expect(shown).toBe(300);
    expect(frames).toBeLessThan(60); // under a second at 60 frames a second
    expect(scrubTo(299.7, 300, 1)).toBe(300);
  });

  it('stays where it is when no time has passed', () => {
    expect(scrubTo(120, 300, 0)).toBe(120);
    expect(scrubTo(120, 300, Number.NaN)).toBe(120);
  });
});

describe('riseAt (the story going up to the lane)', () => {
  const RISE = 600, SCROLL = RISE / RISE_SPEED;
  it('is there after the same pull of scroll as when it went up a fixed way for each pixel, and not before', () => {
    expect(riseAt(0, RISE)).toBe(0);
    expect(riseAt(SCROLL, RISE)).toBeCloseTo(RISE, 9);
    expect(riseAt(SCROLL * 3, RISE)).toBeCloseTo(RISE, 9); // and stays
    expect(riseAt(SCROLL * 0.99, RISE)).toBeLessThan(RISE);
    expect(riseAt(100, 0)).toBe(0); // nowhere to go
  });
  it('sets off slowly, is quickest halfway and arrives slowly: a move of its own, not the page being scrolled', () => {
    const speed = (at: number) => (riseAt(at + 1, RISE) - riseAt(at, RISE)); // px up for one px of scroll
    expect(speed(1)).toBeLessThan(RISE_SPEED * 0.1);
    expect(speed(SCROLL - 2)).toBeLessThan(RISE_SPEED * 0.1);
    expect(speed(SCROLL / 2)).toBeGreaterThan(RISE_SPEED * 1.5);
    expect(riseAt(SCROLL / 2, RISE)).toBeCloseTo(RISE / 2, 6); // halfway at half the scroll
    let last = -1;
    for (let s = 0; s <= SCROLL; s += 5) { const up = riseAt(s, RISE); expect(up).toBeGreaterThanOrEqual(last); last = up; } // only ever up
  });
});
