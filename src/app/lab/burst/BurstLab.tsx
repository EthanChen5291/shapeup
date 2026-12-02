'use client';

// The burst lab: every way the finale could celebrate, side by side, each a copy of the finale
// as the landing page shows it (its own stage, at the page's full size, scaled down to fit).
// First the celebrations (the streamers, and the concepts drawn on the line's last word:
// components/FinaleAccents); then the streamers alone, drawn the chosen way (BURST_SHAPES), in
// each of the ways they can come in (lib/burstMotion). Replay starts them all again; slow motion
// plays them at a quarter of the speed; "Use on the page" makes a card what the landing page shows
// on this machine (in development only: localStorage BURST_PICK), so it can be judged in place.

import { useEffect, useRef, useState } from 'react';
import { BURST_PICK, BURST_SHAPES, CELEBRATIONS, FinaleCelebration, type BurstShape, type FinalePick } from '@/components/HowItWorksReel';
import { BURST_MOTIONS, type BurstMotion } from '@/lib/burstMotion';

/** The stage is drawn at the page's own width and scaled down by this much. */
const STAGE = 1080;
const SCALE = 0.62;
/** After the finale is in, the burst creeps outward over this long, as on the page (HowItWorksSend: CREEP_S). */
const CREEP_MS = 16_000;
const LINE = 'Say hello to your token for success.';

type Option = { id: string; label: string; note: string };

function Card({ option, pick, slow, picked, onPick }: { option: Option; pick: Required<Pick<FinalePick, 'concept'>> & FinalePick; slow: boolean; picked: boolean; onPick: () => void }) {
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    // Slow motion: every animation and transition in the card, at a quarter of the speed.
    const rate = slow ? 0.25 : 1;
    const set = () => el.getAnimations?.({ subtree: true }).forEach((a) => { a.playbackRate = rate; });
    set();
    const again = [requestAnimationFrame(set), window.setTimeout(set, 50)];
    // The creep outward (--out), as the page does it once the finale is in.
    let frame = 0;
    const began = performance.now();
    const tick = (now: number) => {
      const u = Math.min(1, ((now - began) * rate) / CREEP_MS);
      el.style.setProperty('--out', String(1 - (1 - u) ** 2));
      if (u < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(again[0]); window.clearTimeout(again[1]); cancelAnimationFrame(frame); };
  }, [slow]);
  return (
    <figure className="burst-lab__card" data-option={option.id}>
      <figcaption>
        <strong>{option.label}</strong>
        <span>{option.note}</span>
        <button type="button" onClick={onPick} aria-pressed={picked}>{picked ? 'On the page' : 'Use on the page'}</button>
      </figcaption>
      <div className="burst-lab__window" style={{ height: STAGE * SCALE * 0.46 }}>
        <div ref={stage} className="reel-stage burst-lab__stage" data-finale="" data-sent="" style={{ width: STAGE, '--fin': 1, '--out': 0, scale: SCALE } as React.CSSProperties}>
          <div className="reel-finale burst-lab__finale">
            <FinaleCelebration text={LINE} concept={pick.concept} shape={pick.shape} motion={pick.motion} lab />
          </div>
        </div>
      </div>
    </figure>
  );
}

export default function BurstLab() {
  const [shape, setShape] = useState<BurstShape>('drawn');
  const [slow, setSlow] = useState(false);
  const [round, setRound] = useState(0); // bumped to replay: every card is made again
  const [pick, setPick] = useState<FinalePick>({});
  useEffect(() => {
    try { setPick(JSON.parse(localStorage.getItem(BURST_PICK) ?? '{}')); } catch { /* none */ }
  }, []);
  const choose = (next: FinalePick) => {
    localStorage.setItem(BURST_PICK, JSON.stringify(next));
    setPick(next);
  };
  const reset = () => { localStorage.removeItem(BURST_PICK); setPick({}); };
  const same = (a: FinalePick, b: FinalePick) => (a.concept ?? 'streamers') === (b.concept ?? 'streamers') && (a.concept && a.concept !== 'streamers' ? true : (a.shape ?? 'drawn') === (b.shape ?? 'drawn') && (a.motion ?? 'current') === (b.motion ?? 'current'));
  const isPicked = (p: FinalePick) => !!pick.concept && same(pick, p);

  return (
    <main className="burst-lab">
      <h1>Finale celebration: concepts side by side</h1>
      <p>
        Every card is the finale as the landing page draws it. The page shows <em>Streamers (now)</em> unless a card is put on the page
        here (this machine only, in development).
      </p>
      <div className="burst-lab__bar">
        <button type="button" onClick={() => setRound((r) => r + 1)}>Replay</button>
        <button type="button" aria-pressed={slow} onClick={() => { setSlow((v) => !v); setRound((r) => r + 1); }}>Slow motion ×¼</button>
        {pick.concept && <button type="button" onClick={reset}>Page back to its default</button>}
      </div>

      <h2>Celebrations</h2>
      <div className="burst-lab__grid" data-section="concepts">
        {CELEBRATIONS.map((option) => {
          const card = { concept: option.id };
          return <Card key={`${option.id}-${round}`} option={option} pick={card} slow={slow} picked={isPicked(card)} onPick={() => choose(card)} />;
        })}
      </div>

      <h2>The streamers: drawn and brought in other ways</h2>
      <div className="burst-lab__bar">
        <span role="group" aria-label="Drawn">
          {BURST_SHAPES.map((s) => (
            <button key={s.id} type="button" aria-pressed={shape === s.id} onClick={() => { setShape(s.id); setRound((r) => r + 1); }}>{s.label}</button>
          ))}
        </span>
      </div>
      <div className="burst-lab__grid" data-section="motions">
        {BURST_MOTIONS.map((motion) => {
          const card = { concept: 'streamers', shape, motion: motion.id as BurstMotion };
          return <Card key={`${motion.id}-${shape}-${round}`} option={motion} pick={card} slow={slow} picked={isPicked(card)} onPick={() => choose(card)} />;
        })}
      </div>
    </main>
  );
}
