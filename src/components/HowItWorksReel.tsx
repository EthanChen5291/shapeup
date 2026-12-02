'use client';

// "How it works" on the landing page, shown as the product in use. His head sits on an off-white
// canvas; a small prompt box rises to the canvas's top corner and sticks over it; haircut requests
// are typed into it and sent, each cut coming round on his head as it turns, its name added to
// the rack beside him.
//
// One position along the rack (lib/demoScript) decides what is asked for and which cut is on, and
// on a wide screen that position is the visitor's scroll: the section pins, the requests are
// typed and sent as the page is scrolled, and the cuts change, the later ones closer and closer
// together, so a steady scroll changes cuts faster and faster. Scrolling back undoes it. On a
// phone, where pinning is unkind, a clock scrolls the rack instead and it loops. With motion
// reduced it shows the end of the rack and nothing moves.
//
// The head itself turns by a clock, not by the scroll (the `steady` motion): from the moment the
// box is up it goes round at one even pace, as playing video, so it is as smooth as the screen
// however the page is scrolled. Each cut is a clip of the same even turn (/public/landing_reel);
// the clips near the one on show play along with it, kept at the same angle, so changing the cut
// is only changing which clip is seen, and the head never stops or jumps. At the end the last cut
// is presented: the same turn, slowed.
//
// (The lab's older motions move the head by the scroll instead. They use the landing's uneven
// clips, never played: the stage shows whichever frame the position calls for.)

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useIsMobile } from '@/hooks/useMediaQuery';
import { autoScroll, clipTimeAt, follow, rackFrame, rackLength, rackOutro, rackPlace, rackStops, rackY, STEADY_FINALE_TURN, STEADY_TURN, type ReelMotion } from '@/lib/demoScript';
import { BURST_MOTIONS, burstMotionCss, type BurstMotion } from '@/lib/burstMotion';
import { CONCEPTS, ConceptStyle, WordAccent } from '@/components/FinaleAccents';
import { useT } from '@/lib/i18n';

/** The cuts tried, in order: the request typed for each, the clip of him wearing it, and the
    short name it goes on the rack under. Plain ones first, the boldest last. */
export const REEL_LOOKS = [
  // Ordered so that neighbours look nothing alike: length, curl and colour change every time.
  { clip: 'face1k', label: 'Side part', message: 'Give me a clean side part' },
  { clip: 'face1l', label: 'Twists', message: 'Two-strand twists' },
  { clip: 'face1d', label: 'Silver', message: 'Silver slicked back hair' },
  { clip: 'face1f', label: 'Long curls', message: 'Shoulder length curls' },
  { clip: 'face1b', label: 'Platinum', message: 'Messy platinum blonde' },
  { clip: 'face1j', label: 'Wolf cut', message: 'Ash blonde wolf cut' },
  { clip: 'face1g', label: 'Man bun', message: 'Tied up man bun' },
  { clip: 'face1c', label: 'Curly mop', message: 'Curly mop on top' },
  { clip: 'face1v', label: 'Long straight', message: 'Long and straight' },
  { clip: 'face1q', label: 'Bro flow', message: 'Swept back bro flow' },
  { clip: 'face1i', label: 'Afro', message: 'Big jet black afro' },
  { clip: 'face1s', label: 'Wavy fringe', message: 'Light brown wavy fringe' },
  { clip: 'face1h', label: 'Locs', message: 'Locs past my shoulders' },
  { clip: 'face1t', label: 'Side fringe', message: 'Side-swept fringe' },
  { clip: 'face1m', label: 'Surfer waves', message: 'Sun-bleached surfer waves' },
  { clip: 'face1n', label: 'Perm', message: 'Jet black loose perm' },
  { clip: 'face1x', label: 'Half-up bun', message: 'Half up in a bun' },
  { clip: 'face1u', label: 'Curtains', message: 'Tucked back curtains' },
  { clip: 'face1o', label: 'Shag', message: 'Shaggy layers' },
  { clip: 'face1w', label: 'Long layers', message: 'Light brown long layers' },
  { clip: 'face1p', label: 'Ash fringe', message: 'Ash grey messy fringe' },
  { clip: 'face1a', label: 'Straight part', message: 'Straight middle part' },
  { clip: 'face1y', label: 'Buzz cut', message: 'Buzz it all off' },
  // The last one is the one the demo ends on and presents: a cut that sits well on him. (Its
  // steady clip is the long one, STEADY_FINALE_TURN seconds a turn, so the slow turn is smooth.)
  { clip: 'face1r', label: 'Curly middle part', message: 'Actually, a curly middle part' },
];
/** The clips, his own hair first. The steady motion plays the even turns in /landing_reel; the
    others pick frames out of the uneven ones in /landing_face1, where every clip's still is. */
export const CLIP_NAMES = ['face1', ...REEL_LOOKS.map((look) => look.clip)];
const clipOf = (name: string, motion: ReelMotion) => `${motion === 'steady' ? '/landing_reel' : '/landing_face1'}/${name}.mp4`;
export const stillOf = (name: string) => `/landing_face1/${name}.jpg`;
/** The finale's burst: white brush strokes beside the line, each drawn along +x from its inner
    end (`at`, turned `turn` degrees), `far` being how far it drifts outward by the section's end
    and `wait` the beat before it comes in. Units are the stage's (a hundredth of its width). */
const RAYS = [
  { at: '30.6 14.4', turn: 13, far: 2.4, wait: 0, d: 'M0 -0.35Q3 -0.75 6.4 -1Q7.3 -0.9 7.4 0Q7.3 0.85 6.5 0.9Q3 0.55 0.1 0.4Q-0.3 0.05 0 -0.35Z' },
  { at: '26 24', turn: 39, far: 3.2, wait: 90, d: 'M0 -0.5Q0.5 -0.9 1.2 -0.7Q4.5 -0.2 7.8 -1Q8.7 -0.8 8.7 0.1Q8.6 1 7.6 1.1Q3.6 0.9 0.2 0.5Q-0.3 0.1 0 -0.5Z' },
  { at: '33.4 30.1', turn: 43, far: 5.4, wait: 230, d: 'M0 -0.3Q1.2 -1.2 2.6 -1.3Q3.2 -0.4 3.1 0.9Q1.6 1.1 0.2 0.6Z' },
  { at: '12.5 26', turn: 83, far: 2.8, wait: 170, d: 'M0 -0.45Q0.5 -0.7 1 -0.5Q5 -0.9 8.6 -0.95Q9.4 -0.7 9.4 0Q9.3 0.75 8.6 0.8Q4.5 0.6 0.6 0.5Q-0.2 0.2 0 -0.45Z' },
];
/** The celebration over the burst: three flat streamers, one along each of the longer strokes,
    plain as a motion-graphics accent. Each is a path longer than what is ever seen of it: a piece
    travels out along it, only ever forwards, a little longer while it is quick and shorter as it
    slows (its shape and weight never change, only how much of the path it covers); near the end
    its tip comes away from it and goes on ahead as a dot. Then it rests, creeping on toward the
    path's end. `drift` is how far the whole streamer has moved by then. Same units as RAYS.
    A streamer winds round its white stroke: it goes over it at one crossing and behind it at the
    next. `under` is the stretches of the path (of its hundred) that pass behind the white: each
    takes in a whole crossing with room to spare, so the streamer changes sides off the white,
    where nothing shows (the blue one's takes in the short stroke as well, which lies against the
    end of the long one's crossing). The crossings were measured over the whole drift (--out 0 to
    1); a path or stroke that is moved needs them measured again. */
const WAVES = [
  { colour: '#ff7ea8', wait: 0, drift: [2.2, 0.4], under: [[57.5, 74]], d: 'M26.6 17.4C28.4 18.3 30.2 18.2 31.6 17C33.2 15.6 33.8 12.8 35.4 12.6C37 12.4 37.6 15 38.4 16.8C39.2 18.6 40.2 19.2 41.2 18.2C41.9 17.5 42.3 16.6 42.9 16' },
  { colour: '#7fb1ff', wait: 110, drift: [2.4, 1.8], under: [[36, 67.5]], d: 'M24.6 26.4C25.4 24.6 27.6 23.6 29.6 24.6C32 25.8 32.2 29.4 34.6 30.2C36.8 30.9 38.4 29.6 39.4 28C39.9 27.2 40.4 26.6 41 26.2C41.6 25.8 42.2 25.5 42.9 25.4' },
  { colour: '#f06af2', wait: 220, drift: [0.3, 2.6], under: [[42, 55.5]], d: 'M12.6 22.6C11.2 22.8 10 24 10.6 25.4C11.4 27.2 16.8 26.2 17 28.6C17.2 31 10.8 30.2 10.6 32.6C10.4 35 16.4 33.8 17 36C17.4 37.4 16 38.2 14.6 38C13.8 37.9 13.2 38.6 13.2 39.6' },
];
/** Ways of drawing the streamers, for the dev-only lab (/lab/burst) to compare; the page uses 'drawn'.
    `weave`: whether they wind round the strokes (else they all lie on top); `weights`: each one's
    line weight (the default is 1.15). */
export const BURST_SHAPES = [
  { id: 'drawn', label: 'Wound round', weave: true, weights: undefined },
  { id: 'flat', label: 'On top', weave: false, weights: undefined },
  { id: 'weights', label: 'Three weights', weave: true, weights: [1.45, 0.95, 0.7] },
] as const;
export type BurstShape = (typeof BURST_SHAPES)[number]['id'];
/** The masks' reach (all of the burst, with room for its drift) and how wide they cut along a path (the streamer is 1.15 wide). */
const MASK_BOX = { x: -10, y: -10, width: 70, height: 70 };
const MASK_WIDTH = 1.9;
/** A stretch of a path a hundred long, as a dash pattern: nothing, a gap up to it, the stretch, and no more. */
const stretch = (from: number, to: number) => `0 ${from} ${to - from} 100`;

/** The finale's burst and its streamers (RAYS, WAVES), drawn beside the closing line. They come
    in once the stage is [data-sent] and move outward with its --out; see .reel-rays in globals.css.
    Every streamer is drawn twice, the same piece moving in step: once behind the white strokes
    (.reel-under), where only its `under` stretches are drawn (and a little past each end, so the
    two copies meet under cover of each other), and once in front (.reel-wave) with those
    stretches left out. The masks travel with their streamer. `motion` is how they come in
    (lib/burstMotion). */
export function ReelBurst({ shape: shapeProp = 'drawn', motion: motionProp = 'current' }: { shape?: BurstShape; motion?: BurstMotion }) {
  const id = `reel-burst-${useId().replace(/:/g, '')}`;
  const shape = BURST_SHAPES.find((s) => s.id === shapeProp) ?? BURST_SHAPES[0];
  const motion = BURST_MOTIONS.find((m) => m.id === motionProp)?.id ?? 'current';
  const streamer = (wave: (typeof WAVES)[number], i: number, layer: 'under' | 'wave') => (
    <g key={wave.colour} className={`reel-${layer}`} style={{ color: wave.colour, '--wait': `${wave.wait}ms`, '--dx': wave.drift[0], '--dy': wave.drift[1], ...(shape.weights ? { '--w': shape.weights[i] } : {}) } as React.CSSProperties}>
      {/* (The mask is on a group of its own inside the one that drifts, so that it drifts too.) */}
      <g mask={shape.weave ? `url(#${id}-${layer}-${i})` : undefined}><path d={wave.d} pathLength={100} /></g>
    </g>
  );
  return (
    <svg className="reel-rays" viewBox="0 0 40 37" aria-hidden="true" data-motion={motion} data-shape={shape.id}>
      {motion !== 'current' && <style>{burstMotionCss(motion)}</style>}
      {shape.weave && (
        <defs>
          {WAVES.map((wave, i) => [
            <mask key={`under-${i}`} id={`${id}-under-${i}`} maskUnits="userSpaceOnUse" {...MASK_BOX}>
              {wave.under.map(([from, to]) => <path key={from} d={wave.d} pathLength={100} fill="none" stroke="#fff" strokeWidth={MASK_WIDTH} strokeDasharray={stretch(from - 2, to + 2)} />)}
            </mask>,
            <mask key={`wave-${i}`} id={`${id}-wave-${i}`} maskUnits="userSpaceOnUse" {...MASK_BOX}>
              <rect {...MASK_BOX} fill="#fff" />
              {wave.under.map(([from, to]) => <path key={from} d={wave.d} pathLength={100} fill="none" stroke="#000" strokeWidth={MASK_WIDTH} strokeDasharray={stretch(from, to)} />)}
            </mask>,
          ])}
        </defs>
      )}
      {shape.weave && WAVES.map((wave, i) => streamer(wave, i, 'under'))}
      {RAYS.map((ray) => (
        <g key={ray.at} transform={`translate(${ray.at}) rotate(${ray.turn})`}>
          <g className="reel-ray" style={{ '--far': ray.far, '--wait': `${ray.wait}ms` } as React.CSSProperties}><path d={ray.d} /></g>
        </g>
      ))}
      {WAVES.map((wave, i) => streamer(wave, i, 'wave'))}
    </svg>
  );
}

/** The finale's celebrations: the streamers round the white strokes (ReelBurst), or one of the
    concepts drawn on the line's last word (FinaleAccents). The lab (/lab/burst) compares them. */
export const CELEBRATIONS: { id: string; label: string; note: string }[] = [
  { id: 'streamers', label: 'Streamers (now)', note: 'The hand-drawn streamers wound round white brush strokes.' },
  ...CONCEPTS.map(({ id, label, note }) => ({ id, label, note })),
];
export type FinalePick = { concept?: string; shape?: BurstShape; motion?: BurstMotion };
/** In development, the lab's pick (localStorage, set from /lab/burst) stands in for the defaults, so a pick can be seen on the page itself. */
export const BURST_PICK = 'shapeup.burstLab.pick';
function useLabPick(on: boolean): FinalePick {
  const [pick, setPick] = useState<FinalePick>({});
  useEffect(() => {
    if (!on || process.env.NODE_ENV === 'production') return;
    try { setPick(JSON.parse(localStorage.getItem(BURST_PICK) ?? '{}')); } catch { /* none */ }
  }, [on]);
  return pick;
}

/** The finale's closing line and its celebration. The line's last word is in a box of its own
    (.reel-finale__last), so a concept can be drawn on it. `lab`: show exactly what is asked for
    (the lab's previews), not the development pick. */
export function FinaleCelebration({ text, concept: conceptProp = 'streamers', shape, motion, lab = false }: { text: string; lab?: boolean } & FinalePick) {
  const pick = useLabPick(!lab);
  const asked = lab ? { concept: conceptProp, shape, motion } : { concept: pick.concept ?? conceptProp, shape: pick.shape ?? shape, motion: pick.motion ?? motion };
  const concept = CONCEPTS.find((c) => c.id === asked.concept);
  const cut = text.lastIndexOf(' ') + 1;
  return (
    <>
      <span className="reel-finale__line">
        {text.slice(0, cut)}
        <span className="reel-finale__last">{text.slice(cut)}{concept && <WordAccent concept={concept} />}</span>
      </span>
      {concept ? <ConceptStyle concept={concept} /> : <ReelBurst shape={asked.shape} motion={asked.motion} />}
    </>
  );
}

/**
 * Whether a section is on screen, or within a quarter of a window of it (`inView`), and whether it
 * ever has been (`seen`). Measured on every scroll (captured: on a phone the page scrolls inside
 * an element) and whenever the layout changes under it (`again`), not left to an
 * IntersectionObserver alone: a visitor who scrolls before the page has woken up arrives with the
 * section already in place, and an observer set up then, while the section was still changing
 * from its tall desktop shape to the phone's, was seen to miss it, leaving the demo asleep.
 */
export function useOnScreen(ref: React.RefObject<HTMLElement | null>, again?: unknown): { inView: boolean; seen: boolean } {
  const [inView, setInView] = useState(false);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const section = ref.current;
    if (!section) return;
    const look = () => {
      const box = section.getBoundingClientRect();
      const reach = window.innerHeight * 0.25;
      const on = box.bottom > -reach && box.top < window.innerHeight + reach;
      setInView(on);
      if (on) setSeen(true);
    };
    look();
    const soon = requestAnimationFrame(look);
    window.addEventListener('scroll', look, { passive: true, capture: true });
    window.addEventListener('resize', look);
    return () => {
      cancelAnimationFrame(soon);
      window.removeEventListener('scroll', look, { capture: true });
      window.removeEventListener('resize', look);
    };
  }, [ref, again]);
  return { inView, seen };
}

/**
 * The clips at `urls`, fetched whole once `go` is true, two at a time, and handed back as
 * in-memory URLs in the same order (undefined until each arrives). Left to load themselves, this
 * many <video>s each hold a connection open, and a browser allows one site only six (over
 * HTTP/1.1): the page could then load nothing else, not even itself again. From memory, any frame
 * is also there at once. Until a clip has arrived, its still shows.
 */
export function useClipBlobs(urls: string[], go: boolean): (string | undefined)[] {
  const [sources, setSources] = useState<(string | undefined)[]>([]);
  useEffect(() => {
    if (!go || typeof fetch !== 'function') return;
    let stopped = false;
    let next = 0;
    const made: string[] = [];
    setSources([]);
    const pull = async () => {
      while (!stopped && next < urls.length) {
        const i = next++;
        try {
          const blob = await (await fetch(urls[i])).blob();
          if (stopped) return;
          const url = URL.createObjectURL(blob);
          made.push(url);
          setSources((was) => { const have = [...was]; have[i] = url; return have; });
        } catch { /* the still stays */ }
      }
    };
    void pull();
    void pull();
    return () => { stopped = true; made.forEach((url) => URL.revokeObjectURL(url)); };
  }, [go, urls]);
  return sources;
}
/** How many clips past the one on show are kept turning with it, ready to be the next. */
const AHEAD = 3;
/** A clip this much of a turn out from the clock is put back on it at once; less, and it is
    eased back by playing a touch faster or slower. */
const OUT_OF_STEP = 0.03;

/** Seconds to one turn of the head while the last cut is being presented. */
const FINALE_TURN = 9;

/** How the rack is moved along: by the visitor's scroll, by a clock, or not at all. */
type Mode = 'scroll' | 'auto' | 'still';
/** The looks the stage can be dressed in (data-style; see .reel[data-style] in globals.css). */
export type ReelStyle = 'sticker' | 'studio' | 'gallery' | 'night';

export default function HowItWorksReel({ variant = 'studio', motion = 'steady' }: { variant?: ReelStyle; motion?: ReelMotion }) {
  const t = useT();
  const tall = useIsMobile();
  const sectionRef = useRef<HTMLElement>(null);
  const clips = useRef<(HTMLVideoElement | null)[]>([]);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);

  const count = REEL_LOOKS.length;
  const stops = useMemo(() => rackStops(count, motion), [count, motion]);
  const mode: Mode = reduced ? 'still' : tall ? 'auto' : 'scroll';
  // How far into the section the stage is shown to be, in screens. It follows the scroll (or the
  // clock) closely; the place on the rack comes from it.
  const [shownY, setShownY] = useState(0);
  const length = rackLength(count, motion);
  const outro = rackOutro(motion);
  const place = mode === 'still' ? count + 1 : rackPlace(stops, shownY, outro);
  // Once the last cut is being presented, the head turns slowly by itself: this many turns so far.
  const [presented, setPresented] = useState(0);
  const frame = rackFrame(place, count, motion);
  const steady = motion === 'steady';
  // The steady motion's cut on show: the one called for, once its clip is turning in step.
  const [drawn, setDrawn] = useState(0);
  const shownTop = steady && mode !== 'still' ? drawn : frame.top;

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const read = () => setReduced(query.matches);
    read();
    query.addEventListener('change', read);
    return () => query.removeEventListener('change', read);
  }, []);

  const { inView, seen } = useOnScreen(sectionRef, mode);

  // Move along the rack: every frame, read where the scroll (or the clock) has got to and close
  // on it like a short, stiff spring. It is the scroll position that is followed, not the place
  // on the rack, so the head turns as evenly as the page scrolls. Closing on it, not jumping to
  // it, is what runs a mouse wheel's separate ticks together into one movement.
  const paceRef = useRef({ at: 0, speed: 0, clock: 0, shown: 0, phase: 0 });
  useEffect(() => {
    const section = sectionRef.current;
    if (!section || mode === 'still' || !inView) return;
    const videos = clips.current;
    let frameId = 0;
    let last = performance.now();
    let arriving = true; // the section has just come on screen: start where the scroll is, do not run there
    const tick = (ms: number) => {
      const dt = Math.min(0.05, (ms - last) / 1000); // a tab left in the background must not jump ahead
      last = ms;
      const pace = paceRef.current;
      if (mode === 'auto' && !paused) pace.clock += dt;
      const y = mode === 'scroll' ? -section.getBoundingClientRect().top / Math.max(1, window.innerHeight) : autoScroll(pace.clock, count, motion);
      const target = Math.min(length, Math.max(0, y));
      // The clock's round starts again from the top: go straight there, do not rewind through it.
      const next = arriving || (mode === 'auto' && target < pace.at - 0.5) ? { at: target, speed: 0 } : follow(pace, target, dt);
      arriving = false;
      pace.at = next.at;
      pace.speed = next.speed;
      const shown = next.at;
      setShownY((was) => (Math.abs(was - shown) < 0.0001 ? was : shown));
      // The finale's slow turn: one turn every FINALE_TURN seconds while the last cut is presented,
      // starting again from the front whenever the visitor scrolls back out of it.
      const now = rackFrame(rackPlace(stops, shown, outro), count, motion);
      const presenting = now.finale >= 1;
      pace.shown = presenting && !steady ? pace.shown + dt / FINALE_TURN : 0;
      const turned = pace.shown;
      setPresented((was) => (was === turned ? was : turned));
      if (steady) {
        // The clock the head turns by: it starts when the box is up, and slows for the finale.
        const turning = now.rise >= 1 && !(mode === 'auto' && paused);
        const perTurn = STEADY_TURN + (STEADY_FINALE_TURN - STEADY_TURN) * now.finale;
        if (turning) pace.phase = (pace.phase + dt / perTurn) % 1;
        let ready = !turning;
        videos.forEach((video, i) => {
          if (!video) return;
          if (!turning || i < now.top - 1 || i > now.top + (tall ? 1 : AHEAD)) {
            if (!video.paused) video.pause();
            return;
          }
          // Not arrived yet: its still stands in, so the cut on show is at least the right one.
          if (!video.duration) { if (i === now.top) ready = true; return; }
          const rate = video.duration / perTurn;
          if (video.paused) {
            video.currentTime = pace.phase * video.duration;
            video.playbackRate = rate;
            void video.play()?.catch(() => {});
            return;
          }
          if (video.seeking) return;
          let out = video.currentTime / video.duration - pace.phase;
          out -= Math.round(out);
          if (Math.abs(out) > OUT_OF_STEP) { video.currentTime = pace.phase * video.duration; return; }
          const eased = rate * (1 - 5 * out);
          if (Math.abs(video.playbackRate - eased) > 0.004) video.playbackRate = eased;
          if (i === now.top && video.readyState >= 2) ready = true;
        });
        if (ready) setDrawn((was) => (was === now.top ? was : now.top));
      }
      frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frameId);
      // Nothing keeps playing off screen.
      if (steady) videos.forEach((video) => { if (video && !video.paused) video.pause(); });
    };
  }, [mode, inView, paused, length, count, motion, steady, tall, stops, outro]);

  const urls = useMemo(() => CLIP_NAMES.map((name) => clipOf(name, motion)), [motion]);
  const sources = useClipBlobs(urls, seen); // each clip, once it is in memory

  // (The older motions.) Show the frame the turn calls for: on the cut on top, the one beneath it (seen through the
  // wipe) and the one that comes next (so it is ready). Every clip is the same turn, so the same
  // moment in each is the same angle. A clip that is still finding one frame is not asked for
  // another; when it has found it (or has just loaded) it is checked again, so a clip never rests
  // on a frame from before the scroll stopped.
  const around = (((frame.turn + clipTimeAt(presented)) % 1) + 1) % 1;
  const want = useRef({ around, top: frame.top });
  const showFrame = useCallback((video: HTMLVideoElement | null | undefined) => {
    if (!video || !video.duration || video.seeking) return;
    const time = Math.min(video.duration - 0.004, want.current.around * video.duration);
    if (Math.abs(video.currentTime - time) > 0.006) video.currentTime = time;
  }, []);
  const catchUp = useCallback((event: React.SyntheticEvent<HTMLVideoElement>) => {
    const i = clips.current.indexOf(event.currentTarget);
    if (Math.abs(i - want.current.top) <= 1) showFrame(event.currentTarget);
  }, [showFrame]);
  useEffect(() => {
    if (steady) return;
    want.current = { around, top: frame.top };
    for (const i of [frame.top - 1, frame.top, frame.top + 1]) showFrame(clips.current[i]);
  }, [steady, around, frame.top, sources, showFrame]);

  const typed = frame.take >= 0 ? [...t(REEL_LOOKS[frame.take].message)] : [];
  const shownChars = typed.slice(0, Math.round(frame.typed * typed.length));
  const tally = `${String(frame.named).padStart(2, '0')} / ${count}`;

  return (
    <section ref={sectionRef} className="reel" data-mode={mode} data-style={variant} data-motion={motion} style={mode === 'scroll' ? { height: `calc(100vh + ${length * 100}vh)` } : undefined}>
      <div className="reel-pin">
        <div
          className="reel-stage"
          data-finale={frame.finale > 0 ? '' : undefined}
          // Sent: the finale is in, so what follows it on a clock (Delivered, the burst) may start.
          data-sent={frame.finale >= 1 ? '' : undefined}
          style={{ '--fin': frame.finale, '--out': frame.after } as React.CSSProperties}
          role="img"
          aria-label={t('Demo: haircut requests are typed into a box one after another, and each appears on the turning 3D head at once.')}
        >
          <div className="reel-canvas" aria-hidden="true">
            <div className="reel-window">
              {CLIP_NAMES.map((name, i) => (
                <video
                  key={name}
                  ref={(el) => { clips.current[i] = el; }}
                  className="reel-clip"
                  // Only the cut on top and the one under it are drawn; --w is how far this one has wiped on.
                  // (Steady: only the one on show, whole, and it lands with a small bounce.)
                  data-off={steady ? (i !== shownTop ? '' : undefined) : i < frame.top - 1 || i > frame.top ? '' : undefined}
                  data-pop={steady && i === shownTop && i > 0 ? '' : undefined}
                  style={{ '--w': steady || i < frame.top ? 1 : i === frame.top ? frame.wipe : 0 } as React.CSSProperties}
                  src={sources[i]}
                  poster={stillOf(name)}
                  muted
                  playsInline
                  loop={steady}
                  preload="auto"
                  onLoadedData={steady ? undefined : catchUp}
                  onSeeked={steady ? undefined : catchUp}
                />
              ))}
            </div>
            {/* A caption on the sheet, for the looks that use one. */}
            <div className="reel-caption">
              <span key={frame.named} className="reel-caption__name">{frame.named ? t(REEL_LOOKS[frame.named - 1].label) : ' '}</span>
              <span className="reel-caption__tally">{tally}</span>
            </div>
            {/* The finale turns the sheet into a sent message with the head attached; this is under it. */}
            <span className="reel-delivered">{t('Delivered')}</span>
          </div>

          {/* The rack: what he is wearing, large, over what he has worn (--n: how many came after). */}
          <div className="reel-rack" aria-hidden="true">
            {REEL_LOOKS.slice(0, frame.named).map((look, i) => {
              const n = frame.named - 1 - i;
              return (
                <span key={look.clip} className="reel-line" data-old={n > 0 ? '' : undefined} style={{ '--n': n } as React.CSSProperties}>
                  <span className="reel-line__t"><i className="reel-line__i">{String(i + 1).padStart(2, '0')}</i>{t(look.label)}</span>
                </span>
              );
            })}
          </div>

          {/* How far along the rack: a tick per request, closer and closer together. */}
          <div className="reel-rail" aria-hidden="true">
            {stops.map((stop, i) => <i key={i} data-done={i < frame.named ? '' : undefined} style={{ top: `${(stop / length) * 100}%` }} />)}
            <b style={{ top: `${(rackY(stops, place, outro) / length) * 100}%` }} />
          </div>

          {/* The prompt box: low at first, then up over the canvas's corner (--rise, 0 to 1). */}
          <div className="reel-boxwrap" style={{ '--rise': frame.rise } as React.CSSProperties} aria-hidden="true">
            {/* Once the requests are flying by, letters simply appear: a pop would never finish. */}
            <div className="reel-box" data-fast={frame.take >= Math.round(count / 3) ? '' : undefined}>
              <span className="reel-box__text">
                {shownChars.map((char, i) => <span key={`${frame.take}/${i}`} className="reel-char">{char}</span>)}
                {shownChars.length > 0 && <i className="reel-caret" />}
                {shownChars.length === 0 && <span className="reel-box__hint">{t('Describe the cut you want')}</span>}
              </span>
              <span className="reel-send" data-press={frame.pressing ? '' : undefined}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5.5 11.5L12 5l6.5 6.5" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </span>
            </div>
            {mode === 'scroll' && <span className="reel-cue" data-on={frame.rise >= 1 && frame.named === 0 ? '' : undefined}>{t('Keep scrolling')}</span>}
          </div>

          {/* The finale: the last cut kept, and what it is. */}
          <div className="reel-finale" aria-hidden="true">
            <span className="reel-finale__saved">
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.6 10.6l3.6 3.6 7.2-7.6" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
              {t('Saved')}
            </span>
            <FinaleCelebration text={t('Say hello to your token for success.')} />
          </div>

          {mode === 'auto' && (
            <button type="button" className="reel-pause" aria-pressed={paused} aria-label={paused ? t('Play the demo') : t('Pause the demo')} onClick={() => setPaused((was) => !was)}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                {paused ? <path d="M8 5.5v13l11-6.5z" fill="currentColor" /> : <path d="M8 5.5v13M16 5.5v13" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />}
              </svg>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
