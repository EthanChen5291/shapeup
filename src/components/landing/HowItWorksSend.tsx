'use client';

// "How it works" on the landing page, as something to press. It is the scroll demo's stage
// (components/HowItWorksReel: the head on its sheet, the prompt box stuck over the sheet's corner,
// the rack of names beside it) with nothing tied to the scroll: the head turns by itself, a
// haircut request types itself into the box, and the visitor presses send. The cut changes on the
// turning head where it stands, its name goes on the rack, and the next request is typed. After
// the last request they come round again.
//
// The head is the landing's head clips, played as they were made: one turn in 82 frames (1.37 s),
// in slow motion past the face and quick round the back. Every clip is the same turn, so the clips about to be asked
// for play along with the one on show, kept at the same moment, and a change of cut is only a
// change of which clip is seen.
//
// Beside the box is a second button, a tick: keep this cut. It ends the demo on the finale: the
// sheet becomes a sent message with the head attached, "Delivered" under it, the closing line and
// its burst. There the head holds for a moment and then turns slowly (the even, slower clip of
// the same cut in /public/landing_reel takes over at the angle it held). "Try another" goes back.
//
// With motion reduced nothing plays or types itself: each press shows the next cut's still.

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CLIP_NAMES, FinaleCelebration, REEL_LOOKS, stillOf, useClipBlobs, useOnScreen, type ReelStyle } from '@/components/landing/HowItWorksReel';
import { clipAngleAt, clipTimeAt } from '@/lib/landing/demoScript';
import { useT } from '@/lib/i18n';

/** Seconds to one turn of the clips in /landing_face1, and to one turn while a cut is presented. */
export const TURN = 82 / 60;
const PRESENT_TURN = 5;
/** How many requests ahead have their clips turning already, ready to be the next. */
const AHEAD = 2;
/** A clip this much of its length out from the clock is put back on it at once; less, and it is
    eased back by playing a touch faster or slower. */
const OUT_OF_STEP = 0.03;
/** The cut called for goes on show when the frame it has on screen is within this share of a turn of the one on show (a frame and a half at 60 a second). */
const IN_STEP = 0.025;
/** How long a cut called for may wait to be in step before it is shown anyway. */
export const SWAP_WAIT_MS = 400;
/** A request waits TYPE_WAIT ms, then is typed a letter every TYPE_MS. */
const TYPE_WAIT = 220;
const TYPE_MS = 26;
/** The send button stays down this long (ms). */
const PRESS_MS = 140;
/** The finale comes in over this long (ms); the burst then creeps outward for CREEP_S seconds. */
const FINALE_MS = 560;
const CREEP_S = 16;
/** Names kept on the rack. */
const RACK = 7;

/** On a phone the prompt box is at the sheet's foot, under the thumb, and the name of the cut
    on show needs somewhere else to go (globals.css: .reel[data-names]): `top`, the one shipped,
    over the sheet like a title; `below`, the running list under the box; `on`, a label on the
    sheet's top corner; `none`, no name (the request in the box says it). The others are there
    to be looked at beside it, in development only: ?names=below and so on. */
export type NamesPlace = 'top' | 'below' | 'on' | 'none';
export const NAMES_PLACES: NamesPlace[] = ['top', 'below', 'on', 'none'];

const URLS = CLIP_NAMES.map((name) => `/landing_face1/${name}.mp4`);
const ease = (t: number) => t * t * (3 - 2 * t);

/** The send button's ring: a gradient of five stops (bottom left to top right), one set after
    another, the next on every press (the first is Instagram's own). */
export const RING_GRADIENTS: string[][] = [
  ['#feda75', '#fa7e1e', '#d62976', '#962fbf', '#4f5bd5'], // Instagram
  ['#7ee8fa', '#45b3f5', '#4f7cf7', '#7a5af5', '#b154f0'], // ocean
  ['#d4fc79', '#7ed957', '#2fb8a0', '#2a8fd8', '#3f5bd8'], // lime to sea
  ['#ffd36e', '#ff9a5a', '#ff6b6b', '#e8487f', '#b23a8f'], // sunset
  ['#ffc2e2', '#ff7eb6', '#e0479e', '#9d3fd1', '#5b3cc4'], // berry
  ['#fff07c', '#ffc93c', '#ff8f3c', '#f25c2a', '#c7362a'], // ember
];

/** How long the send button's "this works, try it" moment lasts (ms): long enough to grow, be seen, and no longer. */
export const SEND_SPOTLIGHT_MS = 950;

export default function HowItWorksSend({ variant = 'studio' }: { variant?: ReelStyle }) {
  const t = useT();
  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const clips = useRef<(HTMLVideoElement | null)[]>([]);
  const slowRef = useRef<HTMLVideoElement>(null);
  const { inView, seen } = useOnScreen(sectionRef);
  const sources = useClipBlobs(URLS, seen);
  const [reduced, setReduced] = useState(false);

  const count = REEL_LOOKS.length;
  /** The requests sent so far, oldest first (a look's place in REEL_LOOKS). */
  const [sent, setSent] = useState<number[]>([]);
  const [typed, setTyped] = useState(0);
  const [pressing, setPressing] = useState(false);
  // "Saved" comes in alone, in the middle of where it and "Try another" will stand: the row gets
  // how far that is from Saved's own place (--again-shift: half of Try another and the gap),
  // measured here, as both are sized in cqi and change with the stage's width.
  const rowRef = useRef<HTMLSpanElement>(null);
  const ringId = `reel-ring-${useId().replace(/:/g, '')}`;
  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const measure = () => {
      const again = row.querySelector<HTMLElement>('.reel-again');
      if (!again) return;
      const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
      row.style.setProperty('--again-shift', `${((again.offsetWidth + gap) / 2).toFixed(1)}px`);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(measure);
    watch.observe(row);
    return () => watch.disconnect();
  }, []);

  // The first time the send button is all on screen (the visitor has scrolled down to it) it
  // grows, holds and settles back, to show it is live: what the send button of the old demo did.
  const sendRef = useRef<HTMLButtonElement>(null);
  const [spot, setSpot] = useState(false);
  // (Its ring is drawn in with that moment, and stays from then until the first press.)
  const [spotted, setSpotted] = useState(false);
  useEffect(() => {
    const button = sendRef.current;
    if (reduced || !button || typeof IntersectionObserver === 'undefined') return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      io.disconnect();
      setSpot(true);
      setSpotted(true);
      timer = setTimeout(() => setSpot(false), SEND_SPOTLIGHT_MS);
    }, { threshold: 0.9 });
    io.observe(button);
    return () => { io.disconnect(); clearTimeout(timer); };
  }, [reduced]);
  /** The tick was pressed: the cut on show is kept, and the finale is on (or coming in). */
  const [kept, setKept] = useState(false);
  const [finale, setFinale] = useState(0); // how far the finale has come in, 0 to 1
  const [drawn, setDrawn] = useState(0); // the clip on show: the one called for, once it is turning in step
  const [presenting, setPresenting] = useState(false); // the slow clip has taken over

  const take = sent.length % count; // the request in the box
  const top = sent.length ? sent[sent.length - 1] + 1 : 0; // the clip called for (0 is his own hair)
  const message = useMemo(() => [...t(REEL_LOOKS[take].message)], [t, take]);
  const shown = reduced ? top : drawn;

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const read = () => setReduced(query.matches);
    read();
    query.addEventListener('change', read);
    return () => query.removeEventListener('change', read);
  }, []);

  // The request types itself once the section has been seen, and again after each send.
  useEffect(() => {
    if (!seen) return;
    if (reduced) { setTyped(message.length); return; }
    setTyped(0);
    let letters = 0;
    let timer = window.setTimeout(function type() {
      letters += 1;
      setTyped(letters);
      if (letters < message.length) timer = window.setTimeout(type, TYPE_MS);
    }, TYPE_WAIT);
    return () => window.clearTimeout(timer);
  }, [seen, reduced, message]);

  // What the clock below reads: kept up to date after every render, read on every frame.
  // (`refused`: the browser would not start a clip by itself, so the stills stand in; `shy`: it
  // has refused once, so it is a browser that starts a clip only in the visitor's own press.)
  const live = useRef({ top: 0, next: [] as number[], held: false, phase: 0, drawn: 0, leaving: false, refused: false, shy: false });

  const send = useCallback(() => {
    if (kept) return;
    // Low Power Mode (Safari) refuses any start of a clip that is not the visitor's own doing,
    // and the clock's starts are not: the demo then stood on its stills for good. A press is his
    // doing, so the clips are started here, in the press itself: the one on show, the one called
    // for and the ones the next presses will call for (a clip started so may be stopped and
    // started again freely). Every press does it, since each brings clips not yet started.
    const st = live.current;
    if (st.shy) {
      st.refused = false;
      const wanted = new Set([st.drawn, ...Array.from({ length: AHEAD + 1 }, (_, k) => ((sent.length + k) % count) + 1)]);
      // (Each is first put where the clip on show is in its turn: started from somewhere else it
      // would have to be sought while it plays, and a clip sought so holds a frame and jumps.)
      const lead = clips.current[st.drawn];
      const turn = lead?.duration ? lead.currentTime / lead.duration : 0;
      for (const i of wanted) {
        const video = clips.current[i];
        if (!video || !video.currentSrc || !video.paused) continue;
        if (video !== lead && video.duration && Math.abs(video.currentTime / video.duration - turn) > OUT_OF_STEP) video.currentTime = turn * video.duration;
        void video.play()?.catch((error: { name?: string }) => { if (error?.name === 'NotAllowedError') st.refused = true; });
      }
    }
    setPressing(true);
    window.setTimeout(() => setPressing(false), PRESS_MS);
    setSent((was) => [...was, was.length % count]);
  }, [kept, count, sent.length]);

  useEffect(() => {
    live.current.top = top;
    live.current.next = Array.from({ length: AHEAD }, (_, k) => ((sent.length + k) % count) + 1);
    live.current.held = kept;
  }, [top, sent.length, count, kept]);

  // The head turns by a clock, and the clock is the clip on show while it plays: that clip is
  // left alone (a clip that is sought holds a frame and then jumps, and in Safari so does one that
  // comes round to its start), and the one called for and the next few follow it out of sight.
  // The cut called for goes on show once the frame it has on screen is the one the clip on show
  // has (at once if the clip has not arrived: its still stands in).
  useEffect(() => {
    if (!inView || reduced) return;
    const videos = clips.current;
    // The frame each clip last put on screen (where the browser says: Chrome, Safari, Firefox).
    const onScreen = videos.map(() => ({ time: -1, frames: 0, since: 0 }));
    const watched: { video: HTMLVideoElement; id: number }[] = [];
    videos.forEach((video, i) => {
      if (!video || typeof video.requestVideoFrameCallback !== 'function') return;
      const entry = { video, id: 0 };
      const seen = (_: number, frame: { mediaTime: number }) => {
        onScreen[i].time = frame.mediaTime;
        onScreen[i].frames += 1;
        entry.id = video.requestVideoFrameCallback(seen);
      };
      entry.id = video.requestVideoFrameCallback(seen);
      watched.push(entry);
    });
    // Refused (Low Power Mode): the stills stand in, until a press starts the clips (see send).
    // The first time, every clip is put back to the start of its turn, his face: what was left
    // standing was wherever the turn had got to, the back of his head as often as not, and a
    // press then had to pull the clips into step from wherever each had stopped.
    const refuse = (st: { refused: boolean; shy: boolean; phase: number }) => {
      if (!st.shy) { videos.forEach((video) => { if (video && video.currentTime) video.currentTime = 0; }); st.phase = 0; }
      st.refused = true; st.shy = true;
    };
    const start = (video: HTMLVideoElement, i: number, phase: number, st: { refused: boolean; shy: boolean; phase: number }) => {
      onScreen[i].since = onScreen[i].frames;
      video.currentTime = phase * video.duration;
      video.playbackRate = video.duration / TURN;
      void video.play()?.catch(() => refuse(st));
    };
    let frameId = 0;
    let last = performance.now();
    let awaited = -1, awaitedFor = 0; // the cut called for and not yet on show, and for how long
    const tick = (ms: number) => {
      const dt = Math.min(0.05, (ms - last) / 1000); // a tab left in the background must not jump ahead
      last = ms;
      const st = live.current;
      frameId = requestAnimationFrame(tick);
      // Kept: every clip holds where it is, and the slow one takes over (below).
      if (st.held) { videos.forEach((video) => { if (video && !video.paused) video.pause(); }); return; }
      if (st.top === st.drawn) awaited = -1;
      else if (awaited !== st.top) { awaited = st.top; awaitedFor = 0; }
      else awaitedFor += dt * 1000;
      const lead = st.refused ? null : videos[st.drawn];
      const leading = !!lead && !!lead.duration && !lead.paused && !lead.seeking;
      st.phase = leading ? (lead.currentTime / lead.duration) % 1 : (st.phase + dt / TURN) % 1;
      const leadShown = leading && onScreen[st.drawn].time >= 0 ? onScreen[st.drawn].time / lead.duration : st.phase;
      let ready = st.refused;
      videos.forEach((video, i) => {
        if (!video) return;
        if (st.refused || (i !== st.top && i !== st.drawn && !st.next.includes(i))) { if (!video.paused) video.pause(); return; }
        if (!video.duration) { if (i === st.top) ready = true; return; }
        if (video.paused) { start(video, i, st.phase, st); return; }
        if (i === st.drawn) { // the clock itself: never sought, never hurried
          const rate = video.duration / TURN;
          if (Math.abs(video.playbackRate - rate) > 0.004) video.playbackRate = rate;
          if (i === st.top && video.readyState >= 2) ready = true;
          return;
        }
        if (video.seeking) return;
        let out = video.currentTime / video.duration - st.phase;
        out -= Math.round(out);
        if (Math.abs(out) > OUT_OF_STEP) { onScreen[i].since = onScreen[i].frames; video.currentTime = st.phase * video.duration; return; }
        const eased = (video.duration / TURN) * (1 - 5 * out);
        if (Math.abs(video.playbackRate - eased) > 0.004) video.playbackRate = eased;
        if (i !== st.top || video.readyState < 2) return;
        if (typeof video.requestVideoFrameCallback !== 'function') { ready = true; return; } // (a browser that does not say: by the clock, as above)
        // In step by what is on screen: a frame or two drawn since it was last sought, and that
        // frame the one the clip on show has up.
        if (onScreen[i].frames - onScreen[i].since < 2) return;
        let apart = onScreen[i].time / video.duration - leadShown;
        apart -= Math.round(apart);
        if (Math.abs(apart) <= IN_STEP) ready = true;
      });
      // (A clip that never gets in step, or a browser that never says what it has drawn, must
      // not leave the old cut up: after SWAP_WAIT_MS the cut called for goes on show as it is.)
      if (!ready && !(awaited >= 0 && awaitedFor >= SWAP_WAIT_MS)) return;
      if (st.drawn !== st.top) { st.drawn = st.top; setDrawn(st.top); }
      if (st.leaving) { st.leaving = false; setPresenting(false); }
    };
    frameId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frameId);
      watched.forEach(({ video, id }) => video.cancelVideoFrameCallback?.(id));
      videos.forEach((video) => { if (video && !video.paused) video.pause(); }); // nothing keeps playing off screen
    };
  }, [inView, reduced]);

  // Kept: the head has stopped where it was. The slow clip of the same cut is brought to that
  // angle, shown in its place, and turns from there.
  useEffect(() => {
    const slow = slowRef.current;
    if (!slow || reduced || !kept) return;
    const st = live.current;
    const held = clips.current[st.drawn];
    const angle = clipAngleAt(held?.duration ? held.currentTime / held.duration : st.phase);
    let on = true;
    const place = () => { if (on && slow.duration) slow.currentTime = Math.min(slow.duration - 0.01, angle * slow.duration); };
    const turn = () => {
      if (!on || !slow.duration) return;
      slow.playbackRate = slow.duration / PRESENT_TURN;
      void slow.play()?.catch(() => {});
      setPresenting(true);
    };
    slow.addEventListener('loadedmetadata', place);
    slow.addEventListener('seeked', turn);
    if (slow.readyState >= 1) place();
    return () => { on = false; slow.removeEventListener('loadedmetadata', place); slow.removeEventListener('seeked', turn); };
  }, [kept, reduced]);
  useEffect(() => {
    const slow = slowRef.current;
    if (slow && !presenting && !slow.paused) slow.pause();
  }, [presenting]);
  useEffect(() => {
    const slow = slowRef.current;
    if (slow && !inView && !slow.paused) slow.pause();
    else if (slow && inView && presenting && kept && slow.paused) void slow.play()?.catch(() => {});
  }, [inView, presenting, kept]);

  const keep = useCallback(() => {
    if (!sent.length) return;
    // (Where a clip starts only in a press, the slow one is started in this one: see send. It has
    // no source until the cut is kept, so it is given it here.)
    const slow = slowRef.current;
    if (live.current.shy && slow) {
      if (!slow.getAttribute('src')) slow.src = `/landing_reel/${CLIP_NAMES[top]}.mp4`;
      void slow.play()?.catch(() => {});
    }
    setKept(true);
  }, [sent.length, top]);
  const again = useCallback(() => {
    // The quick clips pick the turn up where the slow one has got to.
    const slow = slowRef.current;
    const st = live.current;
    if (slow?.duration && !slow.paused) {
      slow.pause();
      st.phase = clipTimeAt(slow.currentTime / slow.duration) % 1;
    }
    st.leaving = true;
    setKept(false);
    if (reduced) setPresenting(false);
  }, [reduced]);

  // The finale comes in, or goes, over FINALE_MS.
  const finaleRef = useRef(0);
  useEffect(() => {
    const to = kept ? 1 : 0;
    const from = finaleRef.current;
    if (from === to) return;
    if (reduced) { finaleRef.current = to; setFinale(to); return; }
    let frameId = 0;
    let began = -1; // the first frame's own time: frames are not timed against another clock
    const tick = (ms: number) => {
      if (began < 0) began = ms;
      const u = Math.min(1, (ms - began) / FINALE_MS);
      const at = from + (to - from) * ease(u);
      finaleRef.current = at;
      setFinale(at);
      if (u < 1) frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [kept, reduced]);

  // Once it is in, the burst creeps outward for a while (--out, 0 to 1), quickly at first.
  const isSent = finale >= 1;
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    stage.style.setProperty('--out', '0');
    if (!isSent || reduced || !inView) return;
    let frameId = 0;
    let began = -1;
    const tick = (ms: number) => {
      if (began < 0) began = ms;
      const u = Math.min(1, (ms - began) / (CREEP_S * 1000));
      stage.style.setProperty('--out', String(1 - (1 - u) ** 2));
      if (u < 1) frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [isSent, reduced, inView]);

  // A request longer than the box (Spanish ones mostly) is set smaller, so it fits whole: the
  // ghost below is the whole request, unseen, and the box's text is scaled by --fit to its width
  // (1 when it fits, so a request that fits is set as it always was).
  const textRef = useRef<HTMLSpanElement>(null);
  const ghostRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const text = textRef.current;
    const ghost = ghostRef.current;
    if (!text || !ghost) return;
    const fit = () => {
      const was = parseFloat(text.style.getPropertyValue('--fit')) || 1;
      const natural = ghost.getBoundingClientRect().width / was; // its width at --fit 1
      const room = text.clientWidth;
      const left = room - 1; // (the letters do not scale in exact step with the size: a little to spare when it is made smaller)
      const next = natural > 0 && room > 0 && natural > left ? (left * 0.985) / natural : 1;
      if (Math.abs(next - was) > 0.002) text.style.setProperty('--fit', next.toFixed(4));
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(fit);
    watch.observe(text);
    return () => watch.disconnect();
  }, [message]);

  // (A placement of the names asked for in the address, in development: NAMES_PLACES.)
  const [names, setNames] = useState<NamesPlace | undefined>(undefined);
  useEffect(() => {
    if (process.env.NODE_ENV === 'production') return;
    const pick = new URLSearchParams(window.location.search).get('names') as NamesPlace | null;
    if (pick && NAMES_PLACES.includes(pick)) setNames(pick);
  }, []);

  const chars = message.slice(0, typed);
  const whole = typed >= message.length;
  const rack = sent.map((look, i) => ({ look, i })).slice(-RACK);
  const wearing = sent.length ? t(REEL_LOOKS[sent[sent.length - 1]].label) : '';

  return (
    <section ref={sectionRef} className="reel" data-mode="press" data-style={variant} data-names={names}>
      <div className="reel-pin">
        <div
          ref={stageRef}
          className="reel-stage"
          data-finale={finale > 0 ? '' : undefined}
          // Sent: the finale is in, so what follows it on a clock (Delivered, the burst) may start.
          data-sent={isSent ? '' : undefined}
          // Leaving: "Try another" was pressed and the finale is going out; what it shows goes with it, as it is.
          data-leaving={!kept && finale > 0 ? '' : undefined}
          style={{ '--fin': finale } as React.CSSProperties}
        >
          <div className="reel-canvas">
            <div className="reel-window" aria-hidden="true">
              {CLIP_NAMES.map((name, i) => (
                <video
                  key={name}
                  ref={(el) => { clips.current[i] = el; }}
                  className="reel-clip"
                  // Only the cut on show is drawn, whole; a new one lands with a small bounce.
                  data-off={i !== shown || presenting ? '' : undefined}
                  data-pop={i === shown && i > 0 && !presenting ? '' : undefined}
                  style={{ '--w': 1 } as React.CSSProperties}
                  src={sources[i]}
                  poster={stillOf(name)}
                  muted
                  playsInline
                  loop
                  preload="auto"
                />
              ))}
              {/* The same cut turning slowly and evenly, for the finale. */}
              <video
                ref={slowRef}
                className="reel-clip"
                data-slow=""
                data-off={presenting ? undefined : ''}
                style={{ '--w': 1 } as React.CSSProperties}
                src={kept || presenting ? `/landing_reel/${CLIP_NAMES[top]}.mp4` : undefined}
                muted
                playsInline
                loop
                preload="auto"
              />
            </div>
            {/* A caption on the sheet, for the looks that use one. */}
            <div className="reel-caption" aria-hidden="true">
              <span key={sent.length} className="reel-caption__name">{wearing || ' '}</span>
              <span className="reel-caption__tally">{String(sent.length).padStart(2, '0')}</span>
            </div>
            {/* The finale turns the sheet into a sent message with the head attached; this is under it. */}
            <span className="reel-delivered" aria-hidden="true">{t('Delivered')}</span>
          </div>

          {/* The rack: what he is wearing, large, over what he has worn (--n: how many came after). */}
          <div className="reel-rack" aria-hidden="true">
            {rack.map(({ look, i }) => {
              const n = sent.length - 1 - i;
              return (
                <span key={i} className="reel-line" data-old={n > 0 ? '' : undefined} style={{ '--n': n } as React.CSSProperties}>
                  <span className="reel-line__t"><i className="reel-line__i">{String(i + 1).padStart(2, '0')}</i>{t(REEL_LOOKS[look].label)}</span>
                </span>
              );
            })}
          </div>

          {/* The prompt box over the sheet's corner, and beside it the tick that keeps the cut. */}
          <div className="reel-boxwrap reel-boxwrap--press" style={{ '--rise': 1 } as React.CSSProperties} aria-hidden={kept || undefined}>
            <div className="reel-box" data-fast={reduced ? '' : undefined}>
              <span ref={textRef} className="reel-box__text" aria-hidden="true">
                <span ref={ghostRef} className="reel-box__ghost">{message.join('')}<i className="reel-caret" /></span>
                {chars.map((char, i) => <span key={`${sent.length}/${i}`} className="reel-char">{char}</span>)}
                {chars.length > 0 && <i className="reel-caret" />}
                {chars.length === 0 && <span className="reel-box__hint">{t('Describe the cut you want')}</span>}
              </span>
              <button
                type="button"
                ref={sendRef}
                className="reel-send"
                aria-label={`${t('Send')}: ${t(REEL_LOOKS[take].message)}`}
                data-spot={spot ? '' : undefined}
                data-press={pressing ? '' : undefined}
                data-ready={whole && sent.length === 0 && seen ? '' : undefined}
                data-ring={spotted || (reduced && seen) ? '' : undefined}
                tabIndex={kept ? -1 : undefined}
                onClick={send}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5.5 11.5L12 5l6.5 6.5" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
                {/* Its ring (globals.css: .reel-ring): one stroke, from the top round to the left and back,
                    so it draws in anticlockwise; round at its ends. Each press gives it the next gradient. */}
                <svg className="reel-ring" viewBox="0 0 100 100" aria-hidden="true">
                  <defs>
                    <linearGradient id={ringId} x1="0" y1="1" x2="1" y2="0">
                      {RING_GRADIENTS[sent.length % RING_GRADIENTS.length].map((colour, i, all) => (
                        <stop key={i} offset={i / (all.length - 1)} style={{ stopColor: colour }} />
                      ))}
                    </linearGradient>
                  </defs>
                  <path d="M50 3.8A46.2 46.2 0 0 0 50 96.2A46.2 46.2 0 0 0 50 3.8" pathLength={100} stroke={`url(#${ringId})`} />
                </svg>
              </button>
            </div>
            <button type="button" className="reel-send reel-keep" aria-label={t('Keep this cut')} disabled={sent.length === 0} tabIndex={kept ? -1 : undefined} onClick={keep}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.2 12.8l4.4 4.4 9.2-9.8" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
            <span className="reel-cue reel-cue--press" data-on={whole && sent.length === 0 && seen ? '' : undefined} aria-hidden="true">{t('Press send')}</span>
          </div>

          {/* The finale: the cut kept, and what it is. */}
          <div className="reel-finale" aria-hidden={kept ? undefined : true}>
            <span className="reel-finale__row" ref={rowRef}>
              <span className="reel-finale__saved">
                <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.6 10.6l3.6 3.6 7.2-7.6" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                {t('Saved')}
              </span>
              <button type="button" className="reel-again" tabIndex={kept ? undefined : -1} onClick={again}>{t('Try another')}</button>
            </span>
            <FinaleCelebration text={t('Say hello to your token for success.')} />
          </div>

          <p className="sr-only" aria-live="polite">{kept ? `${t('Saved')}: ${wearing}` : wearing}</p>
        </div>
      </div>
    </section>
  );
}
