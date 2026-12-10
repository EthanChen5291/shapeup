// The landing's hand-drawn problem story (components/ProblemStory), as far as the scroll decides
// it. The story is pinned to the screen while a stretch of extra scroll plays it, and everything
// here is a function of one number, the story's time: below 0 while the story is still rising
// to its pinned place, 0 as it pins, 1 as it lets go. Nothing here keeps time (the lane, left to
// itself at the end, does: components/StatLane).

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** How long the story stays pinned, in window heights of scroll. Every time below is a share of it. */
export const STORY_SCREENS = 9.1; // (7.62 until 2026-12-02: half a window more for the thumbs-up, and about one more for the slower way down to the lane)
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

/** On a touch screen the story is not put straight at the scroll's place: it comes after it,
    closing a share of the distance each frame (all of it in about three SCRUB_MS). A finger
    moves the page in small uneven pulls, and a phone tells the page of them unevenly; drawn
    straight from that, everything the scroll moves shook. `shown`: where the story is drawn (px);
    `target`: where the scroll has it; `dtMs`: time since it was last drawn. Within half a pixel
    it is there. */
export const SCRUB_MS = 110;
export function scrubTo(shown: number, target: number, dtMs: number): number {
  if (!(dtMs > 0)) return shown;
  const next = target + (shown - target) * Math.exp(-dtMs / SCRUB_MS);
  return Math.abs(target - next) < 0.5 ? target : next;
}

/** When each beat of the thread arrives. In order: the sent text with the one who sent it (on
    the way up, before the story pins); a small circle; a second; the thought they lead to; the
    barber's reply with the barber; a small circle; a second; what the barber pictured. Pinned,
    the story first holds still for a pull of scroll; then a circle, a circle and the thought come
    close together (the thought a touch after the circles), and once a thought is there it is
    left alone for a long pull before anything else happens. (The first circle comes 0.16 of a
    screen in: it was 0.27, and felt long; everything after it moved earlier by the same 0.11.) */
/* (His two circles and the thought after them come about 15% quicker than they did: 0.08 and
   0.11 of a screen apart, from 0.09 and 0.13; everything after moved earlier by the 0.03 saved.) */
/* (The barber's own circles wait 0.34 of a screen after his reply, not 0.19: a beat for the
   reply to be read before he starts to picture anything. Everything after moved later by that 0.15.) */
export const STORY_BEATS = [-0.55, at(0.16), at(0.24), at(0.35), at(0.97), at(1.31), at(1.4), at(1.53)];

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
export const HAND_COMES = over(1.93, 2.18);
export const GRAB_AT = at(2.21);
export const DRAG = over(2.24, 2.96);
export const DROP_AT = at(2.99);
/** A beat after letting go the hand is scissors; they hang there a good while (nearly half a
    screen of scroll) before they snip at SNIP_AT. A while after the cut (0.27 of a screen: it was
    0.54, and felt long) the cursor moves off him, a little to the left and a touch up (STEPS_ASIDE), and there it is
    a thumbs-up, held up to him. It stays up for a good half screen of scroll and goes at
    CURSOR_GONE, just before the story starts up the window to the lane. */
/* (From the snip to the thumbs-up is 0.9 of a screen: it was 0.52, and felt short, then 0.68;
   the wait before the cursor moves off him is what grew, to 0.43 and then 0.53, and the scissors
   are now still a while after their move before they are the thumbs-up, 0.15 (it was 0.03). The
   story grew by as much, 0.22, so all after the thumbs-up is as it was.) */
/** Let go of him, the hand shifts a little to the left and down (NUDGE, a person settling it
    before the cut, not a move anywhere) and it is there that it becomes the scissors. */
export const NUDGE = over(3.02, 3.14);
export const SCISSORS_AT = at(3.16);
export const SNIP_AT = at(3.63);
export const STEPS_ASIDE = over(4.16, 4.38);
export const THUMB_AT = at(4.53);
/* (And 0.3 of a screen more after the shine before anything goes up the window: 0.89 from the
   shine to the cursor going, which was 0.59.) */
export const CURSOR_GONE = at(5.97); // (it was 5.47: the thumbs-up is held up for half a window of scroll longer, the owner's call: it went by too quickly)
/** A little after the thumbs-up his thought catches the light (the stylesheet's doodle-shine), and
    the thumb is held up for 0.3 of a screen longer than it was so that there is time to see it. */
export const SHINE_AT = THUMB_AT + at(0.22);
/** After the shine the blue comes over the client's face (he has seen the cut): from GLOOM_AT on,
    for good. (components/ProblemStory also brings it on by itself when the page is left standing
    at the thumbs-up for GLOOM_WAIT_MS: nobody has to scroll on to see it.) */
export const GLOOM_AT = SHINE_AT + at(0.06);
export const GLOOM_WAIT_MS = 700;
export function gloomy(t: number): boolean {
  return t >= GLOOM_AT;
}
/** Whether his thought is shining at time `t`: from SHINE_AT until the cursor goes. */
export function shining(t: number): boolean {
  return t >= SHINE_AT && t < CURSOR_GONE;
}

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

/** His thought is not held to him while he is dragged: it comes after him in its own time and by
    its own way. It sets out a little after he does, is still on its way when he is put down, and
    drifts in beside him after (FLOAT); and it goes round by a wide bow of its own, to the other
    side of the straight way (FLOAT_BOW, a share of the way's length). `along`: how much of its
    way it has come, 0 to 1, slow to start and slow to arrive; `off`: how far to the side it is. */
/* (How long after him it sets out: 0.084 of a screen of scroll, which was 0.12 and felt slow.) */
export const FLOAT_DELAY = at(0.05); // (0.084 until 2026-12-02: it sets off just a bit sooner, the owner)
export const FLOAT: [number, number] = [DRAG[0] + FLOAT_DELAY, DROP_AT + at(0.34)];
export const FLOAT_BOW = 0.14;
export function thoughtFloat(t: number): { along: number; off: number } {
  const u = within(t, FLOAT);
  // (The bow is eased the same way as the way along it: a plain sine of u still swung it sideways
  // at full speed as it arrived, and it stopped dead. Through glide it eases out of the bow as it
  // eases in beside him, and comes to rest.)
  return { along: glide(u), off: FLOAT_BOW * Math.sin(Math.PI * glide(u)) };
}

/** How far the view has followed him down while he is dragged, 0 to 1, over the DRAG times:
    slow to start, slow to arrive, and no further than all the way (it does not run past and come
    back as his drag does). As it goes the paper's wavy edge over the story goes up out of the
    window, and the thread goes up a little, as everything else does past a view following him down. */
export function followAt(t: number): number {
  return glide(within(t, DRAG));
}

/** How far the thread has been lifted as he is dragged down, 0 to 1: like followAt, slow to start
    and slow to arrive, but quicker, done by LIFT_SHARE of the drag (the rest of the drag it waits). */
export const LIFT_SHARE = 0.85;
const LIFT: [number, number] = [DRAG[0], DRAG[0] + LIFT_SHARE * (DRAG[1] - DRAG[0])];
export function liftAt(t: number): number {
  return glide(within(t, LIFT));
}

/** How stretched the thread is as it is lifted, 0 to 1: as quick as it is going up, by the same
    least-jerk curve (0 at rest, 1 halfway, when it goes fastest). The stylesheet stretches it
    upwards, as things falling are, so it looks to be going down the page while it goes up. */
export function liftStretch(t: number): number {
  const u = within(t, LIFT);
  return 16 * u * u * (1 - u) * (1 - u);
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

/** Where the hand is on its little nudge before it is scissors: `along` it (0 to 1, a hair past
    and back), and `off` to one side (a share of it: a slight arc, and not quite steady). */
export function nudgeAt(t: number): { along: number; off: number } {
  const u = within(t, NUDGE);
  const along = reach(u, 0.08, 0.72);
  const unsteady = Math.sin(Math.PI * u) * 0.04 * Math.sin(2 * Math.PI * 1.7 * u + 0.6);
  return { along, off: 0.18 * Math.sin(Math.PI * Math.min(1, along)) + unsteady };
}

/** How fast `reach` is going at its quickest, for the lean below. */
const DRAG_OVER = 0.02, DRAG_TURN = 0.8, DRAG_PEAK = 2.4;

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
export type StoryCursor = 'none' | 'hand' | 'grab' | 'scissors' | 'thumb';
export function cursorAt(t: number): StoryCursor {
  if (t < HAND_COMES[0]) return 'none';
  // (Once up, the thumb stays up: it used to go at CURSOR_GONE, just before the rise.)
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
// every so much scrolling, still when it stops) until the client has gone over the words;
// from then on the lane keeps its own time and the story is simply there (components/ProblemStory).

/** From this time on the story goes up the window with the scroll, until the lane is in the
    middle of it and the thread has gone off the top: RISE_SPEED px up for each px scrolled (a
    little quicker than the page itself would go). */
export const RISE_AT = at(6.02);
export const RISE_SPEED = 0.7; // (1.6 until 2026-12-02: the way down to the lane still went too fast, the owner; it now takes over twice the scroll)
/** How far up the story has gone (px) with the page scrolled `since` px on from RISE_AT, of the
    `rise` px it has to go. It is there after rise / RISE_SPEED px of scroll, as it always was,
    but it does not go a fixed way for each pixel scrolled, as a page does: it sets off slowly,
    is quickest halfway and arrives slowly (the same least-jerk path as the client's drag), so
    the way down to the lane is a move the story makes, at its own speed for each place in the
    scroll, not the page being scrolled. (The owner, 2026-12-02: "controlled, not actual scroll".) */
export function riseAt(since: number, rise: number): number {
  return rise > 0 ? rise * glide((since * RISE_SPEED) / rise) : 0;
}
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
/** The second group (the first after the client) sets out SECOND_LATE steps after its turn (a
    second on the lane's own time: AUTO_STEPS_PER_SECOND) and walks quicker, so that its last walker
    is over the middle of the lane, where the sign stands (SIGN_ACROSS), on the same step as if it
    had set out on time: the sign changes when it always did. (The owner, 2026-12-02: "appear a bit
    later … but go a bit faster to change the sign at around the same time".) Only that first
    time: a round later the group walks as everyone does. */
export const SECOND_LATE = 22; // (it was 16; "a bit later", the owner again, 2026-12-02: it walks quicker by as much, secondPace)
export const SIGN_ACROSS = 0.5;
/** How much quicker than everyone else that second group walks, for a group of `size` walkers:
    what its last walker had to walk to the middle of the lane, over what is left of it once it
    sets out SECOND_LATE late (the walkers keep their places in the group: MEMBER_GAP apart). */
export function secondPace(size: number): number {
  const way = (size - 1) * MEMBER_GAP + SIGN_ACROSS * CROSS_STEPS;
  return way / (way - SECOND_LATE);
}
/** The step on which group `g` (counted on and on) actually sets out: its turn (groupStart), or
    SECOND_LATE after it for the second group. */
export function setsOut(g: number, passive = false): number {
  return groupStart(g, passive) + (g === 1 ? SECOND_LATE : 0);
}
/** How many steps walker `member` of group `g` (counted on and on, of `size` walkers) has walked
    after `step` steps: below 0 he has not set out. */
function walked(step: number, g: number, member: number, size: number, passive: boolean): number {
  const since = step - setsOut(g, passive);
  return (since < 0 || g !== 1 ? since : since * secondPace(size)) - member * MEMBER_GAP;
}

/** Left to itself the lane walks this many steps a second. (It was 9: a fact was up for 6.9 s
    before the next came over it, and the owner asked for about 45% less: at 16 it is 3.9 s. The
    walkers cross that much quicker; so that they do not rock twice as fast as well, on its own
    time a walker changes foot on every AUTO_STRIDE-th step.) */
export const AUTO_STEPS_PER_SECOND = 16;
export const AUTO_STRIDE = 2;
/** Left to itself (`passive`: the story over, the lane on its own time) the groups walk further
    apart: this many steps from one to the next. Each brings a fact, so this is also how long a
    fact is up before the next comes over it. (They used to walk 31 apart with every second one
    bringing a fact: two groups to a sign, always. The owner asked for one, with a second only
    now and then: PASSER_EVERY.) */
export const PASSIVE_GROUP_GAP = 62;
/** The first group to set out that close behind the one before it. It is the first that is not
    out yet when the lane takes over (SETTLE_STEP), so nobody who is out moves at that moment. */
export const FIRST_PASSIVE_GROUP = 2;
/** Left to itself every group brings a fact (every PASSIVE_FACT_EVERY-th: it used to be every second). */
export const PASSIVE_FACT_EVERY = 1;
/** Now and then a second group walks by between two that bring facts, and brings none: behind
    every PASSER_EVERY-th group, half a gap after it. It is the group PASSER_AHEAD places on in
    the round (whose own turn is that many gaps away: they are not out twice at once but for a
    step or two at the lane's two ends, and nobody else in it is on the lane then). */
export const PASSER_EVERY = 4;
export const PASSER_AHEAD = 2;
/** Whether a second group walks by behind group `g` (counted on and on), left to itself. */
export function passerBehind(g: number): boolean {
  return g >= FIRST_PASSIVE_GROUP && g % PASSER_EVERY === PASSER_EVERY - 1;
}
/** The step on which that second group sets out. */
export function passerStart(g: number): number {
  return groupStart(g, true) + PASSIVE_GROUP_GAP / 2;
}

/** How many steps the walking has gone with the page scrolled `screens` window heights past
    where the lane came to the middle of the window. It is not held to the story's length: they
    are still walking if the story lets go first. */
export function walkStep(screens: number): number {
  return Math.max(0, Math.floor(screens * STEPS_PER_SCREEN));
}

/** The step on which group `g` sets out (its first walker; the client is group 0). `passive`:
    as the lane has it when left to itself: the same up to FIRST_PASSIVE_GROUP, closer from there. */
export function groupStart(g: number, passive = false): number {
  const n = Math.max(0, g);
  const apart = passive ? Math.min(n, FIRST_PASSIVE_GROUP - 1) : n; // (how many of them set out GROUP_GAP apart)
  return 1 + apart * GROUP_GAP + (n - apart) * PASSIVE_GROUP_GAP + (n >= 1 ? SECOND_WAIT : 0) + (n >= 2 ? THIRD_WAIT : 0);
}

/** The last group to have set out by `step` (counted on and on), or -1 before the client has. */
function lastGroupOut(step: number, passive: boolean): number {
  // (No group sets out sooner than the smaller gap after the one before: a start to count down from.)
  let g = Math.max(0, Math.floor(step / Math.min(GROUP_GAP, PASSIVE_GROUP_GAP)));
  while (g > 0 && groupStart(g, passive) > step) g--;
  return groupStart(g, passive) > step ? -1 : g;
}

/** How far across the window walker `member` of group `group` is after `step` steps: 0 (just off
    the left edge) to 1 (off the right), or null while he is not out. The `groups` come round
    again, one after the last, for as long as the steps go on: round after round the group is
    group `group + groups`, `group + 2 * groups`, ... of the groups counted on and on (which is
    how `groupStart` and the words' edges count them, so a walker and the edge he carries agree
    in every round, the third group's wait included). `size`: how many walk in the group (the
    second group's pace depends on it: secondPace; give it, or every walker is taken to be its last). */
export function walkerAt(step: number, group: number, member: number, groups: number, passive = false, size = member + 1): number | null {
  // The group's last turn to have set out, and the one before it (he may still be crossing).
  const latest = lastGroupOut(step, passive);
  const turn = latest - ((((latest - group) % groups) + groups) % groups);
  for (let g = turn; g >= 0 && g > turn - 2 * groups; g -= groups) {
    const own = walked(step, g, member, size, passive);
    if (own >= 0 && own <= CROSS_STEPS) return own / CROSS_STEPS;
  }
  // Or he is walking by as the second group behind one of the last few to set out (passerBehind).
  if (passive) for (let g = latest; g >= 0 && g > latest - 3; g--) {
    if (!passerBehind(g) || (g + PASSER_AHEAD) % groups !== group) continue;
    const own = step - passerStart(g) - member * MEMBER_GAP;
    if (own >= 0 && own <= CROSS_STEPS) return own / CROSS_STEPS;
  }
  return null;
}

/** How far across the window the last walker of group `group` is after `step` steps, not held
    to 0..1: below 0 he has not come in yet, above 1 he has gone. Here the groups are counted on
    and on (0, 1, 2, ... without coming round), each of `size` walkers. */
export function wiperAt(step: number, group: number, size: number, passive = false): number {
  return walked(step, group, size - 1, size, passive) / CROSS_STEPS;
}

/** What is to be seen of a fact: from the left it is shown up to the walker who is bringing it
    (`to`: how far across the window he is, or null once he has gone and it is all there), and
    from the walker who is wiping it away on (`from`: likewise, or null while nobody is). `toLag`
    and `fromLag` are those walkers' places in their groups. */
export interface FactWipe { to: number | null; toLag: number; from: number | null; fromLag: number }

/** The group that brings the `k`th fact (counted on and on): every group does, in turn; left to
    itself (`passive`), from FIRST_PASSIVE_GROUP on, only every PASSIVE_FACT_EVERY-th. */
export function factBringer(k: number, passive = false): number {
  const last = FIRST_PASSIVE_GROUP - 1;
  return !passive || k <= last ? k : last + (k - last) * PASSIVE_FACT_EVERY;
}
/** The other way: the last fact to have been brought once group `g` is out (the fact its
    bringer is `g`, or the nearest group before it that brings one). */
function lastFactBy(g: number, passive: boolean): number {
  const last = FIRST_PASSIVE_GROUP - 1;
  return !passive || g <= last ? g : last + Math.floor((g - last) / PASSIVE_FACT_EVERY);
}

/** The words after `step` steps, for each of `count` facts: null (not there) or how much of it
    is. A group brings the next fact with it, round and round: its last walker is the edge, the
    new words on his left, the old ones still on his right. `sizes`: how many walk in each group
    of the round (the round's length is a multiple of `count`, so a group always brings the same
    fact; left to itself, `passive`, that is every second group: see factBringer). */
export function factWipes(step: number, sizes: number[], count: number, passive = false): (FactWipe | null)[] {
  const out: (FactWipe | null)[] = Array.from({ length: count }, () => null);
  const size = (g: number) => sizes[g % sizes.length];
  // The last fact that a group already out has brought: counted down from there. (Not from the
  // group's own number: left to itself the facts fall behind the groups, one for every two, and
  // counted down from the group the fact that is up was soon never reached: no words at all.)
  const latest = lastFactBy(lastGroupOut(step, passive), passive);
  for (let k = latest; k >= 0 && k > latest - 2 * count; k--) {
    if (out[k % count]) continue; // (a later group has brought this fact again)
    const g = factBringer(k, passive), after = factBringer(k + 1, passive);
    const own = wiperAt(step, g, size(g), passive), next = wiperAt(step, after, size(after), passive);
    if (own <= 0 || next >= 1) continue;
    out[k % count] = { to: own >= 1 ? null : own, toLag: size(g) - 1, from: next <= 0 ? null : next, fromLag: size(after) - 1 };
  }
  return out;
}

/** How far across the window the client is when the lane takes over (0..1): well past the middle,
    where the words are, so that the first fact is whole behind him. */
export const SETTLE_ACROSS = 0.72;
/** Once the walking has gone this far (the client well over the words: the first fact is there)
    the lane goes on by itself. Only the client and what he brings are the scroll's: the facts
    after his are brought on the lane's own time, each for as long as it takes to read, so
    nobody has to scroll for them. (It used to be the third group, two screens of scroll more.) */
export const SETTLE_STEP = groupStart(0) + Math.round(CROSS_STEPS * SETTLE_ACROSS);
/** And the page is held a little longer, this many steps of scroll (about half a screen),
    with the lane already on its own time, before the story lets go and the page scrolls on: a
    pause on the first fact, long enough to be felt. (It was 16, a quarter of a screen; the owner
    asked for more, twice, then for a quarter less: 40 became 30; then for 15% more: 35; then
    "the delay after runners finish should be like 30% less": 25.) */
export const SETTLE_HOLD_STEPS = 25;
