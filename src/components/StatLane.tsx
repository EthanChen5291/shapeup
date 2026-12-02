'use client';

// The strip under the problem headline: a hand-drawn ground line, as wide as the window, and
// people walking along it from the window's left edge to its right. The first is the client,
// cut and cross (the owner's walking doodle wearing his new cut, his glasses and his hoodie);
// after him come the others, bald doodles wearing real bad haircuts, alone or two or three
// together. In the middle of the lane, behind them, are the words: nothing until the client
// walks over that place, leaving the first cost of a bad cut behind him, and each group that
// walks over it wipes it over with the next (new words to the left of its last walker, the old
// ones still to his right). They walk as the page is scrolled, a step for every so much scrolling
// (`walk`), and stand still when it stops; once the story is over the lane keeps its own time
// (`auto`). The redrawn frames always run on a clock (globals.css; the strips come from
// scripts/landing-doodles.mjs).

import { useEffect, useRef, useState } from 'react';
import { useT } from '@/lib/i18n';
import { AUTO_STEPS_PER_SECOND, CROSS_STEPS, factWipes, walkerAt } from '@/lib/doodleStory';
import { LANDING_RUNNERS, LANE_GROUPS } from '@/data/landingRunners';

/** What the figure says, in turn, each with where it comes from (`note`, kept short).
    - 1.1 billion is an estimate: the share of people who say they have left the salon with a
      hairstyle they did not believe they asked for (67%: Salon Promotions survey, reported by
      HJI, 8 Sep 2023) times a rough count of US haircuts a year (about 4.8 a person, 340 million
      people: 1.64 billion; that count is ours, not the survey's).
    - Six weeks: hair grows about half an inch a month (MedlinePlus, US National Library of
      Medicine), so that is roughly how long a cut taken too short needs.
    - $56: a US salon survey puts the average haircut at $56 ($43 men's, $69 women's;
      youprobablyneedahaircut.com, 2023).
    A fact with no source we could find ("1 in 3 unsatisfied") was taken out, not given one. */
export const FACTS: { figure: string; caption: string; note: string }[] = [
  { figure: '1.1B', caption: 'haircuts a year don’t come out as asked', note: 'Salon Promotions survey, 2023' },
  { figure: '6 week', caption: 'recovery for bad haircuts', note: 'Hair grows ½ in. a month · MedlinePlus' },
  { figure: '$56', caption: 'per avg haircut', note: 'Salon survey, 2023' },
];

// (Set on the element itself as well as named in --strip: see .boil in globals.css.)
const strip = (name: string) => ({ '--strip': `url(/landing_doodles/${name}.webp)`, backgroundImage: `url(/landing_doodles/${name}.webp)` }) as React.CSSProperties;

/** How the figure's words are set (data-text; globals.css): `stack`: the number large, its
    caption under it; `sentence`: one headline sentence with the number in the sent text's blue;
    `card`: the same stack on a white card, like the reply's bubble; `hand`: the caption written
    by hand under the number. */
export type StatText = 'stack' | 'sentence' | 'card' | 'hand';

/** What the ground line is (data-line; globals.css): `drawn`: the plain stroke below; `thin`
    and `thin-black`: the tapered pen line that is used over the lane (ProblemStory's rule; the
    picture from scripts/landing-lane-lines.mjs) laid along the ground in its place, white or
    black. */
export type LaneLine = 'drawn' | 'thin' | 'thin-black';

/** The anger mark over the client's head: four bent strokes about a gap, in two drawings that
    take turns (0.7 s each, in the stylesheet). Traced from the owner's two frames. */
function AngerMark() {
  return (
    <svg className="runner__anger" viewBox="40 60 312 356" aria-hidden>
      <g>
        <path d="M130 100 Q142 150 136 172 Q110 196 80 216" />
        <path d="M215 97 Q228 150 238 180 Q262 200 290 222" />
        <path d="M80 285 Q112 290 126 300 Q134 335 134 375" />
        <path d="M292 300 Q250 302 236 310 Q226 340 228 378" />
      </g>
      <g>
        <path d="M142 115 Q128 152 112 182 Q100 198 86 210" />
        <path d="M220 97 Q224 150 242 190 Q262 212 294 216" />
        <path d="M76 288 Q104 296 120 320 Q138 345 138 376" />
        <path d="M316 300 Q280 304 262 316 Q240 338 240 380" />
      </g>
    </svg>
  );
}

export default function StatLane({ still, walk, auto = false, text = 'stack', line = 'drawn' }: {
  /** Reduced motion: every fact listed, the walkers standing in a row. */
  still: boolean;
  /** How many steps the walking has gone (lib/doodleStory's walkStep): 0 before anyone is out. */
  walk: number;
  /** The story is over: the walking goes on from `walk` by itself, a few steps a second. */
  auto?: boolean;
  text?: StatText;
  line?: LaneLine;
}) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  // Left to itself, the lane counts its own steps on top of the scroll's (only while it is on screen).
  const [own, setOwn] = useState(0);
  useEffect(() => {
    if (!auto || still) return;
    let timer = 0;
    const start = () => { if (!timer) timer = window.setInterval(() => setOwn((n) => n + 1), 1000 / AUTO_STEPS_PER_SECOND); };
    const stop = () => { window.clearInterval(timer); timer = 0; };
    if (typeof IntersectionObserver === 'undefined' || !ref.current) { start(); return stop; }
    const io = new IntersectionObserver(([entry]) => (entry.isIntersecting ? start() : stop()));
    io.observe(ref.current);
    return () => { io.disconnect(); stop(); };
  }, [auto, still]);
  const step = walk + own;
  // Left to itself the groups walk closer together, and only every second one brings a fact
  // (lib/doodleStory's `passive`). Up to the step it takes over on, both ways agree.
  const passive = auto && !still;
  // The words: how much of each fact is there (lib/doodleStory's factWipes): a fact is brought
  // in from the left behind the last walker of its group, and wiped away by the next group's.
  const wipes = factWipes(step, LANE_GROUPS.map((group) => group.length), FACTS.length, passive);

  return (
    <div
      ref={ref}
      className="statlane"
      data-mode={still ? 'still' : 'scroll'}
      data-auto={auto && !still}
      data-text={text}
      data-line={line}
    >
      <div className="statlane__house">
        {FACTS.map((item, k) => {
          const wipe = still ? null : wipes[k];
          const edges = wipe ? { '--to': wipe.to ?? undefined, '--to-lag': wipe.toLag, '--from': wipe.from ?? undefined, '--from-lag': wipe.fromLag } as React.CSSProperties : undefined;
          return (
            <p key={k} className="statlane__fact" data-on={still || wipe !== null} data-to={wipe ? wipe.to !== null : undefined} data-from={wipe ? wipe.from !== null : undefined} style={edges}>
              <span className="statlane__figure type-chonk">
                {t(item.figure)}
              </span>
              <span className="statlane__caption">{t(item.caption)}</span>
              <span className="statlane__note">{t(item.note)}</span>
            </p>
          );
        })}
      </div>
      <div className="statlane__out" aria-hidden>
        {LANE_GROUPS.flatMap((group, g) => group.map((who, member) => {
          const runner = LANDING_RUNNERS[who];
          // How far across he is (--p), and which foot he is on: a step is a lean the other way.
          // (--lag: his place in his group, for a narrow window, where a step is a shorter way.)
          const across = still ? null : walkerAt(step, g, member, LANE_GROUPS.length, passive);
          // (Standing still, each walker is shown once: where he first comes in the round.)
          if (still && LANE_GROUPS.slice(0, g).some((earlier) => earlier.includes(who))) return null;
          return (
            <span key={`${g}-${member}`} className="runner" data-out={across !== null} data-foot={across === null ? 0 : Math.round(across * CROSS_STEPS) % 2} style={{ '--p': across ?? 0, '--lag': member } as React.CSSProperties}>
              <span className="runner__rock">
                <span className="boil" style={{ ...strip(runner.strip), '--boil-delay': `${-(g * 3 + member) * 0.31}s` } as React.CSSProperties} />
                {runner.angry && <AngerMark />}
              </span>
            </span>
          );
        }))}
      </div>
      {/* The ground: one plain stroke drawn by hand, a little off true, and still (it is not
          redrawn like the figures). */}
      <span className="statlane__lines" aria-hidden>
        <svg className="statlane__ground" viewBox="0 0 1500 26" preserveAspectRatio="none"><path d="M7 15 C 90 11, 170 17.5, 262 13.5 S 430 10.5, 548 15 S 700 17, 812 12.5 S 990 10.5, 1090 15 S 1260 17, 1356 12 S 1450 12.5, 1493 14.5" /></svg>
        {/* The pen line in its place (the drawn one stays, unseen: the story measures the lane by it). */}
        {line !== 'drawn' && <span className="statlane__brush" />}
      </span>
    </div>
  );
}
