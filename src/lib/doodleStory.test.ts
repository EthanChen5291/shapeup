import { describe, expect, it } from 'vitest';
import {
  AUTO_STEPS_PER_SECOND, CROSS_STEPS, CURSOR_GONE, DRAG, DROP_AT, GRAB_AT, GROUP_GAP, HAND_COMES, MEMBER_GAP, RISE_AT, RISE_SPEED, SCISSORS_AT, SECOND_WAIT, SETTLE_STEP, SNIP_AT, STEPS_ASIDE, THIRD_WAIT, THUMB_AT, STEPS_PER_SCREEN, STORY_BEATS, STORY_SCREENS,
  cursorAt, dragAt, factWipes, groupStart, handComing, snipped, stepAside, storyStage, storyTime, thoughtGone, walkStep, walkerAt, wiperAt,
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
  it('the cursor goes just before the rise: 5.1 screens in, the rise at 5.15', () => {
    expect(CURSOR_GONE * STORY_SCREENS).toBeCloseTo(4.62, 9);
    expect(RISE_AT * STORY_SCREENS).toBeCloseTo(4.67, 9);
    expect(cursorAt(RISE_AT)).toBe('gone');
  });
  it('the story is 8.45 window heights long', () => {
    expect(STORY_SCREENS).toBe(8.45);
  });
  it('goes up to the lane a little quicker than the page itself would', () => {
    expect(RISE_SPEED).toBe(1.6);
    expect(RISE_SPEED).toBeGreaterThan(1);
  });
  it('leaves room after the rise begins for the walk to its end, with half a screen and more over for the rise itself', () => {
    const left = (1 - RISE_AT) * STORY_SCREENS; // screens of pinned scroll from the start of the rise
    expect(left - SETTLE_STEP / STEPS_PER_SCREEN).toBeGreaterThanOrEqual(0.5);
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

describe('walkerAt', () => {
  const GROUPS = 6;
  const ROUND = GROUPS * GROUP_GAP;
  it('is null before he sets out, 0 as he does, runs to 1 across CROSS_STEPS steps, and is null once he has gone', () => {
    expect(CROSS_STEPS).toBe(86);
    for (const g of [0, 1, 4]) {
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
    const step = groupStart(1) + 3;
    expect(walkerAt(step, 0, 0, GROUPS)).not.toBeNull();
    expect(walkerAt(step, 1, 0, GROUPS)).not.toBeNull();
    expect(walkerAt(step, 0, 0, GROUPS)!).toBeGreaterThan(walkerAt(step, 1, 0, GROUPS)!);
    expect(walkerAt(groupStart(1) - 1, 1, 0, GROUPS)).toBeNull();
  });
  it('comes round again: a round later he is group g + groups of the groups counted on and on, setting out when that group does, and null between his crossings', () => {
    for (const [g, m] of [[0, 0], [1, 1], [3, 2]]) {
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
      LANE_GROUPS.forEach((group, g) => group.forEach((who, m) => { if (walkerAt(step, g, m, groups) !== null) out.push(who); }));
      expect(new Set(out).size, `step ${step}: ${out.join(',')}`).toBe(out.length);
    }
  });
});

describe('wiperAt', () => {
  it('is how far across the last walker of a group is: 0 as he sets out, 1 as he goes, and not held between them', () => {
    for (const [g, size] of [[0, 1], [1, 2], [3, 3]]) {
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
      for (let step = groupStart(g) + last * MEMBER_GAP; step <= groupStart(g) + last * MEMBER_GAP + CROSS_STEPS; step += 5) {
        expect(wiperAt(step, g, group.length), `group ${g} step ${step}`).toBeCloseTo(walkerAt(step, g, last, groups)!, 9);
      }
    });
  });
  it('counts the groups on and on: it does not come round, so a later group is simply further back, by as many steps as it set out later', () => {
    const step = 500;
    for (let g = 1; g < 20; g++) expect(wiperAt(step, g, 1)).toBeCloseTo(wiperAt(step, g - 1, 1) - (groupStart(g) - groupStart(g - 1)) / CROSS_STEPS, 9);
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
  const sets = (g: number) => groupStart(g) + (SIZES[g % SIZES.length] - 1) * MEMBER_GAP;
  const gone = (g: number) => sets(g) + CROSS_STEPS;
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
    expect(edge).toBeCloseTo(30 / CROSS_STEPS, 9);
    expect(first!.from).toBe(edge);
    expect(first!.fromLag).toBe(SIZES[1] - 1);
    expect(second).toEqual({ to: edge, toLag: SIZES[1] - 1, from: null, fromLag: SIZES[2] - 1 });
    expect(third).toBeNull();
    expect(edge).toBeCloseTo(walkerAt(step, 1, SIZES[1] - 1, SIZES.length)!, 9);
  });
  it('a fact is gone once the walker wiping it has gone', () => {
    expect(wipes(gone(1) - 1)[0]).not.toBeNull();
    expect(wipes(gone(1) - 1)[0]!.from).toBeCloseTo(1 - 1 / CROSS_STEPS, 9);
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
      expect(now[g % COUNT], `group ${g}`).toMatchObject({ to: 1 / CROSS_STEPS, toLag: SIZES[g % SIZES.length] - 1 });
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
    expect(one[0]).toMatchObject({ to: 10 / CROSS_STEPS, toLag: SIZES[1] - 1 });
  });
});

describe('SETTLE_STEP', () => {
  const SIZES = LANE_GROUPS.map((group) => group.length);
  it('is a little after the third group is over the middle of the lane: the third fact is there, well past the middle, and the first has gone', () => {
    const third = groupStart(2) + CROSS_STEPS / 2;
    expect(SETTLE_STEP).toBeGreaterThan(third);
    expect(SETTLE_STEP - third).toBeGreaterThanOrEqual(10);
    expect(Number.isInteger(SETTLE_STEP)).toBe(true);
    const [first, , last] = factWipes(SETTLE_STEP, SIZES, 3);
    expect(first).toBeNull();
    expect(last).not.toBeNull();
    expect(last!.to).toBeGreaterThan(0.6); // its edge is past the middle, where the words are
    expect(last!.from).toBeNull(); // and the fourth group has not begun to wipe it
  });
  it('by then the client has crossed and gone, and others are still on their way', () => {
    const groups = LANE_GROUPS.length;
    expect(walkerAt(SETTLE_STEP, 0, 0, groups)).toBeNull();
    expect(walkerAt(SETTLE_STEP, 2, 0, groups)).not.toBeNull();
    expect(walkerAt(SETTLE_STEP, 3, 0, groups)).not.toBeNull();
  });
  it('left to itself the lane walks a few steps a second', () => {
    expect(AUTO_STEPS_PER_SECOND).toBe(9);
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
    expect(CURSOR_GONE).toBeLessThan(RISE_AT); // it has gone before the story starts up the window
    expect(THUMB_AT - SNIP_AT).toBeGreaterThanOrEqual(0.03);
    expect(CURSOR_GONE - THUMB_AT).toBeGreaterThanOrEqual(0.04);
    expect(cursorAt(CURSOR_GONE)).toBe('gone');
    expect(cursorAt(1)).toBe('gone');
    // The thumbs-up is up all the way from its moment to the cursor's going.
    for (const t of sweep(20, THUMB_AT, CURSOR_GONE - 0.0005)) expect(cursorAt(t), String(t)).toBe('thumb');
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
      expect(furthest).toBeGreaterThan(1.02);
      expect(furthest).toBeLessThan(1.08);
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
    expect((STEPS_ASIDE[0] - SNIP_AT) * STORY_SCREENS).toBeCloseTo(0.43, 9); // the delay before it moves
    expect((THUMB_AT - SNIP_AT) * STORY_SCREENS).toBeCloseTo(0.68, 9); // snip to thumbs-up: it was 0.52 (30% more)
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
