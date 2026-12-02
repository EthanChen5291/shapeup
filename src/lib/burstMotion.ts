// How the finale's streamers come in (components/HowItWorksReel: ReelBurst), for the motions
// other than the first one ("current", which lives in globals.css as reel-wave-in).
//
// A streamer is one dash pattern on a path a hundred long: a piece from its tail to its front, a
// gap, and a dot. Each motion here is three curves over time, all only ever rising, so every part
// of the streamer only ever goes forwards along its path and nothing about its shape or weight
// changes: the front of the piece, its tail, and the gap the dot has opened ahead of the front.
//
// These motions follow Google's logo animation (a recording the owner supplied; measured frame by
// frame on 2026-12-01): the strokes are out at full speed within a few frames, the tail chases the
// front, so a stroke is long while it is quick and short once it slows ("start chases end" in
// After Effects' trim paths), and they slow to a stop with no bounce back.

export type BurstMotion = 'current' | 'snap' | 'snap-short' | 'two-beat';

export const BURST_MOTIONS: { id: BurstMotion; label: string; note: string }[] = [
  { id: 'current', label: 'Current', note: 'Grows out from nothing over a second and settles long.' },
  { id: 'snap', label: 'Snap', note: 'Out at full speed at once, long while quick, settles long.' },
  { id: 'snap-short', label: 'Snap, settles short', note: 'As Snap, but each settles as a short piece, like the Google strokes.' },
  { id: 'two-beat', label: 'Two beats', note: 'A burst, a slow drift, then a second whip into place.' },
];

/** Where a streamer comes to rest, along its path of a hundred: the tail and front of its piece, and the dot. */
export const REST = { long: { tail: 22, front: 80, dot: 88 }, short: { tail: 54, front: 80, dot: 88 } } as const;

/** From 0 to 1 over `span` ms, at full speed at once and slowing to a stop: an exponential decay
    of speed with time constant `tau` ms, cut off at `span` and scaled to end at exactly 1. */
export function snapOut(ms: number, tau: number, span: number): number {
  if (ms <= 0) return 0;
  if (ms >= span) return 1;
  return (1 - Math.exp(-ms / tau)) / (1 - Math.exp(-span / tau));
}

/** A line's trim over time: where its piece's front and tail are, and how far its dot has gone on
    ahead of the front, in path units (a hundredth of the path) against ms. All only ever rising. */
export type Curves = {
  duration: number;
  front: (ms: number) => number;
  tail: (ms: number) => number;
  gap: (ms: number) => number;
  /** A line that is nothing but a dot (its piece of no length is drawn, as a dot). Otherwise a piece of no length is not drawn at all. */
  dot?: boolean;
};

/** Eased in and out (a hand drawing a stroke: speeding up, then slowing to a stop), 0 to 1 over `span` ms. */
export function drawOut(ms: number, span: number): number {
  const u = Math.min(1, Math.max(0, ms / span));
  return u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
}

/** The three curves of each motion, in path units (a hundredth of the path) against ms. */
function curves(motion: Exclude<BurstMotion, 'current'>): Curves {
  const rest = motion === 'snap-short' ? REST.short : REST.long;
  const opened = rest.dot - rest.front;
  if (motion === 'two-beat') {
    // Two pushes: the first takes it 60% of the way, it drifts, and the second takes it home.
    const second = 360;
    const push = (ms: number, lag: number, tau: number) => 0.6 * snapOut(ms - lag, tau, 520) + 0.4 * snapOut(ms - second - lag, tau, 640 - lag);
    return {
      duration: 1000,
      front: (ms) => rest.front * push(ms, 0, 70),
      tail: (ms) => rest.tail * push(ms, 70, 110),
      gap: (ms) => opened * snapOut(ms - 520, 110, 480),
    };
  }
  return {
    duration: 760,
    front: (ms) => rest.front * snapOut(ms, 90, 760),
    tail: (ms) => rest.tail * snapOut(ms - 60, 150, 700),
    gap: (ms) => opened * snapOut(ms - 180, 150, 580),
  };
}

/** The moments sampled for a motion's keyframes (ms): close together while it is quick. */
function moments(duration: number): number[] {
  const out = [0];
  for (let k = 1; k <= 28; k++) out.push(Math.round(duration * (k / 28) ** 2.2));
  return [...new Set(out)];
}

const fixed = (n: number) => Number(n.toFixed(2));

/** A line's dash pattern at each sampled moment: [moment ms, tail, front, dot]. */
export function trimFrames(c: Curves): { ms: number; tail: number; front: number; dot: number }[] {
  return moments(c.duration).map((ms) => {
    const front = c.front(ms);
    const tail = Math.min(front, c.tail(ms));
    return { ms, tail, front, dot: front + c.gap(ms) };
  });
}

/** The dash pattern at each sampled moment of one of the streamer motions. Exposed for tests. */
export function burstFrames(motion: Exclude<BurstMotion, 'current'>): { ms: number; tail: number; front: number; dot: number }[] {
  return trimFrames(curves(motion));
}

// (A dash pattern: the piece, the gap, the dot (round caps make a dot of no length), and nothing after.)
const pattern = (f: { tail: number; front: number; dot: number }) => `${fixed(f.front - f.tail)} ${fixed(f.dot - f.front)} 0.01 300`;
/** Keyframes that run a line (a path a hundred long) through `c`, and the pattern it rests on.
    `creep` is how far along its path it goes on creeping with the stage's --out once it rests. */
export function trimKeyframes(name: string, c: Curves, creep = 0): { keyframes: string; rest: string } {
  const frames = trimFrames(c);
  const offset = (f: { tail: number }) => (creep ? `calc(${fixed(-f.tail)}px - var(--out, 0) * ${creep}px)` : `${fixed(-f.tail)}px`);
  const last = frames[frames.length - 1];
  // (Round caps draw a dash of no length as a dot: hidden while there is nothing out yet, and once
  // a line has gone (its tail caught up with its front), unless the line is meant to be a dot.)
  const seen = (f: { tail: number; front: number; dot: number }) => (f.front < 0.05 ? 0 : c.dot || f.dot - f.tail > 0.05 ? 1 : 0);
  const steps = frames.map((f) => `${fixed((f.ms / c.duration) * 100)}% { stroke-dasharray: ${pattern(f)}; stroke-dashoffset: ${offset(f)}; opacity: ${seen(f)}; }`).join(' ');
  return { keyframes: `@keyframes ${name} { ${steps} }`, rest: `stroke-dasharray: ${pattern(last)}; stroke-dashoffset: ${offset(last)}; opacity: ${seen(last)};` };
}

export function burstDuration(motion: Exclude<BurstMotion, 'current'>): number {
  return curves(motion).duration;
}

/** The CSS for a motion: its keyframes, its resting dash pattern, and the white strokes' snap.
    Scoped to the burst's own [data-motion]; the stage's [data-sent] starts it, as for the first motion. */
export function burstMotionCss(motion: Exclude<BurstMotion, 'current'>): string {
  const duration = burstDuration(motion);
  const name = `reel-wave-${motion}`;
  const trim = trimKeyframes(name, curves(motion), 10);
  const scope = `.reel-rays[data-motion="${motion}"]`;
  return [
    trim.keyframes,
    `${scope} .reel-wave path, ${scope} .reel-under path { ${trim.rest} }`,
    // Launched close together (Google's strokes leave the dot on the same frame; a stagger of a few tens of ms keeps them apart).
    `.reel-stage[data-sent] ${scope} .reel-wave path, .reel-stage[data-sent] ${scope} .reel-under path { animation: ${name} ${duration}ms linear calc(700ms + var(--wait) * 0.35) backwards; }`,
    // The white strokes snap out too: Material's emphasized decelerate, over a quarter of a second.
    `.reel-stage[data-sent] ${scope} .reel-ray path { animation: reel-ray-in 260ms cubic-bezier(0.05, 0.7, 0.1, 1) calc(520ms + var(--wait) * 0.4) backwards; }`,
    `@media (prefers-reduced-motion: reduce) { .reel-stage[data-sent] ${scope} .reel-wave path, .reel-stage[data-sent] ${scope} .reel-under path, .reel-stage[data-sent] ${scope} .reel-ray path { animation: none; } }`,
  ].join('\n');
}
