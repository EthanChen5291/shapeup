// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

import StatLane, { ENTER_TAIL, FACTS, SIGNS, captionSize, lettersOf } from './StatLane';
import { LANDING_RUNNERS, LANE_GROUPS } from '@/data/landingRunners';
import { AUTO_STEPS_PER_SECOND, AUTO_STRIDE, CROSS_STEPS, FIRST_PASSIVE_GROUP, GROUP_GAP, MEMBER_GAP, PASSIVE_GROUP_GAP, SETTLE_STEP, THIRD_WAIT, factBringer, factWipes, groupStart, walkerAt, wiperAt, setsOut } from '@/lib/landing/doodleStory';

const motion = (reduced: boolean) => vi.stubGlobal('matchMedia', (q: string) => ({ matches: reduced && q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }));
let queued: FrameRequestCallback[] = [];
const frame = (at: number) => act(() => { const run = queued; queued = []; run.forEach((cb) => cb(at)); });

beforeEach(() => {
  queued = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { queued.push(cb); return queued.length; });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal('IntersectionObserver', undefined);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

const factsOn = (c: HTMLElement) => [...c.querySelectorAll('.statlane__fact')].map((f) => f.getAttribute('data-on'));
/** What the lane says of each fact: not there (null), or its two edges as the stylesheet is given them (null: that edge is not live). */
const wipesOf = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>('.statlane__fact')].map((f) => {
  if (f.getAttribute('data-on') !== 'true') return null;
  const live = (edge: 'to' | 'from') => (f.getAttribute(`data-${edge}`) === 'true' ? Number(f.style.getPropertyValue(`--${edge}`)) : null);
  return { to: live('to'), toLag: Number(f.style.getPropertyValue('--to-lag')), from: live('from'), fromLag: Number(f.style.getPropertyValue('--from-lag')) };
});
const laneOf = (c: HTMLElement) => c.querySelector<HTMLElement>('.statlane')!;
/** Every place in the lane's groups, in the order the lane draws them: which walker, and where in which group. */
const SLOTS = LANE_GROUPS.flatMap((group, g) => group.map((who, member) => ({ who, g, member, size: group.length })));
/** How many walk in each group, and the steps on which the last walker of group `g` (counted on and on) sets out, and has gone. */
const SIZES = LANE_GROUPS.map((group) => group.length);
// (Counted, not worked out: the second group sets out late and walks quicker: lib/doodleStory's SECOND_LATE.)
const sets = (g: number) => { let s = groupStart(g); while (wiperAt(s + 1, g, SIZES[g % SIZES.length]) <= 0) s++; return s; };
const gone = (g: number) => { let s = sets(g); while (wiperAt(s, g, SIZES[g % SIZES.length]) < 1) s++; return s; };
/** What each fact's figure says, and whether anything in the lane counts up to it (nothing does: the first is plain text like the others). */
const figures = (c: HTMLElement) => [...c.querySelectorAll('.statlane__fact .statlane__figure')].map((f) => f.textContent);
const FIGURES = ['2/3', '6 week', '$56'];
const plainFigures = (c: HTMLElement) => {
  expect(figures(c)).toEqual(FIGURES);
  expect(c.querySelector('.count-up, [data-count], .sr-only')).toBeNull();
  for (const figure of c.querySelectorAll('.statlane__figure')) expect(figure.children).toHaveLength(0); // just the words
};
/** Only the lane's own clock is faked: the frames are the stub above. */
const fakeClock = () => vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
const STEP_MS = 1000 / AUTO_STEPS_PER_SECOND;

describe('StatLane', () => {
  it('lists three facts, each with its source, the first written short, and (standing still) each of the six walkers once with his strip, hidden from readers', () => {
    const { container } = render(<StatLane still walk={9999} />);
    expect(FACTS).toHaveLength(3);
    expect(FACTS.map((fact) => fact.figure)).toEqual(FIGURES);
    for (const fact of FACTS) expect('count' in fact).toBe(false); // no number to count up to: each figure is its words
    const facts = [...container.querySelectorAll('.statlane__fact')];
    expect(facts).toHaveLength(3);
    expect(facts.map((f) => f.querySelector('.statlane__note')!.textContent)).toEqual([
      'Salon Promotions survey, UK, 2023',
      'MedlinePlus, 2024',
      'Salon survey, 2023',
    ]);
    expect(facts.slice(1).map((f) => f.querySelector('.statlane__figure')!.textContent)).toEqual(['6 week', '$56']);
    expect(facts.slice(1).map((f) => f.querySelector('.statlane__caption')!.textContent)).toEqual(['recovery for bad haircuts', 'per avg haircut']);
    expect(facts[0].querySelector('.statlane__caption')!.textContent).toBe('people leave with a cut they didn’t ask for');
    // Written short, no thousands separators, and plain text: nothing counts up to it, and there is no second copy for readers.
    expect(facts[0].querySelector('.statlane__figure')!.textContent).toBe('2/3');
    plainFigures(container as HTMLElement);
    expect(container.textContent).not.toContain('1 in 3');
    const out = container.querySelector('.statlane__out')!;
    expect(out.getAttribute('aria-hidden')).toBe('true');
    const runners = [...out.querySelectorAll<HTMLElement>('.runner')];
    expect(runners).toHaveLength(6);
    // The client himself is first out, then the five bad cuts.
    expect(LANDING_RUNNERS.map((r) => r.strip)).toEqual(['run-5', 'run-0', 'run-1', 'run-2', 'run-3', 'run-4']);
    // Each walker once, where he first comes in the round.
    const firsts = [...new Set(SLOTS.map((slot) => slot.who))];
    expect(firsts).toEqual([0, 5, 1, 2, 3, 4]); // (the bob, 5, walks in front of 1: he is too short to be last in a group)
    runners.forEach((r, i) => {
      expect(r.querySelector<HTMLElement>('.runner__rock > .boil')!.style.getPropertyValue('--strip')).toBe(`url(/landing_doodles/${LANDING_RUNNERS[firsts[i]].strip}.webp)`);
    });
  });

  it('walking, has a runner for every place in the lane\'s groups (the client alone and first), each with his walker\'s strip', () => {
    expect(LANE_GROUPS[0]).toEqual([0]);
    expect(LANE_GROUPS.length).toBeGreaterThanOrEqual(4); // the first three leave the facts, and more keep coming
    for (const group of LANE_GROUPS) {
      expect(group.length).toBeGreaterThanOrEqual(1);
      expect(group.length).toBeLessThanOrEqual(3);
      expect(new Set(group).size).toBe(group.length);
      for (const who of group) expect(LANDING_RUNNERS[who], String(who)).toBeDefined();
    }
    expect(LANE_GROUPS.slice(1).flat()).not.toContain(0); // the client is not in anyone's group
    const { container } = render(<StatLane still={false} walk={0} />);
    const runners = [...container.querySelectorAll<HTMLElement>('.statlane__out > .runner')];
    expect(runners).toHaveLength(SLOTS.length);
    expect(runners.map((r) => r.querySelector<HTMLElement>('.runner__rock > .boil')!.style.getPropertyValue('--strip'))).toEqual(SLOTS.map((slot) => `url(/landing_doodles/${LANDING_RUNNERS[slot.who].strip}.webp)`));
    // Each carries his place in his group (--lag), for a narrow window.
    expect(runners.map((r) => r.style.getPropertyValue('--lag'))).toEqual(SLOTS.map((slot) => String(slot.member)));
  });

  it('puts the anger mark, two drawings of four strokes, on every walker, as on the client; the client alone is marked as him (smaller on a phone)', () => {
    const { container } = render(<StatLane still={false} walk={6} />);
    const runners = [...container.querySelectorAll<HTMLElement>('.runner')];
    expect(runners.map((r) => r.querySelectorAll('.runner__rock > .runner__anger').length)).toEqual(SLOTS.map(() => 1));
    for (const runner of runners) {
      const drawings = [...runner.querySelectorAll('.runner__anger > g')];
      expect(drawings.map((g) => g.querySelectorAll('path').length)).toEqual([4, 4]);
      expect(runner.querySelector('.runner__anger')!.getAttribute('aria-hidden')).toBe('true');
    }
    expect(LANDING_RUNNERS.map((r) => Boolean(r.client))).toEqual([true, false, false, false, false, false]);
    expect(runners.map((r) => r.hasAttribute('data-client'))).toEqual(SLOTS.map((slot) => slot.who === 0));
  });

  it('gives each walker his own red for the mark, picked against what is under it; the client keeps the stylesheet\'s', () => {
    const { container } = render(<StatLane still={false} walk={6} />);
    const marks = [...container.querySelectorAll<SVGElement>('.runner .runner__anger')];
    expect(marks.map((m) => m.style.getPropertyValue('--anger'))).toEqual(SLOTS.map((slot) => LANDING_RUNNERS[slot.who].anger ?? ''));
    expect(LANDING_RUNNERS.filter((r) => !r.client).every((r) => r.anger)).toBe(true);
    expect(LANDING_RUNNERS.find((r) => r.client)!.anger).toBeUndefined();
    for (const r of LANDING_RUNNERS.filter((x) => x.anger)) {
      const [red, green, blue] = [1, 3, 5].map((i) => parseInt(r.anger!.slice(i, i + 2), 16));
      expect(red, `${r.strip}: a red`).toBeGreaterThan(Math.max(green, blue) * 1.4);
    }
  });

  it('draws the ground as one inline stroke, still: no boil, no strip; and there is no post and no door', () => {
    const { container } = render(<StatLane still={false} walk={0} />);
    const lines = container.querySelector('.statlane__lines')!;
    expect(lines.getAttribute('aria-hidden')).toBe('true');
    expect(lines.children).toHaveLength(1);
    const svg = lines.querySelector(':scope > svg.statlane__ground')!;
    expect(svg).not.toBeNull();
    expect(svg.querySelectorAll('path')).toHaveLength(1);
    expect(container.querySelectorAll('.statlane__lines svg')).toHaveLength(1);
    expect(lines.querySelector('.boil, .boil-rows, [style*="--strip"]')).toBeNull();
    expect(container.querySelector('.statlane__post, .statlane__door')).toBeNull();
  });

  it('the ground can be the pen line instead, white or black: one more element laid along the lane, the drawn stroke still there (the story measures the lane by it)', () => {
    const plain = render(<StatLane still={false} walk={0} />);
    expect(laneOf(plain.container).getAttribute('data-line')).toBe('drawn');
    expect(plain.container.querySelector('.statlane__brush')).toBeNull();
    expect([...plain.container.querySelector('.statlane__lines')!.children].map((el) => el.getAttribute('class'))).toEqual(['statlane__ground']);
    plain.unmount();
    for (const line of ['thin', 'thin-black'] as const) {
      const { container, unmount } = render(<StatLane still={false} walk={0} line={line} />);
      expect(laneOf(container).getAttribute('data-line')).toBe(line);
      const lines = container.querySelector('.statlane__lines')!;
      expect([...lines.children].map((el) => el.getAttribute('class'))).toEqual(['statlane__ground', 'statlane__brush']);
      expect(lines.querySelectorAll('svg.statlane__ground path')).toHaveLength(1);
      expect(lines.querySelector('.boil')).toBeNull();
      unmount();
    }
  });

  it('says how its words are set: on the safety plate unless told otherwise, the same words and stroke whatever the look', () => {
    const plain = render(<StatLane still={false} walk={0} />);
    expect(laneOf(plain.container).getAttribute('data-text')).toBe('plate');
    expect(laneOf(plain.container).getAttribute('data-sign')).toBe('plate');
    plain.unmount();
    for (const text of ['plate', 'poster', 'road', 'stack', 'sentence', 'card', 'hand'] as const) {
      const { container, unmount } = render(<StatLane still={false} walk={0} text={text} />);
      expect(laneOf(container).getAttribute('data-text')).toBe(text);
      expect(container.querySelectorAll('.statlane__fact')).toHaveLength(FACTS.length);
      expect(container.querySelectorAll('.statlane__lines svg path')).toHaveLength(1);
      unmount();
    }
  });

  it('a sign look names its sign on the lane, and every fact is on that one kind of sign; on the sky there is none', () => {
    expect(SIGNS).toEqual(['plate', 'poster', 'road']);
    for (const text of SIGNS) {
      const { container, unmount } = render(<StatLane still={false} walk={9999} text={text} />);
      expect(laneOf(container).getAttribute('data-sign')).toBe(text);
      // Each fact: its sign (the number and the caption on it), then its source, under the sign.
      for (const fact of container.querySelectorAll('.statlane__fact')) {
        expect([...fact.children].map((el) => el.className)).toEqual(['statlane__sign', 'statlane__note']);
        expect([...fact.querySelector('.statlane__sign')!.children].map((el) => el.className.split(' ')[0])).toEqual(['statlane__figure', 'statlane__caption']);
        expect(fact.hasAttribute('data-sign')).toBe(false); // (not a sign of its own: the lane's)
      }
      expect(figures(container)).toEqual(FACTS.map((f) => f.figure));
      unmount();
    }
    for (const text of ['stack', 'sentence', 'card', 'hand'] as const) {
      const { container, unmount } = render(<StatLane still={false} walk={0} text={text} />);
      expect(laneOf(container).hasAttribute('data-sign')).toBe(false);
      unmount();
    }
  });

  it('tells the stylesheet how long each number and caption is, so that a sign sets a longer one smaller', () => {
    // A narrow letter (a 1, a point, a space) is a little over half a letter.
    expect(lettersOf('$56')).toBe(3);
    expect(lettersOf('1.1B')).toBe(2.65);
    expect(lettersOf('6 week')).toBe(5.55);
    expect(lettersOf('6')).toBe(1);
    expect([captionSize('per avg haircut'), captionSize('recovery for bad haircuts'), captionSize('haircuts a year don’t come out as asked')]).toEqual(['s', 'm', 'l']);
    const { container } = render(<StatLane still={false} walk={0} />);
    const facts = [...container.querySelectorAll<HTMLElement>('.statlane__fact')];
    expect(facts.map((f) => f.querySelector<HTMLElement>('.statlane__figure')!.style.getPropertyValue('--letters'))).toEqual(['3', '5.55', '3']);
    // (--head: the number's first word, which the plate sets large on a line of its own.)
    expect(facts.map((f) => f.querySelector<HTMLElement>('.statlane__figure')!.style.getPropertyValue('--head'))).toEqual(['3', '1', '3']);
    expect(facts.map((f) => f.querySelector('.statlane__caption')!.getAttribute('data-size'))).toEqual(['l', 'm', 's']);
  });

  it('marks the first fact while the client brings it on his first walk, and a little after, with how far across he is', () => {
    const fresh = (walk: number, auto = false) => {
      const { container, unmount } = render(<StatLane still={false} walk={walk} auto={auto} />);
      const facts = [...container.querySelectorAll<HTMLElement>('.statlane__fact')];
      const seen = facts.map((f) => (f.getAttribute('data-fresh') === 'true' ? +f.style.getPropertyValue('--lead') : null));
      unmount();
      return seen;
    };
    // (The client sets out on step 1 and takes CROSS_STEPS to cross: on step 1 + n he is n / CROSS_STEPS across.)
    expect(fresh(0)).toEqual([null, null, null]);
    expect(fresh(1)).toEqual([null, null, null]); // (not out from behind the edge yet: no fact)
    expect(fresh(1 + CROSS_STEPS / 2)[0]).toBeCloseTo(0.5, 9);
    expect(fresh(1 + CROSS_STEPS / 2).slice(1)).toEqual([null, null]); // only ever the first fact
    // After he has gone off the right edge it goes on for ENTER_TAIL of a crossing, counting past 1, then stops.
    // (Unless the fact has been wiped away by then: the quicker second group wipes it before the
    // tail is out, and the mark goes with it.)
    const past = 1 + CROSS_STEPS + 5;
    expect(fresh(past)[0]).toBeGreaterThan(1);
    expect(fresh(past)[0]).toBeLessThan(1 + ENTER_TAIL);
    expect(fresh(gone(1))).toEqual([null, null, null]);
    expect(fresh(1 + Math.ceil(CROSS_STEPS * (1 + ENTER_TAIL)))).toEqual([null, null, null]);
    // Never again: not when the first fact comes round a second time, nor with the lane on its own time.
    for (let step = 1 + Math.ceil(CROSS_STEPS * (1 + ENTER_TAIL)); step < 900; step += 7) expect(fresh(step, true), `step ${step}`).toEqual([null, null, null]);
    // And standing still (reduced motion) there is no walk to mark.
    const still = render(<StatLane still walk={30} />);
    expect(still.container.querySelector('[data-fresh]')).toBeNull();
  });

  it('puts the words before the walkers and the ground after them, so the walkers pass in front of the words', () => {
    const { container } = render(<StatLane still={false} walk={0} />);
    expect([...laneOf(container).children].map((el) => el.className)).toEqual(['statlane__house', 'statlane__out', 'statlane__lines']);
  });

  it('under `still` every fact is on, the lane is marked still, and the first figure reads 2/3', () => {
    motion(true);
    const { container } = render(<StatLane still walk={9999} />);
    const lane = laneOf(container as HTMLElement);
    expect(lane.getAttribute('data-mode')).toBe('still');
    expect(factsOn(container as HTMLElement)).toEqual(['true', 'true', 'true']);
    plainFigures(container as HTMLElement);
    // Nothing is wiped: no edges, nothing for the stylesheet to clip by.
    for (const fact of container.querySelectorAll<HTMLElement>('.statlane__fact')) {
      expect(fact.hasAttribute('data-to')).toBe(false);
      expect(fact.hasAttribute('data-from')).toBe(false);
      expect(fact.getAttribute('style') ?? '').toBe('');
    }
  });

  it('under `still` every walker is laid out in a row (no movement), and it keeps no time of its own even if told the story is over', () => {
    motion(true);
    fakeClock();
    const { container } = render(<StatLane still walk={0} auto />);
    const lane = laneOf(container as HTMLElement);
    expect(lane.getAttribute('data-mode')).toBe('still');
    expect(lane.getAttribute('data-auto')).toBe('false');
    expect(factsOn(container as HTMLElement)).toEqual(['true', 'true', 'true']);
    plainFigures(container as HTMLElement);
    const row = () => [...container.querySelectorAll<HTMLElement>('.runner')].map((r) => [r.getAttribute('data-out'), r.style.getPropertyValue('--p'), r.getAttribute('data-foot')]);
    expect(row()).toEqual(Array(6).fill(['false', '0', '0']));
    act(() => { vi.advanceTimersByTime(20_000); });
    expect(row()).toEqual(Array(6).fill(['false', '0', '0']));
    expect(vi.getTimerCount()).toBe(0);
  });

  it('has none of the old rock-in or clock-driven attributes', () => {
    const { container } = render(<StatLane still={false} walk={30} />);
    const lane = laneOf(container as HTMLElement);
    for (const attr of ['data-in', 'data-walking', 'data-standing', 'data-lines', 'data-drawn']) expect(lane.hasAttribute(attr), attr).toBe(false);
    for (const prop of ['--out', '--tilt']) expect(lane.style.getPropertyValue(prop)).toBe('');
  });

  describe('driven by walk', () => {
    beforeEach(() => { motion(false); });
    const runnersOf = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>('.runner')];
    const outs = (c: HTMLElement) => runnersOf(c).map((r) => r.getAttribute('data-out'));

    const pOf = (c: HTMLElement) => runnersOf(c).map((r) => Number(r.style.getPropertyValue('--p')));
    /** Where lib/doodleStory puts every place in the lane after `step` steps. */
    const placed = (step: number) => SLOTS.map((slot) => walkerAt(step, slot.g, slot.member, LANE_GROUPS.length, false, slot.size));

    it('before anyone is out: scroll mode, not keeping its own time, nobody out, no fact up (the first figure already reads 2/3, unseen)', () => {
      const { container } = render(<StatLane still={false} walk={0} />);
      const lane = laneOf(container as HTMLElement);
      expect(lane.getAttribute('data-mode')).toBe('scroll');
      expect(lane.getAttribute('data-auto')).toBe('false');
      expect(outs(container as HTMLElement)).toEqual(SLOTS.map(() => 'false'));
      expect(factsOn(container as HTMLElement)).toEqual(['false', 'false', 'false']);
      plainFigures(container as HTMLElement);
    });

    it('the client (the first runner) is out from the first step, how far across is --p, and the others wait', () => {
      const { container, rerender } = render(<StatLane still={false} walk={groupStart(0)} />);
      const c = container as HTMLElement;
      expect(outs(c)).toEqual(SLOTS.map((_, i) => String(i === 0)));
      expect(runnersOf(c)[0].style.getPropertyValue('--p')).toBe('0');
      rerender(<StatLane still={false} walk={groupStart(0) + CROSS_STEPS / 2} />);
      expect(Number(runnersOf(c)[0].style.getPropertyValue('--p'))).toBeCloseTo(0.5, 9);
      rerender(<StatLane still={false} walk={groupStart(0) + CROSS_STEPS} />);
      expect(Number(runnersOf(c)[0].style.getPropertyValue('--p'))).toBe(1);
      expect(outs(c)[0]).toBe('true');
      rerender(<StatLane still={false} walk={groupStart(0) + CROSS_STEPS + 1} />);
      expect(outs(c)[0]).toBe('false'); // gone off the far side
    });

    it('places every runner where lib/doodleStory\'s walkerAt says, step after step', () => {
      const { container, rerender } = render(<StatLane still={false} walk={0} />);
      const c = container as HTMLElement;
      for (const walk of [0, 1, 20, groupStart(1), groupStart(1) + MEMBER_GAP, sets(1) + 40, groupStart(3) + 2 * MEMBER_GAP + 5, SETTLE_STEP, LANE_GROUPS.length * GROUP_GAP + 10]) {
        rerender(<StatLane still={false} walk={walk} />);
        const want = placed(walk);
        expect(outs(c), `out at ${walk}`).toEqual(want.map((p) => String(p !== null)));
        pOf(c).forEach((p, i) => expect(p, `runner ${i} at ${walk}`).toBeCloseTo(want[i] ?? 0, 9));
      }
    });

    it('the second group is out later (a second after its turn: SECOND_LATE), while the client is still out: two side by side, the second a little behind the first', () => {
      const { container, rerender } = render(<StatLane still={false} walk={setsOut(1) - 1} />);
      const c = container as HTMLElement;
      expect(SLOTS.slice(0, 3).map((slot) => slot.g)).toEqual([0, 1, 1]);
      expect(outs(c).slice(0, 3)).toEqual(['true', 'false', 'false']);
      rerender(<StatLane still={false} walk={setsOut(1) + 2} />);
      expect(outs(c).slice(0, 3)).toEqual(['true', 'true', 'false']); // his neighbour sets out a few steps after him
      rerender(<StatLane still={false} walk={setsOut(1) + MEMBER_GAP + 2} />);
      expect(outs(c).slice(0, 3)).toEqual(['true', 'true', 'true']);
      const p = pOf(c);
      expect(p[0]).toBeGreaterThan(p[1]);
      expect(p[1]).toBeGreaterThan(p[2]);
      expect(p[1] - p[2]).toBeCloseTo(MEMBER_GAP / CROSS_STEPS, 9);
    });

    it('the groups come round again: after the last group the client sets out once more, a group\'s gap behind it', () => {
      const again = groupStart(LANE_GROUPS.length); // (the client is the next group after the last of the round)
      expect(again - groupStart(LANE_GROUPS.length - 1)).toBe(GROUP_GAP);
      const { container, rerender } = render(<StatLane still={false} walk={again - 1} />);
      const c = container as HTMLElement;
      expect(outs(c)[0]).toBe('false');
      rerender(<StatLane still={false} walk={again} />);
      expect(outs(c)[0]).toBe('true');
      expect(pOf(c)[0]).toBe(0);
      rerender(<StatLane still={false} walk={again + CROSS_STEPS / 2} />);
      expect(pOf(c)[0]).toBeCloseTo(0.5, 9);
    });

    it('which foot he is on alternates with each step, and is the same for the same step', () => {
      const { container, rerender } = render(<StatLane still={false} walk={5} />);
      const foot = () => runnersOf(container as HTMLElement)[0].getAttribute('data-foot');
      const feet: (string | null)[] = [];
      for (let w = 5; w < 11; w++) { rerender(<StatLane still={false} walk={w} />); feet.push(foot()); }
      expect(feet).toEqual(['0', '1', '0', '1', '0', '1']); // walk 5..10: his step 4..9
      for (let i = 1; i < feet.length; i++) expect(feet[i]).not.toBe(feet[i - 1]);
      rerender(<StatLane still={false} walk={7} />);
      const first = foot();
      rerender(<StatLane still={false} walk={7} />);
      expect(foot()).toBe(first);
      // A runner who is not out has his feet together.
      expect(runnersOf(container as HTMLElement)[3].getAttribute('data-foot')).toBe('0');
    });

    it('gives every fact its edges as lib/doodleStory\'s factWipes has them, step after step', () => {
      const { container, rerender } = render(<StatLane still={false} walk={0} />);
      const c = container as HTMLElement;
      for (let walk = 0; walk < 2 * LANE_GROUPS.length * GROUP_GAP; walk += 3) {
        rerender(<StatLane still={false} walk={walk} />);
        expect(wipesOf(c), `step ${walk}`).toEqual(factWipes(walk, SIZES, FACTS.length));
      }
    });

    it('the client brings the first fact in behind him: on from his first step, shown up to where he is (--to), and all of it there once he has gone', () => {
      const { container, rerender } = render(<StatLane still={false} walk={groupStart(0)} />);
      const c = container as HTMLElement;
      const first = () => c.querySelector<HTMLElement>('.statlane__fact')!;
      expect(factsOn(c)).toEqual(['false', 'false', 'false']);
      rerender(<StatLane still={false} walk={groupStart(0) + 30} />);
      expect(factsOn(c)).toEqual(['true', 'false', 'false']);
      expect(first().getAttribute('data-to')).toBe('true');
      expect(first().getAttribute('data-from')).toBe('false');
      expect(Number(first().style.getPropertyValue('--to'))).toBeCloseTo(30 / CROSS_STEPS, 9);
      // The edge is the client himself: the same share of the way across as his own --p.
      expect(first().style.getPropertyValue('--to')).toBe(runnersOf(c)[0].style.getPropertyValue('--p'));
      expect(first().style.getPropertyValue('--to-lag')).toBe('0');
      expect(first().style.getPropertyValue('--from')).toBe('');
      rerender(<StatLane still={false} walk={gone(0)} />);
      expect(first().getAttribute('data-to')).toBe('false');
      expect(first().style.getPropertyValue('--to')).toBe('');
    });

    it('the next group wipes it over with the next fact: two facts are on at once, sharing one edge, the last walker of the group', () => {
      const walk = sets(1) + 30;
      expect(walk).toBeLessThan(sets(2)); // the third group's is not in yet
      const { container, rerender } = render(<StatLane still={false} walk={walk} />);
      const c = container as HTMLElement;
      const [first, second] = [...c.querySelectorAll<HTMLElement>('.statlane__fact')];
      expect(factsOn(c)).toEqual(['true', 'true', 'false']);
      // The old words from the edge on (--from), the new ones up to it (--to).
      expect(first.getAttribute('data-from')).toBe('true');
      expect(second.getAttribute('data-to')).toBe('true');
      expect(second.getAttribute('data-from')).toBe('false');
      const edge = second.style.getPropertyValue('--to');
      expect(first.style.getPropertyValue('--from')).toBe(edge);
      expect(Number(edge)).toBeCloseTo(wiperAt(walk, 1, SIZES[1]), 9);
      // That walker is the last of the second group: his place across, and his place in the group.
      const last = SLOTS.findIndex((slot) => slot.g === 1 && slot.member === SIZES[1] - 1);
      expect(edge).toBe(runnersOf(c)[last].style.getPropertyValue('--p'));
      expect(first.style.getPropertyValue('--from-lag')).toBe(String(SIZES[1] - 1));
      expect(second.style.getPropertyValue('--to-lag')).toBe(runnersOf(c)[last].style.getPropertyValue('--lag'));
      // The first of the group, ahead of him, is not the edge.
      expect(Number(runnersOf(c)[last - 1].style.getPropertyValue('--p'))).toBeGreaterThan(Number(edge));
      // When he has gone the old fact is off and the new one all there.
      rerender(<StatLane still={false} walk={gone(1)} />);
      expect(factsOn(c)[0]).toBe('false');
      expect(first.getAttribute('data-to')).toBeNull();
      expect(first.getAttribute('style') ?? '').toBe('');
      expect(second.getAttribute('data-to')).toBe('false');
    });

    it('the facts come in turn, each group bringing the next, and after the last the first comes round again; back in the walk goes back', () => {
      const { container, rerender } = render(<StatLane still={false} walk={0} />);
      const c = container as HTMLElement;
      const at = (walk: number) => rerender(<StatLane still={false} walk={walk} />);
      for (let g = 0; g < 8; g++) {
        const fact = c.querySelectorAll('.statlane__fact')[g % FACTS.length];
        at(sets(g));
        if (g < FACTS.length) expect(factsOn(c)[g], `fact ${g} before group ${g}`).toBe('false');
        at(sets(g) + 1); // the last walker of group g is in: its fact comes in behind him
        expect(factsOn(c)[g % FACTS.length], `group ${g} brings fact ${g % FACTS.length}`).toBe('true');
        expect(fact.getAttribute('data-to')).toBe('true');
        expect(fact.getAttribute('data-from')).toBe('false');
        at(gone(g)); // he has gone: all of it is in, and the next group is already wiping it away
        expect(fact.getAttribute('data-to')).toBe('false');
        expect(fact.getAttribute('data-from')).toBe('true');
      }
      at(gone(1)); // and when the walker wiping a fact has gone, so has the fact
      expect(factsOn(c)).toEqual(['false', 'true', 'true']);
      at(SETTLE_STEP); // where the lane takes over from the scroll: the client's fact is there, and no other yet
      expect(factsOn(c)).toEqual(['true', 'false', 'false']);
      at(sets(3) + 1); // the fourth group: the first fact again
      expect(factsOn(c)).toEqual(['true', 'true', 'true']);
      at(gone(2)); // the second has gone
      expect(factsOn(c)).toEqual(['true', 'false', 'true']);
      at(groupStart(0) + 10); // and back in the walk goes back
      expect(factsOn(c)).toEqual(['true', 'false', 'false']);
      at(0);
      expect(factsOn(c)).toEqual(['false', 'false', 'false']);
    });

    it('the first figure is plain text, 2/3, from the start: before the client is out, as he brings it in, while it is wiped over, after, and with time passing; nothing counts up', () => {
      vi.spyOn(performance, 'now').mockImplementation(() => 0);
      const { container, rerender } = render(<StatLane still={false} walk={0} />);
      const c = container as HTMLElement;
      const first = () => c.querySelector('.statlane__fact .statlane__figure')!.textContent;
      const steps = [
        0, // nobody out
        groupStart(0) + 1, // the client's first step: the fact is on, none of it past him yet
        groupStart(0) + CROSS_STEPS / 2, // he is over the words
        groupStart(0) + CROSS_STEPS - 1, // nearly gone
        sets(1) + CROSS_STEPS / 2, // mid-wipe: the second group's last walker is over it
        gone(1), // wiped away
        SETTLE_STEP,
        sets(3) + CROSS_STEPS / 2, // brought again by the fourth group
      ];
      for (const walk of steps) {
        rerender(<StatLane still={false} walk={walk} />);
        expect(first(), `step ${walk}`).toBe('2/3');
        plainFigures(c);
        frame(700); // a frame goes by: there is nothing to animate
        expect(first(), `step ${walk}, a frame later`).toBe('2/3');
      }
      expect(queued).toHaveLength(0); // and nothing ever asked for a frame
      // It is the wipe that shows it, as for the other two: on as soon as the client is out, with its edge at him.
      rerender(<StatLane still={false} walk={groupStart(0) + 1} />);
      expect(factsOn(c)).toEqual(['true', 'false', 'false']);
      expect(c.querySelector('.statlane__fact')!.getAttribute('data-to')).toBe('true');
      rerender(<StatLane still={false} walk={sets(1) + CROSS_STEPS / 2} />);
      expect(factsOn(c).slice(0, 2)).toEqual(['true', 'true']);
      expect(c.querySelector('.statlane__fact')!.getAttribute('data-from')).toBe('true');
    });

    it('never moves by itself while the scroll has it: with the walk where it is, time passing changes nothing', () => {
      fakeClock();
      const { container } = render(<StatLane still={false} walk={sets(1) + 40} />);
      const before = pOf(container as HTMLElement);
      const words = wipesOf(container as HTMLElement);
      act(() => { vi.advanceTimersByTime(20_000); });
      expect(wipesOf(container as HTMLElement)).toEqual(words);
      expect(pOf(container as HTMLElement)).toEqual(before);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('goes back to no fact when the walk is pushed back out, the figures as they were', () => {
      const { container, rerender } = render(<StatLane still={false} walk={SETTLE_STEP} />);
      expect(factsOn(container as HTMLElement)).toEqual(['true', 'false', 'false']);
      rerender(<StatLane still={false} walk={0} />);
      expect(factsOn(container as HTMLElement)).toEqual(['false', 'false', 'false']);
      plainFigures(container as HTMLElement);
    });
  });

  describe('left to itself (`auto`)', () => {
    beforeEach(() => { motion(false); });
    const pOf = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>('.runner')].map((r) => Number(r.style.getPropertyValue('--p')));
    /** (Left to itself the lane is `passive`: the groups closer, every second one bringing a fact.) */
    const placed = (step: number) => SLOTS.map((slot) => walkerAt(step, slot.g, slot.member, LANE_GROUPS.length, true, slot.size) ?? 0);
    const wipes = (step: number) => factWipes(step, SIZES, FACTS.length, true);
    /** Let the lane's clock tick `steps` times. */
    const tick = (steps: number) => act(() => { for (let i = 0; i < steps; i++) vi.advanceTimersToNextTimer(); });

    it('says so, and adds its own steps on top of the walk: AUTO_STEPS_PER_SECOND a second', () => {
      fakeClock();
      const { container } = render(<StatLane still={false} walk={SETTLE_STEP} auto />);
      const c = container as HTMLElement;
      expect(laneOf(c).getAttribute('data-mode')).toBe('scroll');
      expect(laneOf(c).getAttribute('data-auto')).toBe('true');
      pOf(c).forEach((p, i) => expect(p, `runner ${i}`).toBeCloseTo(placed(SETTLE_STEP)[i], 9));
      act(() => { vi.advanceTimersByTime(1000 + STEP_MS / 2); });
      pOf(c).forEach((p, i) => expect(p, `runner ${i} a second on`).toBeCloseTo(placed(SETTLE_STEP + AUTO_STEPS_PER_SECOND)[i], 9));
      tick(1);
      pOf(c).forEach((p, i) => expect(p, `runner ${i} a step later`).toBeCloseTo(placed(SETTLE_STEP + AUTO_STEPS_PER_SECOND + 1)[i], 9));
    });

    it('keeps one pace when the page is too busy for its ticks: the steps are the clock\'s, a missed tick is made up on the next', () => {
      fakeClock();
      const { container } = render(<StatLane still={false} walk={SETTLE_STEP} auto />);
      const c = container as HTMLElement;
      // A busy page: the clock runs on a second while no tick gets to run (the time passes, the timers do not).
      act(() => { vi.setSystemTime(Date.now() + 1000); });
      pOf(c).forEach((p, i) => expect(p, `runner ${i}, before a tick`).toBeCloseTo(placed(SETTLE_STEP)[i], 9));
      // The next tick that runs (a step later) puts them where the clock says, a second of steps on
      // (the fake clock reads whole milliseconds), not one step on.
      act(() => { vi.advanceTimersToNextTimer(); });
      const steps = Math.floor(Math.floor(1000 + STEP_MS) / STEP_MS);
      expect(steps).toBeGreaterThanOrEqual(AUTO_STEPS_PER_SECOND);
      pOf(c).forEach((p, i) => expect(p, `runner ${i}, after the first tick`).toBeCloseTo(placed(SETTLE_STEP + steps)[i], 9));
    });

    it('on its own time a walker changes foot on every second step (he goes nearly twice as fast as it did, and does not rock twice as fast)', () => {
      expect(AUTO_STRIDE).toBe(2);
      const feet = (auto: boolean) => [0, 1, 2, 3, 4, 5, 6, 7].map((n) => {
        const { container, unmount } = render(<StatLane still={false} walk={SETTLE_STEP - 20 + n} auto={auto} />);
        const foot = (container.querySelector('.runner[data-out="true"]') as HTMLElement).getAttribute('data-foot');
        unmount();
        return foot;
      });
      const changes = (seen: (string | null)[]) => seen.map((f, i) => i > 0 && f !== seen[i - 1]).slice(1);
      expect(changes(feet(false))).toEqual([true, true, true, true, true, true, true]); // by the scroll: on every step
      const own = changes(feet(true));
      expect(own.filter(Boolean).length).toBeGreaterThanOrEqual(3); // on its own time: on every second one
      expect(own.filter(Boolean).length).toBeLessThanOrEqual(4);
      own.forEach((changed, i) => { if (i > 0) expect(changed, `step ${i}`).toBe(!own[i - 1]); });
    });

    it('walks its groups one to a fact: the first to set out by its clock comes PASSIVE_GROUP_GAP steps (and the third group\'s wait) behind the one before, and the rest (a second group now and then among them) are placed as lib/doodleStory has them', () => {
      fakeClock();
      const { container } = render(<StatLane still={false} walk={SETTLE_STEP} auto />);
      const c = container as HTMLElement;
      const first = groupStart(FIRST_PASSIVE_GROUP, true);
      expect(first - groupStart(FIRST_PASSIVE_GROUP - 1)).toBe(PASSIVE_GROUP_GAP + THIRD_WAIT);
      expect(PASSIVE_GROUP_GAP).toBeGreaterThan(GROUP_GAP);
      const leader = SLOTS.findIndex((slot) => slot.g === FIRST_PASSIVE_GROUP % LANE_GROUPS.length && slot.member === 0);
      const runner = () => c.querySelectorAll<HTMLElement>('.runner')[leader];
      tick(first - 1 - SETTLE_STEP);
      expect(runner().getAttribute('data-out')).toBe('false');
      tick(1);
      expect(runner().getAttribute('data-out')).toBe('true');
      // (A whole round on, looked at every few steps: every group has set out once by the lane's clock.)
      let most = 0;
      for (let step = first + 7; step <= first + LANE_GROUPS.length * PASSIVE_GROUP_GAP; step += 7) {
        tick(7);
        pOf(c).forEach((p, i) => expect(p, `runner ${i} at step ${step}`).toBeCloseTo(placed(step)[i], 9));
        most = Math.max(most, new Set(SLOTS.filter((_, i) => c.querySelectorAll<HTMLElement>('.runner')[i].getAttribute('data-out') === 'true').map((slot) => slot.g)).size);
      }
      expect(most).toBe(3); // (two groups, and for a while in that round a third walking by between them)
    });

    it('goes on wiping the words by itself, each group bringing the next fact: the first group out by its clock wipes the words over', () => {
      fakeClock();
      const { container } = render(<StatLane still={false} walk={SETTLE_STEP} auto />);
      const c = container as HTMLElement;
      expect(wipesOf(c)).toEqual(wipes(SETTLE_STEP));
      // (The second group, set out by the scroll, brings the second fact first: on past it.)
      const bringer = factBringer(FIRST_PASSIVE_GROUP, true);
      expect(bringer).toBe(FIRST_PASSIVE_GROUP);
      const up = (FIRST_PASSIVE_GROUP - 1) % FACTS.length, next = FIRST_PASSIVE_GROUP % FACTS.length;
      const bringerLast = groupStart(bringer, true) + (SIZES[bringer % SIZES.length] - 1) * MEMBER_GAP;
      tick(bringerLast - 3 - SETTLE_STEP); // not in yet: the fact that is up has no edge from him
      expect(wipesOf(c)).toEqual(wipes(bringerLast - 3));
      expect(wipesOf(c)[up]!.from).toBeNull();
      tick(4); // his last walker is in: the next fact behind him, over the old one
      expect(wipesOf(c)).toEqual(wipes(bringerLast + 1));
      expect(wipesOf(c)[up]!.from).toBeCloseTo(1 / CROSS_STEPS, 9);
      expect(wipesOf(c)[next]!.to).toBeCloseTo(1 / CROSS_STEPS, 9);
      tick(PASSIVE_GROUP_GAP);
      expect(wipesOf(c)).toEqual(wipes(bringerLast + 1 + PASSIVE_GROUP_GAP));
    });

    it('starts keeping time when `auto` turns on, from where the scroll left it, and stops its clock when unmounted', () => {
      fakeClock();
      const { container, rerender, unmount } = render(<StatLane still={false} walk={SETTLE_STEP} />);
      const c = container as HTMLElement;
      act(() => { vi.advanceTimersByTime(5000); });
      pOf(c).forEach((p, i) => expect(p).toBeCloseTo(placed(SETTLE_STEP)[i], 9));
      rerender(<StatLane still={false} walk={SETTLE_STEP} auto />);
      expect(laneOf(c).getAttribute('data-auto')).toBe('true');
      expect(vi.getTimerCount()).toBe(1);
      tick(4);
      pOf(c).forEach((p, i) => expect(p).toBeCloseTo(placed(SETTLE_STEP + 4)[i], 9));
      unmount();
      expect(vi.getTimerCount()).toBe(0);
    });

    it('where the browser can tell, walks only while it is on screen', () => {
      fakeClock();
      let seen: ((entries: { isIntersecting: boolean }[]) => void) | null = null;
      const observed: Element[] = [];
      const disconnect = vi.fn();
      vi.stubGlobal('IntersectionObserver', class { constructor(cb: (entries: { isIntersecting: boolean }[]) => void) { seen = cb; } observe(el: Element) { observed.push(el); } disconnect = disconnect; });
      const { container, unmount } = render(<StatLane still={false} walk={SETTLE_STEP} auto />);
      const c = container as HTMLElement;
      expect(observed).toEqual([laneOf(c)]);
      act(() => { vi.advanceTimersByTime(5000); }); // not yet seen: it waits
      expect(vi.getTimerCount()).toBe(0);
      pOf(c).forEach((p, i) => expect(p).toBeCloseTo(placed(SETTLE_STEP)[i], 9));
      act(() => { seen!([{ isIntersecting: true }]); });
      act(() => { seen!([{ isIntersecting: true }]); }); // told twice, it still keeps one clock
      expect(vi.getTimerCount()).toBe(1);
      tick(5);
      pOf(c).forEach((p, i) => expect(p).toBeCloseTo(placed(SETTLE_STEP + 5)[i], 9));
      act(() => { seen!([{ isIntersecting: false }]); }); // scrolled away: it stops where it is
      expect(vi.getTimerCount()).toBe(0);
      act(() => { vi.advanceTimersByTime(5000); });
      pOf(c).forEach((p, i) => expect(p).toBeCloseTo(placed(SETTLE_STEP + 5)[i], 9));
      act(() => { seen!([{ isIntersecting: true }]); }); // and back, it goes on from there
      tick(3);
      pOf(c).forEach((p, i) => expect(p).toBeCloseTo(placed(SETTLE_STEP + 8)[i], 9));
      unmount();
      expect(disconnect).toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});

describe('the pace handed over by the scroll', () => {
  const placeOfClient = (c: HTMLElement) => Number(c.querySelectorAll<HTMLElement>('.runner')[0].style.getPropertyValue('--p'));
  /** How many of the lane's own steps until the client, on it at SETTLE_STEP, has gone. */
  const HIS = (() => { let k = 0; while (walkerAt(SETTLE_STEP + k, 0, 0, LANE_GROUPS.length, true, LANE_GROUPS[0].length) !== null) k++; return k; })();

  it('the client goes on at the pace the scroll had him at, not the lane\'s own, until he is off the lane', () => {
    fakeClock();
    motion(false);
    const { container } = render(<StatLane still={false} walk={SETTLE_STEP} auto pace={AUTO_STEPS_PER_SECOND / 2} />);
    const c = container as HTMLElement;
    act(() => { vi.advanceTimersByTime(1000 + 10); });
    // Half the lane's own pace: half as many steps in a second.
    expect(placeOfClient(c)).toBeCloseTo(walkerAt(SETTLE_STEP + AUTO_STEPS_PER_SECOND / 2, 0, 0, LANE_GROUPS.length, true, 1)!, 9);
  });

  it('and once he has gone the lane is on its own pace', () => {
    fakeClock();
    motion(false);
    const pace = AUTO_STEPS_PER_SECOND * 2;
    const { container } = render(<StatLane still={false} walk={SETTLE_STEP} auto pace={pace} />);
    const c = container as HTMLElement;
    const hisMs = (HIS / pace) * 1000;
    act(() => { vi.advanceTimersByTime(hisMs + 5); }); // he is off
    expect(c.querySelectorAll('.runner')[0].getAttribute('data-out')).toBe('false');
    // A second more is AUTO_STEPS_PER_SECOND steps more, not `pace`: whoever is on the lane has moved that far.
    const before = [...c.querySelectorAll<HTMLElement>('.runner')].map((r) => Number(r.style.getPropertyValue('--p')));
    act(() => { vi.advanceTimersByTime(1000); });
    const after = [...c.querySelectorAll<HTMLElement>('.runner')].map((r) => Number(r.style.getPropertyValue('--p')));
    const moved = after.map((p, i) => p - before[i]).filter((d, i) => d > 0 && c.querySelectorAll('.runner')[i].getAttribute('data-out') === 'true' && before[i] > 0);
    for (const d of moved) expect(d).toBeLessThan((AUTO_STEPS_PER_SECOND * 2.2) / CROSS_STEPS); // (the second group walks quicker than a step a step, but nobody at twice the lane's pace)
  });

  it('with no pace given it is on its own pace from the start, as it was', () => {
    fakeClock();
    motion(false);
    const { container } = render(<StatLane still={false} walk={SETTLE_STEP} auto />);
    act(() => { vi.advanceTimersByTime(1000 + 10); });
    expect(placeOfClient(container as HTMLElement)).toBeCloseTo(walkerAt(SETTLE_STEP + AUTO_STEPS_PER_SECOND, 0, 0, LANE_GROUPS.length, true, 1)!, 9);
  });
});
