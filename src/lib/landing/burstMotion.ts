// How the lines of the finale's celebration (components/FinaleAccents) move: trim-path motion,
// as After Effects' "Trim Paths" does it.
//
// A line is one dash pattern on a path a hundred long: a piece from its tail to its front, a gap,
// and a dot. Its motion is three curves over time, all only ever rising, so every part of it only
// ever goes forwards along its path and nothing about its shape or weight changes: the front of
// the piece, its tail, and the gap a dot has opened ahead of the front.
//
// The motion follows Google's logo animation (a recording the owner supplied; measured frame by
// frame on 2026-12-01): the strokes are out at full speed within a few frames, the tail chases the
// front, so a stroke is long while it is quick and short once it slows ("start chases end"), and
// they slow to a stop with no bounce back.

/** From 0 to 1 over `span` ms, at full speed at once and slowing to a stop: an exponential decay
    of speed with time constant `tau` ms, cut off at `span` and scaled to end at exactly 1.
    (expm1, not 1 - exp: with tau far above the span 1 - exp rounds to 0 over 0; expm1 keeps the
    straight line ms/span it tends to.) */
export function snapOut(ms: number, tau: number, span: number): number {
  if (ms <= 0) return 0;
  if (ms >= span) return 1;
  return Math.expm1(-ms / tau) / Math.expm1(-span / tau);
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
  // (A line of no duration is at its end from the start: its one frame is 100%, not 0 / 0.)
  const percent = (ms: number) => (c.duration > 0 ? (ms / c.duration) * 100 : 100);
  const steps = frames.map((f) => `${fixed(percent(f.ms))}% { stroke-dasharray: ${pattern(f)}; stroke-dashoffset: ${offset(f)}; opacity: ${seen(f)}; }`).join(' ');
  return { keyframes: `@keyframes ${name} { ${steps} }`, rest: `stroke-dasharray: ${pattern(last)}; stroke-dashoffset: ${offset(last)}; opacity: ${seen(last)};` };
}
