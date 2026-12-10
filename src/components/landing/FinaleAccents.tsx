'use client';

// The finale's celebration, drawn on the closing line's last word ("success."): an orbit that
// leads into a pop, after Google's logo animation. Four comets leave the full stop, swing round
// it (long while they are quick, short pills where they hang at the far side) and dive back into
// it together; as they land the dot pops, coloured strokes bursting out of it on curves and
// coming to rest as short pills round it, with a few dots thrown further. The comets turn
// clockwise, as the pop's strokes then curve, so the pop reads as the same spin let go.
// (Chosen by Ethan on 2026-12-02 from a lab of a dozen concepts; the lab and the others are gone.)
//
// Everything is flat: lines of one weight and colour with round ends, and dots. A line only ever
// travels forwards along its path, and only how much of the path it covers changes, never its
// shape or weight (lib/burstMotion: trimKeyframes).
//
// It is centred on the full stop, in units of 0.16 of the font size (.reel-accent in globals.css),
// so it sits with the words whatever their size or language.

import { snapOut, trimKeyframes, type Curves } from '@/lib/landing/burstMotion';

export type AccentLine = {
  d: string;
  colour: string;
  /** Line weight, in the burst's units. */
  width: number;
  /** When it starts, ms after the finale is in. */
  at: number;
  curves: Curves;
};

const PINK = '#ff7ea8';
const BLUE = '#7fb1ff';
const MAGENTA = '#f06af2';
const COLOURS = [PINK, BLUE, MAGENTA];
/** When the orbit sets out, ms after the finale is sent; the pop's times count from it too. It
    was 600, when the finale's bubble had finished coming in; 0.5 s earlier, so the celebration
    starts as it comes in (Ethan, 2026-12-02). */
export const START = 100;

const r2 = (n: number) => Math.round(n * 100) / 100;
/** A smooth path through points (Catmull-Rom, as cubic Béziers). */
export function smooth(points: [number, number][]): string {
  let d = `M${r2(points[0][0])} ${r2(points[0][1])}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i], p1 = points[i], p2 = points[i + 1], p3 = points[i + 2] ?? points[i + 1];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${r2(c1[0])} ${r2(c1[1])} ${r2(c2[0])} ${r2(c2[1])} ${r2(p2[0])} ${r2(p2[1])}`;
  }
  return d;
}
/** A spiral arc round (cx, cy): from radius r0 at angle a0 to r1 at a1 (degrees, clockwise on screen). */
export function spiral(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number, steps = 10): string {
  const points: [number, number][] = [];
  for (let k = 0; k <= steps; k++) {
    const u = k / steps;
    const a = ((a0 + (a1 - a0) * u) * Math.PI) / 180;
    const r = r0 + (r1 - r0) * u;
    points.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return smooth(points);
}

/** Out at full speed, the tail chasing the front, coming to rest as the piece from `tail` to `front` (a hundredth of the path). */
function snap(tail: number, front: number, span: number, quick: number): Curves {
  return {
    duration: span,
    front: (ms) => front * snapOut(ms, quick, span),
    tail: (ms) => tail * snapOut(ms - quick * 0.5, quick * 1.8, span - quick * 0.5),
    gap: () => 0,
  };
}
/** A dot thrown along its path (nothing but the dot, flying out and slowing down). It comes to
    rest just short of the path's end (99 of 100): at the very end its pattern's dot would fall
    off the path, and Safari, which draws no cap on a dash of no length, would drop the dot the
    moment it landed. */
export const DOT_REST = 99;
function thrown(span = 560): Curves {
  return { duration: span, front: (ms) => DOT_REST * snapOut(ms, 90, span), tail: (ms) => DOT_REST * snapOut(ms, 90, span), gap: () => 0, dot: true };
}

/** How long the orbit's lap takes, from leaving the full stop to diving back into it (ms): 540, a
    swing 40% quicker than the first 760 (Ethan, 2026-12-02). */
export const LAP = 540;
/** How far each comet's tail runs behind its front (ms): its piece is about this long in time. */
export const LAP_LAG = 65;
/** Fast, slow, fast: out of the dot at speed, hanging at the far side of the loop, and back in at
    speed (0 to 1 over the lap; its speed is 1 + 0.7 cos, so it never stops). */
const lap = (u: number) => { const v = Math.min(1, Math.max(0, u)); return v + (0.7 * Math.sin(2 * Math.PI * v)) / (2 * Math.PI); };
/** A comet's loop round the full stop: out of it, round by `sweep` degrees from `start`, and back
    into it, standing `reach` off it at the far side (a petal: its distance from the dot rises and
    falls along it). */
function petal(start: number, sweep: number, reach: number): string {
  const points: [number, number][] = [];
  for (let k = 0; k <= 18; k++) {
    const u = k / 18;
    const a = ((start + sweep * u) * Math.PI) / 180;
    const r = 0.5 + reach * Math.sin(Math.PI * u) ** 0.8;
    points.push([r * Math.cos(a), r * Math.sin(a)]);
  }
  return smooth(points);
}

/** The orbit: four comets that leave the full stop and dive back in together, each swallowed by
    the dot as it arrives (its tail catches its front). */
export const ORBIT: AccentLine[] = [0, 90, 180, 270].map((start, i) => ({
  d: petal(start - 40, 290, 5.6 + (i % 2) * 1.1),
  colour: [PINK, BLUE, MAGENTA, BLUE][i],
  width: 1.7,
  at: START,
  curves: { duration: LAP + LAP_LAG, front: (ms) => 100 * lap(ms / LAP), tail: (ms) => 100 * lap((ms - LAP_LAG) / LAP), gap: () => 0 },
}));
/** The pop, going off as the comets reach the dot (a beat before their pieces are all gone, so the
    two overlap and nothing pauses): strokes bursting out on curves to rest as short pills, and dots thrown further. */
export const POP: AccentLine[] = [
  ...[-112, -74, -38, -2, 34, 70, 106].map((angle, i) => ({
    d: spiral(0, 0, 2.2, 9 + (i % 3) * 1.6, angle, angle + 30),
    colour: COLOURS[i % 3],
    width: 1.9,
    at: START + LAP - 20 + (i % 3) * 22,
    curves: snap(80, 94, 620, 60),
  })),
  ...[-92, -18, 52, 88].map((angle, i) => ({
    d: spiral(0, 0, 2.4, 14 + i, angle, angle + 22, 6),
    colour: COLOURS[(i + 1) % 3],
    width: 1.4,
    at: START + LAP - 20 + 40,
    curves: thrown(),
  })),
];
export const FINALE_LINES: AccentLine[] = [...ORBIT, ...POP];

/** The CSS for the burst: each line's keyframes and resting pattern, started by the stage's [data-sent]. */
export function finaleCss(): string {
  const parts: string[] = [];
  FINALE_LINES.forEach((line, i) => {
    const trim = trimKeyframes(`reel-orbit-pop-${i}`, line.curves);
    parts.push(trim.keyframes);
    parts.push(`.reel-stage[data-sent] .reel-accent .acc-l${i} { ${trim.rest} }`);
    parts.push(`.reel-stage[data-sent] .reel-accent .acc-l${i} { animation: reel-orbit-pop-${i} ${line.curves.duration}ms linear ${line.at}ms backwards; }`);
  });
  parts.push('@media (prefers-reduced-motion: reduce) { .reel-stage[data-sent] .reel-accent * { animation: none !important; } }');
  return parts.join('\n');
}

/** The burst, drawn on the last word: put it inside that word's own box (position: relative), and
    its styles (FinaleStyle) anywhere outside the line, so they are not part of its text. */
export function FinaleBurst() {
  return (
    <svg className="reel-accent" viewBox="0 0 10 10" aria-hidden="true">
      {FINALE_LINES.map((line, i) => (
        <path key={i} className={`acc-l${i} reel-accent__line`} d={line.d} pathLength={100} stroke={line.colour} strokeWidth={line.width} />
      ))}
    </svg>
  );
}

/** The burst's styles (finaleCss), to go beside the line it is drawn on. */
export function FinaleStyle() {
  return <style>{finaleCss()}</style>;
}
