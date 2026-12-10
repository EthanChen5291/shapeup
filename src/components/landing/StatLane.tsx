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
import { AUTO_STEPS_PER_SECOND, AUTO_STRIDE, CROSS_STEPS, factWipes, walkerAt, wiperAt } from '@/lib/landing/doodleStory';
import { LANDING_RUNNERS, LANE_GROUPS } from '@/data/landingRunners';

/** What the figure says, in turn, each with where it comes from (`note`, kept short).
    - Two in three: 67% of the people asked said they had left the salon with a hairstyle they
      did not believe they asked for (Salon Promotions' survey of 1,000 people in the UK, reported
      by HJI, 8 Sep 2023). The sign says that and no more. (It used to say 1.1B haircuts a year:
      that share times our own rough count of US haircuts, which the survey does not support;
      and no count of people could be 1.1 billion. The owner chose the survey's own figure.)
    - Six weeks: hair grows about half an inch a month (MedlinePlus, US National Library of
      Medicine: medlineplus.gov/hairproblems.html, last updated 15 Nov 2024), so that is roughly
      how long a cut taken too short needs. The note names the source and its year only (the
      owner's word: the growth rate is not spelled out on the page).
    - $56: a US salon survey puts the average haircut at $56 ($43 men's, $69 women's;
      youprobablyneedahaircut.com, 2023).
    A fact with no source we could find ("1 in 3 unsatisfied") was taken out, not given one. */
export const FACTS: { figure: string; caption: string; note: string }[] = [
  { figure: '2/3', caption: 'people leave with a cut they didn’t ask for', note: 'Salon Promotions survey, UK, 2023' },
  { figure: '6 week', caption: 'recovery for bad haircuts', note: 'MedlinePlus, 2024' },
  { figure: '$56', caption: 'per avg haircut', note: 'Salon survey, 2023' },
];

// (Set on the element itself as well as named in --strip: see .boil in globals.css.)
const strip = (name: string) => ({ '--strip': `url(/landing_doodles/${name}.webp)`, backgroundImage: `url(/landing_doodles/${name}.webp)` }) as React.CSSProperties;

/** How the figure's words are set (data-text; globals.css). On a sign (SIGNS: every fact on the
    same kind of sign, its source under it; the blank plates are pictures, made by
    scripts/landing-signs.mjs): `plate`, the one shipped (the owner's pick), a green safety plate,
    the number in its left cell; `poster`, a grainy print poster, the number in black over a band
    of green ink; `road`, a red road sign seen from below, the number over its bar. Or on the
    sky: `stack`: the number large, its caption under it; `sentence`: one headline sentence with the number in the sent text's blue;
    `card`: the same stack on a white card, like the reply's bubble; `hand`: the caption written
    by hand under the number. */
export type StatText = 'plate' | 'poster' | 'road' | 'stack' | 'sentence' | 'card' | 'hand';
export const SIGNS: StatText[] = ['plate', 'poster', 'road'];

/** How much room words take, in letters: a narrow one (a 1, a point, a space) counts a little
    over half. The stylesheet sizes a sign's number by it, so a longer one is set smaller. */
export const lettersOf = (words: string) => +[...words].reduce((sum, letter) => sum + (/[1.,:;'’ ]/.test(letter) ? 0.55 : 1), 0).toFixed(2);
/** A caption is short (`s`), middling (`m`) or long (`l`): a sign sets a longer one smaller. */
export const captionSize = (words: string) => (words.length <= 16 ? 's' : words.length <= 28 ? 'm' : 'l');

/** What the ground line is (data-line; globals.css): `drawn`: the plain stroke below; `thin`
    and `thin-black`: the tapered pen line that is used over the lane (ProblemStory's rule; the
    picture from scripts/landing-lane-lines.mjs) laid along the ground in its place, white or
    black. */
export type LaneLine = 'drawn' | 'thin' | 'thin-black';

/** The first fact comes in over the bare sky, behind the client on his first walk across: for
    that walk, and this much of a crossing after he has gone off the right edge, it is marked
    (data-fresh) and told how far across he is (--lead, on past 1), so that the stylesheet can
    bring it in some other way than by a cut at his middle (its entrances: mist and the rest;
    an edge that trails him has to finish after he has left). */
export const ENTER_TAIL = 0.6;

/** The anger mark over every walker's head, as over the client's first: four bent strokes about a gap, in two drawings that
    take turns (0.7 s each, in the stylesheet). Traced from the owner's two frames. */
function AngerMark({ color }: { color?: string }) {
  return (
    <svg className="runner__anger" viewBox="40 60 312 356" aria-hidden style={color ? ({ '--anger': color } as React.CSSProperties) : undefined}>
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

export default function StatLane({ still, walk, auto = false, pace, text = 'plate', line = 'drawn' }: {
  /** Reduced motion: every fact listed, the walkers standing in a row. */
  still: boolean;
  /** How many steps the walking has gone (lib/doodleStory's walkStep): 0 before anyone is out. */
  walk: number;
  /** The story is over: the walking goes on from `walk` by itself, a few steps a second. */
  auto?: boolean;
  /** The pace the scroll had the client walking at as the lane took over, in steps a second
      (ProblemStory's handoverPace): he keeps it until he is off the lane, so that he does not
      change speed where the scroll lets go of him; then the lane is on its own pace. Not given,
      it is on its own pace from the start. */
  pace?: number;
  text?: StatText;
  line?: LaneLine;
}) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  // Left to itself, the lane counts its own steps on top of the scroll's (only while it is on screen).
  // They are counted by the clock, not by ticks: a tick the page was too busy for (it is, just as
  // the lane takes over, while the page is still being scrolled and the story read on every scroll)
  // is made up on the next, so they walk at one pace, not slowly at first and then at full speed.
  const [own, setOwn] = useState(0);
  const ownRef = useRef(0);
  const paceRef = useRef(pace);
  paceRef.current = pace;
  const walkRef = useRef(walk);
  walkRef.current = walk;
  useEffect(() => {
    if (!auto || still) return;
    const stepMs = 1000 / AUTO_STEPS_PER_SECOND;
    // (How many of its own steps the lane takes before the client, who is on it as it takes over, has gone: counted once.)
    let his: number | null = null;
    const clientSteps = () => {
      if (his === null) { his = 0; while (his < CROSS_STEPS * 2 && walkerAt(walkRef.current + his, 0, 0, LANE_GROUPS.length, true, LANE_GROUPS[0].length) !== null) his++; }
      return his;
    };
    let timer = 0;
    const stop = () => { window.clearInterval(timer); timer = 0; };
    const start = () => {
      if (timer) return;
      // (While the client is still on the lane, at the pace the scroll had him at; after him, the lane's own.)
      const handed = paceRef.current !== undefined && ownRef.current < clientSteps();
      const ms = handed ? 1000 / paceRef.current! : stepMs;
      // (Back on screen it goes on from the steps it had: the clock is counted from as long ago as they took.)
      const from = Date.now() - ownRef.current * ms;
      // (A step a tick, or as many as the clock says have gone if that is more.)
      timer = window.setInterval(() => {
        ownRef.current = Math.max(ownRef.current + 1, Math.floor((Date.now() - from) / ms));
        setOwn(ownRef.current);
        if (handed && ownRef.current >= clientSteps()) { stop(); start(); } // he has gone: on at the lane's own pace
      }, ms);
    };
    // (When it stops being left to itself, scrolled back before the story let go, its own steps go
    // with it: the scroll has them again from where it has them.)
    const end = () => { stop(); ownRef.current = 0; setOwn(0); };
    if (typeof IntersectionObserver === 'undefined' || !ref.current) { start(); return end; }
    const io = new IntersectionObserver(([entry]) => (entry.isIntersecting ? start() : stop()));
    io.observe(ref.current);
    return () => { io.disconnect(); end(); };
  }, [auto, still]);
  const step = walk + own;
  // Left to itself the groups walk closer together, and only every second one brings a fact
  // (lib/doodleStory's `passive`). Up to the step it takes over on, both ways agree.
  const passive = auto && !still;
  // The words: how much of each fact is there (lib/doodleStory's factWipes): a fact is brought
  // in from the left behind the last walker of its group, and wiped away by the next group's.
  const wipes = factWipes(step, LANE_GROUPS.map((group) => group.length), FACTS.length, passive);
  // How far across the client is on his first walk (the groups counted on and on: group 0 is that walk only).
  const lead = still ? null : wiperAt(step, 0, LANE_GROUPS[0].length, passive);
  const fresh = lead !== null && lead > 0 && lead < 1 + ENTER_TAIL;

  return (
    <div
      ref={ref}
      className="statlane"
      data-mode={still ? 'still' : 'scroll'}
      data-auto={auto && !still}
      data-text={text}
      data-sign={SIGNS.includes(text) ? text : undefined}
      data-line={line}
    >
      <div className="statlane__house">
        {FACTS.map((item, k) => {
          const wipe = still ? null : wipes[k];
          const edges = wipe ? { '--to': wipe.to ?? undefined, '--to-lag': wipe.toLag, '--from': wipe.from ?? undefined, '--from-lag': wipe.fromLag, '--lead': k === 0 && fresh ? lead : undefined } as React.CSSProperties : undefined;
          return (
            <p key={k} className="statlane__fact" data-fresh={k === 0 && fresh && wipe !== null ? true : undefined} data-on={still || wipe !== null} data-to={wipe ? wipe.to !== null : undefined} data-from={wipe ? wipe.from !== null : undefined} style={edges}>
              {/* (The sign: in a sign look this is the plate, and the number and its caption are written
                  on it, sized by how long they are: --letters, all of the number; --head, its first word.) */}
              <span className="statlane__sign">
                <span className="statlane__figure type-chonk" style={{ '--letters': lettersOf(t(item.figure)), '--head': lettersOf(t(item.figure).split(' ')[0]) } as React.CSSProperties}>
                  {t(item.figure)}
                </span>
                <span className="statlane__caption" data-size={captionSize(t(item.caption))}>{t(item.caption)}</span>
              </span>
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
          const across = still ? null : walkerAt(step, g, member, LANE_GROUPS.length, passive, group.length);
          // (Standing still, each walker is shown once: where he first comes in the round.)
          if (still && LANE_GROUPS.slice(0, g).some((earlier) => earlier.includes(who))) return null;
          return (
            <span key={`${g}-${member}`} className="runner" data-client={runner.client || undefined} data-out={across !== null} data-foot={across === null ? 0 : Math.floor(Math.round(across * CROSS_STEPS) / (passive ? AUTO_STRIDE : 1)) % 2} style={{ '--p': across ?? 0, '--lag': member } as React.CSSProperties}>
              <span className="runner__rock">
                <span className="boil" style={{ ...strip(runner.strip), '--boil-delay': `${-(g * 3 + member) * 0.31}s` } as React.CSSProperties} />
                <AngerMark color={runner.anger} />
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
