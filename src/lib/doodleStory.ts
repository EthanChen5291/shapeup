// The landing's hand-drawn problem story (components/ProblemStory), as far as the scroll decides
// it. The story is pinned to the screen while a stretch of extra scroll plays it, and everything
// here is a function of one number, the story's time: below 0 while the story is still rising
// to its pinned place, 0 as it pins, 1 as it lets go. Nothing here keeps time (the lane, left to
// itself at the end, does: components/StatLane).

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** How long the story stays pinned, in window heights of scroll. Every time below is a share of it. */
export const STORY_SCREENS = 8.45;
/** A moment given in window heights of scroll past where the story pins, as a share of the story. */
const at = (screens: number) => screens / STORY_SCREENS;
const over = (from: number, to: number): [number, number] => [at(from), at(to)];

/** The story's time. `top`: where the story's box is on screen (px from the window's top);
    `pinTop`: where it pins; `extra`: the scroll (px) it stays pinned for; `viewport`: the
    window's height. Before pinning it runs from -1 (the box 90% of the way down the window) up
    to 0; pinned, from 0 to 1 over `extra`. */
export function storyTime(top: number, pinTop: number, extra: number, viewport: number): number {
  if (top > pinTop) {
    const approach = viewport * 0.9 - pinTop;
    return approach > 0 ? -Math.min(1, (top - pinTop) / approach) : -1;
  }
  return extra > 0 ? Math.min(1, (pinTop - top) / extra) : 1;
}

/** When each beat of the thread arrives. In order: the sent text with the one who sent it (on
    the way up, before the story pins); a small circle; a second; the thought they lead to; the
    barber's reply with the barber; a small circle; a second; what the barber pictured. Pinned,
    the story first holds still for a pull of scroll; then a circle, a circle and the thought come
    close together (the thought a touch after the circles), and once a thought is there it is
    left alone for a long pull before anything else happens. (The first circle comes 0.16 of a
    screen in: it was 0.27, and felt long; everything after it moved earlier by the same 0.11.) */
export const STORY_BEATS = [-0.55, at(0.16), at(0.25), at(0.38), at(0.92), at(1.11), at(1.2), at(1.33)];

/** How many beats have arrived at time `t`: 0 (nothing yet) to STORY_BEATS.length. */
export function storyStage(t: number): number {
  return STORY_BEATS.filter((beat) => t >= beat).length;
}

// ── The cut ──
// After the barber's thought the story holds still for a pull of scroll (0.4 of a screen: it was
// 0.66, and felt long). Then a hand comes
// in and takes hold of the client by the body; as it starts to drag him, down and to the left,
// his own thought shrinks away; it lets go, and after a beat it is a pair of scissors, which snip where the hand held
// him: he bounces, and his hair is the cut the barber had in mind.
//
// The hand is meant to move like a person's, not like a tween. What that takes (the minimum-jerk
// model of reaching, Flash and Hogan 1985, and what cursor-movement work such as WindMouse and
// ghost-cursor adds to it): the speed rises and falls smoothly, slow at both ends and a little
// quicker to start than to stop; the path is a shallow arc, never a ruled line; the hand runs a
// little past where it is going and comes back in a second, smaller movement; it is never quite
// steady; and what it carries lags behind it, leaning away from the way it is going and swinging
// upright as it stops. All of it is a function of the scroll, so it can be scrubbed both ways.

/** The hand comes in to him between these times, takes hold at GRAB_AT, drags him between the
    DRAG times and lets go at DROP_AT. */
export const HAND_COMES = over(1.73, 1.98);
export const GRAB_AT = at(2.01);
export const DRAG = over(2.04, 2.76);
export const DROP_AT = at(2.79);
/** A beat after letting go the hand is scissors; they hang there a good while (nearly half a
    screen of scroll) before they snip at SNIP_AT. A while after the cut (0.27 of a screen: it was
    0.54, and felt long) the cursor moves off him, a little to the left and a touch up (STEPS_ASIDE), and there it is
    a thumbs-up, held up to him. It stays up for a good half screen of scroll and goes at
    CURSOR_GONE, just before the story starts up the window to the lane. */
/* (From the snip to the thumbs-up is 0.68 of a screen: it was 0.52, and felt short; the wait
   before the cursor moves off him is what grew, to 0.43.) */
export const SCISSORS_AT = at(2.96);
export const SNIP_AT = at(3.43);
export const STEPS_ASIDE = over(3.86, 4.08);
export const THUMB_AT = at(4.11);
export const CURSOR_GONE = at(4.62);

/** Slow, fast, slow, with no jolt at either end: the least-jerk path from 0 to 1. */
const glide = (u: number) => { const p = clamp01(u); return p * p * p * (p * (6 * p - 15) + 10); };
const within = (t: number, [from, to]: [number, number]) => clamp01((t - from) / (to - from));

/** A reach from 0 to 1 as a person makes it: the main movement, a touch quicker to start than
    to stop, carries `over` past the mark by `turn` of the way through, and a second, smaller
    one brings it back. */
function reach(u: number, over: number, turn: number): number {
  const p = clamp01(u);
  return p < turn ? (1 + over) * glide((p / turn) ** 0.9) : 1 + over * (1 - glide((p - turn) / (1 - turn)));
}

/** Whether the client's thought (and its circles) has gone by time `t`: it goes, shrinking away,
    the moment the hand starts to move him, and not before. */
export function thoughtGone(t: number): boolean {
  return t >= DRAG[0];
}

/** Where the hand is on its way in: `along`, how much of its way it still has to come (1 down to
    0, running a hair past and back), and `off`, how far to one side of the straight way it is (a
    share of the way's length: it comes in on an arc). */
export function handComing(t: number): { along: number; off: number } {
  const u = within(t, HAND_COMES);
  const done = reach(u, 0.03, 0.82);
  return { along: 1 - done, off: 0.1 * Math.sin(Math.PI * Math.min(1, done)) };
}

/** Where the cursor is on its small move aside before the thumbs-up: `along` it (0 to 1, a hair
    past and back, as a hand does it) and `off` to one side of the straight way (a share of it). */
export function stepAside(t: number): { along: number; off: number } {
  const done = reach(within(t, STEPS_ASIDE), 0.05, 0.8);
  return { along: done, off: 0.12 * Math.sin(Math.PI * Math.min(1, done)) };
}

/** How fast `reach` is going at its quickest, for the lean below. */
const DRAG_OVER = 0.045, DRAG_TURN = 0.8, DRAG_PEAK = 2.4;

/** Where the client is as he is dragged: `along` the straight way from where he stood to where he
    is put (0 to 1, a little past and back), `off` to one side of it (a share of its length: the
    way bows, and the hand is not quite steady), and `tilt`, in degrees, how far he leans away
    from the way he is going (and, as the hand comes back from running past, the other way). */
export function dragAt(t: number): { along: number; off: number; tilt: number } {
  const u = within(t, DRAG);
  const way = (v: number) => reach(v, DRAG_OVER, DRAG_TURN);
  const along = way(u);
  const unsteady = Math.sin(Math.PI * u) * (0.012 * Math.sin(2 * Math.PI * 2.3 * u) + 0.006 * Math.sin(2 * Math.PI * 5.3 * u + 1));
  const speed = u <= 0 || u >= 1 ? 0 : (way(u + 0.004) - way(u - 0.004)) / 0.008;
  return { along, off: 0.14 * Math.sin(Math.PI * Math.min(1, along)) + unsteady, tilt: Math.max(-11, Math.min(11, (9 * speed) / DRAG_PEAK)) };
}

/** What the cursor is at time `t`: not there yet, a hand, a hand that has hold, scissors, a
    thumbs-up, or gone (the thumbs-up shrinks and spins away as it goes: the stylesheet plays
    that on `gone`, which is why it is not the same as not there yet). */
export type StoryCursor = 'none' | 'hand' | 'grab' | 'scissors' | 'thumb' | 'gone';
export function cursorAt(t: number): StoryCursor {
  if (t < HAND_COMES[0]) return 'none';
  if (t >= CURSOR_GONE) return 'gone';
  if (t < GRAB_AT) return 'hand';
  if (t < DROP_AT) return 'grab';
  if (t < SCISSORS_AT) return 'hand';
  return t < THUMB_AT ? 'scissors' : 'thumb';
}

/** Whether the scissors have snipped by time `t` (his hair is cut from then on). */
export function snipped(t: number): boolean {
  return t >= SNIP_AT;
}

// ── The lane ──
// With the cut done and the thumbs-up given, the page is let scroll again: the whole story goes
// up the window with it until the lane under it (a ground line, nothing else, out of sight below
// the window until then) is in the middle of the window, and there it is held. Then they walk, in
// from the window's left edge and off its right, the client first (cut, cross), and after him the
// others in groups: one alone, two or three side by side. In the middle of the lane, behind them,
// are the words: nothing until the client walks over that place, and he leaves the first fact
// behind him as he goes; each group after him wipes it over with the next (the last of the group
// does it: what is on his right is still the old words, what is on his left the new). The walking is the scroll's (a step for
// every so much scrolling, still when it stops) until the third group has gone over the words;
// from then on the lane keeps its own time and the story is simply there (components/ProblemStory).

/** From this time on the story goes up the window with the scroll, until the lane is in the
    middle of it and the thread has gone off the top: RISE_SPEED px up for each px scrolled (a
    little quicker than the page itself would go). */
export const RISE_AT = at(4.67);
export const RISE_SPEED = 1.6;
/** A walker takes this many steps for a window's height of scroll, and CROSS_STEPS to cross the window. */
export const STEPS_PER_SCREEN = 62;
export const CROSS_STEPS = 86;
/** A group sets out this many steps after the one before it, and each of its walkers this many
    steps after the one beside him (less than his own width: they overlap a little). */
export const GROUP_GAP = 44;
export const MEMBER_GAP = 7;
/** The third group waits this many steps more before it sets out (and so does everyone after
    it): the second fact is up for longer before the third wipes it over. */
export const THIRD_WAIT = 26;
/** The second group waits this many steps more before it sets out behind the client (and so
    does everyone after it): he walks alone a quarter longer than a group gap. */
export const SECOND_WAIT = 11;
/** Left to itself the lane walks this many steps a second. */
export const AUTO_STEPS_PER_SECOND = 9;

/** How many steps the walking has gone with the page scrolled `screens` window heights past
    where the lane came to the middle of the window. It is not held to the story's length: they
    are still walking if the story lets go first. */
export function walkStep(screens: number): number {
  return Math.max(0, Math.floor(screens * STEPS_PER_SCREEN));
}

/** The step on which group `g` sets out (its first walker; the client is group 0). */
export function groupStart(g: number): number {
  const n = Math.max(0, g);
  return 1 + n * GROUP_GAP + (n >= 1 ? SECOND_WAIT : 0) + (n >= 2 ? THIRD_WAIT : 0);
}

/** How far across the window walker `member` of group `group` is after `step` steps: 0 (just off
    the left edge) to 1 (off the right), or null while he is not out. The `groups` come round
    again, one after the last, for as long as the steps go on: round after round the group is
    group `group + groups`, `group + 2 * groups`, ... of the groups counted on and on (which is
    how `groupStart` and the words' edges count them, so a walker and the edge he carries agree
    in every round, the third group's wait included). */
export function walkerAt(step: number, group: number, member: number, groups: number): number | null {
  const latest = Math.floor(step / (groups * GROUP_GAP));
  for (let round = latest; round >= 0 && round >= latest - 1; round--) {
    const own = step - groupStart(group + round * groups) - member * MEMBER_GAP;
    if (own >= 0 && own <= CROSS_STEPS) return own / CROSS_STEPS;
  }
  return null;
}

/** How far across the window the last walker of group `group` is after `step` steps, not held
    to 0..1: below 0 he has not come in yet, above 1 he has gone. Here the groups are counted on
    and on (0, 1, 2, ... without coming round), each of `size` walkers. */
export function wiperAt(step: number, group: number, size: number): number {
  return (step - groupStart(group) - (size - 1) * MEMBER_GAP) / CROSS_STEPS;
}

/** What is to be seen of a fact: from the left it is shown up to the walker who is bringing it
    (`to`: how far across the window he is, or null once he has gone and it is all there), and
    from the walker who is wiping it away on (`from`: likewise, or null while nobody is). `toLag`
    and `fromLag` are those walkers' places in their groups. */
export interface FactWipe { to: number | null; toLag: number; from: number | null; fromLag: number }

/** The words after `step` steps, for each of `count` facts: null (not there) or how much of it
    is. A group brings the next fact with it, round and round: its last walker is the edge, the
    new words on his left, the old ones still on his right. `sizes`: how many walk in each group
    of the round (the round's length is a multiple of `count`, so a group always brings the same fact). */
export function factWipes(step: number, sizes: number[], count: number): (FactWipe | null)[] {
  const out: (FactWipe | null)[] = Array.from({ length: count }, () => null);
  const size = (g: number) => sizes[g % sizes.length];
  const latest = Math.floor((step - groupStart(0)) / GROUP_GAP);
  for (let g = latest; g >= 0 && g > latest - 2 * count; g--) {
    if (out[g % count]) continue; // (a later group has brought this fact again)
    const own = wiperAt(step, g, size(g)), next = wiperAt(step, g + 1, size(g + 1));
    if (own <= 0 || next >= 1) continue;
    out[g % count] = { to: own >= 1 ? null : own, toLag: size(g) - 1, from: next <= 0 ? null : next, fromLag: size(g + 1) - 1 };
  }
  return out;
}

/** Once the walking has gone this far (the third group well over the words: the third fact is
    there) the lane goes on by itself. */
export const SETTLE_STEP = groupStart(2) + CROSS_STEPS / 2 + 14;
