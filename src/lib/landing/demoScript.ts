// The script for the landing's product demo (components/HowItWorksReel): one position along a
// "rack" of haircut requests decides everything on the stage. The visitor's scroll moves that
// position (on a phone a steady clock does), so nothing in the demo runs on time of its own: the
// box rising, each request being typed, the head turning and the cut changing all follow it,
// forwards and back.
//
// The head is a turntable geared to the scroll: once it is up to pace, the same stretch of
// scrolling always turns it the same amount, so it moves exactly as the hand does, with no
// stretch where scrolling does nothing and none where a little scrolling whips it round. The cuts
// change along the way, at "stops" laid out closer and closer together: the first at the back of
// the head, the second as it comes round to the front, and each one after a little sooner than
// the one before. So a steady scroll changes cuts faster and faster while the head keeps one
// pace, but gently: the early cuts each get a good stretch of scrolling and only the last few go
// by in a rush. All of it is pure functions, so it can be tested without a page.
//
// That is one of three ways the head can move (ReelMotion), kept to compare. In the other two the
// head faces forward and holds each cut still to be looked at, the cuts come at an even spacing
// for the first third of the rack and only then quicken, and what differs is the change itself:
// in `spin` the head whips once round and the new cut is on when it comes back to the front; in
// `sway` it only rocks a little from side to side and the new cut wipes on where it stands.
//
// The fourth, `steady`, is the one the page uses. There the head is not moved by the scroll at
// all: it turns by a clock, at one even pace, from the moment the box is up, so there is nothing
// for a fast scroll to skip or whip round. The scroll only chooses the cut, which changes on the
// turning head where it stands: a first stretch with his own hair (time for a whole turn), a few
// cuts a good pull of the wheel apart, then closer and closer together.

/** Screens of scrolling in which the box comes up to its corner, before the first request. */
export const RACK_INTRO = 0.2;
/** Screens of scrolling to one turn of the head, once it is up to pace. At an ordinary scroll
    that is about the pace the clips were made to play at. */
export const TURN_SCREENS = 0.85;
/** Screens of scrolling after the last cut has come on, in which the head comes round to face
    forward and settles, before the page moves on. */
export const RACK_OUTRO = 0.4;

/** The head turns half a turn before the first cut comes on (so at the back, where it turns
    fastest) and about SECOND_GAP of a turn before the second. Each cut after that comes a little
    sooner: its gap is GAP_DECAY of the one before. A gentle decay, so that the quickening builds
    over the whole rack and the cuts can be taken in one by one until near the end. */
const FIRST_GAP = 0.5;
const SECOND_GAP = 0.47;
const GAP_DECAY = 0.88;
/** The turn left after the last cut comes on, to bring the head round to the front. */
const LAST_TURN = 0.14;

const total = (values: number[]) => values.reduce((sum, v) => sum + v, 0);

/**
 * How much of a turn the head makes during each request, up to the moment its cut comes on. Half
 * a turn for the first, then less and less. The ones after the first are trimmed so that
 * everything, with LAST_TURN after the last, adds up to a whole number of turns (four for
 * sixteen requests) and the last cut comes to rest facing forward.
 */
export function rackTurns(count: number): number[] {
  const turns = Array.from({ length: count }, (_, k) => (k === 0 ? FIRST_GAP : SECOND_GAP * GAP_DECAY ** (k - 1)));
  const rest = total(turns.slice(1));
  if (rest > 0) {
    const scale = (Math.round(FIRST_GAP + rest + LAST_TURN) - FIRST_GAP - LAST_TURN) / rest;
    for (let k = 1; k < count; k++) turns[k] *= scale;
  }
  return turns;
}

/** How the head moves and the cuts change. `spin`: it faces forward, holding each cut, and whips
    once round to change it. `sway`: it rocks slightly and the cut wipes on in place. `turntable`:
    it turns at one pace throughout and the cuts change along the way. `steady`: it turns by a
    clock, not by the scroll, and the scroll only changes the cut. */
export type ReelMotion = 'steady' | 'spin' | 'sway' | 'turntable';

/** Everything about a rack of `count` requests that does not depend on where the scroll is. */
interface Rack {
  turns: number[];
  /** Screens into the section at which each cut comes on (the middle of its wipe). */
  stops: number[];
  /** How far round the head is at each of those, in turns. */
  swaps: number[];
  /** Half the turn each cut takes to wipe on. */
  halves: number[];
  /** Turns made by the end, a whole number. */
  whole: number;
}
const racks = new Map<number, Rack>();
function rackOf(count: number): Rack {
  let rack = racks.get(count);
  if (!rack) {
    const turns = rackTurns(count);
    const swaps: number[] = [];
    turns.forEach((v, k) => swaps.push((swaps[k - 1] ?? 0) + v));
    // Up to the first cut the head is gathering pace (see turnAt), which takes twice the scrolling.
    const stops = swaps.map((at) => TURN_SCREENS * (at + (turns[0] ?? 0)));
    const whole = Math.round((swaps[count - 1] ?? 0) + LAST_TURN);
    // A wipe never runs into the one before or after it: only two cuts are ever drawn.
    const halves = turns.map((before, k) => Math.min(WIPE_SPAN / 2, 0.3 * Math.min(before, turns[k + 1] ?? whole - swaps[k])));
    racks.set(count, rack = { turns, stops, swaps, halves, whole });
  }
  return rack;
}

/** The held motions (spin, sway). The cuts come HELD_GAP screens apart for the first third of the
    rack, a good pull of the wheel each, so every one can be looked at; after that each gap is
    HELD_DECAY of the one before, down to HELD_MIN. */
const HELD_GAP = 0.36;
const HELD_DECAY = 0.9;
const HELD_MIN = 0.12;
/** A spin takes this many screens of scrolling at most (half before its stop, half after), and
    never more than four fifths of the gap it sits in, so the head is always back at the front,
    still, between two cuts. A sway's wipe is shorter. */
const SPIN_HALF = 0.15;
const SWAY_HALF = 0.05;
/** Between changes the head rocks this much of a turn either way, once every SWAY_SCREENS. */
const SWAY = { spin: 0.012, sway: 0.045 };
const SWAY_SCREENS = 0.62;
/** The held motions end on a finale: once the last cut is on, the stage clears over FINALE_IN
    screens to present it, and stays that way for the rest of HELD_OUTRO. */
const HELD_OUTRO = 1.1;
const FINALE_IN = 0.3;

/** The steady motion. Seconds to one turn of the head (the clips in /public/landing_reel are made
    to play at this), and to one turn once the last cut is being presented. */
export const STEADY_TURN = 2.4;
export const STEADY_FINALE_TURN = 6;
/** Its cuts: the first comes STEADY_FIRST screens after the box is up, the next STEADY_EVEN each
    STEADY_GAP after the one before, and from there each gap is STEADY_DECAY of the last, down to
    STEADY_MIN. */
const STEADY_FIRST = 1.2;
const STEADY_GAP = 0.5;
const STEADY_EVEN = 4;
const STEADY_DECAY = 0.86;
const STEADY_MIN = 0.1;
/** A request is typed over this share of its stretch, and the send button is down from
    STEADY_PRESS of it until its cut comes on. */
const STEADY_TYPED = 0.6;
const STEADY_PRESS = 0.84;
/** Screens after the last cut comes on before the stage starts to clear for the finale. */
const STEADY_SETTLE = 0.15;

const steadies = new Map<number, number[]>();
function steadyOf(count: number): number[] {
  let stops = steadies.get(count);
  if (!stops) {
    stops = [];
    for (let k = 0; k < count; k++) {
      const gap = k === 0 ? STEADY_FIRST : k <= STEADY_EVEN ? STEADY_GAP : Math.max(STEADY_MIN, STEADY_GAP * STEADY_DECAY ** (k - STEADY_EVEN));
      stops.push((stops[k - 1] ?? RACK_INTRO) + gap);
    }
    steadies.set(count, stops);
  }
  return stops;
}

/** Screens of scrolling after the last cut comes on. */
export function rackOutro(motion: ReelMotion = 'turntable'): number {
  return motion === 'turntable' ? RACK_OUTRO : HELD_OUTRO;
}

interface Held {
  stops: number[];
  /** Half the scrolling each cut's change takes, in screens. */
  halves: number[];
}
const helds = new Map<string, Held>();
function heldOf(count: number, motion: 'spin' | 'sway'): Held {
  const key = `${motion}/${count}`;
  let held = helds.get(key);
  if (!held) {
    const steady = Math.round(count / 3);
    const gaps = Array.from({ length: count }, (_, k) => (k < steady ? HELD_GAP : Math.max(HELD_MIN, HELD_GAP * HELD_DECAY ** (k - steady + 1))));
    const stops: number[] = [];
    gaps.forEach((gap, k) => stops.push((stops[k - 1] ?? RACK_INTRO) + gap));
    const most = motion === 'spin' ? SPIN_HALF : SWAY_HALF;
    const halves = gaps.map((gap, k) => Math.min(most, 0.4 * Math.min(gap, gaps[k + 1] ?? 2 * RACK_OUTRO)));
    helds.set(key, held = { stops, halves });
  }
  return held;
}

/** How far down the section (in screens) each request's cut comes on, and is named on the rack. */
export function rackStops(count: number, motion: ReelMotion = 'turntable'): number[] {
  return [...(motion === 'steady' ? steadyOf(count) : (motion === 'turntable' ? rackOf(count) : heldOf(count, motion)).stops)];
}

/** How many screens of scrolling the whole rack takes. */
export function rackLength(count: number, motion: ReelMotion = 'turntable'): number {
  return (rackStops(count, motion)[count - 1] ?? RACK_INTRO) + rackOutro(motion);
}

/**
 * The place on the rack with the page scrolled `y` screens into the section: -1 to 0 while the
 * box comes up, then k + u for request k (0-based) with u its share done, and from `count` to
 * `count + 1` through the outro.
 */
export function rackPlace(stops: number[], y: number, outro = RACK_OUTRO): number {
  if (y <= 0) return -1;
  if (y < RACK_INTRO) return -1 + y / RACK_INTRO;
  let from = RACK_INTRO;
  for (let k = 0; k < stops.length; k++) {
    if (y < stops[k]) return k + (y - from) / (stops[k] - from);
    from = stops[k];
  }
  return stops.length + Math.min(1, (y - from) / outro);
}

/** The other way round from rackPlace: how many screens into the section a place on the rack is. */
export function rackY(stops: number[], place: number, outro = RACK_OUTRO): number {
  if (place <= -1) return 0;
  if (place < 0) return (place + 1) * RACK_INTRO;
  const k = Math.floor(place), u = place - k;
  if (k >= stops.length) return (stops[stops.length - 1] ?? RACK_INTRO) + Math.min(1, place - stops.length) * outro;
  const from = k === 0 ? RACK_INTRO : stops[k - 1];
  return from + u * (stops[k] - from);
}

/**
 * How far round the head is, in turns, `y` screens into the section. It starts facing forward and
 * gathers pace gently up to the first cut (so the first request is typed with the head near the
 * front), then holds one pace, a turn every TURN_SCREENS, to the last cut, and from there eases
 * round to the front. The pace never jumps: each part takes over at the speed the last one left.
 */
function turnAt(rack: Rack, y: number): number {
  const count = rack.stops.length;
  if (y <= 0 || count === 0) return 0;
  const first = rack.stops[0], last = rack.stops[count - 1];
  if (y < first) return rack.turns[0] * (y / first) ** 2;
  if (y <= last) return rack.turns[0] + (y - first) / TURN_SCREENS;
  const left = rack.whole - rack.swaps[count - 1];
  const v = Math.min(1, (y - last) / RACK_OUTRO);
  return rack.swaps[count - 1] + left * (1 - (1 - v) ** Math.max(1, RACK_OUTRO / (TURN_SCREENS * left)));
}

/** A request is typed over the first part of its share of the rack, and then stays in the box,
    whole, until its cut comes on. The first request is typed over about half of its share; each
    later one is finished sooner (down to TYPED_SOONEST), so even when the requests are flying by
    each is there to be read for most of its share. */
const TYPED_BY = 0.54;
const TYPED_SOONEST = 0.15;
/** The send button goes down just before the cut starts to wipe on, for this much of a turn (and
    never more than a fifth of the request's own turn). */
const PRESS_TURN = 0.05;
/** A cut wipes on over this much of a turn at most, centred on its stop. */
const WIPE_SPAN = 0.14;

/** Slow, fast, slow: at its quickest half way. */
const ease = (t: number) => t * t * t * (t * (6 * t - 15) + 10);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** What is on the stage at a place on the rack. */
export interface RackFrame {
  /** How far the box has come up to its corner, 0 to 1 (eased). */
  rise: number;
  /** The request in the box (0-based), or -1 when there is none (before the first, after the last). */
  take: number;
  /** The share of that request typed so far, 0 to 1. */
  typed: number;
  /** The send button is down. */
  pressing: boolean;
  /** How far round the head is, in turns since the start (always 0 for `steady`, whose head
      turns by the clock). */
  turn: number;
  /** The cut on top: 0 is his own hair, k the kth request's. */
  top: number;
  /** How far that cut has wiped on over the one beneath, 0 to 1. */
  wipe: number;
  /** Cuts named on the rack so far. */
  named: number;
  /** How far the stage has cleared to present the last cut, 0 to 1 (always 0 on the turntable). */
  finale: number;
  /** With the finale in, how far through what is left of the section the scroll is, 0 to 1. */
  after: number;
}

/** `after` for a finale that starts `settled` screens in, in a section whose rack ends at `last`. */
const afterFinale = (y: number, settled: number, last: number) => clamp01((y - settled - FINALE_IN) / (last + HELD_OUTRO - settled - FINALE_IN));

/** The stage for the held motions: the head at the front between changes, each change centred on
    its stop. */
function heldFrame(place: number, count: number, motion: 'spin' | 'sway'): RackFrame {
  const held = heldOf(count, motion);
  if (place < 0) {
    return { rise: ease(clamp01((place + 1) / 0.85)), take: -1, typed: 0, pressing: false, turn: 0, top: 0, wipe: 1, named: 0, finale: 0, after: 0 };
  }
  const y = rackY(held.stops, place, HELD_OUTRO);
  const named = Math.min(count, Math.floor(place));
  const take = named < count ? named : -1;
  // How far cut k's change has got, 0 to 1: a spin gathers and sheds its speed, a wipe runs even.
  const through = (k: number) => {
    const even = clamp01((y - (held.stops[k] - held.halves[k])) / (2 * held.halves[k]));
    return motion === 'spin' ? ease(even) : even;
  };
  // A spinning head changes cuts round the back, where it turns fastest.
  const wiped = (k: number) => (motion === 'spin' ? clamp01((through(k) - (0.5 - WIPE_SPAN / 2)) / WIPE_SPAN) : through(k));
  // The last cut is on (its change done) this far into the outro; the finale starts there, and
  // the rocking has died away by then, so the cut is presented facing forward.
  const last = held.stops[count - 1] ?? RACK_INTRO;
  const settled = last + (held.halves[count - 1] ?? 0) + 0.06;
  const rock = SWAY[motion] * Math.sin((2 * Math.PI * (y - RACK_INTRO)) / SWAY_SCREENS) * clamp01((settled - y) / 0.2);
  const spun = motion === 'spin' ? Math.max(0, named - 1) + (named > 0 ? through(named - 1) : 0) + (take >= 0 ? through(take) : 0) : 0;
  const coming = take >= 0 ? wiped(take) : 0;
  const from = named === 0 ? RACK_INTRO : held.stops[named - 1];
  const starts = take >= 0 ? held.stops[take] - held.halves[take] : 0;
  // Typed, then left whole to be read, then sent as the change begins.
  const typedBy = take >= 0 ? Math.max(0.2, Math.min(0.5, (starts - from) / (held.stops[take] - from) - 0.16)) : 1;
  return {
    rise: 1,
    take,
    typed: take >= 0 ? clamp01((place - named) / typedBy) : 0,
    pressing: take >= 0 && y >= starts - 0.03 && y < starts + 0.35 * held.halves[take],
    turn: spun + rock,
    top: coming > 0 ? named + 1 : named,
    wipe: coming > 0 ? coming : named > 0 ? wiped(named - 1) : 1,
    named,
    finale: ease(clamp01((y - settled) / FINALE_IN)),
    after: afterFinale(y, settled, last),
  };
}

/** The stage for the steady motion. The scroll decides the request, how much of it is typed and
    the cut that is on; the head's turn is not its business. A cut is on, whole, from its stop. */
function steadyFrame(place: number, count: number): RackFrame {
  if (place < 0) {
    return { rise: ease(clamp01((place + 1) / 0.85)), take: -1, typed: 0, pressing: false, turn: 0, top: 0, wipe: 1, named: 0, finale: 0, after: 0 };
  }
  const stops = steadyOf(count);
  const named = Math.min(count, Math.floor(place));
  const take = named < count ? named : -1;
  const share = place - named;
  const last = stops[count - 1] ?? RACK_INTRO;
  const settled = last + STEADY_SETTLE;
  const y = rackY(stops, place, HELD_OUTRO);
  return {
    rise: 1,
    take,
    typed: take >= 0 ? clamp01(share / STEADY_TYPED) : 0,
    pressing: take >= 0 && share >= STEADY_PRESS,
    turn: 0,
    top: named,
    wipe: 1,
    named,
    finale: ease(clamp01((y - settled) / FINALE_IN)),
    after: afterFinale(y, settled, last),
  };
}

/** The clips were filmed turning unevenly: quickly round the back of the head and in slow motion
    past the face, where the head keeps a steady slow pace and never stops (speed
    1 + CLIP_SLOW·sin^CLIP_ROUND over the clip's time: level at the face, five times as fast at the
    back), and the half of the turn that faces the visitor is taken at CLIP_FRONT of that speed
    (eased back to the whole of it between a quarter and three eighths of a turn from the face).
    scripts/landing-step-clips.mjs has the same curve: change both together.
    CLIP_ANGLES is how far round the head is, 0 to 1, at evenly spaced moments of a clip. */
const CLIP_SLOW = 4;
const CLIP_ROUND = 4;
const CLIP_FRONT = 0.85;
const CLIP_ANGLES = (() => {
  const steps = 2880;
  const turned = [0];
  for (let k = 1; k <= steps; k++) turned.push(turned[k - 1] + 1 + CLIP_SLOW * Math.sin((Math.PI * (k - 0.5)) / steps) ** CLIP_ROUND);
  const gear = (angle: number) => {
    const u = Math.min(1, Math.max(0, (Math.min(angle, 1 - angle) - 0.25) / 0.125));
    return CLIP_FRONT + (1 - CLIP_FRONT) * u * u * (3 - 2 * u);
  };
  const time = [0];
  for (let k = 1; k <= steps; k++) time.push(time[k - 1] + 1 / gear((turned[k - 1] + turned[k]) / 2 / turned[steps]));
  const moments = 720;
  const angles = [0];
  for (let i = 1, k = 0; i < moments; i++) {
    const at = (time[steps] * i) / moments;
    while (time[k + 1] <= at) k++;
    angles.push((turned[k] + (turned[k + 1] - turned[k]) * ((at - time[k]) / (time[k + 1] - time[k]))) / turned[steps]);
  }
  angles.push(1);
  return angles;
})();

/** How far round the head is, 0 to 1, at the moment `time` (0 to 1) of one of those clips. */
export function clipAngleAt(time: number): number {
  const at = Math.min(1, Math.max(0, time)) * (CLIP_ANGLES.length - 1);
  const k = Math.min(CLIP_ANGLES.length - 2, Math.floor(at));
  return CLIP_ANGLES[k] + (CLIP_ANGLES[k + 1] - CLIP_ANGLES[k]) * (at - k);
}

/** The other way round from clipAngleAt: the moment in a clip, 0 to 1, at which the head has
    turned `angle` of a turn (whole turns carry over). Playing through these moments at an even
    pace turns the head at an even pace. */
export function clipTimeAt(angle: number): number {
  const whole = Math.floor(angle);
  const part = angle - whole;
  let low = 0, high = CLIP_ANGLES.length - 1;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (CLIP_ANGLES[mid] <= part) low = mid; else high = mid;
  }
  const span = CLIP_ANGLES[high] - CLIP_ANGLES[low];
  return whole + (low + (span > 0 ? (part - CLIP_ANGLES[low]) / span : 0)) / (CLIP_ANGLES.length - 1);
}

export function rackFrame(place: number, count: number, motion: ReelMotion = 'turntable'): RackFrame {
  if (motion === 'steady') return steadyFrame(place, count);
  if (motion !== 'turntable') return heldFrame(place, count, motion);
  const rack = rackOf(count);
  const turn = turnAt(rack, rackY(rack.stops, place));
  if (place < 0) {
    return { rise: ease(clamp01((place + 1) / 0.85)), take: -1, typed: 0, pressing: false, turn, top: 0, wipe: 1, named: 0, finale: 0, after: 0 };
  }
  // A request runs from the last cut coming on to its own: by then it is typed and sent.
  const named = Math.min(count, Math.floor(place));
  const take = named < count ? named : -1;
  const begun = (k: number) => clamp01((turn - rack.swaps[k] + rack.halves[k]) / (2 * rack.halves[k]));
  // Its own cut may have started to wipe on; if not, the one before may still be finishing.
  const coming = take >= 0 ? begun(take) : 0;
  const pressFor = take >= 0 ? Math.min(PRESS_TURN, 0.2 * rack.turns[take]) : 0;
  const wipeFrom = take >= 0 ? rack.swaps[take] - rack.halves[take] : 0;
  return {
    rise: 1,
    take,
    typed: take >= 0 ? clamp01((place - named) / Math.max(TYPED_SOONEST, TYPED_BY - 0.035 * take)) : 0,
    pressing: take >= 0 && turn >= wipeFrom - pressFor && turn < wipeFrom,
    turn,
    top: coming > 0 ? named + 1 : named,
    wipe: coming > 0 ? coming : named > 0 ? begun(named - 1) : 1,
    named,
    finale: 0,
    after: 0,
  };
}

/** Where the stage is shown to be (screens into the section), and how fast that is moving
    (screens per second). */
export interface Pace { at: number; speed: number }

/** How far behind a steady scroll the stage runs (s). Short enough that the stage is where the
    hand is; long enough that the separate ticks of a mouse wheel run together into one movement. */
const LAG = 0.08;

/**
 * Where to show the stage next, `dt` seconds on. It closes on where the scroll has got to like a
 * damped spring (it gathers speed and sheds it, never jumping and never overshooting), and that
 * is all: nothing holds it back, so however fast the page is scrolled the stage keeps up.
 */
export function follow(pace: Pace, target: number, dt: number): Pace {
  if (dt <= 0) return pace;
  if (Math.abs(target - pace.at) < 0.0001 && Math.abs(pace.speed) < 0.001) return { at: target, speed: 0 };
  // A critically damped spring, stepped exactly enough for any frame time.
  const omega = 2 / LAG, x = omega * dt;
  const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const away = pace.at - target;
  const push = (pace.speed + omega * away) * dt;
  const at = target + (away + push) * decay;
  // Stepping past the target ends the move there: it stops dead, no swing back.
  if ((target - pace.at) * (at - target) > 0) return { at: target, speed: 0 };
  return { at, speed: (pace.speed - omega * push) * decay };
}

/** On a phone a clock scrolls the rack: this many screens a second, a pause at the end (s), and
    round again. */
const AUTO_SPEED = 0.36;
const AUTO_HOLD = 2.4;
/** (The held motions end on their finale, which wants longer to be looked at.) */
const AUTO_FINALE_HOLD = 6;

/** Where the phone's clock has "scrolled" to, `t` seconds after it started (it loops). */
export function autoScroll(t: number, count: number, motion: ReelMotion = 'turntable'): number {
  const end = rackLength(count, motion);
  const lap = end / AUTO_SPEED + (motion === 'turntable' ? AUTO_HOLD : AUTO_FINALE_HOLD);
  const at = ((t % lap) + lap) % lap;
  return Math.min(end, at * AUTO_SPEED);
}
