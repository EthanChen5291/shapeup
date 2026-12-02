'use client';

// The finale's celebration, other than the streamers round the white strokes (ReelBurst): each
// concept here is drawn on the closing line's last word ("success."), so it sits with the words
// whatever their size. Concepts are compared in the dev-only lab (/lab/burst); the page shows
// the streamers unless the lab's pick says otherwise (in development only).
//
// Everything is flat: lines of one weight and colour with round ends, dots, and four-point stars.
// A line only ever travels forwards along its path, and only how much of the path it covers
// changes, never its shape or weight (lib/burstMotion: trimKeyframes); its piece is long while it
// is quick and short as it slows, as the strokes in Google's logo animation are.
//
// Two ways of placing a concept on the word: `end`, centred on the full stop, in units of a tenth
// of the font size (so a unit is the same size across and down); `word`, stretched over the
// word's box (300 by 100), for what goes round or under the whole word.

import { drawOut, snapOut, trimKeyframes, type Curves } from '@/lib/burstMotion';

export type AccentLine = {
  d: string;
  colour: string;
  /** Line weight, in the concept's units. */
  width: number;
  /** When it starts, ms after the finale is in. */
  at: number;
  curves: Curves;
};
export type AccentStar = { x: number; y: number; size: number; colour: string; at: number; turn?: number };
export type Concept = {
  id: string;
  label: string;
  note: string;
  place: 'end' | 'word';
  /** Drawn behind the words, not over them. */
  behind?: boolean;
  lines: AccentLine[];
  stars?: AccentStar[];
};

const PINK = '#ff7ea8';
const BLUE = '#7fb1ff';
const MAGENTA = '#f06af2';
const COLOURS = [PINK, BLUE, MAGENTA];
/** The finale is in this long after it is sent (the bubble's own move); everything starts from there. */
const START = 600;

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
/** A spiral arc round (cx, cy): from radius r0 at angle a0 to r1 at a1 (degrees, clockwise on screen), with an optional wobble in its radius. */
export function spiral(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number, steps = 10, wobble = 0): string {
  const points: [number, number][] = [];
  for (let k = 0; k <= steps; k++) {
    const u = k / steps;
    const a = ((a0 + (a1 - a0) * u) * Math.PI) / 180;
    const r = r0 + (r1 - r0) * u + wobble * Math.sin(u * Math.PI * 3);
    points.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return smooth(points);
}

/** Out at full speed, the tail chasing the front, coming to rest as the piece from `tail` to `front` (a hundredth of the path), with a dot `gap` ahead if any. */
function snap(tail: number, front: number, gap = 0, span = 640, quick = 70): Curves {
  return {
    duration: span,
    front: (ms) => front * snapOut(ms, quick, span),
    tail: (ms) => tail * snapOut(ms - quick * 0.5, quick * 1.8, span - quick * 0.5),
    gap: (ms) => gap * snapOut(ms - span * 0.3, 120, span * 0.7),
  };
}
/** Drawn like a hand with a marker: speeding up, slowing to a stop, the whole line staying. */
function draw(span: number, gap = 0): Curves {
  return { duration: span, front: (ms) => (100 - gap) * drawOut(ms, span), tail: () => 0, gap: (ms) => gap * snapOut(ms - span * 0.7, 90, span * 0.3) };
}
/** A dot thrown along its path (nothing but the dot, flying out and slowing down). */
function thrown(span = 560): Curves {
  return { duration: span, front: (ms) => 100 * snapOut(ms, 90, span), tail: (ms) => 100 * snapOut(ms, 90, span), gap: () => 0, dot: true };
}

/** The four-point star (a sparkle), one unit across, centred on 0 0. */
const STAR = 'M0 -0.5C0.06 -0.14 0.14 -0.06 0.5 0C0.14 0.06 0.06 0.14 0 0.5C-0.06 0.14 -0.14 0.06 -0.5 0C-0.14 -0.06 -0.06 -0.14 0 -0.5Z';

/** The concepts, in the order the lab shows them. (The streamers, ReelBurst, are listed by the lab itself, first.) */
export const CONCEPTS: Concept[] = [
  {
    // Google's logo animation, in our colours: strokes burst out of the full stop on curving paths,
    // long while they are quick, and come to rest as short pills round it, with a few dots thrown further.
    id: 'pop',
    label: 'Pop from the full stop',
    note: 'Like the Google logo: strokes burst from the dot on curves, long while quick, and settle as short pills.',
    place: 'end',
    lines: [
      ...[-112, -74, -38, -2, 34, 70, 106].map((angle, i) => ({
        d: spiral(0, 0, 2.2, 9 + (i % 3) * 1.6, angle, angle + 30),
        colour: COLOURS[i % 3],
        width: 1.9,
        at: START + (i % 3) * 22,
        curves: snap(80, 94, 0, 620, 60),
      })),
      ...[-92, -18, 52, 88].map((angle, i) => ({
        d: spiral(0, 0, 2.4, 14 + i, angle, angle + 22, 6),
        colour: COLOURS[(i + 1) % 3],
        width: 1.4,
        at: START + 40,
        curves: thrown(),
      })),
    ],
  },
  {
    // The dot sets off a few comets that swing round it and come to rest as a ring of pills.
    id: 'orbit',
    label: 'Orbit the full stop',
    note: 'Four comets swing round the dot, long while quick, and settle as a ring of short pills.',
    place: 'end',
    lines: [-78, -26, 26, 78].map((end, i) => ({
      d: spiral(0, 0, 1.4, 6.4 + (i % 2) * 0.8, end - 250, end, 16),
      colour: [PINK, BLUE, MAGENTA, BLUE][i],
      width: 1.6,
      at: START + i * 30,
      curves: snap(88, 97, 0, 900, 110),
    })),
  },
  {
    // A marker swash under the word that loops once and flicks up past the full stop, its dot
    // flying on, then three short marks spark off the end.
    id: 'swash',
    label: 'Swash underline',
    note: 'A marker swash under the word with one loop, flicking up past the dot; three marks spark off the end.',
    place: 'word',
    lines: [
      { d: 'M-4 104C40 112 120 116 190 108C222 104 238 92 232 80C226 70 206 74 210 90C214 106 250 110 282 96C298 89 308 80 318 68', colour: MAGENTA, width: 8.5, at: START, curves: draw(620, 6) },
      ...[[-60, 10], [-20, 12], [20, 10]].map(([angle, far], i) => ({
        d: `M${r2(328 + Math.cos((angle * Math.PI) / 180) * 12)} ${r2(52 + Math.sin((angle * Math.PI) / 180) * 12 * 3)}L${r2(328 + Math.cos((angle * Math.PI) / 180) * (12 + far * 3))} ${r2(52 + Math.sin((angle * Math.PI) / 180) * (12 + far * 3) * 3)}`,
        colour: [PINK, BLUE, PINK][i],
        width: 7,
        at: START + 560 + i * 50,
        curves: snap(46, 100, 0, 420, 50),
      })),
    ],
  },
  {
    // Circling the word with a marker, as you would on paper: a little over once round, by hand.
    id: 'circle',
    label: 'Circled by hand',
    note: 'The word circled with a marker, a little over once round, then two quick marks beside it.',
    place: 'word',
    lines: [
      { d: spiral(150, 56, 1, 1, 200, 200 + 400, 24, 0).replace(/(-?\d+\.?\d*) (-?\d+\.?\d*)/g, (_, x, y) => `${r2(150 + (Number(x) - 150) * 168)} ${r2(56 + (Number(y) - 56) * 64)}`), colour: PINK, width: 6.5, at: START, curves: draw(760) },
      ...[[-40, 0], [-12, 1]].map(([angle], i) => ({
        d: `M${r2(318 + i * 10)} ${r2(8 + i * 22)}L${r2(318 + i * 10 + Math.cos((angle * Math.PI) / 180) * 26)} ${r2(8 + i * 22 + Math.sin((angle * Math.PI) / 180) * 26 * 3)}`,
        colour: PINK,
        width: 6.5,
        at: START + 720 + i * 70,
        curves: snap(0, 100, 0, 300, 50),
      })),
    ],
  },
  {
    // Small flat fireworks round the end of the line, one after another, each spoke a stroke that
    // shoots out and leaves a short dash at its end.
    id: 'fireworks',
    label: 'Fireworks',
    note: 'Three small bursts pop one after another round the end of the line, each leaving a ring of short dashes.',
    place: 'end',
    lines: [
      { x: 14, y: -16, r: 6.5, n: 8, colour: BLUE, at: 0 },
      { x: 6, y: 9, r: 5, n: 7, colour: PINK, at: 170 },
      { x: 25, y: 1, r: 4, n: 6, colour: MAGENTA, at: 320 },
    ].flatMap((burst) => Array.from({ length: burst.n }, (_, k) => {
      const a = ((k / burst.n) * 360 + burst.at / 10) * (Math.PI / 180);
      return {
        d: `M${r2(burst.x + Math.cos(a) * burst.r * 0.25)} ${r2(burst.y + Math.sin(a) * burst.r * 0.25)}L${r2(burst.x + Math.cos(a) * burst.r)} ${r2(burst.y + Math.sin(a) * burst.r)}`,
        colour: burst.colour,
        width: 1.1,
        at: START + burst.at,
        curves: snap(72, 100, 0, 420, 45),
      };
    })),
  },
  {
    // A party popper's ribbons: curling streamers shot out of the full stop, each ending in a
    // coil, and a handful of dots thrown with them.
    id: 'ribbons',
    label: 'Curling ribbons',
    note: 'Ribbons shoot out of the dot and curl up at their ends, with a few dots thrown along.',
    place: 'end',
    lines: [
      ...[
        { a: -48, len: 11, colour: PINK, curl: 1 },
        { a: 2, len: 14, colour: BLUE, curl: -1 },
        { a: 52, len: 10, colour: MAGENTA, curl: 1 },
      ].map(({ a, len, colour, curl }, i) => {
        // A ribbon: out of the full stop in a gentle arc, then rolled up at its end like a pig's
        // tail (a loose spiral of a little under one and a half turns, tightening as it goes).
        const rad = (a * Math.PI) / 180;
        const dir: [number, number] = [Math.cos(rad), Math.sin(rad)];
        const side: [number, number] = [-dir[1] * curl, dir[0] * curl];
        const pts: [number, number][] = [];
        for (let k = 0; k <= 6; k++) { const t = (k / 6) * len; const bend = Math.sin((k / 6) * Math.PI) * 1.2; pts.push([dir[0] * (2.2 + t) + side[0] * bend, dir[1] * (2.2 + t) + side[1] * bend]); }
        const end = pts[pts.length - 1];
        const centre: [number, number] = [end[0] + side[0] * 2.4, end[1] + side[1] * 2.4];
        const from = Math.atan2(end[1] - centre[1], end[0] - centre[0]);
        for (let k = 1; k <= 16; k++) {
          const u = k / 16;
          const ang = from - curl * u * 2.6 * Math.PI;
          const rr = 2.4 * (1 - 0.55 * u);
          pts.push([centre[0] + Math.cos(ang) * rr, centre[1] + Math.sin(ang) * rr]);
        }
        return { d: smooth(pts), colour, width: 1.25, at: START + i * 40, curves: snap(18, 96, 0, 820, 90) };
      }),
      ...[-95, -40, 10, 62, 85].map((angle, i) => ({
        d: spiral(0, 0, 2.5, 12 + (i % 2) * 4, angle, angle + 18, 5),
        colour: COLOURS[i % 3],
        width: 1.3,
        at: START + 30 + i * 25,
        curves: thrown(620),
      })),
    ],
  },
  {
    // Three bold parallel strokes beside the word, longest last, drawn one after another: the
    // hand-drawn "whoosh" mark (a LottieFiles doodle accent, 2026-12-02 research).
    id: 'trio',
    label: 'Swish trio',
    note: 'Three bold parallel strokes beside the word, drawn one after another, the last the longest.',
    place: 'end',
    lines: [[0, 5.5], [3.3, 7], [6.6, 9]].map(([shift, len], i) => ({
      d: `M${r2(4 + shift * 0.5)} ${r2(-13 + shift)}L${r2(4 + shift * 0.5 + len * 0.82)} ${r2(-13 + shift - len * 0.57)}`,
      colour: [PINK, BLUE, MAGENTA][i],
      width: 1.9,
      at: START + i * 110,
      curves: draw(300),
    })),
  },
  {
    // Duolingo's course-complete moment, small: a curtain of tall flat pills in our colours sweeps
    // up behind the words and clears, and two sparkles are left by the full stop.
    id: 'streaks',
    label: 'Streak curtain',
    note: 'Like Duolingo\'s course complete: tall pills sweep up behind the words and clear, leaving two sparkles.',
    place: 'end',
    behind: true,
    stars: [
      { x: 6, y: -9, size: 5.5, colour: MAGENTA, at: START + 520 },
      { x: 12.5, y: -3.5, size: 3, colour: BLUE, at: START + 600 },
    ],
    lines: [
      [-36, 3.2, PINK], [-30.5, 1.6, BLUE], [-26, 4.2, '#ffffff'], [-20, 2.2, MAGENTA], [-15, 3.6, BLUE],
      [-9.5, 1.8, PINK], [-5, 4.4, '#ffffff'], [0.5, 2.4, MAGENTA], [5.5, 3, PINK], [10, 1.6, BLUE],
    ].map(([x, w, colour], i) => {
      const top = -34 - ((i * 7) % 11);
      return {
        d: `M${x} 16L${x} ${top}`,
        colour: colour as string,
        width: w as number,
        at: START + ((i * 5) % 7) * 18,
        curves: { duration: 620, front: (ms: number) => 100 * snapOut(ms, 110, 520), tail: (ms: number) => 100 * snapOut(ms - 150, 120, 470), gap: () => 0 },
      };
    }),
  },
  {
    // Sparkles: four-point stars that pop up beside the full stop, the biggest with a ring of
    // short strokes shooting out from it.
    id: 'sparkle',
    label: 'Sparkles',
    note: 'Three four-point stars pop up beside the dot, the biggest flashing a ring of short strokes.',
    place: 'end',
    stars: [
      { x: 11, y: -12, size: 8.5, colour: MAGENTA, at: START, turn: 0 },
      { x: 21, y: -3, size: 4.6, colour: BLUE, at: START + 90, turn: 0 },
      { x: 5, y: -21, size: 3.4, colour: PINK, at: START + 170, turn: 0 },
    ],
    lines: Array.from({ length: 8 }, (_, k) => {
      const a = ((k / 8) * 360 + 22.5) * (Math.PI / 180);
      return {
        d: `M${r2(11 + Math.cos(a) * 5.4)} ${r2(-12 + Math.sin(a) * 5.4)}L${r2(11 + Math.cos(a) * 9.5)} ${r2(-12 + Math.sin(a) * 9.5)}`,
        colour: k % 2 ? PINK : BLUE,
        width: 0.9,
        at: START + 120,
        curves: snap(100, 100, 0, 380, 40),
      };
    }),
  },
];

/** The CSS for a concept: each line's keyframes and resting pattern, and its stars' pop. Scoped to its own [data-accent]. */
export function conceptCss(concept: Concept): string {
  const scope = `.reel-accent[data-accent="${concept.id}"]`;
  const parts: string[] = [];
  concept.lines.forEach((line, i) => {
    const trim = trimKeyframes(`acc-${concept.id}-${i}`, line.curves);
    parts.push(trim.keyframes);
    parts.push(`.reel-stage[data-sent] ${scope} .acc-l${i} { ${trim.rest} }`);
    parts.push(`.reel-stage[data-sent] ${scope} .acc-l${i} { animation: acc-${concept.id}-${i} ${line.curves.duration}ms linear ${line.at}ms backwards; }`);
  });
  (concept.stars ?? []).forEach((star, i) => {
    parts.push(`.reel-stage[data-sent] ${scope} .acc-s${i} { opacity: 1; scale: 1; transition: scale 460ms cubic-bezier(0.34, 1.56, 0.64, 1) ${star.at}ms, opacity 80ms linear ${star.at}ms; }`);
  });
  parts.push(`@media (prefers-reduced-motion: reduce) { .reel-stage[data-sent] ${scope} * { animation: none !important; transition: none !important; } }`);
  return parts.join('\n');
}

/** A concept drawn on the last word: put it inside that word's own box (position: relative), and
    its styles (ConceptStyle) anywhere outside the line, so they are not part of its text. */
export function WordAccent({ concept }: { concept: Concept }) {
  const end = concept.place === 'end';
  return (
    <svg
      className="reel-accent"
      data-accent={concept.id}
      data-place={concept.place}
      data-behind={concept.behind ? '' : undefined}
      viewBox={end ? '0 0 10 10' : '0 0 300 100'}
      preserveAspectRatio={end ? undefined : 'none'}
      aria-hidden="true"
    >
      {(concept.stars ?? []).map((star, i) => (
        <path key={`s${i}`} className={`acc-s${i} reel-accent__star`} d={STAR} fill={star.colour} transform={`translate(${star.x} ${star.y}) scale(${star.size})`} />
      ))}
      {concept.lines.map((line, i) => (
        <path
          key={i}
          className={`acc-l${i} reel-accent__line`}
          d={line.d}
          pathLength={100}
          stroke={line.colour}
          strokeWidth={line.width}
        />
      ))}
    </svg>
  );
}

/** A concept's styles (conceptCss), to go beside the line it is drawn on. */
export function ConceptStyle({ concept }: { concept: Concept }) {
  return <style>{conceptCss(concept)}</style>;
}

