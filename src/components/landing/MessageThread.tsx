'use client';

// The landing's problem headline as two texts in the style of Apple Messages: the one you send
// ("you describe it.", blue, right) and the reply that comes back wrong ("your barber hears
// something different...", grey, left). Each pops in from its tail corner when the thread scrolls
// into view. Styles: .msg-thread in globals.css.
//
// With `doodles` the thread carries its little hand-drawn story: the text and the one who sent
// it, two small circles, the cut he is thinking of, then the reply with the barber, two small
// circles again, and what the barber pictured. `stage` says how many of those beats to show (components/ProblemStory sets it
// from the scroll); without it, every beat is there. (Drawings:
// scripts/landing-doodles.mjs; they shuffle between three redraws, .boil in globals.css.)

import { useEffect, useRef, useState } from 'react';
import { STORY_BEATS, type StoryCursor } from '@/lib/landing/doodleStory';

/** `rest`: simply there. `armed`: hidden, waiting below the screen. `shown`: popping in, then there. */
type ThreadState = 'rest' | 'armed' | 'shown';

// (The picture is set on the element itself, as well as named in --strip: an image that reaches
// the stylesheet through a variable is asked for again by Safari whenever the element is restyled,
// which the story does on every frame of scroll, and until the answer comes nothing is drawn:
// every drawing blinked. See .boil in globals.css.)
const strip = (name: string, delay = 0) => ({ '--strip': `url(/landing_doodles/${name}.webp)`, backgroundImage: `url(/landing_doodles/${name}.webp)`, '--boil-delay': `${delay}s` }) as React.CSSProperties;

/** The strip of the client after the scissors (public/landing_doodles/<name>.webp): the owner's
    drawing of him with his hair cut. (Null would leave his hair as it was: the snip then only
    makes him bounce.) */
export const CUT_STRIP: string | null = 'me-cut';

/** The blue that comes over the client's face after the thumbs-up, a see-through strip laid over
    the drawing of him with his hair cut (scripts/landing-doodle-gloom.mjs). */
export const GLOOM_STRIP = 'me-gloom';

/** The strip of the barber once the cut is on the client: pleased, his eyes shut in a smile
    (scripts/landing-doodle-barber-happy.mjs). */
export const GLAD_STRIP = 'barber-happy';

/** The faces of the cursor that drags the client and cuts his hair, each a strip like the other
    drawings and each the owner's own drawing (scripts/landing-doodles.mjs bakes them): a pointing
    hand, the same hand closed, scissors open and shut, and a thumbs-up. */
export const CURSOR_FACES = ['hand', 'grab', 'scissors', 'snip', 'thumb'] as const;

/** The cursor: every face is there and the stylesheet shows the one named (data-kind; `snip`,
    the scissors shut, shows for a moment at the cut). Each acts at its top left corner. */
function StoryCursorIcon({ kind, left = false }: { kind: StoryCursor; /** It was there and the page has been scrolled back to before it came. */ left?: boolean }) {
  return (
    <span className="doodle__cursor" data-kind={kind} data-left={left ? '' : undefined}>
      {CURSOR_FACES.map((face, k) => (
        <span key={face} className="cursor" data-face={face}><span className="boil" style={strip(`cursor-${face}`, -0.17 * k)} /></span>
      ))}
    </span>
  );
}

export default function MessageThread({ sent, received, doodles = false, stage, cursor = 'none', thoughtGone = false, shine = false, gloom = false, cut = false, live = true, thumbBy = 'client' }: {
  sent: string;
  received: string;
  doodles?: boolean;
  stage?: number;
  /** The cursor over the client, if any; whether his thought has been let go of (as the hand
      starts to move him its two circles shrink away, and the thought itself goes with him); and
      whether the scissors have snipped. */
  cursor?: StoryCursor;
  thoughtGone?: boolean;
  /** His thought is catching the light (a little after the thumbs-up). */
  shine?: boolean;
  /** The blue has come over his face (a little after the thumbs-up: he has seen the cut). */
  gloom?: boolean;
  cut?: boolean;
  /** The stage given is where the story really is (not the whole-story placeholder a page is
      sent with before its script has read the scroll): only then is how far it has got kept. */
  live?: boolean;
  /** Whose side the cursor is at: the client's, where it comes, takes hold of him and cuts (the
      story as it plays); or the barber's, once the story is over: the thumbs-up is his, held up
      on his right. Nothing else is anywhere else for it. */
  thumbBy?: 'client' | 'barber';
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [state, setState] = useState<ThreadState>('rest');
  // A piece that was there and is not any more (the page scrolled back up) is marked as having
  // left, so it can go the way it came and not blink out; one that has simply not come yet is
  // not. So: how far the story has ever got here, and whether the cursor has ever been up.
  const furthest = useRef(0);
  if (live) furthest.current = Math.max(furthest.current, stage ?? STORY_BEATS.length);
  const cursorWas = useRef(false);
  if (live && cursor !== 'none') cursorWas.current = true;
  useEffect(() => {
    const el = ref.current;
    if (!el || doodles || stage !== undefined || typeof IntersectionObserver === 'undefined') return;
    if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // Already on screen (a reload part-way down the page): leave it as it is.
    if (el.getBoundingClientRect().top < window.innerHeight * 0.85) return;
    setState('armed');
    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setState('shown');
      io.disconnect();
    }, { rootMargin: '0px 0px -16% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [doodles, stage]);

  if (!doodles && stage === undefined) {
    return (
      <span ref={ref} className="msg-thread" data-state={state}>
        <span className="msg-row msg-row--sent"><span className="msg msg--sent">{sent}</span></span>
        <span className="msg-row msg-row--received"><span className="msg msg--received">{received}</span></span>
      </span>
    );
  }
  // Each piece is there from its beat on: 1 text and sender, 2 and 3 the small circles, 4 his
  // thought, 5 the reply and the barber, 6 and 7 his small circles, 8 the barber's thought.
  const reached = stage ?? STORY_BEATS.length;
  const from = (beat: number) => reached >= beat;
  const left = (beat: number) => (!from(beat) && furthest.current >= beat ? '' : undefined);
  return (
    <span ref={ref} className={doodles ? 'msg-thread msg-thread--staged msg-thread--doodles' : 'msg-thread msg-thread--staged'} data-stage={reached}>
      <span className="msg-row msg-row--sent" data-on={from(1)} data-left={left(1)}><span className="msg msg--sent">{sent}</span></span>
      <span className="msg-row msg-row--received" data-on={from(5)} data-left={left(5)}><span className="msg msg--received">{received}</span></span>
      {doodles && <span className="doodle doodle--me" aria-hidden>
        {/* He can be picked up: .doodle__drag is moved along the hand's way (--drag-a, --drag-o
            from ProblemStory), he leans as he goes (--drag-tilt), and bounces at the snip. */}
        <span className="doodle__drag" data-cut={cut} data-gloom={gloom}>
          <span className="doodle__item doodle__who" data-on={from(1)} data-left={left(1)}>
            <span className="doodle__bounce">
              <span className="boil doodle__before" style={strip('me')} />
              {CUT_STRIP && <span className="boil doodle__after" style={strip(CUT_STRIP)} />}
              {/* The blue over his face, drawn on the same beat as he is; it fades on (data-gloom). */}
              <span className="boil doodle__gloom" style={strip(GLOOM_STRIP)} />
            </span>
          </span>
          {thumbBy === 'client' && <StoryCursorIcon kind={cursor} left={cursor === 'none' && cursorWas.current} />}
        </span>
        <span className="doodle__item doodle__dot doodle__dot--1" data-on={from(2)} data-left={left(2)} data-gone={thoughtGone}><span className="boil" style={strip('dot', -0.2)} /></span>
        <span className="doodle__item doodle__dot doodle__dot--2" data-on={from(3)} data-left={left(3)} data-gone={thoughtGone}><span className="boil" style={strip('dot', -0.5)} /></span>
        {/* His thought is not let go of when he is picked up: its two circles go (data-gone) and it
            comes after him in its own time, by its own way (data-carried; --float-a/--float-o).
            A little after the thumbs-up it catches the light for a moment, like a mirror (data-shine). */}
        <span className="doodle__item doodle__bubble" data-on={from(4)} data-left={left(4)} data-carried={thoughtGone} data-shine={shine}>
          <span className="boil" style={strip('bubble-want', -0.3)} />
          <span className="doodle__shine" />
        </span>
      </span>}
      {doodles && <span className="doodle doodle--barber" aria-hidden>
        {/* When the cut is on the client the barber is pleased with it: his eyes shut in a smile
            (data-glad; the same drawing with other eyes, bent by the same noise frame for frame,
            so only the eyes change). */}
        <span className="doodle__item doodle__who" data-on={from(5)} data-left={left(5)} data-glad={cut}>
          <span className="boil doodle__before" style={strip('barber', -0.6)} />
          <span className="boil doodle__after" style={strip(GLAD_STRIP, -0.6)} />
        </span>
        {thumbBy === 'barber' && <StoryCursorIcon kind={cursor} />}
        <span className="doodle__item doodle__dot doodle__dot--1" data-on={from(6)} data-left={left(6)}><span className="boil" style={strip('dot', -0.35)} /></span>
        <span className="doodle__item doodle__dot doodle__dot--2" data-on={from(7)} data-left={left(7)}><span className="boil" style={strip('dot', -0.1)} /></span>
        <span className="doodle__item doodle__bubble" data-on={from(8)} data-left={left(8)}><span className="boil" style={strip('bubble-heard', -0.75)} /></span>
      </span>}
    </span>
  );
}
