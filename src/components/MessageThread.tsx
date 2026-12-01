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
import { STORY_BEATS, type StoryCursor } from '@/lib/doodleStory';

/** `rest`: simply there. `armed`: hidden, waiting below the screen. `shown`: popping in, then there. */
type ThreadState = 'rest' | 'armed' | 'shown';

const strip = (name: string, delay = 0) => ({ '--strip': `url(/landing_doodles/${name}.webp)`, '--boil-delay': `${delay}s` }) as React.CSSProperties;

/** The strip of the client after the scissors (public/landing_doodles/<name>.webp): the owner's
    drawing of him with his hair cut. (Null would leave his hair as it was: the snip then only
    makes him bounce.) */
export const CUT_STRIP: string | null = 'me-cut';

/** The faces of the cursor that drags the client and cuts his hair, each a strip like the other
    drawings and each the owner's own drawing (scripts/landing-doodles.mjs bakes them): a pointing
    hand, the same hand closed, scissors open and shut, and a thumbs-up. */
export const CURSOR_FACES = ['hand', 'grab', 'scissors', 'snip', 'thumb'] as const;

/** The cursor: every face is there and the stylesheet shows the one named (data-kind; `snip`,
    the scissors shut, shows for a moment at the cut). Each acts at its top left corner. */
function StoryCursorIcon({ kind }: { kind: StoryCursor }) {
  return (
    <span className="doodle__cursor" data-kind={kind}>
      {CURSOR_FACES.map((face, k) => (
        <span key={face} className="cursor" data-face={face}><span className="boil" style={strip(`cursor-${face}`, -0.17 * k)} /></span>
      ))}
    </span>
  );
}

export default function MessageThread({ sent, received, doodles = false, stage, cursor = 'none', thoughtGone = false, cut = false }: {
  sent: string;
  received: string;
  doodles?: boolean;
  stage?: number;
  /** The cursor over the client, if any; whether his thought has gone (it shrinks away as the
      hand starts to move him); and whether the scissors have snipped. */
  cursor?: StoryCursor;
  thoughtGone?: boolean;
  cut?: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [state, setState] = useState<ThreadState>('rest');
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
  return (
    <span ref={ref} className={doodles ? 'msg-thread msg-thread--staged msg-thread--doodles' : 'msg-thread msg-thread--staged'} data-stage={reached}>
      <span className="msg-row msg-row--sent" data-on={from(1)}><span className="msg msg--sent">{sent}</span></span>
      <span className="msg-row msg-row--received" data-on={from(5)}><span className="msg msg--received">{received}</span></span>
      {doodles && <span className="doodle doodle--me" aria-hidden>
        {/* He can be picked up: .doodle__drag is moved along the hand's way (--drag-a, --drag-o
            from ProblemStory), he leans as he goes (--drag-tilt), and bounces at the snip. */}
        <span className="doodle__drag" data-cut={cut}>
          <span className="doodle__item doodle__who" data-on={from(1)}>
            <span className="doodle__bounce">
              <span className="boil doodle__before" style={strip('me')} />
              {CUT_STRIP && <span className="boil doodle__after" style={strip(CUT_STRIP)} />}
            </span>
          </span>
          <StoryCursorIcon kind={cursor} />
        </span>
        <span className="doodle__item doodle__dot doodle__dot--1" data-on={from(2)} data-gone={thoughtGone}><span className="boil" style={strip('dot', -0.2)} /></span>
        <span className="doodle__item doodle__dot doodle__dot--2" data-on={from(3)} data-gone={thoughtGone}><span className="boil" style={strip('dot', -0.5)} /></span>
        <span className="doodle__item doodle__bubble" data-on={from(4)} data-gone={thoughtGone}><span className="boil" style={strip('bubble-want', -0.3)} /></span>
      </span>}
      {doodles && <span className="doodle doodle--barber" aria-hidden>
        <span className="doodle__item doodle__who" data-on={from(5)}><span className="boil" style={strip('barber', -0.6)} /></span>
        <span className="doodle__item doodle__dot doodle__dot--1" data-on={from(6)}><span className="boil" style={strip('dot', -0.35)} /></span>
        <span className="doodle__item doodle__dot doodle__dot--2" data-on={from(7)}><span className="boil" style={strip('dot', -0.1)} /></span>
        <span className="doodle__item doodle__bubble" data-on={from(8)}><span className="boil" style={strip('bubble-heard', -0.75)} /></span>
      </span>}
    </span>
  );
}
