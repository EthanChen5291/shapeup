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

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useIsMobile } from '@/hooks/useMediaQuery';
import { autoScroll, clipTimeAt, follow, rackFrame, rackLength, rackOutro, rackPlace, rackStops, rackY, STEADY_FINALE_TURN, STEADY_TURN, type ReelMotion } from '@/lib/landing/demoScript';
import { FinaleBurst, FinaleStyle } from '@/components/landing/FinaleAccents';
import { useT } from '@/lib/i18n';

/** The cuts tried, in order: the request typed for each, the clip of him wearing it, and the
    short name it goes on the rack under. Plain ones first, the boldest last. */
export const REEL_LOOKS = [
  // Ordered so that neighbours look nothing alike: length, curl and colour change every time.
  { clip: 'face1k', label: 'side part', message: 'give me a clean side part' },
  { clip: 'face1l', label: 'twists', message: 'two-strand twists' },
  { clip: 'face1d', label: 'silver', message: 'silver slicked back hair' },
  { clip: 'face1f', label: 'long curls', message: 'shoulder length curls' },
  { clip: 'face1z', label: 'blonde curls', message: 'blonde curly middle part' },
  { clip: 'face1q', label: 'bro flow', message: 'swept back bro flow' },
  { clip: 'face1g', label: 'man bun', message: 'tied up man bun' },
  { clip: 'face1c', label: 'curly mop', message: 'curly mop on top' },
  { clip: 'face1w', label: 'long layers', message: 'light brown long layers' },
  { clip: 'face1j', label: 'wolf cut', message: 'ash blonde wolf cut' },
  { clip: 'face1i', label: 'afro', message: 'big jet black afro' },
  { clip: 'face1n', label: 'perm', message: 'jet black loose perm' },
  { clip: 'face1h', label: 'locs', message: 'locs past my shoulders' },
  { clip: 'face1t', label: 'side fringe', message: 'side-swept fringe' },
  { clip: 'face1m', label: 'surfer waves', message: 'sun-bleached surfer waves' },
  { clip: 'face1s', label: 'wavy fringe', message: 'light brown wavy fringe' },
  { clip: 'face1x', label: 'half-up bun', message: 'half up in a bun' },
  { clip: 'face1u', label: 'curtains', message: 'tucked back curtains' },
  { clip: 'face1o', label: 'shag', message: 'shaggy layers' },
  { clip: 'face1v', label: 'long straight', message: 'long and straight' },
  { clip: 'face1p', label: 'ash fringe', message: 'ash grey messy fringe' },
  { clip: 'face1a', label: 'straight part', message: 'straight middle part' },
  { clip: 'face1y', label: 'buzz cut', message: 'buzz it all off' },
  // The last one is the one the demo ends on and presents: a cut that sits well on him. (Its
  // steady clip is the long one, STEADY_FINALE_TURN seconds a turn, so the slow turn is smooth.)
  { clip: 'face1r', label: 'curly middle part', message: 'actually, a curly middle part' },
];
/** The clips, his own hair first. The steady motion plays the even turns in /landing_reel; the
    others pick frames out of the uneven ones in /landing_face1, where every clip's still is. */
export const CLIP_NAMES = ['face1', ...REEL_LOOKS.map((look) => look.clip)];
const clipOf = (name: string, motion: ReelMotion) => `${motion === 'steady' ? '/landing_reel' : '/landing_face1'}/${name}.mp4`;
export const stillOf = (name: string) => `/landing_face1/${name}.jpg`;
/** The finale's closing line and its celebration: the line's last word is in a box of its own
    (.reel-finale__last), and the orbit that leads into a pop (components/FinaleAccents) is drawn
    on it, centred on its full stop. */
export function FinaleCelebration({ text }: { text: string }) {
  const cut = text.lastIndexOf(' ') + 1;
  return (
    <>
      <span className="reel-finale__line">
        {text.slice(0, cut)}
        <span className="reel-finale__last">{text.slice(cut)}<FinaleBurst /></span>
      </span>
      <FinaleStyle />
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
